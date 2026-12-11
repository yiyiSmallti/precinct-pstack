---
name: how
description: "问「X 是怎么工作的」、改东西前先过一遍代码，或者问「这段该放哪、归哪个包管、放这层对不对」时用。讲清楚模块结构、运行时怎么流转、这块该怎么理解。想知道「为什么这么做」用 why。"
disable-model-invocation: true
---

# How

Explore the codebase to answer "how does X work?" questions.

If the scope is ambiguous, state your interpretation and explore. The user can redirect.

## 1. Explain

Spawn one runtime subagent that explores and explains in one pass. Use the worker kickoff and model default from the **poteto-mode** skill. Tell it to leave files untouched. Give it the user's question and this brief:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and write an explanation that a senior engineer unfamiliar with this area could read and walk away with a solid mental model. They should understand the architecture well enough to start working in it confidently. You have read-only access to the codebase.

## 2. Present

Present the subagent's output. Light edits for clarity or context from the conversation are fine. Do not substantially rewrite it.
