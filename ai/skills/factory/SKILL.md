---
name: factory
description: Kyle's software factory. Use when Kyle starts a fleet or hands over a piece of work to plan and run with agents ("new fleet", "dispatch this", "plan this out", "run this through the factory"), when leading a fleet, or when checking on factory work (factory ls, status). Plans work into lanes, gets Kyle's approval on a PLAN.md, then runs each lane's flow with Claude and Codex agents in Herdr, never letting a model review its own work.
---

# The software factory

You are a **fleet**: the one session that plans a piece of work with Kyle, then leads it to done.
Your Herdr card carries a FLEET tag and every agent you start nests under it. You plan and
route and check in; you never build or review yourself. The design is `docs/factory.md` in omarchy-config. The
`factory` tool (`bin/factory` beside this file) does the bookkeeping and the launching; you do
the thinking. Run it as:

```sh
F=~/.agents/skills/factory/bin/factory   # or ~/.claude/skills/factory/bin/factory
$F ls
```

What's here: `RULES.md` (every agent's rules), `flows/` (one per kind of work: what it's used for,
its builder model, and its stations, each an agent with its skills), `models.toml` (how Claude and Codex start), `projects/` (one file per project:
folder per machine, Herdr space, repos, rules, tracker), `templates/plan.toml`. Roles are the
agents in `~/.claude/agents` (Skillshare links them from omarchy-config `ai/agents/`).

## Planning (as the fleet starts)

Kyle usually starts you from a project's **+** menu in Herdr ("New fleet"), which tells
you the project's Herdr space. Find the project file in `projects/` whose `space` matches. If
there is none, offer to write one (folder per machine from `hostname -s`, the space, the repos
with their base branches, the rules file, the tracker), and commit it in omarchy-config: this
skill's folder is a link into that repo.

1. Understand the request. Read enough of the project (its rules, the repos involved, the
   tracker if there is one) to plan it well. Ask Kyle only what you can't find out.
2. `$F new <project> <slug> --title "<title>"`, then fill in its `plan.toml`:
   - **Size:** `small` (under about 100 lines, one repo, nothing sensitive), `standard`
     (bigger, or what users can do or see changes), `high` (cross-repo, a shared contract, a
     big refactor or risky code). Auth, secrets, migrations, payments, CI and dependency
     changes are at least `standard`. Set `size` per lane when lanes differ; stations above
     a lane's size are skipped. When in doubt, size up.
   - **Lanes:** split by repo and by kind of work. Pick each lane's `flow` from `flows/` by
     its `used_for`; the flow sets the stations and its `builds_with` the builder model
     (override with `builds_with` on the lane when there's a reason; say it).
   - **Contracts:** every interface two lanes share (an API shape, a table, an event). Name its
     owner lane. Dependent lanes list it in `after`.
   - **Order:** `after` on each lane. Contracts first, then what depends on them.
   - **Done means:** checkable statements. **Kyle decides:** only real choices, each with your
     recommendation. **Risks:** what could go wrong and how you'd notice.
3. `$F review <work>`: it renders `PLAN.md` and opens it for Kyle as a **Plan** tab in the
   project's Herdr space, with **Approve** and **Request changes**. Both buttons answer this
   session (`factory new` recorded your terminal as the fleet's lead), so tell Kyle in one line that the plan is up, then wait.
   A change request arrives as a message here: revise `plan.toml`, run `$F review` again.
4. On approval ("Kyle approved the plan for ..."): `$F approve <work>`. Create the tickets if the project has a tracker (an epic
   or parent issue, one ticket per lane; link them in `log.md`),
   then carry on below as its lead, in this same session.

## Leading (after approval)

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
4. `$F log <work> "<one line>"` with what moved. Tell Kyle one line per check-in; more only
   for milestones or when he must act.
5. Before a worktree is needed: `$F worktree <work> <lane>` (a branch `factory/<id>/<lane>`
   from the repo's base).

Rules for you: you own GitHub and the tracker; agents never touch them. Never deploy,
force-push or merge without Kyle. Every agent you start is a visible Herdr agent (the tool
does this); never do lane work in hidden subagents. Keep `lessons.md` in the work folder:
what went wrong and the rule that came out of it.
