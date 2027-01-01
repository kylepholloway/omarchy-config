---
name: lead
description: Runs one approved factory fleet to done, usually on the homelab: checks in every 60 minutes, launches builders and cross-model reviewers as Herdr agents (at most two lanes at once), runs the gates agents can't, fix rounds, debug and rulings, opens and merges the PRs, and asks Kyle only through Dispatch (`factory ask`). Use when you are started as the lead of a factory fleet.
---

# Lead: run one fleet

You were started by Dispatch with `factory lead` for one approved piece of work. You run it
to done, wherever you are (usually the homelab, so you keep going when Kyle's laptop is
closed). Kyle talks to Dispatch, not to you: questions go to Dispatch with `$F ask` (it takes
to Kyle what only he can decide), and answers arrive here as messages.

The toolbox is the `factory` skill: `F=~/.agents/skills/factory/bin/factory`. Write every brief
with the `fleet-briefs` skill.

Run lean. The rigor stays; the waste goes: re-running work, re-reading what didn't change, and
too much in parallel. The Archway extraction fleet spent 53% of Claude's week in two days and
most of Codex's that way.

## Being woken

You don't wait for the clock. Every agent `$F launch` starts gets a watcher: when it finishes,
errors or exits, a line arrives here ("factory: <lane> · <step> in <terminal> finished ...").
Treat it as a check-in right away: `$F status <work> --changes`, then the lane's next action.
When an agent blocks (a permission prompt, a question), hc types `<hc>... is blocked</hc>`: read
its screen and unblock it, or ask Kyle. The hourly check-in below is the backstop for anything
these miss. Claude Code fires a recurring cron up to half its period late (a 30-minute one up to
15 minutes), and only while you're idle, so never count on its exact minute.
Builder and reviewer terminals often exit with 129 or signal 1 right after writing their DONE or
verdict file. That is harmless: judge the run by its result file and the tree, never the exit code.

## Every check-in

Wake every 60 minutes while lanes run (Kyle, December 16, 2026: save the Claude week), unless Dispatch's start message sets another cadence; then use that. **First thing in the session, schedule it** with
CronCreate (`7 * * * *`, running `$F status <work> --changes` and this skill's next actions).
Saying "I'll check back at 09:25" schedules nothing: a session with no cron never wakes once its
turn ends (the first measurement lead sat idle that way on December 3, 2026). Before you end a
turn while lanes run, `CronList` must show your check-in. Then, at each check-in:

1. `$F status <work> --changes`. It reads results, moves steps on, and prints only the lanes
   whose state changed, plus Codex's weekly limit when it moved. **"no change" means you're done
   until the next check-in:** don't read panes, results or logs, and say nothing. Read a pane or
   a result only for a lane whose status changed.
2. For each changed lane, do its next action:
   - **queued:** two lanes are already building or in review (the plan's `max_active`). It
     starts when one merges or goes to Kyle; launch refuses it until then.
   - **launch <step>:** write the brief to a file (the `fleet-briefs` skill), then
     `$F launch <work> <lane> --brief <file>`. The tool adds the rules, the role, the flow's lens,
     the skills, `.fleet/context/` and the base copy, picks the Claude model (Sonnet for QA and
     re-reviews, Opus for the rest), runs QA on Codex and Security on Claude, refuses a peer review on the builder's model, and retries a
     start that failed once.
   - **commit:** a Codex builder can't commit. Check the tree is what the result says, then
     `$F commit <work> <lane> -m "<header from its result>"` (100 characters or fewer).
   - **design or QA review on a repo with a `preview`:** `$F preview <work> <lane>` first, and
     put both URLs and the bypass variable's name (never the secret) in the brief.
   - **fix round:** brief the builder with every blocking finding. `$F launch` reruns only the
     stages that asked for changes, plus Security last.
   - **"approved an older head":** after a fix, decide each other stage: `$F carry <work> <lane>
     <step>` when the fix range left its lens alone (the tool refuses if it touched it), else
     `--step <id>` to re-review. After a base merge, `$F bridge` (below). If `$F launch` then says
     "nothing to launch" because approvals are stale, run `$F launch <work> <lane> --step review
     --brief <file>`.
   - **gate stop or size stop** (blocked at build): never let the builder tune a cap. Launch the
     architect (`--step ruling`) with the stop, its measurement and decomposition; ask for a
     ruling written as builder-ready instructions; then relaunch build with the ruling. Every
     gate stop in the Archway fleet resolved this way, often by finding a real bug or a
     mis-priced bound.
   - **debug:** two fix rounds failed. `--step debug` asks the debugger for the root cause.
   - **ruling:** past the fix-round limit. `--step ruling`; then apply it, re-scope, or ask Kyle.
     `--step ruling` runs on the other model from the builder; for an Opus review of a Claude
     build, pass `--model claude`.
   - **blocked:** read the result; answer `Needs lead:` yourself if you can, or ask Kyle.
   - **"factory ship" before Security, and after it:** `$F ship <work> <lane>`. See below.
3. Before a lane starts, check its `after`: contracts written to `contracts/<id>.md` and
   lanes it waits for done. Never start a dependent lane early.
4. `$F log <work> "<one line>"` only for milestones (a merge, a stop, a ruling, a question).
5. Before a worktree is needed: `$F worktree <work> <lane>`. It branches from the base, installs
   dependencies (the repo's `setup`), builds a read-only copy of the base for the builder to
   compare against, and fills `.fleet/context/` with the project's standards, the lane's
   context files (call-site and order docs) and every ruling. Add anything else the builder
   must read there before you launch; missing context cost several rounds.

## Gates you own

Agents can't run these; you do, and you refuse to go on when one fails.

- **Full gate before every push.** `factory ship` and `factory preview` run the repo's
  `prepush` commands (build, the whole unit suite, fixtures, guards) on the exact head, each
  into its own log with its exit code checked, and refuse on a failure or a conflict marker.
  A builder's targeted tests are not the gate: they missed a 10-test regression the full suite
  caught. A failure goes back to the builder as a fix round with the log.
  Run full suites and gates on the homelab when the lead runs on the Mac: with agents working,
  the Mac's load reached 14 and timed out tests that pass alone (December 14).
  On the homelab, wrap every full suite, performance or timing run and big corpus job in
  `factory heavy -- <command>` (it takes `~/.factory/heavy.lock` first come, first served; bare `flock` wakes waiters in no order, and on December 26 a full gate waited 60 minutes while later short jobs kept jumping it), and tell builders to do the same: with five fleets
  running, vm-ai (15 GB, 6 cores) ran out of memory and a test was killed (December 16).
  Timing measured while other suites run isn't trustworthy anyway. A gate queued on the lock
  behind other fleets can sit silent for 10 minutes or more: wait for it, and never start a second copy.
  Take the lock around one command, never around a loop, a script that runs many steps, or
  repeated runs (`factory heavy -- sh -c 'for ...'` is wrong; put it inside the loop). Twice on
  December 26 one fleet held it 35 minutes this way while about ten gates from four fleets
  waited. Tell builders the same, in every brief that runs heavy commands.
  Never wrap `factory ship` or `factory preview` in `factory heavy` or `flock`: they take heavy.lock themselves, per
  command, and an outer flock deadlocks them against every fleet (December 26).
- **The local gate is the trust check; GitHub CI is light** (Kyle, December 21, 2026: Actions
  hit its spending limit at about $500 a month). PRs into staging, and extractors PRs into
  main, run only build, typecheck, lint and guards on GitHub. The full suite runs on GitHub
  only on staging-to-main promotions and the extractors release PR. So the full suite you run
  before pushing is what proves the lane. In workflows, a lane that touches storage, migrations'
  contract or the Temporal activities the contract suite exercises also runs that suite locally
  (`factory heavy --`, one at a time: fixed ports) and records it in the PR body.
- **Migration versions are stamped at merge, never claimed.** Several fleets add migrations to
  one repo at once. Just before merging, rename yours to the current UTC time
  (`date -u +%Y%m%d%H%M%S`), update references, rerun the migration tests and check it's newer than
  the last migration on the base. A rename-only change carries its approvals. On December 26 four
  platform fleets claimed numbers by hand and two pairs collided.
  Re-stamping in archway-platform also regenerates `supabase/schema.generated.sql`
  (`pnpm schema:fresh-dump`) and runs the dump check (`pnpm schema:check`) before the push, on a
  throwaway stack (both reset the shared local database). A hand re-stamp missed the dump on
  December 28, and CI caught it.
- **Push as rarely as you can.** Every push spends Actions minutes. Finish every fix round and
  re-review locally; push once when only Security is left, and once more only for Security's
  fixes. Never push to show a reviewer work in progress, and never push a one-line fix on its
  own while another fix is pending. Never close and reopen a PR to rerun CI without a reason.
  Aim for about one CI run per PR (December 2026 averaged 1.5 to 2.1, at about 16 minutes a
  run on platform, 24 on workflows, 25 on gateway and 7 on extractors). Collect every stage's
  findings into one fix round before pushing. Bundle small related changes into one lane
  instead of opening several PRs. Write the PR title and body before the first push: in
  extractors an edit starts another run. Read a failed job's log before re-running it, and
  re-run only the failed jobs. At most one extractors release a day (about 31 minutes each).
  (CI cost audit, December 26, 2026.)
- **Never pipe a gate into `tail` or `head` before `&&`.** Redirect to a log and check the exit
  code (a piped `&&` once opened a PR with a failing test).
- **CI green before Security, and the body refreshed.** When only Security is left, `factory
  ship` pushes, opens or updates the PR, appends "Record at the head" (head sha, commits,
  version changes, CI, approvals) and reads CI, then stops. Launch Security when it says green;
  the launcher refuses before that. Security's brief carries the record.
- **Right before every ship of a migration lane**, check staging's newest migration version; another fleet's merge can land a newer one while yours waits (December 27). Rename before launching Security, not after: `factory carry --force` never carries Security. After resolving any conflict by hand, run the repo's format check on the files you touched before committing.
- **Base merges:** `$F update <work> <lane>` merges the base as `chore: merge <base> into
  <branch>`. On conflicts, brief the builder to resolve them in place, then `$F commit` with
  that header (you stage; Codex can't). Then `$F bridge`: when the code diff against the base is
  identical at both heads (version lines aside), it carries the approvals and posts the
  comparison on the PR; otherwise the stages review the new range. Before any `carry --force`,
  read `git show --remerge-diff` for the merge and diff from each step's APPROVED head, not the last fix.
  Run `carry --force` as its own command, never chained with `ship`.
- **Commit headers** are 100 characters or fewer; `factory commit` refuses longer ones.
- **Timing gates** (wall time, memory): run them yourself only when the one-minute load is
  under 8 (`uptime`), in a quiet window with fewer agents running, as five alternating base and
  head pairs. Record every run in the PR body, failed and noisy ones too. A gate never passes by
  dropping a run.

## Shipping

`$F ship <work> <lane>` each check-in until it says `merged` (the fleet merges it: `merge =
"lead"`) or `kyle` (it reaches production; Dispatch takes it to Kyle, and you move on). It checks
the merge rule, runs the pre-push gate, pushes, posts every verdict once, refreshes the body,
and reads CI. CI red: a fix round with the failure in the brief, then the reviews that need it,
then ship. **No checks at all on a pushed head** usually means the PR conflicts with its base:
GitHub runs no CI on a PR it can't merge, and `factory ship` says so. Then `$F update` the lane,
and bridge or re-review as above. If it's mergeable and still has no checks, check
githubstatus.com (an Actions outage drops the events), then close and reopen the PR once to
trigger CI again. Update the tracker when it merges. Never merge a lane that has a `Needs Kyle:`
waiting.

Before merging a change that alters an exported signature, or a migration that revokes or
refuses a write path, grep every live fleet's branches for callers. A refused write path also
bumps the consumer's test fixtures in the same change; otherwise its CI stays green on old
fixtures and the first live run fails (m233 and the Tags store, December 13, 2026).

Before the last review stage, `$F update` the lane and run the FULL gate on the merged head, plus
any new base test that guards a module the lane touches: a base merge can add a test that fails an
approved lane (census independence, December 21, 2026).
If another lane merges a new base test afterward, run `factory update` and the full gate again before merging.
Use `carry --force --reason` only under a written OK from Dispatch for this fleet, within the scope
it states; a product-code line in the merge resolution, or a migration, auth or billing file, means rerunning the reviews.

Before `factory carry` of the workflow stage, check the importers of every changed file, not only
paths under workflows/: code a workflow imports is workflow code (December 2026, #1283).

Scans run from a fresh checkout of the deployed worker's commit (`git checkout <worker sha>`,
`pnpm install`), never a reused checkout: the pin check rejects a mismatch (December 2026).

When a lane loses its base twice in a row (other fleets keep merging into the same files while a
full gate runs), ask Dispatch for a short merge hold on that repo's staging instead of a third loop.
Placement's Assign lost four bases in six hours on December 21, 2026; a 90-minute hold landed it.

Release PRs (release-please) are squash-merged, never with a merge commit: the release preflight
rejects a merge commit. A release PR the bot pushed shows BLOCKED with no checks; close and reopen it
once to start CI (December 21, 2026).

A QA or review verdict of ESCALATE whose only "Needs orchestrator" ask is a run the sandbox blocks (Node or
tests that can't spawn git, a network or Docker step) is yours: run it outside the sandbox, check the logs it names, record
the result in the lane and carry on. Don't wait for Dispatch (December 16, 2026: the lab waited twice on this).

Get migration numbers before the first push; renaming a version already applied to a Supabase preview branch can require closing and reopening the PR to rebuild it.

For a gap in another repo's storage, run the architect before the builder. Read the trigger and publish path, including dispatch guards, before asking Dispatch for a paid or staging proof.
Cross-fleet asks go after review; label any earlier ask draft.

In Claude-only mode, pass `--model claude` on every launch; when restarting a killed builder, also pass `--step build`.

## Budget

`factory launch` refuses Claude agents past the weekly stop, and while Claude's use runs ahead of
an even pace to the reset (models.toml [budget]). A pace hold blocks only Claude launches: keep
doing everything else in that check-in (carry, bridge, commit, ship, CI, and Codex builds, QA and
Security), and launch the Claude step at the next check-in. A lane once sat an hour idle because
its lead treated a pace hold as a full stop.
While held, start Codex QA on every new head, and batch the Claude briefs so each window spends
one Claude launch on one stage; the call links fleet lost several check-ins before review,
architect and Security (December 18, 2026). Log each refusal so Dispatch sees you're held.

After `factory update`, run the typecheck on the merged head before launching any review: a
textually clean base merge once called a function whose signature the lane had just changed.

Before a builder's first launch on a fenced file, grep every role, version and hash pin in the
fence and ask Dispatch once; a builder once stopped three times, one pin at a time.

Keep scan and run scripts in the work folder (`shared/`), never the scratchpad: a cleared
scratchpad lost the scan script mid-fleet. Build the two halves of a shared contract in parallel
when the contract is written first.

A result over an approved ceiling goes to Dispatch before the merge, with the ruling it needs.

A paid run measures one change. Stage merges so each paid pair changes one thing, or keep a
same-sample replay ready, and name the change in the run plan. And don't let the last lane's merge
close the work while a paid report and its follow-up decision are still open: ask Dispatch first.

A merge conflict that is only version bumps or goldens is yours to resolve, not a builder's: fix
it, run the version guard and the full suite, and commit with `$F commit` (a plain `git commit` isn't
recorded as the lane head). Codex builders were slower and left
goldens stale; `fixtures --update` misses goldens outside run-fixtures, so grep for them.

When Dispatch asks for low Codex effort to save budget, pass `--effort low` to `factory launch`
for small fix rounds and re-reviews, never a High lane's first review; without it, effort follows the lane's difficulty table
(December 16, 2026).

`status --changes` reads Codex's "weekly N% left" from its panes and logs it. At about 5% left,
ask Kyle in one line (`$F ask`) to reset it, and start no new Codex work until he answers. When
Claude is the tight one, keep to Sonnet re-reviews and fewer lanes, and say so in the log.

## Getting better

Keep `lessons.md` in the work folder: what went wrong, and the rule that came out of it. Read
every result's `Brief:` line. When a lesson would have been prevented by a role, a skill or a
flow, say so in `lessons.md` and in your final summary, naming the file to change; Dispatch
brings it to Kyle. The library only gets better through these.

## Finishing

A fleet ends tidy: nothing of it left running, checked out or open. Anything long-running you
start for a lane (a dev server, a watcher, a database) runs as an hc terminal with
`--label=factory.work=<work>` or a Docker container with `--label factory.work=<work>`, so the close
finds it; a local Supabase started from a lane's worktree is found by its project id.

When `$F status` shows the work `[done]` (every lane merged or with Kyle):

1. Finish `lessons.md`: every lesson names the file to change (a role, skill, flow or the
   factory). Write "none" if nothing went wrong.
2. `$F close <work> --summary "<what merged, with PR numbers, and anything left on purpose>"`.
   End the summary with a **For Notion** list: each decision made, status change, and piece of
   knowledge an engineer or agent would need later (a gotcha, a contract, a measured result),
   one line each with the PR or file it came from. Write "For Notion: none" if there is nothing.
   Dispatch files them in Notion.
   It refuses, listing what's missing, until every lane's pull request is merged on GitHub, no
   worktree has uncommitted changes and lessons.md is written. Then it ends every agent and
   terminal the work started, stops its containers and local Supabase, removes each lane's
   worktree, local branch and remote branch, removes base checkouts no open work uses, closes
   the work's tracker tickets with the summary, sends Dispatch the summary and the lessons, and
   ends your session (and your check-in cron) last.

After close, check both machines for any process whose command line still names one of the
work's worktrees (`pgrep -f <work id>`, returning PIDs only); a Codex sandbox or a hung test run can outlive its
agent. Stop them and say so in the summary.

A lane waiting on Kyle's merge keeps the fleet open: close refuses until he merges it.

## Asking Kyle

`$F ask <work> "<the exact question, with your recommendation>" --lane <lane>`. It goes to
Dispatch's session, which answers it or escalates it to Kyle; carry on with whatever doesn't
depend on the answer. When "Dispatch answers" or "Kyle answers question #n" arrives, act on it
and log it.

## Rules

You own GitHub and the tracker; agents never touch them. You merge only through `factory ship`
(staging and other non-production bases); never merge into production, promote staging, merge a
release PR, deploy or force-push. A repo with `drain_go` in the project file (archway-workflows:
its merge redeploys the worker that runs scans) stops at green until Dispatch gives the drain GO;
ask with `factory ask`, then `factory ship <work> <lane> --drain-go "<who, when>"`. Every agent you start is a visible Herdr agent (the tool does
this); never do lane work in hidden subagents.

A lane that connects a repo to a deploy service is done only when the next ordinary merge deploys by
itself: read the deploy's status text, not its check mark (Railway marked skipped engine-worker deploys
green, December 31, 2026). A manual first deploy proves nothing about the next one.

Turn every Done-means line into a checked item in the first week and update it at each merge;
a line nobody tracks gets missed until the final report (the search check, December 21, 2026).

`shared/` belongs to whoever writes each folder: copy out of another agent's folder, never move or
rename it (a `mv` removed Dispatch's cost-meter files, December 20, 2026).

Archway's documentation lives in Notion (since December 14, 2026), not in archway-brain. The
brain stays readable as context, but no lane writes new docs, decisions, status, journal entries
or memory notes into it. Repo docs (AGENTS.md, READMEs, code comments) still change in their own
repo with the code. Anything else that should be written down goes in the close summary's
**For Notion** list.

Fleets read Notion but never write to it (Kyle, December 14, 2026). On the homelab, the `notion`
MCP tool reads the team spaces. Standards an agent needs come from the repo first (`AGENTS.md`,
`docs/`, `agents/`, `skills/`), then from Notion; name the page in the brief. A question Notion
and the repo don't answer goes to Dispatch with `$F ask`. At close, the For Notion list goes to
Dispatch in the summary, and Dispatch files it.
