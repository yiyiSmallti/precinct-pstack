### Autopilot-stack

**You own the verdicts. Hand the PRs to the operator ready for review.**

1. Get the operator's plan confirmed. Name the queue, what each PR changes, its verification, and any dependencies. This playbook requires runtime subagents.
2. Give each PR one owner subagent and its own local git worktree. Follow the worker kickoff in **poteto-mode**. Start independent PRs from trunk and start a dependent PR from its parent's branch. Run independent owners in parallel.
3. Each owner builds and proves the change on the real artifact, then opens the authorized PR per `playbooks/opening-a-pr.md`. Use `playbooks/babysit.md` for review findings and CI. Give an independent verifier the exact head and verification steps per **swarm**. Report the evidence for that head.
4. If a parent branch changes before an upper PR is published, restack locally and verify the new head. If a published branch needs a force-push, stop and name the branch and what has to change. Never merge.
5. Hand each PR back once verified and green at its current head. Stop pushes after handoff until the operator gives the go.

**Reply:** list each PR with its link, head, verdict, and any blocker or operator decision.
