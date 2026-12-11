---
name: principle-prove-it-works
description: "做完任务、说完成之前用：拿真东西验证（真跑功能、读真实的值、看 diff），别靠替代指标、自己说说或「能编译过」。"
disable-model-invocation: true
---

# Prove It Works

Verify every output by checking the real thing directly: run the feature, read the actual value, inspect the diff. Proxies (file mtimes, self-reports, cached output, "it compiles") do not count. When a check fails, suspect the observation method before the system.

Script the check when you can. A deterministic script that reruns the comparison beats a one-time look. Keep its output where the human can see it, and commit it only when the trail must be auditable later.
