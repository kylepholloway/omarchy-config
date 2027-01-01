---
name: fleet-briefs
description: How a factory fleet lead writes the brief for each station it launches (build, first review, re-review, fix round, security, debug, ruling), so an agent with a fresh context can do the whole unit in one run. Use when you lead a fleet and are about to run factory launch.
---

# Writing fleet briefs

An agent starts with nothing but its brief (the factory adds the rules, its role and the
flow's lens). A good brief lets it finish in one run without asking. Write it to a file,
then `factory launch <work> <lane> --brief <file>`. Keep it short: what, where, done,
evidence. These are the lessons the Archway fleet learned the hard way.

## Every brief has

- **The unit:** one coherent piece of work, in one sentence, then the detail.
- **Where:** the worktree path and branch (the tool adds them; repeat the repo if it helps).
- **Done means:** checkable statements; the tests or commands that must pass (the project's
  gate commands for this repo).
- **Contracts:** the contract files it builds or reviews against, by path.
- **Process inspection:** never run `ps` with full arguments or otherwise print full process command lines; they can contain API keys.
- **Scope fence:** what not to touch (other lanes' files, shared modules owned elsewhere).

## Build

The requirement in plain words, the files likely involved (if you know them), the tests
to add, the gate commands, and "commit once; write PR_BODY.md". Name the files in
`.fleet/context/` it must follow (standards, rulings, call-site and order docs) and any number
it must measure, with the command, inputs and where the raw output goes. For Codex, say up
front that the lead commits, stages conflicts and fetches; it stops with `Needs lead:` for
anything outside the sandbox. For a dependent lane,
"build against `contracts/<id>.md` exactly; if it's wrong, stop with `Needs lead:`".

Give the builder judgment up front, and name the only reasons to stop: a gate or size stop, a
ruling case it can't meet, or an existing test expectation that would have to change. Mechanical
calls (which baseline a comparison uses, updating a probe's anchors when the code it points at
moves) are its to make and say in its result; on #699 two builder runs stopped on exactly these.

Every build brief for a project that uses change records gives the exact `Change record: <owner>/<repo>#<n>` line for PR_BODY.md, with the real owner, repo and record number filled in, never a blank or placeholder.

Name the hidden costs up front (Catalog fleet, December 13-14, 2026):
- A change to a function body: grep for tests that assert the whole body and name them.
- A new engine migration ships its rollback script, `supabase/rollbacks/<same name>.sql`, not a
  rollback note; renumber its rollback file whenever the migration is renumbered.
- Code that reads GitHub or customer text: name a 200k-character hostile input test and timed tests on every multiplying loop, including deep paths and many co-authors.
- Anything that bounds work says "exact or fail loudly": never silently truncate or change reported numbers. For layout or other algorithmic limits, measure adversarial shapes before choosing the limit.
- Anything that spends model money names `org_scan_allowed` as the gate.
- Run every test file that names the changed symbols, including consumer tests.
- Briefs that run `next dev` require reverting its generated `AGENTS.md` nextjs-agent-rules block before committing.
- A spend or guard change: the builder first lists the pieces it needs in other repos and stops
  if one repo alone can't make it safe. Check that a guard can be atomic with what it guards
  before deciding it.
- Code that ships unwired: its docs say it's unwired and link the issue, nothing more.
- A change that needs a running worker replaced: brief the hold from the start, and never put a
  cutover runbook in a product PR.

More musts (SQL history fleet, December 16, 2026):
- "An existing test expectation would change" means tests that exist at base, not the builder's
  own new tests; say so, or the builder stops on its own test.
- A unit that exists to unlock a consumer names the real-data count that proves it ("68 of 73
  unknown" once passed as done).
- A manifest version bump: grep `tests/` for pinned versions and goldens, and run the whole
  affected test folder once under the heavy lock; a targeted list missed 8 failures.
- Name the tool whose behavior defines a section (goose's Down), not "sections" in general.
- A ruling about parser evidence says what is NOT interpreted and the single fallback; a ruling
  that blocks grading states the before and after graded counts (one took 85 reads to 0).
- After a second finding in the same rule, the fix brief asks for the structural fallback, not
  the next pattern; prefix patches took three more rounds.

From the bug squash fleet (December 18, 2026):
- A lane with a measured goal names the before and after number on real input; sql-dml-unflag
  built a change that measured 55 of 145 before and after, a no-op.
- A version-bump brief names the sidecar goldens that store the version, not only run-fixtures.

From the Jev spike fleet (December 18, 2026):
- A probe or eval brief defines "match" and "unknown" before the first run, and every result
  sits beside the total on the files all arms share. Arms scored on different files don't compare.
- A headline number is split by class (here direct, helper and activity calls) before anyone
  quotes it; a gain that comes from one class is reported as that class's gain.
- Commit what someone else will run before handing it over, and stage the next lane's context
  from git: a merged lane's .fleet/context is gone.

From the lab fleet (December 18, 2026):
- Reference data used to grade something (a cheat sheet, a golden set) is cross-checked before
  it's used, and a verdict prompt lets the checker answer "both" or "neither", not only pick a side.
- A brief that checks a format against real output gets one real sample first: a hand-built regex
  never matched the real promptHash.
- A file-list claim ("five files drifted") is checked against the manifest, not memory.

From the Proof and Reach fleet (December 18, 2026):
- A rule that reads customer source gets a per-file work budget from its first build, and its
  brief names hostile-shape probes for Claude review and Security (not Codex QA).
- A ceiling names every accepted form and the baseline date; a false-proof fix names every
  syntactic position it covers; fixtures are per language.

From the Measure fleet (December 18, 2026):
- A prompt change is an insertion only: the base prompt byte-identical plus one inserted block,
  with a test that asserts it. A builder condensed 15 lines to save bytes, which would have
  confounded the paid run.
- A fix brief and its rulings go into the worktree under a fixed name (`.fleet/FIX-BRIEF.md`)
  and every relaunch names that path; a relaunch once lost the fix list.
- A new module reachable from a walked file goes on the await-guard list after checking it for
  awaits; it failed twice.
- A ruling that sets a budget is checked against the mandatory part on a real dry plan first, and
  an upper bound that depends on another repo's change is marked "if that change works".
- Test fixture ceilings get real headroom, never a value that just fits today's number.

Feature-specific musts (call links fleet, December 17-18, 2026):
- A feature that infers relationships from code (links, receivers, dispatch): the first architect
  ruling writes the list of static assumptions it relies on, and QA tests only against that list.
  "Reasonable links" with no list took eight QA rounds, each finding a new rewrite trick.
- A new emission feature: name a hostile-input size probe (very long names, deep nesting) next
  to the timing gate. Security found quadratic output (80.6 MB from a 47 KB file) only at the end.
- A timing gate: name the aggregate. At least 10 rounds, rotating arm order, all arms each round,
  the mean of per-round ratios, no round dropped. A 5-pair arithmetic mean hid a +10% slowdown.
- "Every consumer filters X": list each reader (grep the table or type) in the brief, not as a
  reviewer discovery. A third review round found one two rounds had missed.
- A platform migration copied into another repo's fixtures: the brief says to apply the fixture
  chain fresh before ship; the fixtures are a subset and CI caught what the local gate passed.

A sweep ("no other file says X") is a claim to find, not a phrase: give example phrasings and
ask the builder to grep the variants, across every place agent instructions live (the project
file lists them). A phrase-only grep missed "You may run on either model".

- A screen spec starts with "for each screen, prove the data is produced by a normal scan" and states Kyle's scope.
- Cross-repo specs name sibling-repo paths and stage the extractors' call-linking docs.
- A mapping brief names the converter that writes each value before assigning its label.

## Paths in briefs

Point every agent at files inside its worktree: earlier verdicts, rulings and results are in
`.fleet/context/results/` (the launch copies them), the rules and skills in `.fleet/context/`. A
path into the work folder or another repo stops the agent on a permission prompt that no lead
can answer.

## Reviews: short

A reviewer brief names the range, the rulings that bind (by path), and the evidence files
(the builder's result, measurement outputs, CI). It doesn't restate the plan or paste the
design; the reviewer reads the files. List the builder's numbers and say which predate the
head: reviewers check them and re-run one only when it looks wrong or is stale. Say that CI
runs only after ship, so a missing CI result on the head is expected at review time.

## First review

The head sha and range: `git diff <base>..<head sha>`. What the builder was asked (the build
brief's requirement in a sentence or two, never the builder's own explanation), the gate
result for that head, and the contracts. Ask for a verdict at that full sha.

On a small lane the peer review is the last stage, and the reviewer approves only once the gate
has passed on that head. Run `factory gate <work> <lane>` first (it records the run, so ship
won't repeat it; a suite run through `factory heavy` records nothing) and put its logs in the brief; when the
project's rules also want CI green, ship before the review and include the CI run. On December 26
two small lanes came back ESCALATE with no code findings, only missing gate evidence.

## Security

Last, after CI is green at the head and `factory ship` refreshed the body. The full record by
path: every verdict, the CI result, the PR body's "Record at the head", carried or bridged
approvals and why.

Never tell an agent what its sandbox can or can't reach (GitHub, the network, a tool): you don't
know, and a wrong claim sends it down the wrong path. Give it the record by path; it checks what
it can and says what it couldn't.

## Re-review

"Re-review of `<last reviewed sha>..<new head>`": the earlier verdict's findings to check,
and the callers of every symbol that range changed. Not the whole diff again.

## Fix round

Every blocking finding from every verdict, numbered, with file and line, verbatim. Which
non-blocking ones to take now. Only the stages that asked for changes (and Security, last)
review the fix; tell the builder which stages' lenses to stay out of, so their approvals carry. "Fix all blocking findings on this branch, commit once, and
say what each fix was." If you agree with a builder's pushback, say so here.

Before a finding goes into a fix brief, check it against the project's locked decisions. When
they conflict, ask Kyle; don't relay it (a QA finding once nearly moved a retired system's
locked roster).

## Debug (after two failed fix rounds)

The whole record: each round's findings and the builder's results, and the question "why
does this keep coming back?". Ask for `FINDINGS:` with the root cause and the test that
proves it. Then brief the builder with those findings.

## Ruling (a gate stop, a size stop, or past the fix-round limit)

For a gate or size stop: the builder's measurement and decomposition, the gate and its bound,
and "rule it as instructions the builder can follow; never by raising the cap". For a split:
the lines per part and "pure moves first, as their own byte-identical PR". Otherwise:
the design question in one sentence, the options seen so far, the record, and the decisions
that constrain it. Ask for `RULING:` and what would prove it. Then apply it, re-scope, or
take it to Kyle.

## Every brief ends the same way

For Archway, every build brief says: update the repo's own docs (AGENTS.md, README) in the same
change when behavior changes; never write to archway-brain; put anything else worth writing down
(a decision, a gotcha, a measured result) in a **For Notion** line in your result. Name the
standards the lane depends on from the repo (`AGENTS.md`, `docs/`, `agents/`, `skills/`).
If a Notion page holds the rest (Engineering gotchas, How the engine works), name it; agents
read it with the `notion` tool and never write to Notion. Anything neither answers goes to the
lead, who asks Dispatch.


Every agent ends its result with a `Brief:` line saying what was wrong or missing in its brief
(the factory rules ask for it). Read it every time. A recurring complaint ("didn't say the gate
commands", "the contract path was wrong") is a fix to this skill or to the project file, not a
one-off. This is the Archway fleet's rule: asking "what is wrong in this brief" paid off nearly
every time.

## Before you launch

- The station runs on the right model (the tool refuses a same-model review).
- Its lane's `after` contracts and lanes are done.
- Paste the head sha from `git rev-parse HEAD` in the lane worktree; never type it from memory.
- Every cross-repo dependency the brief names (another lane's export, docs, migrations) is staged
  under `.fleet/context/<lane>-<sha>/` at a pinned revision, copied with
  `git -C <repo> show <sha>:<path>` into the same relative path (never flattened by filename:
  same-named rollbacks once overwrote their migrations). Name that folder and sha in the brief.
  Reviewers stop on a dependency they can't read; on December 12, 2026 that cost three architect
  and review runs.
- Every approval the brief cites is copied from the verdict line with its sha, never paraphrased.
- Staged contract files bring their import closure: stage the whole `src/<dirs>` they import and
  grep relative imports to prove it. A build blocked on two missing imported files (December 17).
- Every API the brief names from another lane's message is checked against the file at the pinned
  base, and every file the brief names outside the repository checkout is copied into `.fleet/context/`; run `ls` on each staged path before launch. The launcher copies this lane's earlier results into `.fleet/context/results/`. A build blocked on
  a misnamed export, and on December 18 a build ran four times with its brief file missing.
- Every GitHub read the brief asks for (open issues for a duplicate search, PR comments, CI logs) is
  exported into `.fleet/context/` first with `gh`, as JSON. A Codex builder can't reach the API: an
  audit review blocked on its issue search (January 1, 2027).

## From the dependency cleanup fleet (December 18, 2026)

- A dependency lane: prefetch the target versions into the worktree before the builder starts
  (it has no network on Codex), or it can't run its gate.
- Check a plan's stated cause against the base branch before briefing. The plan said a Dependabot
  group was missing; it existed and was being skipped.


## From the rename fleet (December 19, 2026)

- Keep rules: when a brief points at a contract or map file, name the whole file, not a list of its sections. A builder renamed terms a section the brief left out said to keep, and QA missed it.
- Cutovers: a cutover or drain brief names every worker that runs the changed code, and how each one is deployed. The rename plan assumed a staging push redeployed every worker; the extraction worker was a separate process.
- Migrations: platform staging merges apply migrations by themselves. Never write "applied by hand" in a brief; a migration that needs a drain holds its merge until the drain is done.

## From the jev-measure fleet (December 19, 2026)

- A brief about a scan names the exact commit of every repo that scan read, and supplies those checkouts. Never "the repo" or the base branch: a diagnosis against the wrong commit wastes a run.

When a brief depends on another repo's behavior, put every file on that repo's request path in
`.fleet/context/` on the first launch, not only its config: a builder asked twice for the gateway's
files (catalog-finish, December 2026).

## From the measure-stage fleet (December 21, 2026)

- Full-repo or corpus runs (an extraction of a whole product, a scan replay) run one at a time under `factory heavy -- <command>` (first come, first served on `~/.factory/heavy.lock`), never fanned out: on December 21 an architect started six Platform extractions at once (about 750 MB each) and vm-ai fell to 0.7 GB free with load 27. Say so in every brief that runs one.
- QA and builder briefs say: "take heavy.lock per command with a timeout, never around a loop."
- The lock covers every heavy run, not only gates and corpus runs: test suites (targeted ones too), mutation runs, browser timing runs and measurements. On December 27 an agent's mutation tests ran beside a 3.5 GB extractors gate outside the lock, and vm-ai's kernel killed the gate when memory ran out.
- Only heavy work goes under the lock: suites, builds, measurements, extractions. Writing a result file, git commands, reading logs and small scripts never do. On December 28 a Codex QA wrapped `cat > result.md` in `factory heavy` and waited in a 21-deep line to write a file.
- Anything run under the heavy lock gets a time limit (`timeout 20m` around the command; on the Mac there is no `gtimeout` or `timeout`, so use vitest `--testTimeout` plus `--teardownTimeout`). On December 22 a vitest run hung at 0% CPU for 17 minutes holding the Mac's lock while four fleets' gates waited behind it.
- A docs lane that describes behavior a sibling code lane changes goes `after` that code lane, or owns all the prose for both. Otherwise the docs describe something not yet merged and the two lanes conflict on the same files.

## From the December 21 to 22, 2026 fleets (platform, Placement, Mapping, extraction)

- Throwaway containers: every brief that starts a database or service container says `docker run --rm`, `docker rm -f -v`, `docker compose down -v` or `supabase stop --no-backup --project-id <throwaway id>`, with a trap on exit. A Supabase stop always names the throwaway stack's own `--project-id`, and its project id is verified before setting the cleanup trap; the throwaway stack never uses the repo's own project id: on December 22, 2026 a cleanup trap ran `supabase stop --no-backup` from a worktree and deleted the shared local dev stack (`archway-platform`, port 54322) with its data. A test helper that used plain `docker rm -f` left one anonymous volume per run; 318 of them (about 20 GB) filled vm-ai to 87% in a day.
- Secret scanning: the build brief runs gitleaks on the PR's commit range before the first push. Made-up key fixtures in tests trip it; mark them with a `.gitleaksignore` fingerprint (it does not survive a squash, so note it in the PR body).
- Generated review files (sheets, samples, proof logs) go to the fleet's `shared/` folder, never only to the lane worktree: the factory removes the worktree on merge, and a 100-row review sheet was lost that way.
- Write briefs with quoted heredocs (`<<'EOF'`) so `$` and backticks in the brief are not expanded by the shell.
- A lane that calls a model through the gateway names the admission policy file it must satisfy, in the brief.
- Stacked lanes: when a lane's base squash-merges, rebuild the lane onto the new base before the next review; do not carry approvals across a squash without the factory's carry check.
- Never put archway-platform's `pnpm schema:check` or `pnpm schema:fresh-dump` in a brief as written: both reset the shared local database. A brief that needs them names a throwaway stack, and overrides the hardcoded shared container and port (December 27).
- On the Mac, Codex QA has no Docker socket: a QA step that needs a local Supabase or a running server launches on Claude (`--model claude`).
- A builder that starts its own database or service container uses a port only it owns (never the shared stack's 54319 or 54322), removes the container when done, and never waits or sleeps while holding `factory heavy`. On December 28, one fleet held the heavy lock waiting for a port while another fleet's builder held that port and queued for the lock, a deadlock that stalled four fleets.

## From the platform-speed fleet (December 28, 2026)

- A brief for a query change asks for plans with stale and with fresh table statistics. A plan that depended on statistics passed a lane and its reviews, then failed in CI.
- A lane that changes a page runs the `__integration__` test files that render it before the first push. The local gate skips database tests, and a UI-only lane broke an integration screen test that only CI ran.
- A brief that reads Vercel logs always filters to the staging branch. A check without the filter printed production request lines.
- A timing bound goes in the build brief, with the instrument that measures it: alternate base and head requests in one run. Sequential runs drifted 30 to 60 ms against a 5 ms bound.
- A brief that splits reads to run in parallel names every refusal rule where one read's result changes another section. Splitting a page into streams dropped one, and QA's side-by-side missed it.
- A Security brief points at the pre-push gate log for unit and workflow test coverage. On staging PRs, CI runs only the contract files, so never say CI ran an edited test.
