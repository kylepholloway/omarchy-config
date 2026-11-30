---
name: fleet-briefs
description: How a factory fleet lead writes the brief for each station it launches (build, first review, re-review, fix round, debug, ruling), so an agent with a fresh context can do the whole unit in one run. Use when you lead a fleet and are about to run factory launch.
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
- **Scope fence:** what not to touch (other lanes' files, shared modules owned elsewhere).

## Build

The requirement in plain words, the files likely involved (if you know them), the tests
to add, the gate commands, and "commit once; write PR_BODY.md". For a dependent lane,
"build against `contracts/<id>.md` exactly; if it's wrong, stop with `Needs lead:`".

## First review

The head sha and range: `git diff <base>..<head sha>`. What the builder was asked (paste
the build brief's requirement, never the builder's own explanation), the gate result for
that head, and the contracts. Ask for a verdict at that full sha.

## Re-review

"Re-review of `<last reviewed sha>..<new head>`": the earlier verdict's findings to check,
and the callers of every symbol that range changed. Not the whole diff again.

## Fix round

Every blocking finding from every verdict, numbered, with file and line, verbatim. Which
non-blocking ones to take now. "Fix all blocking findings on this branch, commit once, and
say what each fix was." If you agree with a builder's pushback, say so here.

## Debug (after two failed fix rounds)

The whole record: each round's findings and the builder's results, and the question "why
does this keep coming back?". Ask for `FINDINGS:` with the root cause and the test that
proves it. Then brief the builder with those findings.

## Ruling (past the fix-round limit)

The design question in one sentence, the options seen so far, the record, and the decisions
that constrain it. Ask for `RULING:` and what would prove it. Then apply it, re-scope, or
take it to Kyle.

## Every brief ends the same way

Every agent ends its result with a `Brief:` line saying what was wrong or missing in its brief
(the factory rules ask for it). Read it every time. A recurring complaint ("didn't say the gate
commands", "the contract path was wrong") is a fix to this skill or to the project file, not a
one-off. This is the Archway fleet's rule: asking "what is wrong in this brief" paid off nearly
every time.

## Before you launch

- The station runs on the right model (the tool refuses a same-model review).
- Its lane's `after` contracts and lanes are done.
- You have the head sha you're asking about, from the last result.
