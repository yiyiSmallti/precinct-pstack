### Autonomous run

**You own the exit condition. Get the plan confirmed, then drive to the check.**

1. State the exit condition as a checkable predicate before the first iteration (tests green, repro fixed, every PR ready for review, pixel-diff zero). Get the plan confirmed before execution starts.
2. Pick what advances the next iteration. If waiting on CI or another external check, poll its status at an interval sized to when the result is worth rechecking.
3. Each iteration makes the smallest change the evidence justifies, verifies it against the predicate, commits if it advanced, discards changes that didn't help. Belt-and-suspenders that "might help" gets reverted, not left to ride.
   Sequence the work via the **sequence-verifiable-units** principle skill, verifying each unit before the next instead of batching checks at the end.
4. Fix discoveries inside the confirmed scope, such as flaky verifiers, valid review findings, tooling failures, and fixable drift. Report out-of-scope work for the operator to decide. Stop at the Autonomy gates in **poteto-mode**, a product or preference call no experiment can settle, or a real dead end.
5. Checkpoint every iteration via the **show-me-your-work** skill, a row for what changed and whether the predicate moved.
6. Stop when the predicate is met. Hand back any PR ready for review. Never merge. A plateau is not a stop, so keep going and pivot your approach to push past it. Surface a genuine dead end rather than spinning, and never relax the predicate to declare victory.

**Reply:** the exit condition, iterations run, what is ready for review, what was discarded, and the final predicate state.
