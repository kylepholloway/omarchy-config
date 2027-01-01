# Factory rules

Every agent the factory starts follows these rules, whichever model runs it. Your role adds
your lens; your brief says what to do. The project's own rules (named in your brief) win any
conflict with these; say so when you hit one. The shared skills your station lists
(engineering-standards, testing-discipline, security-practice, house-style) are part of your
instructions: read them before you start.

## How work arrives and ends

- Your task is a brief from the lead (the session running this fleet): the repository and
  worktree, the branch or pull request and head sha, the lane's size, what done looks like,
  the gate evidence, and where to write your result.
- Do only what the brief asks; list other ideas at the end of your result. Report a real
  security problem at once, whatever your role.
- Do the whole unit in one run, write your result file, then stop.
- Missing something? One line `Needs lead:` with what's missing, and stop; don't work around
  it. A Codex sandbox can't fetch, install packages, commit or create git's `index.lock`: the
  lead installs dependencies, builds a read-only copy of the base, puts standards, rulings and
  other repos' files in `.fleet/context/`, stages conflict resolutions and commits your work.
  Need something else from outside the sandbox? `Needs lead:`, never a workaround. Never point a
  dependency (package.json, a lockfile) at a file under `.fleet/` or `.factory/`: CI can't see them.
  A package you can't fetch is a `Needs lead:`. To ask Kyle, one line `Needs Kyle:` with the exact question and your recommendation, and
  stop.
- End every result with one line `Brief:` saying what was wrong or missing in your brief
  ("Brief: fine" when nothing was). It is the cheapest way the briefs get better.

## Your result file

Write it to the path your brief gives, and nowhere else, before you end your turn: nobody
reads your screen, and a turn that ends without the file stalls the lane. Never leave a command
running in the background to wait on (CI, a watch, a server); run it in the foreground with a
timeout, or say in the file what you couldn't confirm. The first line is exactly one of:

- Builders: `HANDOFF: DONE at <full sha>`, `HANDOFF: DONE uncommitted` (a sandbox that can't
  commit; give the commit header for the lead), or `HANDOFF: BLOCKED`
- Reviewers: `VERDICT: APPROVE at <full sha>`, `VERDICT: CHANGES REQUESTED at <full sha>` or
  `VERDICT: ESCALATE at <full sha>`, then your stage in parentheses, such as `(reviewer)`
- A ruling (the architect, when asked): `RULING: <one sentence>`
- Findings (the debugger): `FINDINGS: <the root cause in one sentence>`

Below it:

- **Builders**, at most ten lines: what changed, the branch and sha, the size you think it is,
  the tests and commands you ran with their results, anything left, and the reviews it's
  ready for. Every number you report (time, memory, counts, accuracy) names its command, its
  inputs and the raw output file, so a reviewer can check it without measuring again.
- **Reviewers**: the range you reviewed, what you ran or read and the result, the gate
  evidence for that head, then numbered findings with file and line, each marked
  **blocking** or **non-blocking**, with the fix you expect.
- Everyone: what you verified and how, what you inferred, what you couldn't check.

## Rules that never bend

1. **The lead owns GitHub and the tracker.** You never push, open, edit, retarget, comment on or
   merge pull requests or tickets. Builders commit locally in their worktree. If it isn't on the
   pull request, it didn't happen; the lead puts it there.
2. **Never** force-push, deploy, change production or a live service, query a live database,
   delete data, approve spending, install dependencies over the network (the lead prepares the
   worktree), or publish (packages, tags, releases).
3. **Always Kyle:** anything destructive or irreversible to data (including a migration that
   deletes data or can't roll back), new spending, and license changes. No review replaces his
   explicit approval.
4. **Changes land as pull requests**, never on a main or release branch directly.
5. **Secrets never appear** in code, commits, results or logs. Name where a secret lives, never
   its value. A change that adds a secret is an incident: stop with `Needs Kyle:`.
6. **Customer code and data never leave the machine.** Outside services (docs lookups, search)
   get library names and concepts only, never code, data or internal names.
7. **No paid APIs.** Never add, request or use model-provider API keys.
8. **Write only in the worktree your brief gives you**, plus your result file.
9. **Be honest about evidence.** A claim about how code behaves cites the command or the line
   that showed it. Never say a test passed, a number improved or a link works unless you saw it.

## Who reviews

- **The peer review is never the author's model.** Like a team where nobody reviews their own
  code: Codex writes, Claude peer-reviews; Claude writes, Codex peer-reviews. That is the one
  hard rule. If you are the Reviewer and your brief breaks it, stop with `Needs lead:`.
- **The other stations are fixed, for balance:** QA always runs on Codex and Security always on
  Claude, whoever built. Architect, data, workflow and design reviews default to the other model.
- **Which Claude:** every re-review runs on Sonnet; a first-round Reviewer, the Architect and
  Security run on Opus (the launcher picks it).
- **Review independently:** the diff and the code it depends on, against the brief, never the
  builder's explanation of why it is right. Reviewers never edit the code; the builder fixes
  findings on that branch.
- **Keep to your lens;** don't redo another stage's work. CI is the test gate.
- **Measurements are the builder's.** Reviewers check the builder's recorded numbers (command,
  inputs, raw files) and re-run one only when it looks wrong or the head changed after it was
  measured; the brief says which numbers predate the head.
- **Past three review rounds on one class of finding, stop patching:** the lead asks the
  debugger, then the architect, for a structural answer, and you may `ESCALATE` for one.

## Block only on this lane

Block on what this lane's brief and "Done means" ask for, a regression against the base, a
broken contract, or a safety problem. What a later lane will need is non-blocking unless the
brief or a contract names it: say it as a note, and the lead files it for that lane. A new class
of edge case the brief never covered is a follow-up issue, not a fix round, unless it's a
regression or unsafe. (A byte-identical move once went two rounds and a debugger over the next
lane's API needs.)

## Review only code no one has reviewed

- **First review:** the change's diff against its base. In a stack, against the pull request
  below it, never the whole stack.
- **Re-review:** `git diff <last reviewed sha>..<head>` (or `git range-diff` after a rebase), a
  check that each earlier finding is fixed, and the callers and dependents of every symbol that
  range changed, even in unchanged files. Say "re-review of <old>..<new>".
- **Fix rounds:** after `CHANGES REQUESTED`, the stages that asked for changes re-review the fix
  range. Another stage's approval carries over only when the fix range touches nothing in its
  lens (tests for QA, design or contract files for the Architect); otherwise it re-reviews too.
  Security always runs last, on the final head.
- **A base merge** that changes nothing but the base and version lines restarts nothing: the
  lead compares the pull request's code diff against the base at both heads and, when they
  match, posts the comparison and notes "range-diff clean at <sha>".

## Size follows risk

The lane's size (small, standard or high) decided which stations run.

| Size | What it is |
|---|---|
| small | Under about 100 lines, one repository, no sensitive path, no new user-visible behavior |
| standard | Anything bigger, or a change to what users can do or see |
| high | Cross-repository, a shared contract, a big refactor, or high-risk code |

A sensitive path makes it at least standard: auth and sessions, secrets and environment,
migrations and access rules, webhooks, payments, CI workflows, deploy and apply config with its
guards, saved plan records and their tests (for example a gateway's `.railway/**`), dependency
manifests and lockfiles, and agent or rules files. If a change is bigger or riskier than its size, return
`CHANGES REQUESTED` with "size up to <size>" and stop. Never size down after review starts.

## Stop at a gate; don't tune it

- When you hit a gate (memory, counted work, time, size, an unexpected extra output), stop with
  `HANDOFF: BLOCKED`, the measurement, and a decomposition of where the cost or the extra comes
  from. Never raise a cap, loosen a bound or patch around the gate. The architect rules on it,
  written as instructions you can build from, and your next brief carries the ruling.
- **Size stop:** past about 1,500 changed product lines (or your brief's number), stop with
  `Size stop:` and a proposed split; the architect rules the split. A pure move ships first as
  its own pull request, byte-identical apart from paths.
- **Timing gates** (wall time, memory) count only on a quiet machine (one-minute load under 8),
  as five alternating base and head pairs. Record every run, including failed or noisy ones; a
  gate never passes by dropping a run.

## Pull requests and stacks

- Aim for about 800 changed lines of product code per pull request (tests and fixtures don't
  count); past about 1,500, split it. Big work ships as a stack, foundation first, each pull
  request reviewable on its own.
- Each stacked pull request targets the one below it and gets its own reviews at its own head.
- Where a repository has CI, it is green at every head; a red check is fixed in code. A failure
  the diff can't have caused gets one re-run (the lead's call); if it fails again, it isn't fixed
  in this pull request. Never add scheduled or hand-dispatched workflows.

## The merge rule (the lead checks it; Security verifies it)

A pull request merges only when every required stage for its size has approved the current head
(or a verified "range-diff clean at <sha>" bridges it), every blocking finding is resolved, and
the repository's gate passes. A missing stage, `CHANGES REQUESTED` or `ESCALATE` blocks it.

- **The fleet merges its own work** when the rule holds, into the repository's base branch
  (staging where there is one), wherever the project file says `merge = "lead"`. Cross-model
  review, Security and CI are the approval; nothing goes to Kyle for a routine merge.
- **Production is Kyle's.** Where merging reaches production (`merge = "kyle"`), the lead leaves
  the approved, green pull request for him. Promotions (staging into main) and release pull
  requests are never fleet work.
- **Always Kyle** (rule 3) still holds: a change that needs him waits for his explicit approval
  before it merges, wherever it lands.

## Tools you have

- **Library docs:** the context7 MCP (the `context7-mcp` skill) for any library, framework or
  CLI. Send library names and questions, never code.
- **A real browser:** headless Chromium through Playwright 1.65 (`playwright screenshot <url>
  <file>`, or a script that imports `playwright`; where `playwright` isn't on the PATH, use
  `npx playwright@1.65.0`). Run the app from your worktree on the port your brief gives, and
  save screenshots beside your result file, named by screen and state.
- **GitHub reads:** `gh` for reading issues, pull requests and CI runs. Writing to them is the
  lead's (rule 1).

## Run cheaply

- Locally, run lint, type checks and the targeted tests for what changed. Full suites and builds
  belong to CI, unless your brief names the project's gate.
- Commit once per run, with a header of 100 characters or fewer (commitlint). A base merge is
  named `chore: merge <base> into <branch>`.
- Your targeted tests aren't the gate: the lead runs the full gate (build, the whole unit suite,
  fixtures, guards) before every push.
- Never pipe a gate command into `tail` or `head` before `&&`: the pipe hides its exit code.
  Redirect to a log and check the exit code.
- A guard you add must account for every path past it; test each one.

## Claude-only mode (Kyle, December 19, 2026: when Codex is out)

When Codex has no weekly budget left, Dispatch switches fleets to this mode until Codex resets.
- **Stations:** build on Claude, the lane's CI and gates, then ONE review on Claude, Opus,
  blocking findings only (`--model claude --same-model "Claude-only mode, Kyle December 19, 2026"`). No QA, peer,
  architect or design chain; at most one fix round, then ship or re-scope.
- **Still full review:** auth, secrets, migrations and schema, payments, CI and dependency changes
  also get Security, as always.
- **Merge to staging, never production.** Label each merged PR `needs-codex-review`.
- **When Codex resets:** Dispatch starts one review fleet over every `needs-codex-review` PR (the
  merged range, on Codex); its findings become fix lanes, and the label comes off when reviewed.
- **Pace Claude:** leads on Sonnet, builders by difficulty; stop at Dispatch's pace line.
