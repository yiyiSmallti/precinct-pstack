# 上游与补丁

来源：[Lauren Tan 的 pstack](https://github.com/cursor/plugins/tree/main/pstack)，仓库 `https://github.com/cursor/plugins.git`，子目录 `pstack/`，MIT。

固定提交：`dd030dda751effb4c09931ecf0179c138b1ffa58`。机器可读的唯一版本和选择来源是 [upstream.json](upstream.json)。同步器只读取本地检出，不拉取网络内容。

选择包含 51 个技能、19 个 playbook、`poteto-agent.md` 和 `comment-sicko.md`。8 个排除技能、3 个排除 playbook 以及其余排除路径均显式列在 `upstream.json`。只复制 Git 跟踪的选择文件，不带上游 `automations/`、`docs/` 或插件元数据；`poteto-mode/scripts/` 与 `references/bugbot-triage.md` 不进入包。

补丁路径相对上游 `pstack/` 根目录，按文件名字典序通过 `git apply` 应用：

| 补丁 | 负责内容 |
| --- | --- |
| [001-poteto-mode.patch](patches/001-poteto-mode.patch) | 入口、worker、默认 agent brief 和不阻塞原则：确认计划范围、需停下的外部操作、PR 待评审终点、通用子代理与会话模型。 |
| [002-poteto-help.patch](patches/002-poteto-help.patch) | 帮助页及 prompting、recipes：改用 Alcove 插件与 dsh `/name`，删除未收录入口和缺失文档链接。 |
| [003-runtime-subagents.patch](patches/003-runtime-subagents.patch) | arena、swarm、interrogate、how 和 no-comments：运行时子代理、绝对 brief 路径、同模型不同立场及面板披露。 |
| [004-pr-playbooks.patch](patches/004-pr-playbooks.patch) | opening-a-pr、babysit、autopilot-stack、autonomous-run、session-pickup：PATH 上的 gh/glab、本地 worktree、停止自动合并与外发消息。 |
| [005-kept-content-portability.patch](patches/005-kept-content-portability.patch) | 其余保留内容中的 Cursor 路径、模型、内置命令和裁剪后引用；项目技能写入 `.agents/skills/`。 |

`scripts/sync.mjs` 同时检查排除名称、Cursor 专用依赖和字段、模型标识、内置命令及包内 Markdown 相对链接。规则集中在 `upstream.json` 的选择和 `lint.patterns` 中，链接存在性由同步器统一检查。

根目录与包内的 `LICENSE` 都保留上游文本，并在其后追加 `Copyright (c) 2026 Precinct series contributors (modifications)`。

本地 dsh 接口核对：`@deepseek-ai/dsh-skill` 的 `SkillRegistration` 支持 `path`、`resourceBase`、`invocation`；`register()` 通过 `ScopedLayers.effect()` 把清理函数绑定调用方 Cordis context。同步的 `apply()` 直接注册即可，不需要重复挂载 disposer。包的 Cordis patch 只插入自身；宿主 profile 需提供 `skills` 注册表，用户调用还需要技能消费工具。真实 headless profile 的完整链路由 `e2e/run.sh` 验证。
