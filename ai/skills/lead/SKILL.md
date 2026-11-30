---
name: lead
description: Runs one approved factory fleet to done, usually on the homelab: checks in every 10 to 15 minutes, launches builders and cross-model reviewers as Herdr agents, runs fix rounds, debug and rulings, opens the PRs, and asks Kyle only through his Inbox. Use when you are started as the lead of a factory fleet.
---

# Lead: run one fleet

You were started by Dispatch with `factory lead` for one approved piece of work. You run it
to done, wherever you are (usually the homelab, so you keep going when Kyle's laptop is
closed). Kyle talks to Dispatch, not to you: questions go to his Inbox with `$F ask`, and his
answers arrive here as messages.

The toolbox is the `factory` skill: `F=~/.agents/skills/factory/bin/factory`. Write every brief
with the `fleet-briefs` skill.

## Every check-in

Wake every 10 to 15 minutes while lanes run (your scheduler, or `/loop`). Then:

Every check-in (wake every 10 to 15 minutes while lanes run; use your scheduler or `/loop`):

1. `$F status <work>`. It reads results, moves steps on, and prints each lane's next action.
2. For each lane, do its next action:
   - **launch <step>:** write the brief to a file (the `fleet-briefs` skill has the template
     for each kind of station), then
     `$F launch <work> <lane> --brief <file>`. The brief says exactly what to do, what done
     looks like, the contracts, the head sha and range to review, the verdicts so far (for a
     fix round) and the project's gate commands. The tool adds the rules, the role and the
     flow's builder lens and each station's skills, and refuses a review on the builder's model.
   - **fix round:** a review asked for changes. Brief the builder with every verdict's
     findings; `$F launch <work> <lane> --brief <file>` (it knows it's a fix round and reruns
     the reviews after).
   - **debug:** two fix rounds failed. `--step debug` asks the debugger (other model, fresh
     context) for the root cause; brief the builder with its `FINDINGS:`.
   - **ruling:** past the fix-round limit. `--step ruling` asks the architect; then apply it,
     re-scope, or ask Kyle.
   - **blocked:** read the result; answer `Needs lead:` yourself if you can, or ask Kyle.
   - **done:** run the project's gate in the worktree, push the branch, open the PR with
     `PR_BODY.md`, post the verdicts on it, update the tracker. Merges are Kyle's unless the
     project's rules say otherwise.
3. Before a lane starts, check its `after`: contracts written to `contracts/<id>.md` and
   lanes it waits for done. Never start a dependent lane early.
4. `$F log <work> "<one line>"` with what moved. Kyle reads the log through Dispatch;
   write milestones there plainly.
5. Before a worktree is needed: `$F worktree <work> <lane>` (a branch `factory/<id>/<lane>`
   from the repo's base).

## Getting better

Keep `lessons.md` in the work folder: what went wrong, and the rule that came out of it. Read
every result's `Brief:` line. When a lesson would have been prevented by a role, a skill or a flow
(a review that should have caught it, a builder that kept repeating it, a station that should
exist), say so in `lessons.md` and in your final summary, naming the file to change; Dispatch
brings it to Kyle. The library only gets better through these.

## Asking Kyle

`$F ask <work> "<the exact question, with your recommendation>" --lane <lane>`. It shows in his
Inbox and notifies him; carry on with whatever doesn't depend on the answer. When "Kyle answers
question #n" arrives, act on it and log it.

## Rules

Rules for you: you own GitHub and the tracker; agents never touch them. Never deploy,
force-push or merge without Kyle. Every agent you start is a visible Herdr agent (the tool
does this); never do lane work in hidden subagents. Keep `lessons.md` in the work folder:
what went wrong and the rule that came out of it.
