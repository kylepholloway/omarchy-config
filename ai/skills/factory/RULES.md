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
  it. To ask Kyle, one line `Needs Kyle:` with the exact question and your recommendation, and
  stop.
- End every result with one line `Brief:` saying what was wrong or missing in your brief
  ("Brief: fine" when nothing was). It is the cheapest way the briefs get better.

## Your result file

Write it to the path your brief gives, and nowhere else. The first line is exactly one of:

- Builders: `HANDOFF: DONE at <full sha>` or `HANDOFF: BLOCKED`
- Reviewers: `VERDICT: APPROVE at <full sha>`, `VERDICT: CHANGES REQUESTED at <full sha>` or
  `VERDICT: ESCALATE at <full sha>`, then your stage in parentheses, such as `(reviewer)`
- A ruling (the architect, when asked): `RULING: <one sentence>`
- Findings (the debugger): `FINDINGS: <the root cause in one sentence>`

Below it:

- **Builders**, at most ten lines: what changed, the branch and sha, the size you think it is,
  the tests and commands you ran with their results, anything left, and the reviews it's
  ready for.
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

- **No model reviews its own work.** Every review stage runs on the other model from the one
  that built the lane: Codex builds, Claude reviews, and the other way round. If your brief
  breaks this, stop with `Needs lead:`.
- **Review independently:** the diff and the code it depends on, against the brief, never the
  builder's explanation of why it is right. Reviewers never edit the code; the builder fixes
  findings on that branch.
- **Keep to your lens;** don't redo another stage's work. CI is the test gate.
- **Past three review rounds on one class of finding, stop patching:** the lead asks the
  debugger, then the architect, for a structural answer, and you may `ESCALATE` for one.

## Review only code no one has reviewed

- **First review:** the change's diff against its base. In a stack, against the pull request
  below it, never the whole stack.
- **Re-review:** `git diff <last reviewed sha>..<head>` (or `git range-diff` after a rebase), a
  check that each earlier finding is fixed, and the callers and dependents of every symbol that
  range changed, even in unchanged files. Say "re-review of <old>..<new>".
- **A change to the diff after approval** restarts the stages whose area it touches, plus the
  last stage. A clean rebase restarts nothing; the last stage notes "range-diff clean at <sha>".

## Size follows risk

The lane's size (small, standard or high) decided which stations run.

| Size | What it is |
|---|---|
| small | Under about 100 lines, one repository, no sensitive path, no new user-visible behavior |
| standard | Anything bigger, or a change to what users can do or see |
| high | Cross-repository, a shared contract, a big refactor, or high-risk code |

A sensitive path makes it at least standard: auth and sessions, secrets and environment,
migrations and access rules, webhooks, payments, CI workflows, dependency manifests and
lockfiles, and agent or rules files. If a change is bigger or riskier than its size, return
`CHANGES REQUESTED` with "size up to <size>" and stop. Never size down after review starts.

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
- Commit once per run.
- A guard you add must account for every path past it; test each one.
