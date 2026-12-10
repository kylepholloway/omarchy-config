# The software factory: design

Design drafted November 30, 2026; the first pieces are built (see **Built so far** at the end).

Kyle hands a piece of work to one agent, the **dispatcher**. It works out which flows
the work needs, in which repos, in what order, and writes that up as a plan he reviews and
approves. Then a **lead** runs the work: it breaks it into tickets on the project's board and
drives each part (a **lane**) through the flow that kind of work needs, with builders and
reviewers as visible Herdr agents. No model reviews its own model's work.

It grows out of the Archway fleet (`~/.archway-fleet`, `archway-brain/fleet/`): an orchestrator
session that wakes every 15 minutes, writes briefs to files, starts Codex builders and Claude
reviewers in Herdr, reads their verdict files and keeps a state log, with model-neutral roles
and shared rules.

From Paperclip it keeps one idea: the main agent routes work to the right kind of
work, and that decides the flow. Not the org chart, the heartbeats or the cost.

## How to start a piece of work

1. In the sidebar, click a project's **+** and choose **New piece of work**. A Claude
   dispatcher starts in that project and asks what you want built. (Or tell any Claude
   session "dispatch this: ..." in the project; the factory skill picks it up.)
2. Answer its questions. It writes the plan and opens it as a **Plan** tab.
3. Read it, then click **Approve**, or type what to change and click **Request changes**.
4. After approval it becomes the lead (or starts one), makes worktrees and starts the
   builders and reviewers as Herdr agents. Watch them in the sidebar cards and the
   **Factory** panel; it checks in every 30 minutes and speaks only when something changed.
5. Leads' questions, blocked lanes and stuck lanes go to Dispatch's session, not to you.
   Your **Inbox** gets plans to approve and what Dispatch escalates to you, with its
   recommendation (`factory escalate`). Each one raises a notification and counts on the
   **Factory** button in the top bar.
6. When a lane is done, the lead opens its pull request and merges it into staging; production merges stay yours.

## The shape

```
Kyle ──► Dispatcher ──► PLAN.md (review, approve) ──► Lead ──► Lanes ──► PRs
                                                       │
                                     tickets on the project's board (GitHub, Jira)
```

| Piece | What it is | How many |
|---|---|---|
| **Dispatcher** | A session that only plans and routes. It never builds. | One, always on |
| **Lead** | Today's Extraction orchestrator, for one piece of work. Owns the lanes, the contracts between them and the final check. Wakes every 30 minutes. | One per piece of work; several at once |
| **Lane** | One part of the work in one repo, run through one flow | One or more per piece of work |
| **Flow** | One kind of work (ui, data, workflow, code, docs...): what it's used for, its builder model, and its stations | As many as you make |
| **Builder / reviewer** | A visible Herdr agent (Claude Code or Codex) started for one step | Per step |

A small lane is run by its lead directly. A large one gets its own orchestrator session, so
no session has to hold three repos of detail; the lead then only watches its state.

## The library (Skillshare, `ai/`)

Everything an agent is, or follows, lives in this repo and is linked into every tool and
every machine by Skillshare (see [skills.md](skills.md)):

```
ai/
├── agents/            roles: ui-engineer, data-engineer, temporal-engineer, reviewer,
│                      design-reviewer, qa, architect, security, ...
├── skills/
│   ├── dispatch/      how to plan and route; writes PLAN.md
│   └── lead/          how to run a piece of work: check-ins, launcher, gates, trackers
│       └── scripts/   launch (any role, any machine), gate checks, tracker adapters
├── flows/             one per kind of work: used for, builder model, stations (below)
```

Codex doesn't read agent files, so the launcher puts a role's instructions at the top of a
Codex worker's brief. The role is written once and works for both.

Each project keeps its own specifics in a **project file**, so the shared parts stay generic:

```toml
# ai/skills/factory/projects/archway.toml (trimmed)
name = "Archway"
tracker = { kind = "github", repo = "archway-technologies/archway-brain" }
rules = "archway-brain/fleet/RULES.md"
run = { machine = "vm-ai" }
ci_check = "CI gate"

[repos.platform]
path = "archway-platform"
base = "staging"      # PRs target staging
merge = "lead"        # the fleet merges once every stage approved and CI is green
gate = "ci"

[repos.cockpit]
path = "archway-cockpit"
base = "main"         # merging deploys production
merge = "kyle"        # so the approved, green PR waits for Kyle
```

**Shipping.** When every station has approved a lane, the lead runs `factory ship` each check-in:
it checks the merge rule, pushes, opens the PR into the repo's base with the builder's
description, posts every verdict on it, and reads CI's required check. Green and
`merge = "lead"`: it squash-merges (`--match-head-commit`), cleans up the worktree and logs it.
Green and `merge = "kyle"`: the PR goes to Dispatch as "ready to merge (production)", and Dispatch escalates it to Kyle's Inbox. Red:
a fix round. Promotions (staging into main) and release PRs are always Kyle's.

## Flows: one per kind of work, and how work is routed

A flow is one kind of work, complete. The dispatcher sends each part of a task to the flow
whose `used_for` fits; the flow's `builds_with` model builds and every review runs on the
other; each station is an agent from `ai/agents` with the skills from `ai/skills` it should
use. Edit them on their canvas in the Factory panel (Flows), or by hand:

```toml
# ai/skills/factory/flows/ui.toml
name = "ui"
used_for = "client-side UI: pages, components, styling, state, accessibility"
builds_with = "codex"
max_fix_rounds = 3

[[steps]]
id = "build"
role = "builder"
lens = "UI: build only from the spec or mockup the brief links, with design-system tokens..."
skills = ["context7-mcp"]

[[steps]]
id = "design"
role = "design-reviewer"   # screens against the spec or mockup
review = true

[[steps]]
id = "qa"
role = "qa"
review = true
```

Skillshare is the library (install and update agents and skills, the **Skills** panel); flows
are where they're used; runs are flows at work.

**The cross-model rule** is not written into each flow: the peer review (the Reviewer) is done
by the other model from the one that built the lane (Codex built, so Claude reviews, and the
other way round); the launcher refuses a peer reviewer of the same model. QA always runs on
Codex and Security on Claude, whoever built, for balance (Kyle, December 3, 2026); the other
reviews default to the other model.
Ideas from Muster: a step finishes only when its file says so (`Status: FINAL`,
`Verdict: APPROVED`), and a PR loop step (fix failed checks and review comments, one round at
a time, until it merges) can end any flow.

## The plan Kyle approves

The dispatcher writes `PLAN.md` in the work folder, opens it beside its pane in Herdr, and
waits. It is written to be read in a minute: what, who, in what order, what Kyle decides.

````markdown
# Usage-based billing

| | |
|---|---|
| **Status** | Waiting for Kyle |
| **Project** | Archway |
| **Asked** | "Add usage-based billing: meter events, a pricing workflow and a usage page" |
| **Size** | Large · 3 lanes · ~2 days |

## What gets built
One paragraph in plain words.

## Lanes
| Lane | Repo | Flow | Builds | Reviews | Steps |
|---|---|---|---|---|---|
| Meter events | platform | data | Codex | Claude | build → data → review → security |
| Pricing workflow | workflows | workflow | Claude | Codex | build → workflow → review |
| Usage page | client | ui | Codex | Claude | build → design → qa → review |

## Order
1. Contract: usage_events schema · Contract: GET /usage API
2. Meter events (after usage_events) · Pricing workflow (after both) · Usage page (after GET /usage)
3. Integration check

## Contracts (fixed before building starts)
- `usage_events` table: columns and types, owned by Meter events.
- `GET /usage` response shape, owned by Pricing workflow; the Usage page builds against it.

## Done means
- Each lane's PR open, checks green, reviews approved by the other model.
- Integration check: a metered event shows on the usage page in staging.

## Kyle decides
1. Bill on raw events or hourly rollups? (Recommended: hourly rollups.)

## Approve
Reply "approve" (or with changes) in the dispatcher's pane.
````

`factory review` opens it as a **Plan** tab in the project's Herdr space: the plan rendered,
with **Approve** and **Request changes** at the bottom. Both send a message to the dispatcher's
own session, which then approves (creating the lanes and tickets) or revises and reopens it.
The file stays the record either way. The order is written as plain numbered stages rather
than a diagram, since Herdr renders markdown but not mermaid.

## The work folder: state

One folder per piece of work, on the machine that runs its lead, at
`~/.factory/work/<project>/<id>/`. Not in git (it changes too fast); the board and GitHub or
Jira stay the record of what shipped.

```
~/.factory/work/archway/2026-11-30-usage-billing/
├── plan.toml        the dispatcher's plan, machine-readable: lanes, flows, models, order
├── PLAN.md          rendered from plan.toml for Kyle to review and approve
├── spec.md          what exactly is built, requirement by requirement
├── contracts/       one file per shared interface, fixed before its dependents start
├── state.json       the work's state: status, lanes, wake-ups
├── log.md           newest-first updates, one line per check-in
├── lessons.md       what went wrong and the rule that came out of it
└── lanes/
    └── meter-events/
        ├── state.json      its steps from the flow, each with status, model, round, agent
        ├── briefs/         every brief the lead wrote, one per step and round
        ├── prompts/        what each agent was actually given (rules + role + brief)
        └── results/        every handoff and verdict, one per step and round
```

**A lane is its flow's steps, in order.** Each step is `waiting`, `running`, `approved`,
`changes`, `blocked` or `skipped`. A review step that returns changes sends the lane back to
its builder for a fix round, then reruns the reviews from the first one that asked for
changes. After three fix rounds on one lane, the lead stops patching and asks the architect for
a structural ruling, and if that doesn't settle it, the lane is marked blocked and Kyle is
asked. The same lessons the Archway fleet learned the hard way.

**Results use the Archway fleet's formats.** A builder's handoff starts with
`HANDOFF: DONE at <sha>` (or `HANDOFF: BLOCKED`), a reviewer's verdict with
`VERDICT: APPROVE at <sha>`, `VERDICT: CHANGES REQUESTED at <sha>` or `VERDICT: ESCALATE at <sha>`,
so the state can be read without guessing.

## Trackers

| Project | Board | Adapter |
|---|---|---|
| Archway | GitHub Issues and Projects | `gh` |
| Rockefeller | Jira | Atlassian MCP |
| Nessi, SoCo, Personal, Holloway Network | none needed | the work folder alone |

After approval, the lead turns the plan into tickets: an epic or parent issue for the piece of
work, a ticket per lane (or per step, for large lanes), linked in `state.json`. It moves them
across the board as lanes change state, and comments on Blocked ones.

## Machines

The lead and its agents can run on this Mac, Omarchy, or, once it's added as a Herdr machine,
the always-on home server (replacing Paperclip in the vm-ai). The launcher takes a machine;
the project file can say where builders go by default. Skillshare puts the same library on
every machine, so a role means the same thing everywhere.

## What you see in Herdr

- **Sidebar cards** (done): every agent, grouped by status, under its project.
- **Plan review** (later): the plan rendered with Approve and Change.
- **Work board** (later): each piece of work, its lanes as columns of steps, each step's state
  and model, contracts and what's waiting on what; click through to briefs, verdicts and the
  agent's pane. Read from the work folders, so it can't disagree with the lead.
- **Needs you**: a lane that is blocked or a step waiting on a question rises to the top.

## Build order

1. **Library:** the generic roles in `ai/agents/`, from Archway's five (builder, QA, reviewer,
   architect, security), plus the first flows.
2. **Lead skill:** check-ins, the launcher (Herdr Desktop, any machine, the cross-model check),
   gates, the work folder. Proven on one single-lane piece of work.
3. **Flows:** ui, data, workflow, code and docs, each with what it's used for (routing).
4. **Trackers:** GitHub (Archway), then Jira (Rockefeller).
5. **Dispatcher:** the plan, approval, ticket creation, starting leads. Then multi-lane work
   with contracts.
6. **Herdr views:** the work board, then plan review.
7. **Home server:** add the machine, Skillshare there, builders sent there by default.

Archway's current work keeps running on `~/.archway-fleet` until the lead can take over a new
piece of work. Nothing it uses is moved or changed until then.

## Open questions

- **Herdr agents from the old app.** Archway's builders start with the `herdr` terminal app
  (workspace `wC`), which Herdr Desktop can't see. The new launcher uses Desktop; does any
  machine still need the old app?
- **Lane sessions.** At what size does a lane get its own orchestrator session? A first
  guess: more than one repo, or more than a day.
- **Dispatcher's life.** A long-lived session, or started fresh per request (the Paperclip
  notes leaned toward a fresh dispatcher on a timer)? A fresh one per request is cheaper and
  can't drift; the work folders carry the memory.
- **Plan viewer.** Herdr's Files panel, an editor split, or a small Herdr mod from day one?

## Built so far (November 30, 2026)

| Piece | Where | State |
|---|---|---|
| Roles: builder, reviewer, qa, architect, security, design, data and workflow reviewers | `ai/agents/` | Written; Skillshare links them into Claude Code, OpenCode and Copilot |
| Shared rules every agent follows | `ai/skills/factory/RULES.md` | Written |
| Flows (code, ui, data, workflow, docs) | `ai/skills/factory/flows/` | Written |
| Projects: Archway (GitHub), Rockefeller (Jira; project key to set), Holloway Network, Nessi, SoCo, Personal (this repo) | `ai/skills/factory/projects/` | Folders for this Mac; Omarchy and homelab (`ai`) lines get added when those machines have the repos |
| The `factory` tool: new, render, approve, ls, status, worktree, launch, log | `ai/skills/factory/bin/factory` | Smoke-tested end to end (below) |
| The skill a dispatcher or lead follows | `ai/skills/factory/SKILL.md` | Written |
| Two top-bar panels, **Inbox** (what waits on Kyle, with the count and notifications) and **Factory** (the orchestrations; earlier a tabbed panel). Agents and fleets live in the sidebar. **Inbox:** plans to approve, items Dispatch escalated (with its recommendation), any agent that needs you. **Runs:** every piece of work, its lanes and steps; **Open plan** opens it rendered, a finished step opens its result rendered, a running one goes to its agent | `config/herdr-app/mods/factory`, the **Factory** button in the top bar | Built (`factory board` feeds it) |
| Plan view: PLAN.md rendered with Approve and Request changes, which answer the dispatcher's session | `factory review <work>` opens it as a tab | Built |
| Inbox counter on the Factory button; a notification per new item for Kyle (desktop notifications on macOS too), and every item for Dispatch sent to its session; **New piece of work** in each project's + menu | `my-tabs`, `my-toast`, `my-spaces` | Built |
| **Flows** (the orchestrations): the panel's Flows tab lists them; click one for its **canvas**, where each station is an agent from `ai/agents` with its skills from `ai/skills` (Skillshare). Its header holds **Used for** (what the dispatcher routes by) and the build station holds the builder model and lens. Click a station to change its agent, toggle its skills, move or remove it; **+ Add station** picks a new agent; Save writes `flows/<name>.toml`. (Specialists and `roster.toml` were folded into flows on November 30, 2026: a flow is one kind of work, complete.) | `mods/factory`, `factory flows`, `flow-save` | Built |
| **Runs**: click a run for its live canvas: the flows the dispatcher chose, one lane each, contracts first, curved connectors, the live station lit with its agent's logo; its plan from the header. Drawing approach from Agenttrail (sodiumsun/agenttrail, MIT) | `mods/factory/map.js` | Built |
| Skills per station reach the agent: the launcher lists them in its prompt | `factory launch` | Built |
| **Sizes:** each station has a `min_size` (small, standard, high) and each lane a size from the plan, so one flow scales from a quick fix (build, review) to risky work (QA, architect, security too). The Archway fleet's review tiers, generalized | `flows/*.toml`, `RULES.md` ("size follows risk") | Built |
| Seven flows: code, ui, data, workflow, docs, **bugfix** (reproduce with a failing test, fix the cause), **spike** (research to FINDINGS.md, reviewed by the architect) | `flows/` | Built |
| Nine roles, adding the **debugger** (after two failed fix rounds, the other model finds the root cause before anyone patches a third time; `FINDINGS:`) | `ai/agents/` | Built |
| House skills: **house-style** (American English, plain words, dates) on every builder and docs station; **fleet-briefs** (how a lead writes each kind of brief) | `ai/skills/` | Built |
| Universal engineering skills on the stations that need them: **engineering-standards** (builders, reviewers, architect, design and data review), **testing-discipline** (builders, QA, workflow review), **security-practice** (security, data review) | `ai/skills/`, `flows/` | Built |
| **Ship and merge** (November 30, 2026): `factory ship` pushes, opens the PR with every verdict, waits for CI, and merges into staging (or any base marked `merge = "lead"`); production bases wait for Kyle as an Inbox item. Kyle sees only questions, Always-Kyle decisions and production merges | `factory ship`, `projects/*.toml` (`base`, `merge`, `gate`, `ci_check`) | Built |
| **Dispatch and lead.** Dispatch is Kyle's desk on the laptop (plans, Plan view, approval, then `factory lead` starts the lead; triage: status, Inbox, answers). The lead runs the fleet (check-ins, launches, fix rounds, PRs) and asks with `factory ask`, which reaches Dispatch's session. Dispatch answers, or escalates to Kyle's Inbox with `factory escalate` and its recommendation. `factory answer` reaches the lead's session and clears the item everywhere. The FLEET tag moves to the lead | skills `dispatch`, `lead`; `factory lead`, `ask`, `answer` | Built (the lead starts here until remote launch lands, then on the homelab) |
| Full size: the panel's expand button opens the Factory as a tab | | Built |
| **Lean fleets** (December 2, 2026): the Archway extraction fleet's lessons (November 29 to December 1). At most two lanes at once; 30-minute check-ins that say nothing when nothing changed; Codex's weekly limit read from its panes; fix rounds that rerun only the stages that asked; Sonnet for QA and re-reviews; the lead's full gate before every push; CI green and the body refreshed before Security; base-merge bridges; Codex builders that leave commits to the lead; built base copies and `.fleet/context/`; stop-and-rule at gates and at about 1,500 lines. Why each rule exists: below | `factory status --changes`, `commit`, `update`, `carry`, `bridge`, `ship`, `worktree`, `launch`; `RULES.md`, `models.toml`, `flows/`, `projects/archway.toml`, skills `lead` and `fleet-briefs`, roles `builder`, `qa`, `architect` | Built; first live use on the next Archway fleet |
| Trackers, the dispatcher's ticket creation | | Not yet |

### Why the lean-fleet rules exist (December 2, 2026)

The Archway extraction fleet (November 29 to December 1, 2026) took Claude to 53% of its weekly
budget in two days and used most of Codex's week. The rigor was right; the waste came from
re-running work and running too much at once. Each rule and what prompted it:

| # | Rule | Where | What prompted it |
|---|---|---|---|
| 1 | At most two lanes building or in review; the rest queue (`max_active`) | `factory status`, `launch` | Many lanes in flight at once drove the 53%-in-two-days burn |
| 2 | 30-minute check-ins; "no change" loads nothing | `status --changes`, `lead` | Check-ins every 10 to 15 minutes re-read state that hadn't changed |
| 3 | The builder measures; reviewers check its recorded numbers | `RULES.md`, `builder`, `qa` | Reviewers re-ran measurements the builder had already recorded |
| 4 | Reviewer briefs name the range, rulings and evidence files only | `fleet-briefs` | Briefs restated the plan to every stage, every round |
| 5 | Record Codex's "weekly N% left"; ask Kyle near 5% | `status`, `lead` | Codex ran down to 19% left mid-fleet with nobody tracking it (December 1) |
| 6 | Fix rounds rerun only the stages that asked; others carry if their lens is untouched; Security last | `launch`, `carry`, `RULES.md` | Every fix round reran every stage, including ones whose lens the fix never touched |
| 7 | QA and re-reviews on Sonnet; first-round Reviewer, Architect, Security on Opus; always cross-family | `models.toml`, `launch` | Every Claude station ran on the top model, re-reviews included |
| 8 | The lead's full gate before every push | `ship`, `preview` (`prepush`) | Targeted runs missed a 10-test counted-work regression the full suite caught (emitter, December 1) |
| 9 | CI green and the body refreshed before Security | `ship`, `launch` | Security blocked #701 on a stale builder-written body; bodies described an uncommitted tree |
| 10 | Base-merge bridge: identical code diff carries approvals, posted on the PR | `update`, `bridge` | #676 (31 version conflicts) and #704 needed hand-made range-diff comparisons |
| 11 | Commit headers of 100 characters or fewer; merges named `chore: merge <base> into <branch>` | `commit`, `update` | #700's 103-character header failed commitlint and had to be replaced by a new PR |
| 12 | Never pipe a gate into `tail` or `head` before `&&` | `run_gate`, `RULES.md` | A piped `&&` opened #705 with a failing test |
| 13 | Codex builders don't fetch, install or commit; the lead does, and briefs say so | `launch`, `worktree`, `commit` | Codex hit `index.lock`, network fetches (`npx prettier`) and improvised workarounds |
| 14 | Worktrees get standards, rulings and call-site and order docs in `.fleet/context/` | `worktree`, `launch` | Answer-key reviews and P1 builders ran rounds without the pinned source and rulings |
| 15 | Retry a failed first start once in a fresh tab; cancel an SSH passphrase prompt | `launch` | Tabs ended at a bare shell or an `Enter passphrase` prompt |
| 16 | Gate stops go to the Architect for a builder-ready ruling; never tune the cap | `RULES.md`, `next_action`, `architect` | Every gate stop that week (module-host RSS, scope-self syntax, P2a extras) resolved this way, often finding a real bug or a mis-priced bound |
| 17 | Size stop at about 1,500 product lines; pure moves ship first | `flows/` (`max_lines`), `launch` | P1 reached about 2,060 lines before anyone ruled the split |
| 18 | Timing pairs only at load under 8, five alternating pairs, every run recorded | `RULES.md`, `lead` | P1's +16% wall and module-host's 1.87x RSS were measured on a loaded machine and needed rulings |

Archway-only rules (version policy, answer keys, staging merges) are in `archway-brain/fleet/RULES.md`.

**Smoke test, November 30, 2026:** a one-lane docs change in a throwaway repo. Planned,
rendered to `PLAN.md`, approved, given a worktree; the launcher refused a Claude review of a
Claude build; a Claude builder committed and handed off in the expected format; a Codex
reviewer then reviewed it. Two lessons went into the launcher:

- In a new folder Claude's trust dialog defaults to **"No, exit"**, so a blind Enter quits it.
  The launcher reads which option is selected and moves to "Yes, I trust this folder" first
  (Codex's dialog defaults to "Trust and continue").
- An agent can exit back to a shell, leaving its terminal alive. The tool counts that as gone;
  relaunching the step closes the dead tab and starts it again.
- Codex reviewers need a writable sandbox: their verdict file is written in the worktree
  (`.factory/`, git-excluded), since a sandbox can't write elsewhere.

**Try it:**

```sh
F=~/.agents/skills/factory/bin/factory
$F new omarchy-config my-change --title "My change"   # then fill in its plan.toml
$F render my-change                                    # PLAN.md to review
$F approve my-change && $F worktree my-change main
$F launch my-change main --brief brief.md              # the builder, as a Herdr agent
$F status my-change                                    # at each check-in
```
