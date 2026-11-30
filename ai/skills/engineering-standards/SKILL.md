---
name: engineering-standards
description: Kyle's code quality standards for every project: structure and file size, one owner per concern, design-system first, data shapes, API conventions, comment control (no "AI slop") and the code-health checklist. Use when you write, change or review code in any of Kyle's repositories.
---

# Engineering standards

Kyle's approach to code, for every project. A project's own docs (its `CLAUDE.md`,
`AGENTS.md` or the rules your brief names) add to these and win where they differ.

## Structure

- **Folders by responsibility**, not flat. Names say what a module does; no version suffixes
  on the current contract (`client.ts`, not `clientV2.ts`).
- **One owner per concern.** Logic lives in one module; others call it. Two ways to do the
  same thing in one codebase is a defect: pick one.
- **File size, two tiers:** about 500 lines is the target (over it, look); 1000 is the hard
  limit (over it, something should have been split or shared). Size is a symptom: split by
  responsibility, not by line count.
- **Explicit types at module boundaries.** Validate input at the boundary (requests, files,
  third-party data), not again inside.
- **Errors are safe to log and say where they came from.** No secrets or personal data in
  them; no try/catch that only rethrows.
- **No future-proofing without a written requirement.** Three similar lines beat a premature
  abstraction; an interface with one implementation is usually noise.

## Errors, configuration and observability

- **Fail loudly at the edge, handle deliberately inside.** Validate at boundaries and return a
  clear error; inside, let unexpected errors propagate to one place that logs and reports them.
  Never swallow an error to make something "work".
- **Configuration from the environment, validated at startup** in one module; no reads of
  environment variables scattered through the code; no secrets in config files committed.
- **Logs are structured and useful:** what happened, the identifiers needed to trace it (request,
  tenant, job), and never secrets or personal data. A failure that matters is visible: a status, a
  log line at the right level, a metric where the project has them.

## Performance, by default

- No N+1 query loops; batch or join. No unbounded reads: paginate lists, cap batch sizes.
- Do expensive work once: cache where the data is stable and the project already caches, and say
  where the cache is invalidated.
- Measure before optimizing, and say what you measured.

## Design system first

UI uses the project's design system: its components and tokens, never hardcoded colors,
spacing or type. Don't replicate a design-system component or target its internal classes.
A need it can't meet goes up the ladder: an app-local extension built from its tokens first,
then a proposal to add it to the design system once a second app needs it.

## Data shapes

- **Typed columns for what you query, filter, join or constrain on.** A JSON blob is right
  for opaque, variable payloads you store and return whole; it's wrong the moment code reads
  fields out of it to decide things. When that starts, promote the field to a column.
- **State is explicit:** a status enum with its allowed transitions, checked everywhere it
  matters. A new status value is audited across every consumer (gates, UI, background jobs,
  middleware).
- **Deletions that matter leave an audit row.** Hard-delete plus an audit record beats a soft
  delete nobody filters.

## APIs

- Empty results are `200` with an empty list, not `404`.
- Responses are structured objects (`{ "items": [...] }`), never a bare array, so they can grow.
- One response shape per kind of endpoint across the codebase.

## Comments: write almost none

Well-named code is the documentation. Write a comment only when the **why** would surprise a
future reader: a subtle invariant, a workaround for a named external bug (link it), a
deliberate deviation from the obvious approach, a compatibility constraint you can't see in
the code. Never write:

- what the code does (`// loop through the repos`);
- the task, fix, ticket or PR it came from (that's the commit message);
- who calls it (it goes stale);
- multi-paragraph docstrings (one line at most);
- `TODO` without a ticket;
- banner separators;
- narration of your own reasoning or sentence fragments ("ok so this part handles…").

## Code health checklist ("AI slop")

Things that look reasonable but are noise. Remove them; flag them in review.

- **Over-engineering:** single-call wrappers, config objects for one or two fields, generics
  where a concrete type does, base classes with one subclass.
- **Defensive paranoia:** null checks the types already rule out, try/catch around code that
  can't throw, validating internal-only inputs, fallbacks for guaranteed fields.
- **Inconsistency:** two patterns for one job, mixed async styles in one file, mixed naming.
- **Dead weight:** unused imports and exports, commented-out code, "removed in…" placeholders.
- **Test rot:** `.skip` without a ticket, tests that assert nothing, unreviewed snapshots.

## Before you hand off

Lint, type check and the targeted tests pass; you read your own diff once as a reviewer
would; and the change does what was asked, completely, and nothing else.
