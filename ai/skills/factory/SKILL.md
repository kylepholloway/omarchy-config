---
name: factory
description: The software factory's toolbox and library (the factory command, flows, projects, rules), used by the dispatch and lead skills. Use when you need the factory command itself (factory ls, status, board, flows) or are editing flows or project files.
---

# The factory toolbox

The factory has two kinds of session: **Dispatch** (Kyle's desk on his laptop: plans, approves,
triages; the `dispatch` skill) and **leads** (one per approved fleet, usually on the homelab;
the `lead` skill). Both use this toolbox. Design: `docs/factory.md` in omarchy-config.

```sh
F=~/.agents/skills/factory/bin/factory   # or ~/.claude/skills/factory/bin/factory
$F --help
```

| Here | What |
|---|---|
| `bin/factory` | The command: new, render, review, approve, lead, worktree, launch, status (`--changes`), commit, update, carry, bridge, preview, ship, ls, board, ask, answer, flows, flow-save, log |
| `RULES.md` | What every agent the factory starts follows, whichever model runs it |
| `flows/` | One per kind of work: `used_for` (routing), `builds_with`, stations (agent, skills, `min_size`) |
| `models.toml` | How Claude and Codex are started, and which Claude each station runs on |
| `projects/` | One per project: folder per machine, Herdr space, repos (base, merge, drain_go, gate, setup, prepush, context), rules file and its written exceptions (rules_exceptions), tracker |
| `templates/plan.toml` | The plan Dispatch fills in |

Roles are the agents in `ai/agents/` and shared skills in `ai/skills/` (Skillshare links them
everywhere). A project's own knowledge stays in its repository; agents read it there.

`add-lane --builds-with claude|codex` records the builder in `plan.toml` and lane state.
Without it, the flow's default applies. The next build launch reads later edits to the lane's
`builds_with` in the plan. An explicit `launch --model` still wins for that run and records who built it.

Briefs may use `{{head}}`; launch fills every occurrence with the full `git rev-parse HEAD`
from the lane worktree. `launch --same-model "<reason>"` selects the builder's model for
that run, including QA, except Security, which keeps its own model. Existing commands with both
`--model` and `--same-model` still work; `--model` wins. Peer review on the builder's model
requires Kyle's recorded reason.

`ship` resets Security from `changes` to `waiting` when its verdict names an older head
and the first-parent path contains only factory base merges (`chore: merge <base> into
<branch>` with two parents and a second parent in the base). Conflict resolutions inside
those merges qualify. An ordinary commit keeps Security blocked. This never grants approval:
the gate and CI still run, and Security must review the new head.

`close` keeps a dropped lane whose reason starts with `moved to `: its worktree, local and
remote branches, and PR stay. Other dropped lanes are cleaned up only with a confirmed
merged PR, matching branch and worktree heads, and no uncommitted changes. Unmerged or
unverifiable work stays, even with `--force`. Scratch cleanup also protects preserved paths.

If any lane moved, `close` keeps all work-labeled containers and prints and logs their IDs
and names for manual cleanup; per-lane Supabase cleanup stays the same.
