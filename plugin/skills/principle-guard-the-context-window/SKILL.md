---
name: principle-guard-the-context-window
description: "上下文快塞满时用（输出很大、文件很长、反复读、要分很多路规划）：大块的活交给子代理，主线程只留总结，不留原始内容。"
disable-model-invocation: true
---

# Guard the Context Window

**Why:** Context overflow degrades reasoning quality, creates compression artifacts, and halts progress.

**Pattern:**
- **Size phases and cap scope.** Limit files per phase, set turn budgets, account for mechanism costs.
