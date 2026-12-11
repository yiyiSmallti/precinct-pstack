---
name: principle-laziness-protocol
description: "重构、评估改动大小，或者忍不住想加抽象、加层、到处传参数时用：优先删，选能解决问题的最小改动。"
disable-model-invocation: true
---

# Laziness Protocol

- **Consolidate decisions.** Do not repeat the same choice in several places. Put it behind one source of truth and pass the result as a simple flag.
- **Minimize the diff.** Make the smallest change that solves the problem. Fewer lines beat "elegant" boilerplate.
