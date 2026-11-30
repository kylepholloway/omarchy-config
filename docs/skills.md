# Skills and agents: one library above every project

Set up November 30, 2026, as the first layer of the Herdr software factory. Skills and agents
live in this repo, under `ai/`, not in any project. [Skillshare](https://skillshare.runkids.cc)
links them into every AI tool on the machine, so the same ones work in every project, whatever
the tool or model.

| Repo path | What |
|---|---|
| `ai/skills/<name>/SKILL.md` | A skill: the open format Claude Code, Codex, OpenCode, Gemini and Copilot all read |
| `ai/agents/<name>.md` | An agent: role, instructions, tools. Claude Code and OpenCode read these; Codex doesn't yet |
| `ai/skills/.metadata.json` | Skillshare's record of where installed skills came from, for updates |

Skillshare links (merge mode) each skill into `~/.claude/skills`, `~/.agents/skills` (the
shared folder Codex and others read), `~/.config/opencode/skills`, `~/.gemini/skills`,
`~/.gemini/config/skills` (Antigravity) and `~/.copilot/skills`. Edit a skill in the repo and
every tool sees it. Folders already in those places that aren't from here are left alone
(the Claude app's own `synced` skills, Catenary's two in OpenCode).

**What belongs here:** only what's actually shared across projects. A project's own knowledge
(its `CLAUDE.md` or `AGENTS.md`, docs, decisions, any skills it keeps in its own `.claude/skills`)
stays in its repository, and agents read it when they work there. Kyle's engineering approach is
universal, so it lives here; facts about a project (repos, gates, tracker) live in its factory
project file. (Kyle, November 30, 2026.)

| Skill | What it is |
|---|---|
| `engineering-standards` | Structure, file size, one owner per concern, design system first, data shapes, API conventions, comment control, the code-health ("AI slop") checklist |
| `testing-discipline` | Tests that can fail: one per state-machine cell, discriminating fixtures, real sequences, real browsers for reachability, real-flow checks, honest measurements |
| `security-practice` | Secrets, authorization on every path, tenant isolation with a test, escaping, tokens, audit rows, least privilege, logging, dependencies |
| `house-style` | Kyle's writing rules: American English, plain words, dates |
| `dispatch` | Kyle's desk on the laptop: plan fleets, approve, start leads, triage |
| `lead` | Run one approved fleet to done, usually on the homelab |
| `fleet-briefs` | How a lead writes each kind of brief |
| `factory` | The factory's toolbox: the command, flows, projects, rules |
| `context7-mcp`, `find-skills`, `skillshare` | Library docs lookup, finding skills, Skillshare itself |

The engineering skills are drawn from Archway's `CODE_QUALITY.md` and `TESTING.md`, with the
Archway-specific parts left there. Agents: the factory's nine roles.
Agents need their own sync: `skillshare sync agents` (`herdr-sync.sh pull` runs both).

## Every day

- **Add a skill:** make `ai/skills/<name>/SKILL.md`, then `skillshare sync`. Or install one from
  GitHub with the Herdr panel's Install (it audits the skill first) or
  `skillshare install <repo>`; it lands in `ai/skills`.
- **Commit** like any other change in this repo. Don't use the panel's Source → "Commit and
  push" or "Sync both ways": the source sits inside this repo, so those would commit the
  whole repo.
- **The Herdr panel:** **Skills** at the right of the top bar, beside Files and Changes. It shows what needs a
  sync or an update and can update, disable, uninstall and hand a skill to the focused agent
  for an audit.

## Another machine

```sh
git -C ~/Work/Personal/omarchy-config pull
~/Work/Personal/omarchy-config/scripts/herdr-sync.sh pull
```

`herdr-sync.sh pull` installs nothing itself: install Skillshare first (`brew install
skillshare` on the Mac; on Linux `curl -fsSL
https://raw.githubusercontent.com/runkids/skillshare/main/install.sh | sh`). Then it points
Skillshare at this machine's copy of `ai/skills` (its `~/.config/skillshare/config.yaml` is per
machine, since the repo's path differs), runs `skillshare sync`, and installs the Herdr panel's
files if they're missing. MCP servers and hooks stay per machine, outside git, by Skillshare's
design.

## The Herdr panel

`mods/skillshare` is installed and updated by Skillshare (`skillshare plugin update skillshare
-g`, or the panel's own Update panel button), not copied by `herdr-sync.sh`. Skillshare can't
place it in the Brands layout by itself (our sidebar and tab bar are custom), so
`layouts/brands.json` carries its `skillshare-panel` column beside the work area, outside the
Files/Changes `panel` stack, per its recipe. Its own "skillshare" toggle isn't used:
`my-tabs` draws a **Skills** button in the Files/Changes style (`skills.svg`, Lucide's
book-open) that runs `layout.toggle` on `skillshare-panel`, so Skillshare's updates can't undo it.

The panel's own header is renamed too ("Skills", same book icon) by
`scripts/skillshare-brand.py`, which patches the installed `main.js`. A Skillshare update puts
the original back; `herdr-sync.sh pull` reapplies it, or run the script by itself. If
Skillshare changes that header, the script says so and leaves it alone.
