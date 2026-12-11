---
name: principle-sequence-verifiable-units
description: "多步骤的活（批量清理、迁移、一串类似的改动），以及怎么叠 commit 和 PR 时用：把活拆成小块，每块做完都能验证，验完再做下一块，交付顺序要让审查的人一路看下来就信了。"
disable-model-invocation: true
---

# Sequence work into verifiable units

Order work as small units that each end in a state you can check, and do not advance until the current one is green.

In a sweep, migration, or run of similar edits, each unit is a bracket: known-good state, one change, run the check, proceed. Run the per-unit check even when a tool does the edits.

Deliver in the order that proves the work: the failing test first, then the fix. The subtraction before the reshape. The baseline before the treatment. Each commit lands on its own.
