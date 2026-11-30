---
name: security-practice
description: Kyle's security baseline for every project: secrets, authorization on every path, tenant isolation with a test, escaping and injection, tokens and audit trails, least privilege, logging, dependencies and keeping customer code in its boundary. Use when you build or review anything touching auth, data access, user input, secrets, infrastructure or dependencies.
---

# Security practice

The baseline for every project. A project's own security posture (its claims to customers,
its compliance needs), named in your brief, adds to this and wins where it says more.

## Never

- **Secrets in code, tests, fixtures, logs, commits or results.** Name where a secret lives,
  never its value. One found is an incident: stop and say so.
- **Customer code or data sent to an outside service.** External tools (docs lookups,
  search) get library names and concepts only.
- **Paid model API keys** added or used.

## Every change that touches data or requests

1. **Authorization on every new route, action and query:** who is calling, and may they do
   this to this record? A cookie or header that picks a tenant or workspace is checked against
   the caller's membership every time, not trusted.
2. **Tenant isolation is enforced by the database where possible** (row-level security or
   equivalent), and a test proves one tenant can't read or change another's data.
3. **Injection and escaping:** parameterized SQL; no shell, path or URL built by string
   concatenation from input; every user-controlled value in HTML or email templates escaped.
4. **Tokens and credentials at rest** are hashed or encrypted, and their tables readable only
   by admin roles.
5. **Destructive actions leave an audit row**: who, what, when.
6. **Status and permission enums** are checked at every gate that depends on them, including
   the ones added later.

## Browsers, sessions and abuse

- **CSRF:** cookie-authenticated writes need a CSRF defense (SameSite cookies plus a token or an
  origin check); never change state on GET.
- **Cookies** carrying sessions are `Secure`, `HttpOnly` and `SameSite`; sessions expire and can
  be revoked; sign-out invalidates server-side.
- **Redirects and requests:** no open redirects (allow-list targets); a server fetching a
  user-supplied URL blocks internal addresses and metadata endpoints (SSRF).
- **CORS** stays narrow: named origins, never `*` with credentials.
- **Rate limits or quotas** on sign-in, sign-up, password reset, invites, search and anything
  expensive or enumerable; responses don't reveal whether an account exists.
- **Crypto:** use the platform's vetted libraries; never roll your own; passwords hashed with a
  slow hash (argon2, bcrypt, scrypt); compare secrets in constant time; random values from a
  cryptographic source.
- **Uploads:** size and type limits, stored outside the web root or in object storage, served with
  safe content types; never executed or rendered as HTML.

## Infrastructure and dependencies

- **Least privilege:** tokens, service roles, CI permissions and network egress as narrow as
  the task needs. No service-role access where a user-scoped client works.
- **Dependencies:** every new package is needed, maintained and license-compatible (a license
  change is always Kyle's call); lockfile changes match the manifest.
- **CI and workflows** never gain scheduled or broad-permission jobs without saying why.

## Logging

No tokens, passwords, personal data or customer code in logs, errors, telemetry or model
prompts. Log identifiers, not contents.

## Reviewing for security

Read the unreviewed range (`git log -p <base>..<head>` for secrets in history too), walk each
item above, and say which you checked and how. Anything irreversible, destructive or touching
spend or licenses goes to Kyle.
