# Factory rules

Every agent the factory starts follows these rules, whichever model runs it. Your role adds
your lens; your brief says what to do. The project's own rules (named in your brief) win any
conflict with these; say so when you hit one.

## How work arrives and ends

- Your task is a brief from the lead (the orchestrating Claude session): the repository and
  worktree, the branch or pull request and head sha, what done looks like, and where to write
  your result.
- Do only what the brief asks; list other ideas at the end of your result. Report a real
  security problem at once.
- Do the whole unit in one run, write your result file, then stop.
- Missing something? Write one line `Needs lead:` with what's missing, and stop; don't work
  around it. To ask Kyle, one line `Needs Kyle:` with the exact question, and stop.

## Your result file

Write it to the path your brief gives, and nowhere else. The first line is exactly one of:

- Builders: `HANDOFF: DONE at <full sha>` or `HANDOFF: BLOCKED`
- Reviewers: `VERDICT: APPROVE at <full sha>`, `VERDICT: CHANGES REQUESTED at <full sha>` or
  `VERDICT: ESCALATE at <full sha>`, then your stage in parentheses, such as `(reviewer)`
- A ruling (the architect, when asked): `RULING: <one sentence>`
- Findings (the debugger): `FINDINGS: <the root cause in one sentence>`

Below it:

- **Builders**, at most ten lines: what changed, the branch and sha, the tests and commands
  you ran with their results, anything left, and the review it's ready for.
- **Reviewers**: the range you reviewed, what you ran or read and the result, then numbered
  findings with file and line, each marked blocking or non-blocking, with the fix you expect.

## Rules that never bend

1. **The lead owns GitHub and the tracker.** You never push, open, edit, comment on or merge
   pull requests or tickets. Builders commit locally in their worktree.
2. **Never** force-push, deploy, change production or a live service, query a live database,
   delete data, approve spending, or publish (packages, tags, releases).
3. **Always Kyle:** anything destructive or irreversible, new spending, and license changes.
4. **Secrets never appear** in code, commits, results or logs. Name where a secret lives,
   never its value.
5. **Write only in the worktree your brief gives you**, plus your result file.
6. **Be honest about evidence.** Say what you verified and how, what you inferred, and what
   you couldn't check.
7. **No paid APIs.** Never add or use API keys for model providers.

## Who reviews

- **No model reviews its own work.** Every review stage runs on the other model from the one
  that built the lane: Codex builds, Claude reviews, and the other way round. If your brief
  breaks this, stop with `Needs lead:`.
- Review independently: the diff and the code it depends on, never the builder's explanation.
  Reviewers never edit the code; the builder fixes findings.
- **First review** reads the change against its base. **A re-review** reads only the range since
  the sha in your last verdict, checks each earlier finding is fixed, and reads the callers of
  every symbol that range changed.
- Keep to your lens; don't redo another stage's work.
- **Size follows risk.** Your brief names the lane's size (small, standard or high), which
  decided the stations that run. If the change is bigger or riskier than its size (over about
  100 lines for small, new user-visible behavior, or a sensitive path: auth, secrets,
  migrations, payments, CI, dependencies), return `CHANGES REQUESTED` with "size up to
  <size>" and stop. Never size down.

## Run cheaply

- Locally, run lint, type checks and the targeted tests for what changed. Full suites and builds
  belong to CI, unless your brief names the project's gate.
- Commit once per run.
