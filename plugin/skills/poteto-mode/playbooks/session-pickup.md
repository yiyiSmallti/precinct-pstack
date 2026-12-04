### Session pickup

**You own the resume point. Read the prior trail, don't redo it.**

1. Locate the local trail in the active workspace. Use its decision log, resume note, or a local transcript the runtime makes available. Read the last entries first, then scan back for decisions. Parse a long transcript in a subagent per **principle-guard-the-context-window**. Keep the reduced timeline in the main thread.
2. Reconstruct operational state. Identify the local branch and worktree, the completed changes (`git log`, `git diff` against the base), the open todos, the decisions made. The prior trail is authoritative input. Resist the bias to re-derive it.
3. Diff done vs pending. Compare what is complete against what was planned, name the resume point, do not re-run the prior repro or redo completed work. A "let me verify from scratch" pass means you're treating the trail as untrustworthy when it's authoritative.
4. Reuse the existing local worktree. If there is none, use a local worktree at the named resume point. Route the remaining work to the matching playbook, or hand back the recommendation or postmortem if the prior run is done. Follow **poteto-mode**'s confirmation gate before continuing execution.
5. Verify the inherited claims against the original goal on the real artifact (the **principle-prove-it-works** skill). A passing prior self-report is not the proof.

**Reply:** where the prior agent stopped, what you inherited vs redid (ideally nothing redone), the resume point, and the outcome.
