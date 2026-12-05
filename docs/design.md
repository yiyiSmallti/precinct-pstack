# Pstack 的设计取舍

## 分发与调用

Pstack 作为独立的纯内容插件分发。随包保留技能目录、playbook 和配套文件，便于更新上游时维持相对引用。已收录与排除的条目以 [同步配置](../upstream.json) 为准，改写动机见 [补丁记录](../UPSTREAM.md)。

技能的名称和描述进入模型目录，用户也可通过 `/name` 加载正文。Index 中，同名项目技能优先于个人技能，再优先于插件技能。Pstack 内部的相对引用始终解析至随包文件。第一版保留上游名称，减少把冲突处理扩散到所有引用的成本。

继续执行的权限来自使用者已确认的计划。自动化可以推进到 PR 待评审，合并、发布、部署、强推、删数据和外发需单独确认。子代理面板只有一个可用模型时，使用不同审查立场，并披露模型来源。

## 运行时目录契约

跨运行时安装需要宿主按启用的插件和 profile 分发只读技能目录。把文件复制到个人技能目录会混淆卸载归属，也无法覆盖组织工作区和完整的附件目录。让纯内容插件自带边车会增加跨平台发布成本。

ADR 0009 第 3 期移除了 dsh bundle、Cordis patch 和 JavaScript 注册入口。包要求 `alcove.host: ">=0.1.7"`（0.1.6 之后第一个带 ADR 0009 第 2、3 期的 Alcove，与 Dovetail 的 cloister 插件下限相同），通过 `alcove.skillDirs: ["skills"]` 交付内容；宿主传入 `ALCOVE_PLUGIN_SKILL_DIRS`，运行时负责发现、目录展示和显式调用。上游的 `disable-model-invocation: true` 保留：这些技能不进模型目录，只由用户以 `/name` 调用。

`agents/` 虽然不是技能目录，也必须保留在 npm `files` 中。`poteto-mode` 和 `no-comments` 分别通过 `../../agents/poteto-agent.md`、`../../agents/comment-sicko.md` 引用它们。playbook、原则、worker、references 和 test-strategy 脚本继续随技能目录发布。

Index 验收从构建 tarball 开始，覆盖完整目录、每个技能的正文、相对资源读取、真实文件编辑和脚本执行。pi、codex 的运行时适配器验收不在本仓库测试范围内。无需再检查 profile bundle 选择、Cordis 注册或重复注册 guard；映射见 [失败模式](../e2e/FAILURE-MODES.md)。发布前按 [正常检查入口](../README.md#检查) 完成带 Index 的 `--release` 检查。
