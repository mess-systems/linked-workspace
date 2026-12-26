# ADR-002. Product name and platform X

Status: Accepted
Date: 2026-10-27
Updated: 2026-11-27, name fork and the choice of linked-workspace
Updated: 2026-12-27, platform surfaces, sign-in and product names aligned with the naming standard after [PR #9](https://github.com/mess-systems/naming-standard/pull/9)

## Context

The early working name described one function (an agent for documentation), not the product as a whole: canvas, model, wiki, export and access policy.

mess.systems materials announce product X: a modern product with an AI component that readers will be able to use. The domain `x.mess.systems` is used for it. In the internal plan of the "Legend" series, X was described as a simple CRUD app for records. That variant was never published.

The company plans to ship more than one product. If every product gets its own domain and its own entry point, readers and clients have no single place that shows what the company does.

## Decision

- `x.mess.systems` is the publishing platform for all mess.systems products. It consists of a showcase and an entry point: `x.mess.systems` opens a list of products with links, descriptions and status.
- Each product is published at `<name>.x.mess.systems`, where `<name>` is the short product name in lowercase.
- The product receives the working name arch. Address `arch.x.mess.systems`, repository `mess-systems/arch`.
- arch is the first product of platform X.
- The agent part of the product keeps the `arch-agent` package. Package names keep the `arch-` prefix.
- The CRUD variant of product X is cancelled. Requirements that belong to the platform are kept: a public product API, webhooks, administration, and people and agents working in the same product.
- At the `x.mess.systems` level, `www`, `api`, `docs` and `status` are platform surfaces: `www` serves the showcase, `api` serves its catalog, and `docs` and `status` are shared hubs. `auth` and `account` are reserved at this level and are not published production hosts. None of these names is given to a product.
- Customer sign-in is one host for all products: `auth.mess.systems` is the OIDC issuer and the WebAuthn RP ID. There is no second customer sign-in on `x.mess.systems`. The closed pilot runs on the same `auth.mess.systems`, with access by invitation or an allow list and no separate stand. Separate domains for testing and for untrusted content are deferred and not decided ([sign-in and tenants](https://github.com/mess-systems/naming-standard/blob/main/07-deployment-and-tenants.md#31-sign-in-and-tenants)).
- Each product owns its API, for example `https://api.model-access.x.mess.systems/v1` for the product `model-access`. `api.x.mess.systems` serves only the showcase catalog. The account and billing pages of a product live inside its app, for `model-access` at `app.model-access.x.mess.systems/account` and `app.model-access.x.mess.systems/billing`; payment happens on the provider's page ([API gateways](https://github.com/mess-systems/naming-standard/blob/main/08-operations-objects.md#5-api-gateways)).
- Customer mail and support follow [mail and support](https://github.com/mess-systems/naming-standard/blob/main/08-operations-objects.md#61-mail-and-support): receipts come from `billing@mail.mess.systems` with replies to `billing@mess.systems`, news from `news@updates.mess.systems`, and customers write to `support@mess.systems`, which routes to a queue per product. A product gets its own support address only with a separate seller or contract channel, or on sale.
- How products are published on the platform is described in ADR-004.

## Consequences

- The published first chapter of the Legend series does not change: it only says that X is a product with an AI component. Later chapters describe X as a platform, and arch as the first product on it.
- The plan of the "Legend" series is rewritten: the "First release of product X" stage becomes the "Platform X and the first product" stage.
- The mess.systems catalog registers the platform with code `x` and the product with code `arch`.
- Every later product gets an address by the same rule and a row on the showcase. A separate ADR for the address is not needed, only a check that the name is free and not reserved.
- The working name arch can be replaced before phase 6 by a separate ADR. The product address then changes, the platform stays.
- Tariffs, payments and subscription from the CRUD variant of X are not carried over. The distribution model for arch is set by the licence (ADR-001).

## Alternatives

- The working tree becomes product X in full, at `x.mess.systems`. Fine for a single product, but a second company product would have to move to another domain or break the first product's addresses.
- Each product on its own second-level domain (`arch.mess.systems`). Simpler for certificates (Cloudflare Universal SSL covers one subdomain level), but there is no shared entry point, and products mix with the company's internal services in one namespace.
- Leave X as a teaching CRUD app and run this product separately. The company would then run two products at once, one of them deliberately a teaching exercise. That splits attention and the blog story.

## Update 2026-11-27 (the fork before the decision)

Before the first publication of the repository, the product name went through the same fork as skills-registry. Until the decision, the code used the temporary name `arch` so that a rename would be simple. Packages keep the `arch-` prefix.

## Update 2026-11-27 (name choice)

The name **`linked-workspace`** was chosen (decision of 27 November 2026: "We take linked-workspace"). The product is published under the mess.systems umbrella, without a separate domain or brand.

| Where | Name |
|---|---|
| Repository | `github.com/mess-systems/linked-workspace` |
| Project page | `mess.systems/linked-workspace` |
| In prose | "linked-workspace from mess.systems" / RU: "linked-workspace от mess.systems" |
| CLI | `mess-arch` |
| npm packages (if needed) | fallback `@mess-systems/linked-workspace`; in this repository the scope is `@linked-workspace`, internal packages keep the `arch-` prefix (`@linked-workspace/arch-core` and so on) |
| Demo (planned, internal only) | `demo.gov.ext.svc.mess.systems`, reachable after connecting through `vpn.mess.systems`, for linked-workspace only (ADR-020) |
| Working instance | `app.linked-workspace.x.mess.systems`, access group per naming-standard |

The demo is planned as internal only, at `demo.gov.ext.svc.mess.systems`, reachable after connecting through `vpn.mess.systems`; the address is for linked-workspace only (ADR-020). This replaces the earlier `linked-workspace.x.mess.systems` reservation. Decision of 2026-12-27: the demo is not published in public DNS. There is no working instance in the first version; its address is for the future, per naming-standard v2.7.

Name checks (npm, crates.io, PyPI, GitHub, DNS) and the comparison with the `skill-galley` lesson are recorded in an internal note on the fork dated 27 November 2026. In short, what was considered and why it did not become the product name:

- `arch` - the baseline from this ADR: taken on npm, PyPI and crates.io, GitHub organisation `arch` (THALES), the Unix `arch` command, taken domains, plus neighbouring marks Arch Linux / Archi® / ArchiMate® / Arch Labs;
- `architecture-workspace` - the best descriptive name, registries were free, but there is an exact repository name in the same area (`Lindenson/architecture-workspace`);
- `model-workspace` - the word `model` is ambiguous (often read as ML);
- `arch-workspace` - starts with `ARCH`, the same background as bare `arch`;
- `mess-arch` - free in the registries and accepted as the **CLI**, not as the product and repository name.

Trademarks are reviewed by the legal bot before a public announcement; this update is not a legal opinion. Names in npm, PyPI and crates.io are not registered in the first version.
