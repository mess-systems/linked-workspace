# Operating the public demo (runbook)

The public demo of linked-workspace runs as one Cloudflare Worker with Durable Objects
and one container per visitor session at `https://demo.mess.systems`
([ADR-020](adr/ADR-020-public-demo-on-cloudflare.md)). This runbook is the maintainer's
part: everything here is done by hand in the Cloudflare dashboard or with Wrangler. No
account identifier, no e-mail address and no token belongs in this document or in the
repository.

Cloudflare has no hard spending cap for Containers compute, so the real ceiling lives in
the Worker (session cap, idle and maximum session length, per-address start limits,
monthly container-minute budget; see `deploy/cloudflare/src/core/limits.ts` and
`docs/demo-measurements.md`). The dashboard controls below are the signal and the last
resort, not the only brake.

## Before the first deploy

1. **Deploy the Worker.** From a clean checkout of `main` (the deploy script refuses a
   dirty tree or a commit that is not on `origin/main`):
   `bash deploy/cloudflare/deploy.sh --dry-run` to check, then
   `bash deploy/cloudflare/deploy.sh` for real. The first deploy goes to the
   `workers.dev` address only; the committed `wrangler.jsonc` has no `routes` entry, so
   no deploy creates DNS by itself. `deploy.sh` sets `SOURCE_REF` to the deployed commit,
   which is what the demo footer links to.
2. **Secrets.** `TURNSTILE_SECRET` and `SESSION_KEY` (32 random bytes), set in the
   dashboard (Workers & Pages, the Worker, Settings, Variables, Encrypted) or with
   `wrangler secret put TURNSTILE_SECRET` / `wrangler secret put SESSION_KEY`. A missing
   secret refuses every start with the "not configured" page; the check is never
   skipped. Never put a secret in the repository, the image, a log or a commit.
3. **Turnstile widget.** Turnstile, Add widget for the hostname `demo.mess.systems`,
   mode Managed. Put the site key into the deployed Worker variables
   (`TURNSTILE_SITE_KEY`; the committed value is a placeholder) and the secret key as
   `TURNSTILE_SECRET` in step 2.
4. **Budget alerts.** Billing, Billable Usage, Create budget alert: one at 2 USD and one
   at 4 USD, to the maintainer's address on file. Informational only.
5. **Spending limit for Workers.** Billing, Spend Management, Workers row, edit the
   spending limit: for example 3 USD with a notification e-mail. This stops a request
   flood against the Worker; it does not stop container cost.
6. **Durable Objects: e-mail alert only, no limit.** A limit rejects `setAlarm()` and
   holds pending alarms while open WebSocket messages continue, which could keep a
   session alive past the end its alarm is supposed to enforce.

## Smoke test, then the Custom Domain

1. Run `bash deploy/cloudflare/smoke.sh https://<worker>.workers.dev`. With
   `CLOUDFLARE_DUMMY=1` it also does a full start with Cloudflare's dummy Turnstile test
   keys (Open Question 9 of the change) and checks a made-up MCP address is refused.
2. After a green smoke test and the maintainer's explicit OK, add the Custom Domain:
   Workers & Pages, the Worker, Settings, Domains & Routes, Add, Custom Domain,
   `demo.mess.systems`. Cloudflare creates the proxied DNS record and the certificate
   itself. To remove the demo, remove the Custom Domain under Domains & Routes, check
   the zone's DNS records afterwards, and remove the certificate it created under
   SSL/TLS, Edge Certificates.

## While it runs

- Watch Workers & Pages, the Containers dashboard (status, metrics, logs) and Billing,
  Billable Usage for the first real cost. After the first approved test deploy, record
  whether Containers cost appears in Billable Usage (task 5.4 of the change) in
  `docs/demo-measurements.md`.
- The cost ceiling in code: `MAX_SESSIONS` (3 running sessions), `IDLE_MINUTES` (3),
  `SESSION_MAX_MINUTES` (20), `START_BURST_PER_MINUTE` (3), `STARTS_PER_ADDRESS_PER_DAY`
  (10), `MONTHLY_CONTAINER_MINUTES` (6000 for `basic`), all in the Worker variables of
  `wrangler.jsonc`. At zero budget the demo answers the "paused until next month" page;
  counts survive a restart because they live in the Admission Durable Object's SQLite.

## Manual stop

1. Set the Worker variable `DEMO_PAUSED` to `1`: new sessions are refused with the
   paused page, running ones end at their normal limits.
2. Hard stop: remove the Custom Domain, or delete the Container application (deleting an
   application also deletes its instances).

## What the demo is and is not

Every visitor gets a private, writable container with the sample workspace
(`tools/fixtures/demo-workspace/`), no outbound internet and no secret inside; data
resets when the session ends. The built-in agent is off; a visitor connects their own
agent to the session's MCP address. The footer shows the AGPL-3.0-only licence and a
permanent link to the source of the running commit. See
[ADR-020](adr/ADR-020-public-demo-on-cloudflare.md) and the change
`openspec/changes/lw-chg-019-public-demo-cloudflare`.
