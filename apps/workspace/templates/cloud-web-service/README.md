# Template: Cloud web service (neutral cloud architecture)

A realistic single-region cloud architecture example expressed with the
**existing** element types plus `tags` and `properties` - the type catalog is
not extended (that would require an ADR). The same neutral entities can later
be bound to AWS, GCP or Azure.

Files: `en.archjson`, `ru.archjson`, `zh-CN.archjson` - identical structure and
stable element/relation ids; only names are localized per UI language at
creation time.

## Cloud entity → element type mapping

| Neutral cloud entity | Element `type` | `properties` / `tags` |
|---|---|---|
| Region, Zone (AZ), Network (VPC/VNet), Subnet | `GROUPING` (nested frame composites in the view) + `COMPOSITION` relations | `cloud.kind` = `region \| zone \| network \| subnet`; `cloud.cidr` for network/subnets; `cloud.tier` = `public \| private \| data` |
| Internet Gateway, NAT Gateway, Load Balancer, DNS, CDN, WAF, monitoring, queue, secrets manager, CI/CD | `TECHNOLOGY_SERVICE` | `cloud.kind` = `internet-gateway \| nat-gateway \| load-balancer \| dns \| cdn \| waf \| monitoring \| queue \| secrets-manager \| ci-cd`; WAF/security groups also carry tag `cloud:security` |
| VM / Kubernetes worker | `NODE` | `cloud.kind` = `vm` |
| Database (primary + Multi-AZ replica), cache | `SYSTEM_SOFTWARE` | `cloud.kind` = `database \| cache` |
| Object storage | `DATA_OBJECT` | `cloud.kind` = `object-storage` |
| Container registry | `ARTIFACT` | `cloud.kind` = `container-registry` |
| Security group | `TECHNOLOGY_SERVICE` | `cloud.kind` = `security-group`, tag `cloud:security` |
| Internet users | `BUSINESS_ACTOR` | none |

## Relation mapping

- Network flow: `FLOW` with `properties.protocol` and `properties.port`.
- Dependency: `SERVING` (e.g. monitoring serves LB/DB, primary serves replica).
- Attachment: `ASSIGNMENT` - the Internet Gateway is assigned to the **network**
  (not to a subnet); security groups are assigned to their layer.
- Nesting: `COMPOSITION` - region ⊃ network ⊃ zone ⊃ subnet ⊃ workloads.

## Example contents

1 region, 1 network (10.0.0.0/16), 2 availability zones; each zone has public,
private and data subnets. IGW on the network, NAT gateway in each public
subnet, load balancer in a public subnet, 2 VMs per private subnet, Multi-AZ
database (primary in zone A, replica in zone B) in the data subnets, object
storage, DNS and CDN in front of the load balancer, WAF on the load balancer,
security groups for the LB/app/DB layers, monitoring, internet users.
35 elements, 50 relations; the layout is precomputed so «Fit» places the whole
view inside a 1280x720 window without clipping.

## Validation

`apps/workspace/src/client/cloud-rules.ts` checks nesting (subnet only in a
network, VM only in a subnet, zone only in a region), IGW→network assignment,
sibling subnet CIDR overlap and subnet-within-network CIDR. This template
passes all rules without violations (unit-tested).

Out of scope (deferred): Terraform/OpenTofu generation, live account import,
2D/3D views, cost overlays.
