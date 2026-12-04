# Precinct pstack

把 Lauren Tan 的 [pstack](https://github.com/cursor/plugins/tree/main/pstack) 技能与工作手册带入 Alcove 个人工作区的运行时。`@precinct/pstack` 0.1.0 是纯内容插件，仅包含技能、playbook、agent brief 和技能引用的配套资源，没有 dsh bundle、注册入口、边车、安装脚本或额外 npm 依赖。上游和本仓库修改均采用 MIT 许可。

## 使用与范围

在 Alcove 里任一运行时（Index、pi、codex）的会话中输入 `/poteto-mode`，或直接输入 `/name` 调用某个技能。沿用上游设定：技能都标了 `disable-model-invocation`，不进模型目录，只在用户输入 `/name` 时加载完整正文。技能引用的 playbook、原则和 agent brief 随包安装，通过绝对资源目录定位。

保留上游 51 个技能、19 个 playbook 和两个 agent brief，另加 Precinct 自己的 `test-strategy`（见下节）。同步范围以 [upstream.json](upstream.json) 为准，命名、自动化和跨运行时的取舍见 [设计说明](docs/design.md)。

插件在 `alcove.skillDirs: ["skills"]` 声明技能目录。Alcove 通过 `ALCOVE_PLUGIN_SKILL_DIRS` 把解包后的目录传给运行时，由运行时发现和调用技能。宿主要求 `>=0.2.0`；包不再声明 `dsh`、`engines.dsh`、`main` 或 `exports`。`agents/*.md` 保留在 `files` 中，供技能通过 `../../agents/...` 读取。本仓库端到端验收覆盖 Index；pi、codex 使用同一宿主目录契约，但未在此测试中验收。

## 测试策略：`test-strategy`

pstack 默认偏 TDD，有人偏端到端。`test-strategy` 在 bug-fix、feature、refactoring 三个 playbook 的验证步骤，以及 `tdd` 技能之前运行，为每个任务挑一组检查：静态检查、端到端、TDD、改动前后跑现有测试、契约、升级、并发压力、故障注入、权限、agent 评测、属性或模糊测试、golden 文件、截图、基准、多平台，挑不出时用运行时证据兜底。

- 判断任务事实的是一组固定问题（`local/skills/test-strategy/scripts/decide.mjs` 里的 `QUESTIONS`）。有 `TYPESAFE_API_KEY` 且不在 Alcove 组织工作区时由 Jev 回答，任务和仓库描述会发给 TypeSafe；否则由会话模型回答同样的问题。设 `PSTACK_JEV=off` 可关掉 Jev。
- 组合规则和偏好都在脚本里。偏好依次读项目的 `.agents/pstack.json`（`{"testPreference": "e2e-first"}`）、个人「关于我」里的 `pstack-test-preference: e2e-first` 一行，默认 `balanced`；可选 `e2e-first`、`tdd-first`、`balanced`。
- 结果写进给人确认的计划里，人在那一步改。

本地技能放在 `local/skills/`，同步时在套完补丁之后拷入，与上游重名会报错。

## 构建

需要 Node.js 20 或更新版本、npm、Git、Bash 和 tar。准备固定提交的本地上游检出后运行：

```sh
node scripts/sync.mjs
./build.sh out
```

产物为 `out/precinct-pstack-0.1.0.tgz`。构建先校验同步结果，再运行 `npm pack --ignore-scripts`，检查完整技能清单、playbook、agent brief、所有包内引用、宿主契约，以及不存在 bundle、安装生命周期脚本或运行时依赖。npm 缓存使用临时目录。

## 同步上游

`upstream.json` 固定上游仓库、提交和完整选择，`patches/` 保存按文件名顺序应用的上游相对路径补丁。默认读取 `.upstream/`，同步器不联网：

```sh
node scripts/sync.mjs --from /path/to/cursor-plugins
node scripts/sync.mjs --from /path/to/cursor-plugins --check
```

传入上游仓库根目录，里面应有 `pstack/`。检出必须处于指定提交，且该目录没有已跟踪文件的修改。同步器先在临时目录重建并应用补丁，通过引用检查后才替换 `plugin/skills/`、`plugin/agents/` 和许可证。`--check` 只比较当前检出中的交付文件，不改写它们；初始仓库没有提交时也可运行，提交后的 CI 使用同一命令检查漂移。

升级时更新固定提交及选择，调整补丁，再运行同步、构建与端到端验收。[UPSTREAM.md](UPSTREAM.md) 记录补丁用途。禁用名称来自选择中的排除列表，其余禁用引用规则集中在 `upstream.json` 的 `lint.patterns`；同步和构建都会执行同一检查。

## 检查

日常只跑一个入口：

```sh
./check.sh
```

它每次都同步校验、打包，并在实际 tarball 上检查清单、包契约和引用（`scripts/check-package.mjs`）。设置 `PSTACK_E2E_INDEX_BIN` 后，每次都运行 Index 端到端，避免漏掉运行时或技能正文的变化。未设置时明确输出 `SKIP`，CI 仍完成静态打包检查；发版前运行 `./check.sh --release`，此时未配置 Index 会失败。原来按 dsh 版本和 `--base` 判断是否运行的分支已移除。

## 端到端验收

需要显式提供 Index 的 `bin.js` 绝对路径，不推断相邻仓库或全局安装。如果 Index 使用外置依赖，同时设置 `ALCOVE_RUNTIME_MODULES`；依赖须已在本地准备好，测试不联网安装。

```sh
PSTACK_E2E_INDEX_BIN=/absolute/path/to/index/bin.js \
ALCOVE_RUNTIME_MODULES=/absolute/path/to/runtime/node_modules \
  ./e2e/run.sh out/index-e2e
```

输出目录必须尚不存在。在本次迁移的 macOS 环境可复现为：

```sh
PATH=/Users/a1/node-v24.17.0-darwin-arm64/bin:$PATH \
TMPDIR=/private/tmp \
ALCOVE_RUNTIME_MODULES=/private/tmp/alcove-proxy-deps/node_modules \
PSTACK_E2E_INDEX_BIN=/Volumes/OpenClawSSD/Projects/precinct/precinct-index-p3/bin.js \
  ./check.sh --release
```

测试调用 `build.sh` 生成 tarball，解包后将 `<extracted>/package/skills` 传给真实 Index，在隔离 HOME 和工作区内通过 JSON-RPC stdio 驱动会话。回环地址上的脚本模型检查模型目录（可由模型调用的技能各出现一次、描述完整，只供用户调用的技能不出现）和全部 52 个技能的显式调用正文，再让 Index 读取相对 playbook、原则和两个 agent brief，实际修改文件并读取 `test-strategy` 脚本。随后由测试驱动在同一隔离工作区和环境中直接执行解包脚本的离线 facts 流程；这不依赖 Index `bash` 工具的 macOS 嵌套沙盒。不会使用真实模型或账号。

失败模式及断言映射见 [e2e/FAILURE-MODES.md](e2e/FAILURE-MODES.md)。每次运行保留 tarball、SHA-256、模型请求/响应、RPC、文件修改前后证据和 Markdown/JSON 报告；最新尝试同时写入 [e2e/report/latest.md](e2e/report/latest.md) 和 [latest.json](e2e/report/latest.json)，失败也会更新，避免把旧的通过记录当作当前结果。这是确定性协议与路径验收，不代表真实模型在任意任务上的自主执行质量。

许可原文及修改版权行见 [LICENSE](LICENSE)。
