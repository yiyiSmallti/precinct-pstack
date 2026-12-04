# Precinct pstack

把 Lauren Tan 的 [pstack](https://github.com/cursor/plugins/tree/main/pstack) 技能与工作手册带入 Alcove 个人工作区的 dsh 会话。`@precinct/pstack` 0.1.0 是纯内容插件，加一个注册技能的 JavaScript 入口，没有边车、安装脚本或额外 npm 依赖。上游和本仓库修改均采用 MIT 许可。

## 使用与范围

在 Alcove 里任一运行时（dsh、Index、pi、codex）的会话中输入 `/poteto-mode`，或直接输入 `/name` 调用某个技能。全部 52 个技能仅供用户显式调用，不进入模型可自行选择的技能目录。技能引用的 playbook、原则和 agent brief 随包安装，通过绝对资源目录定位。

保留上游 51 个技能、19 个 playbook 和两个 agent brief，另加 Precinct 自己的 `test-strategy`（见下节）；排除 Cursor 专用安装、自动化、历史读取、视频、形式验证以及自动合并流程。具体清单见 [设计文档第 4 节](docs/design.md#4-技能清单) 和可执行的 [upstream.json](upstream.json)。工作只在已确认计划内连续推进，PR 停在待评审；合并、发布、部署、强推、删数据和向他人发送消息前必须停下。子代理技能需要运行时提供子代理，默认使用会话模型；同模型面板使用不同审查立场，并明确说明没有跨厂商复查。

插件在 `alcove.skillDirs` 声明 `skills` 目录。支持插件技能目录的 Alcove 会把它通过 `ALCOVE_PLUGIN_SKILL_DIRS` 交给装了本插件的 profile 启动的每个运行时（Charter `docs/protocols.md`「插件技能目录」）：dsh 经 bridge 读取，Index、pi、codex 由各自适配器读取。在这样的 Alcove 下，bundle 不再自行注册，避免 dsh 里出现两份；更早的 Alcove 只有 dsh 能用，由 bundle 注册。dsh 要求 `>=0.2.1-rc.5 <0.3.0`，Alcove 宿主范围为 `>=0.1.0 <0.2.0`。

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

产物为 `out/precinct-pstack-0.1.0.tgz`。构建先校验同步结果，再运行 `npm pack --ignore-scripts`，检查包内存在 bug-fix playbook 且没有安装生命周期脚本。npm 缓存使用临时目录。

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

它每次都同步校验、打包，并在打好的 tarball 上解析每一处包内引用（`scripts/check-package.mjs`）。以下情况才继续跑端到端：改了 `plugin/lib/`、`plugin/package.json`、`plugin/cordis.patch.yml`、`e2e/driver.mjs` 或 `e2e/run.sh`（与 `--base`，默认 `origin/main` 比较），本机 dsh 版本与 `e2e/report/latest.md` 记录的不同，或传了 `--release`。发版前必须用 `--release` 跑一次。

## 端到端验收

```sh
./e2e/run.sh "out/e2e-$(date +%Y%m%d-%H%M%S)"
```

输出目录必须尚不存在。默认 dsh 路径为 `$(npm root -g)/@deepseek-ai/dsh/lib/bin.js`；若 dsh 安装在另一套 Node 环境，显式传入：

```sh
PSTACK_E2E_DSH=/absolute/path/to/dsh/lib/bin.js \
  ./e2e/run.sh "out/e2e-$(date +%Y%m%d-%H%M%S)"
```

验收使用真实 dsh CLI 和它随附的 headless profile 模板，在隔离的 `HOME`、`DSH_HOME` 内安装本次 tarball。本地脚本模型监听 `127.0.0.1`，通过 dsh 自带的 `llm-pi-ai` 接入 OpenAI Chat Completions，驱动技能加载、文件读取和最终答复；临时 profile 关闭会话标题生成，避免辅助请求打乱工具调用序号。这些设置不进入插件包，不使用真实模型或账号，不访问个人 `~/.dsh`。失败模式与断言映射见 [e2e/FAILURE-MODES.md](e2e/FAILURE-MODES.md)。每次运行保留报告和请求证据，成功报告同时写入 [e2e/report/latest.md](e2e/report/latest.md)。这是确定性协议与路径验收；不代表真实模型在任意任务上的自主执行质量。

许可原文及修改版权行见 [LICENSE](LICENSE)。
