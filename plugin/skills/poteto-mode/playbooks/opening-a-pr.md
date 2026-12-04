### Opening a PR

Use when the confirmed plan calls for a PR.

Work from a git worktree off trunk, and keep unrelated work out of it. Rebase into small, landable commits.

Title: `type(scope): subject`, naming a real symbol when one carries the change. Body: a one-minute briefing under 40 lines with these `##` headings in order, dropping empty ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about), `## Blast Radius`, `## Verification`.

Stack follow-ups by base branch. Open a PR only when the operator authorized it. Use `gh pr create` for GitHub or `glab mr create` for GitLab, using the CLI on `PATH`. Open ready for review without draft flags. Hand back the link and verification. Opening a PR does not start a babysit. Never merge.
