# 上游与补丁

来源：[Lauren Tan 的 pstack](https://github.com/cursor/plugins/tree/main/pstack)，仓库 `https://github.com/cursor/plugins.git`，子目录 `pstack/`，MIT。

固定提交：`dd030dda751effb4c09931ecf0179c138b1ffa58`。机器可读的唯一版本和选择来源是 [upstream.json](upstream.json)。同步器只读取本地检出，不拉取网络内容。

选择包含 51 个技能、19 个 playbook、`poteto-agent.md` 和 `comment-sicko.md`。8 个排除技能、3 个排除 playbook 以及其余排除路径均显式列在 `upstream.json`。只复制 Git 跟踪的选择文件，不带上游 `automations/`、`docs/` 或插件元数据；`poteto-mode/scripts/` 与 `references/bugbot-triage.md` 不进入包。

补丁路径相对上游 `pstack/` 根目录，按文件名字典序通过 `git apply` 应用：

| 补丁 | 负责内容 |
| --- | --- |
| [001-poteto-mode.patch](patches/001-poteto-mode.patch) | 入口、worker、默认 agent brief 和不阻塞原则：确认计划范围、需停下的外部操作、PR 待评审终点、通用子代理与会话模型。 |
| [002-poteto-help.patch](patches/002-poteto-help.patch) | 帮助页及 prompting、recipes：改用 Alcove 插件与运行时 `/name`，删除未收录入口和缺失文档链接。 |
| [003-runtime-subagents.patch](patches/003-runtime-subagents.patch) | arena、swarm、interrogate、how 和 no-comments：运行时子代理、绝对 brief 路径、同模型不同立场及面板披露。 |
| [004-pr-playbooks.patch](patches/004-pr-playbooks.patch) | opening-a-pr、babysit、autopilot-stack、autonomous-run、session-pickup：PATH 上的 gh/glab、本地 worktree、停止自动合并与外发消息。 |
| [005-kept-content-portability.patch](patches/005-kept-content-portability.patch) | 其余保留内容中的 Cursor 路径、模型、内置命令和裁剪后引用；项目技能写入 `.agents/skills/`。 |
| [006-test-strategy.patch](patches/006-test-strategy.patch) | bug-fix、feature、refactoring 与 tdd 接入本地 test-strategy。 |
| [007-zh-skill-descriptions.patch](patches/007-zh-skill-descriptions.patch) | 所有技能 frontmatter 的 `description` 改成大白话中文，正文不动。本地 test-strategy 直接在 `local/skills/` 里改。 |

`scripts/sync.mjs` 同时检查排除名称、Cursor 专用依赖和字段、模型标识、内置命令及包内 Markdown 相对链接。规则集中在 `upstream.json` 的选择和 `lint.patterns` 中，链接存在性由同步器统一检查。

根目录与包内的 `LICENSE` 都保留上游文本，并在其后追加 `Copyright (c) 2026 Precinct series contributors (modifications)`。

ADR 0009 第 3 期起，包只通过 `alcove.skillDirs` 交付技能，Alcove >=0.1.7 将解包目录传入运行时的 `ALCOVE_PLUGIN_SKILL_DIRS`。不再包含 `apply()`、Cordis patch 或注册器。Index 的实际目录、显式调用及资源读取由 `e2e/run.sh` 对构建后的 tarball 验证。
