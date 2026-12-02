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
| `projects/` | One per project: folder per machine, Herdr space, repos (base, merge, gate, setup, prepush, context), rules file, tracker |
| `templates/plan.toml` | The plan Dispatch fills in |

Roles are the agents in `ai/agents/` and shared skills in `ai/skills/` (Skillshare links them
everywhere). A project's own knowledge stays in its repository; agents read it there.
