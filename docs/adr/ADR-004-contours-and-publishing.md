# ADR-004. Contour model and publishing through x.mess.systems

Status: Accepted
Date: 2026-10-27
Updated: 2026-11-27, first version without a public instance, addresses per naming-standard v2.7

## Context

linked-workspace will be used in different organisations and projects. Each organisation has its own requirements for data storage, network and access. Architecture models and the wiki hold sensitive information: system makeup, integrations, addresses, areas of responsibility.

The product has no built-in multi-tenancy: one instance stores all workspaces in one store, and authentication is plugged in through an adapter (see the authentication ADR).

A contour in this ADR is a boundary inside which one organisation owns the data, the network and the accounts.

Company products are published at `<name>.x.mess.systems`. We need to choose how an instance from the mess.systems contour becomes reachable at such an address, who issues TLS certificates, and how access is protected. The instance must not have a public IP address or open inbound ports.

## Decision

Contours:

- One contour, one product instance. Instances of different contours do not share storage, processes, keys or accounts.
- An organisation's data is stored only inside its contour: models, wiki, attachments, logs, change history, requests to AI models.
- The instance connects to the identity provider of its own contour (OIDC) and to the AI model allowed in that contour.
- Data moves between contours only by explicit export and import of `.archjson` and Markdown files, by a decision of the data owner. There is no automatic sync.
- By default the product does not send data or telemetry outside the contour.
- Only instances of the mess.systems contour are published through `x.mess.systems`. The author's internal contours and the contours of user organisations are not published through `x.mess.systems` without a separate decision. They use their own domains and their own access methods.

Publishing:

- Instances are published through a self-hosted reverse proxy with TLS termination and access control. The specific proxy product is a deployment choice, not part of the product; the application does not include it and does not depend on it.
- The proxy accepts inbound traffic and forwards it to the instance over an internal channel. A public IP address and open inbound ports on the instance machine are not needed.
- TLS certificates are issued by the proxy (ACME) or by a separate process that issues a wildcard certificate; the mode is a deployment task.
- A `*.x.mess.systems` record is created in the DNS zone, pointing at the proxy address. TLS for products is terminated by the proxy, not by the DNS provider.
- Each product is a separate proxy HTTP service, with the target being the internal address where the instance runs.
- Access is restricted at the proxy: authentication through OIDC with a group restriction, or access only from the internal network by group. For a public demo, authentication is turned off and operational paths are closed.

Instances of the mess.systems contour:

| Instance | Address | Data | Access |
|---|---|---|---|
| Platform showcase | `x.mess.systems` | product list | public |
| linked-workspace, public demo | `linked-workspace.x.mess.systems` | mess.systems demo model only, read-only | public, no authentication, operational paths closed |
| linked-workspace, working | `app.linked-workspace.x.mess.systems` | company models and wiki | access by group through the proxy, or SSO through `sso.mess.systems` by group |

## Consequences

- mess.systems operates the reverse proxy, its updates, backups and monitoring.
- Until the proxy is deployed, products on `*.x.mess.systems` are not published.
- Contour isolation is provided by deployment; built-in multi-tenancy is not needed for the first phases.
- The instance machine does not need a public IP address or inbound ports. Inbound ports are open only on the proxy.
- The proxy address is visible in DNS. This is accepted: it already accepts inbound connections.
- A public demo without authentication is a deliberate choice: the demo holds only demo data and is read-only in the application itself.
- If SSO through an external OIDC provider is chosen for the working instance, the proxy callback must be registered with the provider.
- Product updates are performed in each contour separately. The product version and the `.archjson` schema revision must be visible.
- Instance configuration must not contain default values that point at anyone's infrastructure.

## Alternatives

- TLS termination and cache/WAF on the DNS provider (CDN). Adds extra protection, but needs a separate certificate for several subdomain levels and can interfere with the ACME check. This can be adopted later if needed.
- A `*.x.mess.systems` wildcard certificate issued outside the proxy through a DNS check. Independent of inbound ACME checks, but adds a separate process for issuing and storing the key.
- The proxy's default base domain (`proxy.mess.systems`, addresses `<name>.proxy.mess.systems`). Works without a custom domain, but product addresses would not match platform X.
- A shared third-party cloud proxy. No need to deploy and operate a proxy, but product traffic and network data would pass through someone else's infrastructure. Rejected by the decision of 2026-10-27.
- One instance with multi-tenancy. May be needed for a cloud version; decided in a separate ADR.

## Update 2026-11-27

The first public version is the repository and the code, with no public instance and no publishing through a reverse proxy. The decision on contours and the publishing method from this ADR is kept for later: it will be needed if a public demo or a working instance appears. Until then there is no need to deploy a proxy or to create product addresses.

Example addresses are aligned to naming-standard v2.7:

- public demo, if it is ever opened: `linked-workspace.x.mess.systems` (mess.systems demo model only, read-only);
- working instance of the mess.systems contour: `app.linked-workspace.x.mess.systems`, access by the access group set in the naming-standard;
- the name `linked-workspace-internal.x.mess.systems` is not used.

The AI gateway example in neighbouring ADRs is `https://gateway.ai.corp.svc.mess.systems/v1`, not `https://llm.mess.systems/v1`.
