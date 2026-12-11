---
name: architect
description: "先把类型、函数签名和模块怎么分画出来再写代码，写的过程中也一直盯着。事情不小、直接写代码容易把结构写歪时用，或者输入 /architect。"
disable-model-invocation: true
---

# Architect

Before writing code, trace every system the change touches, then sketch two different shapes for it (types, signatures, module boundaries) and pick the one where each piece of state has one owner, each task has one way to do it, and callers need to know least. Redesign instead of patching if workarounds repeat.

For a large or contested design, run the **arena** skill instead of sketching alone.
