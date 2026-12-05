# pstack 不变量清单

范围：`upstream.json`、`patches/`、`scripts/sync.mjs`、`scripts/check-package.mjs`、`build.sh`/`check.sh` 的构建链，
产物（npm 包）的形状，以及唯一的可执行代码 `local/skills/test-strategy/scripts/decide.mjs`。

运行（不进 CI；不需要安装依赖）：

```sh
cd invariants && npm test
```

## 关于“补丁能否干净地打在钉住的上游上”

上游仓库（`upstream.json`：cursor/plugins@dd030dda…，`pstack/`）不在本机，按规定也不能联网获取，所以**无法直接验证**补丁对真正上游提交的可应用性。
本清单改为验证能在本机验证的部分：

- 由 `plugin/` 反推一个上游：去掉本地技能，按逆序 `git apply -R` 全部补丁，LICENSE 去掉修改声明行（`invariants/lib/upstream.mjs`）。
- 在反推的上游上运行**真实的** `scripts/sync.mjs --check --from <上游>`。上游的提交号无法伪造，
  所以在 PATH 前面放了一个 `git` 包装：只把 `rev-parse HEAD` 答成钉住的提交号、把 `ls-tree … <钉住的提交>` 换成 `HEAD`，其余调用原样转给真 git。
- 由此得到的结论是“补丁序列与 plugin/ 自洽、sync 的各条代码路径在这个上游上成立”，不是“补丁能打在真上游上”。
  一旦有 `.upstream` 检出，`./check.sh` 本身就会做后者。

状态取值：**已证明**（有限集穷举）、**仅测试未证伪**、**反例**、**说明**。

| 编号 | 陈述 | 出处（文件:行） | 方法 | 状态 | 证据 | 反例摘要 |
|---|---|---|---|---|---|---|
| PS-0 | upstream.json 自洽：技能、playbook 的 include 与 exclude 不相交；本地技能不与上游重名；每个补丁只改入选的文件 | upstream.json；scripts/sync.mjs:33-42,106-108 | 对全部条目与 6 个补丁的全部目标穷举 | **已证明** | test/sync.invariant.test.mjs | — |
| PS-1 | 补丁序列自洽：从 plugin/ 逆序反打全部补丁再按 sync 的方式（排序、`--whitespace=error`）正向打回，skills/、agents/ 逐字节（含可执行位）还原 | sync.mjs:102-104 | 真实 git apply | 仅测试未证伪 | test/sync.invariant.test.mjs | — |
| PS-2 | 真实 `sync.mjs --check` 在反推的上游上通过（选取、补丁、本地技能、链接 lint、LICENSE 拼接与仓库一致） | sync.mjs 全文 | 真实脚本 + git 包装 | 仅测试未证伪（相对反推的上游） | 同上 | — |
| PS-3 | `--check` 对漂移敏感：上游入选文件改一个字节即报 `Sync drift` | sync.mjs:69-79,119-120 | 变异测试 | 仅测试未证伪 | 同上 | — |
| PS-4 | 被排除的内容不进产物：上游新增全部 exclude 技能与 playbook、`excludePaths` 下的文件、未列入的 agent、根目录文件，`--check` 仍通过 | sync.mjs:33-42 | 变异测试 | 仅测试未证伪 | 同上 | — |
| PS-5 | 入选文件提到被排除的技能名（含空格写法）时 lint 失败 | sync.mjs:44-67 | 变异测试（3 个名字） | 仅测试未证伪 | 同上 | — |
| PS-6 | 上游改动了补丁触及的行时 sync 失败，不静默跳过 | sync.mjs:102-104 | 变异测试 | 仅测试未证伪 | 同上 | — |
| PS-7 | `npm pack --ignore-scripts` 的 tarball 通过真实 `check-package.mjs` | build.sh:10-13；scripts/check-package.mjs | 真实打包 | 仅测试未证伪 | test/package.invariant.test.mjs | — |
| PS-8 | 打包确定：同源两次打包逐字节相同 | build.sh:11 | sha256 比对 | 仅测试未证伪 | 同上 | — |
| PS-9 | tarball 只含 package.json、LICENSE、skills/、agents/；技能清单 = include + local.skills；每个 SKILL.md 的 name 等于目录名、description 非空、disable-model-invocation 为 true | plugin/package.json；check-package.mjs:27-43 | 对产物中全部 52 个技能穷举 | **已证明**（对当前产物穷举） | 同上 | — |
| PS-10 | decide.mjs 的 `jevAllowed`：只在“有 key、没关、不是组织工作区”时把任务文本发给外部服务；组织工作区（有 `ALCOVE_SOUL_FILE`、无 `ALCOVE_PERSONAL_HOME`）一律不发 | local/skills/test-strategy/scripts/decide.mjs:119-126 | 4 个变量 108 种取值组合穷举 | **已证明** | test/decide.invariant.test.mjs | — |
| PS-11 | `mix` 输出非空、以 static/static-prose 开头、无重复、都是 STRATEGY 的键、长度 ≤ 7、纯函数 | decide.mjs:69-90 | 20 万组随机事实 × 3 个 profile | 仅测试未证伪 | 同上 | — |
| PS-12 | `checkFacts` 拒绝越界、非数值、缺项，接受 0 与上界 | decide.mjs:140-147 | 每个事实 × 7 种坏值 | **已证明**（对列出的坏值类穷举） | 同上 | — |
| PS-13 | 打包进 plugin/ 的 decide.mjs 与 local/ 的源逐字节相同 | sync.mjs:105-116 | 比对 | 仅测试未证伪 | 同上 | — |
| PS-14 | quire 与 pstack 的真实 tarball 被 Alcove `pkg.Inspect`/`Check` 接受（Alcove 0.2.0，三个 GOOS） | 见 precinct-charter invariants/cross-repo.md X-PKG-4 | 跨仓库测试 | 仅测试未证伪 | precinct-charter invariants/go/pkg/xrepo_tarball_invariant_test.go | — |
| PS-15 | PS-10 的“组织工作区”判据依赖 Alcove：非本机模式的每次拉起都设 `ALCOVE_SOUL_FILE`，只有个人工作区设 `ALCOVE_PERSONAL_HOME`，启动钩子不能设 `ALCOVE_*` | precinct-alcove internal/app/app.go:852-856,1026-1029；internal/plugins/sidecar/api.go:917-931 | 阅读核对 | 说明 | — | Alcove 不从自己继承的环境里去掉 `ALCOVE_PERSONAL_HOME`（internal/runtime/process.go:168-174 只去掉 `ALCOVE_PLUGIN_SKILL_DIRS`）。若 Alcove 本身在带着该变量的环境里启动（例如从另一个 Alcove 个人运行时的终端里启动开发版），组织工作区的运行时也会带上它，`jevAllowed` 就会放行。只是开发场景，影响低，未写测试 |

## 反例

无。本仓库的不变量在本机可验证的范围内都成立。

## 未覆盖

- 补丁对真正上游提交（cursor/plugins@dd030dda…）的可应用性：上游不在本机、不能联网，见上文。
- `./check.sh` 与 `./build.sh` 需要 `.upstream` 检出，本环境没有，未运行；它们调用的 `sync.mjs --check`、`npm pack`、`check-package.mjs` 已经分别在 PS-2、PS-7 里运行过。
- e2e（`e2e/run.sh`）需要真实 Index，未运行。
- 技能正文（Markdown）的内容质量不在不变量范围内；只检查了链接与技能名引用（由 sync 的 lint 与 check-package 负责）。
