---
name: testing-discipline
description: Kyle's rules for proving code works: test every cell of a state machine, fixtures that tell right from wrong, real event sequences, real browsers for reachability, real-flow checks for risky paths, reproducible measurements, and the cheapest test that answers. Use when you write tests, verify a change, or review someone's tests.
---

# Testing discipline

A green suite only means something if the tests could have failed. These rules come from bugs
that shipped with every test passing.

## Write tests that can fail

- **One named test per cell of a state machine, not per category.** For 8 states and 6
  actions, the missing tests are where nobody decided the behavior, and that's where the
  wrong behavior lives. A rule table in a spec is implemented and asserted row by row.
  (If you're told to update a test that doesn't exist, say so: that behavior was never
  chosen deliberately.)
- **Fixtures must discriminate.** When a test pins a count, a classification or a mapping,
  every wrong answer must produce a different value. One-of-each fixtures are the worst
  shape: an inverted or off-by-one-category implementation passes them. Ask of each
  fixture: *which wrong implementations would still pass?* Then break the code on purpose
  and watch the test fail.
- **Inputs must be sequences the system can actually produce.** A mocked event stream in an
  order the real library never emits tests a world the code doesn't live in. Read the
  library's source for the real emission order.
- **Fixtures prove structure, not proportion.** Anything about sizes, spans, budgets, ratios
  or counts gets checked against real data, not a tiny fixture.
- **Mocked tests hide real-data bugs.** A green mocked suite isn't evidence for bulk database
  work, pruning or migrations; run them against real data too.

## Prove a user can reach it

- **A unit test proves logic, never reachability.** Anything entered by a pointer gesture
  (context menus, drag, hover, hit-testing) needs a real browser to show a person can use it.
- **Suspect the library's own overlays.** When a gesture "does nothing", look for what is
  painted on top before debugging the handler.

## Real-flow checks for risky paths

For changes to sign-in and auth, onboarding, state machines, webhooks, background job
dispatch, cross-service integrations and middleware, typecheck plus unit tests are
necessary but not enough. Run the real path: hit the endpoint, watch the side effects, read
the rows it wrote and the logs of the jobs it started, see the screen render. Say what you ran.

## Measure honestly

- **A number in a comment or a result is a claim someone must be able to reproduce.** Name the
  command that produced it, or commit the harness. A made-up measurement defends the wrong
  value against the next reader.
- **Report signs and how often a result replicated, never one pair's magnitude**, when runs
  are noisy.
- **A falsified prediction is a result.** Say what you expected, then what happened.

## Use the cheapest test that answers

Answer a question with the cheapest instrument that can: a unit test before an integration
test, an integration test before an end-to-end run, a deterministic check before anything
statistical or paid. An expensive run on top of an unproven cheap layer measures the breakage.

## Preconditions live in code

A requirement written only in prose ("make sure X before Y") isn't enforced. Put it in the
script, the test or a check that fails loudly.
