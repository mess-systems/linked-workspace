# ADR-009. Authentication seam: no-auth default, OIDC adapter

Status: Proposed · Scope: refactor `refactor/v1-clean`
Former ID: refactor series ADR-004 (`docs/refactor/adr/ADR-004-auth-seam.md`), renumbered on 2026-12-05.

## Context

`verifyPrincipal` (in `arch-collab`) mixes HS256 shared-secret JWT, trusted proxy
headers, mTLS CN and anonymous fallback. The future contour authenticates at Apache
APISIX with Keycloak (OIDC); the app must not embed Keycloak. REST writes currently
skip principal checks entirely (assessment section 2.6).

## Decision

New package `arch-access` owns the `Principal` type and an `AuthProvider` port:
`authenticate(req) → Principal | null`. Adapters:

- **no-auth** (default, `AUTH_MODE=no-auth`): local principal, full access; the
  one-command dev mode needs nothing external.
- **proxy-headers** (`AUTH_MODE=proxy-headers`): trusts `X-Principal-Id/Role/Type`
  only when explicitly enabled — for APISIX, which terminates OIDC and injects
  identity headers.
- **oidc** (`AUTH_MODE=oidc`): verifies RS256 bearer JWTs against JWKS
  (`OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`), maps claims to Principal.
  Implemented with `node:crypto` (no new dependency), unit-tested with locally
  generated keys. Live Keycloak wiring is deployment configuration.

HS256 shared-secret and mTLS-CN paths are removed from the app. Every HTTP route
and WS upgrade authenticates through the port; unauthenticated requests get 401
when the mode requires identity.

## Risks

- Proxy-header mode is spoofable if the app is reachable directly; documented:
  enable only behind the gateway, bind the app to the internal network.
- A hand-rolled JWKS verifier must be careful (alg pinning, kid rotation, exp/nbf);
  covered by tests; if it grows, swapping in `jose` later is a contained change
  (would need its own ADR + registry check).

## Alternatives

- Keep HS256 secret as the OIDC path: Keycloak issues RS256; shared secrets would
  sit in the app and the gateway; rejected.
- Full OIDC login flow in the app (redirects, sessions): the gateway owns login in
  the target contour; the app only verifies bearer tokens; rejected as out of scope.
- `openid-client`/`jose` dependency now: not needed for bearer verification;
  rejected to keep the dependency tree unchanged.
