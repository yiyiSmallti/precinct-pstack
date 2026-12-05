# 修过的 bug 与属性测试

用户要求把每一个修过的 bug 变成属性测试（property-based test）。这一页是 precinct-pstack 的盘点结果：**没有可以写成属性测试的历史修复**，下面逐条说明原因。

## 盘点范围

- `main` 上的全部提交、合并的 PR #1–#3，以及远端分支 `audit/pstack-design-pruning`、`feat/alcove-skill-dirs`、`feat/standalone-p3`（后两条已完全合进 `main`；第一条的 ad6d75b 以 66200be 合进，内容是文档）。
- 仓库没有 issue。
- 仓库的代码只有打包与同步脚本（`build.sh`、`check.sh`、`scripts/sync.mjs`、`scripts/check-package.mjs`）、端到端驱动（`e2e/`）和一个技能自带的脚本（`plugin/skills/test-strategy/scripts/decide.mjs`）；其余是上游技能的 Markdown 和对它们的补丁（`patches/`）。

## 清单

| 编号 | 来源 | 内容 | 在 `main` 上 | 属性测试 | 原因 |
| --- | --- | --- | --- | --- | --- |
| — | 84d3207（PR #1，2513006） | Alcove 已经挂载本包技能目录（`ALCOVE_PLUGIN_SKILL_DIRS`）时，`plugin/lib/index.js` 仍逐个注册技能，dsh 里每个技能出现两份 | 否 | 无 | 修在 `plugin/lib/index.js`，d7c4fb8（PR #3）把这个文件连同 dsh 包装整个删掉了；`main` 上没有这段代码，也没有对应的行为可测 |
| — | d7c4fb8（PR #3） | 去掉 dsh 包装、e2e 改在 Index 上跑；`check-package.mjs` 增加包契约检查；技能说明里的运行时名字 | 是 | 无 | 功能与检查的新增，不是修正错的行为；技能说明是文档 |
| — | 66200be / ad6d75b（PR #2） | 缩短设计文档 | 是 | 无 | 纯文档 |
| — | 43394dc | 0.1.0 初始导入（上游技能、补丁 001–006、脚本） | 是 | 无 | 初始提交，不是修复 |

## 结论

- 修复数：1（在 `main` 上 0，代码已被删除 1），可测试 0，属性测试 0，回退验证 0。
- 没有改动任何代码，也没有加测试依赖。

## 检查

- `./check.sh` 在这里跑不起来：`scripts/sync.mjs --check` 需要 `.upstream/` 下固定提交的上游检出，这个克隆里没有。
- 单独打包再跑 `node scripts/check-package.mjs <tarball>` 通过：145 处引用、52 个技能。
