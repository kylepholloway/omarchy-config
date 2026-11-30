# The software factory: design

Draft, November 30, 2026, for Kyle to mark up before anything is built.

Kyle hands a piece of work to one agent, the **dispatcher**. It works out which specialists
the work needs, in which repos, in what order, and writes that up as a plan he reviews and
approves. Then a **lead** runs the work: it breaks it into tickets on the project's board and
drives each part (a **lane**) through the flow that kind of work needs, with builders and
reviewers as visible Herdr agents. No model reviews its own model's work.

It is built from two things that already work:

- **The Archway fleet** (`~/.archway-fleet`, `archway-brain/fleet/OPERATING.md`): an
  orchestrator session that wakes every 15 minutes, writes briefs to files, starts Codex
  builders and Claude reviewers in Herdr, reads their verdict files and keeps a state log.
- **The Conductor** (CAVA, then `nessi-web-app/.conductor/AGENTS.md`): a folder per ticket
  (`state.json`, `plan.md`, `findings.md`, `review-log.md`, `learnings.md`), a state machine
  read fresh on every step, and three-strike escalation to Blocked.

From Paperclip it keeps one idea: the main agent routes work to the right specialist, and
the specialist decides the flow. Not the org chart, the heartbeats or the cost.

## The shape

```
Kyle ──► Dispatcher ──► PLAN.md (review, approve) ──► Lead ──► Lanes ──► PRs
                                                       │
                                     tickets on the project's board (GitHub, Jira)
```

| Piece | What it is | How many |
|---|---|---|
| **Dispatcher** | A session that only plans and routes. It never builds. | One, always on |
| **Lead** | Today's Extraction orchestrator, for one piece of work. Owns the lanes, the contracts between them and the final check. Wakes every 10 to 15 minutes. | One per piece of work; several at once |
| **Lane** | One part of the work in one repo, run through one flow by one specialist | One or more per piece of work |
| **Specialist** | A role from the roster (ui-engineer, data-engineer, temporal-engineer...) | As many as the roster has |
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
├── flows/             one recipe per kind of work (below)
└── roster.yaml        who does what (below)
```

Codex doesn't read agent files, so the launcher puts a role's instructions at the top of a
Codex worker's brief. The role is written once and works for both.

Each project keeps its own specifics in a **project file**, so the shared parts stay generic:

```yaml
# <project>/.factory/project.yaml  (Archway: in archway-brain)
name: Archway
tracker: { kind: github, repo: archway-technologies/archway-brain, project: 3 }
repos:
  extractors: { path: ~/Documents/Work/archway/archway-extractors, base: main }
  platform:   { path: ~/Documents/Work/archway/archway-platform,   base: staging }
gates:            # must pass before any push; the fleet's sync-push.sh, generalized
  extractors: [build, "npm test", fixtures, manifest-guard, no-conflict-markers, gitleaks]
rules: archway-brain/fleet/OPERATING.md
never: [deploy, force-push, merge without Kyle]
```

## The roster: routing

```yaml
# ai/roster.yaml
ui-engineer:
  good_at: client-side UI, components, styling, accessibility
  builds_with: codex
  flow: ui
data-engineer:
  good_at: schemas, migrations, queries, pipelines, ClickHouse, Kafka
  builds_with: codex
  flow: data
temporal-engineer:
  good_at: Temporal workflows and activities, retries, determinism
  builds_with: claude
  flow: workflow
docs-writer:
  good_at: plans, ADRs, runbooks
  builds_with: claude
  flow: docs
```

The dispatcher matches each part of the request to the specialist whose `good_at` fits, and
the specialist's `flow` decides the steps. Adding a specialist is adding a file and an entry.

## Flows: steps per kind of work

```yaml
# ai/flows/ui.yaml
steps:
  - build
  - design-review        # screens against the spec or mockup
  - qa: { screenshots: before-after }
  - code-review
gate_done: [pr-open, checks-green, reviews-approved]
```

```yaml
# ai/flows/data.yaml
steps:
  - build
  - data-review          # schema, indexes, query plans
  - migration-check      # runs forward and back on a copy; no data loss
  - code-review
  - security: { when: touches-pii-or-auth }
```

**The cross-model rule** is not written into each flow: every review step is done by the
other model from the one that built the lane (Codex built, so Claude reviews, and the other
way round). The launcher checks who built the lane and refuses a reviewer of the same model.
Ideas from Muster: a step finishes only when its file says so (`Status: FINAL`,
`Verdict: APPROVED`), and a PR loop step (fix failed checks and review comments, one round at
a time, until Kyle merges) can end any flow.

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
| Lane | Repo | Specialist | Builds | Reviews | Flow |
|---|---|---|---|---|---|
| Meter events | platform | data-engineer | Codex | Claude | data |
| Pricing workflow | workflows | temporal-engineer | Claude | Codex | workflow |
| Usage page | client | ui-engineer | Codex | Claude | ui |

## Order
```mermaid
flowchart LR
  C1[Contract: usage_events schema] --> A[Meter events]
  C1 --> B[Pricing workflow]
  C2[Contract: GET /usage API] --> B
  C2 --> D[Usage page]
  A --> I[Integration check]
  B --> I
  D --> I
```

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

Kyle replies "approve" (or with changes), and the dispatcher sets the status, creates the
tickets on the board and starts the lead. Later, a Herdr mod can show the plan rendered with
Approve and Change buttons; the file stays the record either way.

## The work folder: state

One folder per piece of work, on the machine that runs its lead, at
`~/.factory/work/<project>/<id>-<slug>/`. It is the Conductor's track, with the lead's extras
and one folder per lane. Not in git (it changes too fast); the board and GitHub or Jira stay
the record of what shipped.

```
~/.factory/work/archway/41-usage-billing/
├── PLAN.md          the approved plan (above): scope, lanes, specialists, models
├── spec.md          what exactly is built, requirement by requirement
├── order.md         dependency order; what waits on what, and why
├── contracts/       one file per shared interface, fixed before its dependents start
├── done.md          definition of done, checked at the end
├── state.json       the lead's state: lanes, their states, wake-ups, counters
├── log.md           newest-first updates (today's STATE.md UPDATE lines)
├── learnings.md     what went wrong and the rule that came out of it
└── lanes/
    └── meter-events/
        ├── state.json      the Conductor's state machine, per lane
        ├── brief-*.md      every brief sent to a builder or reviewer
        ├── verdict-*.md    every verdict, in the shape its flow step expects
        ├── findings.md     open review findings
        └── review-log.md   append-only review and fix rounds
```

Each lane runs the Conductor's state machine: planning → implementing → reviewing →
(needs_fixes → fixing → reviewing)* → complete → pr_open, or blocked. Three strikes before
blocked: two retries (the second with the error), one debugging pass, then the ticket moves
to Blocked on the board with a comment saying what was tried and what's needed.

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
   architect, security), plus the first specialists.
2. **Lead skill:** check-ins, the launcher (Herdr Desktop, any machine, the cross-model check),
   gates, the work folder. Proven on one single-lane piece of work.
3. **Flows and roster:** ui, data, workflow and docs, with routing.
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
