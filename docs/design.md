# `@precinct/pstack`：把 pstack 装进 Alcove（设计草稿）

状态：草稿 · 2026-12-03

上游：[cursor/plugins/pstack](https://github.com/cursor/plugins/tree/main/pstack)，MIT，0.15.50，本稿依据提交 `dd030dda751effb4c09931ecf0179c138b1ffa58`（2026-12-03）。

## 1. 结论

- 做成一个只有内容、没有边车的第一方插件 `@precinct/pstack`，按 ADR 0003 单独开仓库 `precinct-pstack`。插件就是 pstack 技能目录的一份裁剪版，加一个几十行的 dsh bundle。
- dsh 不用改宿主就能用：bundle 自己逐个注册技能，并把技能目录挂成资源目录。
- Index、`@precinct/pi`、`@precinct/codex` 现在看不到插件带来的技能，要新开一条通道（第 3 节）。这是跨仓改动，要在 `protocols.md` 记一行。
- 上游 59 个技能，第一版收 51 个，其中 6 个要改写，不收 8 个；另加本地技能 `test-strategy`（6a 节）。22 个 playbook 收 19 个，其中 5 个要改写，不收 3 个。会自己合并 PR 的内容全部去掉或改成停在待评审，原因是 ADR 0008 规定开工前必须本人确认。

## 2. 查证结果

### 2.1 dsh 注册的技能能不能带附属文件：能

`@deepseek-ai/dsh-skill`（dsh 0.2.2-rc.5）的 `SkillRegistration` 有两个相关字段：

- `resourceBase: { kind: 'directory', path }`。模型加载技能时会收到 `Base directory for this skill: <path>` 和一句「相对路径按这个目录解析」。`poteto-mode` 用 `../<name>/SKILL.md` 和 `playbooks/<title>.md` 引用其它文件，只要整棵目录原样随包发布，路径就能对上。
- `invocation: { modelInvocable, userInvocable }`。上游 59 个技能里有 58 个写了 `disable-model-invocation: true`，对应 `modelInvocable: false, userInvocable: true`：模型看不到目录条目，用户在输入里写 `/name` 才注入。`poteto-mode` 引用其它技能时直接读文件，不经过 `skill` 工具，所以不受这个开关影响。

`precinct-cli/bundle/index.js` 现在只传了 `name/description/source/content`，没有用 `resourceBase`；pstack 的 bundle 要补上。

另一条路是用 `skill-filesystem` 的 `customSkillDirs` 直接指向插件目录，但 Alcove 现在会忽略 `launchHook` 返回的 `profilePatch`（`precinct-alcove/docs/SPEC.md` 第 140 行，一期只应用 env、provider、claim），所以这条路暂时走不通，用 `ctx.skills.register` 就够了。

### 2.2 Index、pi、codex 会不会加载这些技能：不会

这三个运行时不跑 dsh 的 skill 注册表，各自拼系统提示，来源只有三种：

| 来源 | Index（`precinct-index/lib/context.js`） | pi / codex（`precinct-runtimes/adapter/common/context.js`） |
|---|---|---|
| 写死的 CLI 技能：读 `PRECINCT_*_CLI` 环境变量，列表是代码里的常量 | 有 | 有 |
| 个人技能 `ALCOVE_PERSONAL_HOME/skills/<name>/SKILL.md` | 有 | 有；pi 还会传 `--skill <dir>`，codex 还会调 `skills/extraRoots/set` |
| `<cwd>/.agents/skills` | 有 | 无 |

个人技能目录装不了 pstack，原因有四个：

- 那是用户自己的目录：「关于我」学到的技能放在这里，插件卸载时分不清哪些是自己写进去的。
- 宿主的 `PutSkill` 只写 `SKILL.md`，带不了 playbook。
- 上限是 200 个。
- 组织工作区不注入 `ALCOVE_PERSONAL_HOME`。

另外，三个运行时的扫描器都不看 `disable-model-invocation`，扫到的每个技能都列进系统提示。

子代理支持情况也不一样：dsh 有 `subagent` 工具；codex 有原生子代理；Index 和 pi 在适配层里查不到子代理工具。所以依赖子代理的技能（arena、swarm、interrogate、no-comments）只在 dsh 和 codex 上能完整工作。

## 3. 让四个运行时都看到插件技能

建议在宿主加一个静态声明，不用边车：

1. 插件在 `package.json` 的 `alcove` 字段里写 `skillDirs: ["skills"]`，路径相对于包根目录。
2. Alcove 拉起任何运行时前，把所有已启用插件声明的目录换成绝对路径，用系统的路径分隔符拼起来，放进环境变量 `ALCOVE_PLUGIN_SKILL_DIRS`。个人工作区和组织工作区都设；组织工作区按组织白名单过滤，沿用现有插件策略。
3. Index 和 `precinct-runtimes` 的扫描器把这些目录和个人技能目录一起扫，并跳过 `disable-model-invocation: true` 的条目，这些只走 `/name`。pi 对每个目录多传一个 `--skill`；codex 把它们加进 `extraUserRoots`。
4. dsh 那边由 bundle 自己 `ctx.skills.register`，不读这个环境变量，避免重复注册。

另一种做法是插件自带一个 Go 边车，用 `runtime_launch_hook` 设这个环境变量，宿主不用改。代价是一个纯 Markdown 插件要为三个平台打边车二进制，不划算；以后的纯内容插件也会用到静态声明。

同名冲突：dsh 的文件系统技能（项目级、用户级）排在 `runtime` 注册之前。用户自己有同名技能（比如 `how`）时，用户的会覆盖 pstack 的，`poteto-mode` 读 `../how/SKILL.md` 时拿到的却还是 pstack 那份。两边内容不一致，但 pstack 自己的引用不会坏，第一版接受这一点。不给技能改名加前缀，因为上游的互相引用全用裸名，改名就要大面积改写，也没法再和上游同步。

## 4. 技能清单

图例：**收**＝原样收；**改**＝收，但要改写；**不收**。

### 4.1 入口与配套

| 技能 | 处理 | 说明 |
|---|---|---|
| `poteto-mode` | 改 | 去掉 `/deslop`、`control-ui`、`control-cli`、`cursor-team-kit` 几行；Autonomy 一节的「going to bed / 一直跑」改成只在本人已确认的计划内连续执行，合并、发布、强推一律停下；Subagents 一节的模型槽位换成第 5 节的角色；`references/watch-pr/`（bun 脚本）和 `bugbot-triage.md` 不带 |
| `poteto-mode/worker.md` | 收 | 子代理开工前先读它，靠它把规则带进子代理 |
| `poteto-help` | 改 | 把 Cursor 的安装和 `/setup-pstack` 换成 Alcove 的插件设置 |
| `setup-pstack` | 不收 | 模型选择改在插件设置页按 Gatehouse 路由配置（第 5 节） |

### 4.2 原则（24 个）

23 个原样收。`principle-never-block-on-the-human` 要改：适用范围限定在「本人已确认的计划之内、可逆的工作」，并写明开工确认、合并、发布、外发消息不在其列。

### 4.3 场景技能

| 技能 | 处理 | 说明 |
|---|---|---|
| `architect` `blast-radius` `how` `why` `teach` `figure-it-out` `benchmark-checklist` | 收 | 不依赖 Cursor |
| `in-your-own-words` `sharpen` `reframe` `bro` `ketchup` `reflect` `correct` | 收 | `reflect` 只读当前会话，不依赖 Cursor 的历史目录 |
| `show-me-your-work` `create-verification-skill` `maintain-verification-skill` | 收 | 生成的项目技能写在 `.agents/skills/`，dsh 和 Index 都扫这里 |
| `tdd` | 收 | 上游已限定只在用户明确要求或有现成的本地测试路径时使用 |
| `typescript-best-practices` | 收 | |
| `unslop` `technical-writing` | 收 | 针对英文写作；中文用户收益有限，但 PR 描述和提交信息常是英文 |
| `arena` `swarm` | 改 | 面板模型换成第 5 节的角色；写明只在 dsh 和 codex 上可用 |
| `interrogate` | 改 | 同上；只有一个模型时，改成同一模型用不同审查立场各跑一遍，并在结果里注明不是跨厂商复查 |
| `no-comments` + Comment Sicko | 收 | 依赖子代理，只在 dsh 和 codex 上可用 |
| `recall` `automate-me` | 不收 | 读的是 Cursor 或 Claude Code 的聊天记录目录；Alcove 有 `personal.history`，以后要做就重写 |
| `ketchup-video` | 不收 | 依赖视频生成工具 |
| `make-bot-ui` | 不收 | 针对 Grok Bot webhook |
| `statechart` `create-formal-verification-skill` `maintain-formal-verification-skill` | 不收（第一版） | 需要 TLA+、Lean 4、bun，`statechart` 一个就有 498 个文件；有人要时再单独出插件 |

### 4.4 playbook（22 个）

| playbook | 处理 | 说明 |
|---|---|---|
| investigation、bug-fix、perf-issue、hillclimb、runtime-forensics、trace-forensics、feature、refactoring、prototype、visual-parity、authoring-a-skill、eval | 收 | 不碰合并，不依赖 Cursor |
| multi-phase-plan、pause-safely | 收 | |
| opening-a-pr | 改 | 去掉 `/deslop`；`gh` 和 `glab` 走 `precinct-cli` 装的那份；PR 停在待评审 |
| babysit | 改 | 只处理冲突、评审意见和 CI，不合并；去掉 Bugbot 一段 |
| autopilot-stack | 改 | 上游本来就停在交给人合并；把多个 Cursor 云代理改成多个 worktree 子代理 |
| autonomous-run | 改 | 终点改成 PR 待评审，不再「land」 |
| session-pickup | 改 | 去掉 Cursor 云代理，改成本机 worktree |
| shipping、autopilot-full | 不收 | 核心就是自己合并 |
| worktree-cleanup | 不收 | 会删 worktree；Alcove 自己管 ADE 的 worktree |

### 4.5 不带的其它部分

`automations/benny/`（只能在 Cursor Automations 上跑）、`docs/guide/`（以 Cursor 为准，后面单独写 Alcove 版说明）、`docs/harness/claude-code.md`。

## 5. 模型角色

上游把角色绑在 Cursor 的模型名上。插件设置页改成「角色 → Gatehouse 路由组或模型」，没配的角色跟随会话当前模型：

| 上游角色 | 默认值 |
|---|---|
| 代码、写作、判断 | 会话当前模型 |
| 机械改动、核验 | 会话当前模型，推理调低一档（运行时支持时） |
| 复查与设计面板（三个席位） | 都跟随会话模型；配了多个路由组时，一个席位用一个 |

只接自部署 DeepSeek 的组织，面板会退化成同一个模型跑三遍。`interrogate` 和 `arena` 必须在输出里写明这一点，不能自称做过跨模型复查。

## 6. 包结构

```
precinct-pstack/
  LICENSE                 上游 MIT 原文 + 本仓库版权行
  UPSTREAM.md             上游仓库、提交号、每个改写文件的说明
  scripts/sync.mjs        按 UPSTREAM.md 的提交号拉上游，按 4 节的清单复制，再套 patches/
  patches/*.patch         第 4 节「改」的那几处
  plugin/
    package.json          engines.dsh；alcove: { skillDirs: ["skills"] }，不声明任何 capability
    bundle/index.js       遍历 skills/*/SKILL.md，解析 frontmatter，逐个 ctx.skills.register，带 resourceBase
    skills/               同步结果，入库
```

`bundle/index.js` 注册时的映射：

- `name`、`description` 取 frontmatter。
- `content` 取去掉 frontmatter 后的正文。
- `source: 'runtime'`。
- `resourceBase: { kind: 'directory', path: <该技能目录> }`。
- `invocation`：有 `disable-model-invocation: true` 时是 `{ modelInvocable: false, userInvocable: true }`，否则两项都开。

## 6a. 测试策略（2026-12-03 加）

pstack 默认偏 TDD，操作者可能偏端到端。插件自带本地技能 `test-strategy`（`local/skills/`，不来自上游），bug-fix、feature、refactoring 的验证步骤和 `tdd` 技能先调用它，按任务挑检查组合。

- **事实与策略分开。** 判断者只回答 17 个关于任务的是/否问题和一个风险分数（能否直接调函数验证、是否跨进程或界面、用户能否看到、是否只改结构、有无现成端到端、是否改跨组件契约、开放格式输入、产物要逐字一致、界面长相、性能、并发、故障处理、旧数据、多平台、安全边界、模型读的文字、纯文字改动）。组合规则和偏好写在 `decide.mjs` 里，换偏好不用重新判断。
- **候选检查。** 静态检查、端到端（没有现成的就先搭最小的）、TDD（端到端优先时只在端到端够不着时用，并先写失败方式）、改动前后跑现有测试、契约、升级、并发压力、故障注入、权限、agent 评测、属性或模糊测试、golden 文件、截图、基准、多平台，高风险并发加故障恢复时建议考虑形式化模型，都不适用时用运行时证据。附加检查按风险设上限（低 1、中 2、高 3）；纯文字改动只做链接检查，模型会读的文字再加评测。
- **偏好。** `e2e-first`、`tdd-first`、`balanced`；依次读项目 `.agents/pstack.json`、个人「关于我」中的 `pstack-test-preference:` 一行，默认 `balanced`。
- **判断者。** 有 `TYPESAFE_API_KEY`、不在 Alcove 组织工作区（有 `ALCOVE_SOUL_FILE` 而没有 `ALCOVE_PERSONAL_HOME`）、未设 `PSTACK_JEV=off` 时用 Jev，任务与仓库描述会发给 TypeSafe；否则会话模型按同一组问题作答，用 `--facts` 交给脚本。Jev 失败时明确报错并转会话模型，不静默降级。
- **结果进计划。** Jev 同一任务两次的回答有小幅波动，临界的检查可能时有时无，所以组合写进待确认的计划，由人在那一步修正。

原型在 12 个 Precinct 代表性任务上核过组合（改名只跑现有测试，契约字段加契约与升级测试，令牌吊销加权限与并发测试，纯函数在端到端优先下先列失败方式再 TDD 等）。

## 6b. 本仓库自己的检查（方案 D）

用 Jev 比较了四种方案（每次全量端到端、只做静态、进程内注册检查、分层），选了分层（概率 0.80）。`./check.sh` 每次同步校验、打包、在 tarball 上解析全部包内引用；改到与 dsh 打交道的文件（`plugin/lib/`、`package.json`、`cordis.patch.yml`、端到端本身）、dsh 版本与最近报告不同、或 `--release` 时才跑真实 dsh 端到端。

## 7. 推进顺序

1. 在自己的 Claude Code 里装上游 pstack，开发 precinct 各仓时用一两周，按实际用到的内容修正第 4 节。不用改代码。
2. 开 `precinct-pstack` 仓库，写同步脚本和 patch，出只给 dsh 用的 `@precinct/pstack`；验收：在 Alcove 个人工作区用 dsh 输入 `/poteto-mode` 修一个真实 bug，能按 bug-fix playbook 走完并读到 `../principle-*/SKILL.md`。
3. Charter `protocols.md` 记一行 `alcove.skillDirs` / `ALCOVE_PLUGIN_SKILL_DIRS`；Alcove 设环境变量；Index 和 `precinct-runtimes` 的扫描器读它并遵守 `disable-model-invocation`。验收：同一个任务在 Index、pi、codex 上都能读到 playbook。
4. 给 ADR 0008 写补充：Index 收到 Issue 后先匹配 playbook，用它的步骤生成待确认的计划，执行者按步骤做，回报里的 `executors` 对应步骤。

## 8. 待定

- Dovetail 市场要不要收一个第三方来源、只做裁剪的插件，还是把它算作第一方（按现在的规则只上第一方插件）。
- Index 是否支持 `/name` 显式调用技能（适配层里没看到；pi 开了 `enableSkillCommands`，codex 有原生支持）。不支持时，`disable-model-invocation` 的技能在 Index 上只能经 `poteto-mode` 间接读到。
- dsh 有 agent preset 注册表（`dsh-agent-preset-registry`），插件能不能注册 `poteto-agent` 和 `comment-sicko` 两个预设没查；查不通就只靠 `worker.md`。
- 插件名沿用 `poteto-mode` 还是改成中性的名字。改名只影响入口一个文件，不影响互相引用。
