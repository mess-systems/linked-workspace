package arch.graph

import rego.v1

# Graph rules as data-driven policy (lw-chg-020). The workspace model and the
# proposed operations arrive in the decision input; this package rebuilds the
# post-operation model and applies the cloud rules (the same rules the client
# validator in apps/workspace/src/client/cloud-rules.ts enforces) on it.
#
# Query data.arch.graph.decision for { allow, reason, violations }.

default allow := false

# A write is allowed only when the base access policy allows it AND the
# proposed operations leave no cloud-rule violation.
allow if {
  data.arch.diagram.allow
  count(violations) == 0
}

# lw-chg-022: the decision carries a stable rule id and a machine-stable
# reasonCode (localized by the UI); `reason` is English log text, never UI.
decision := {
  "allow": allow,
  "reason": reason,
  "rule": rule,
  "reasonCode": reason_code,
  "violations": violations,
}

default reason := ""

reason := violations[0].message if {
  not allow
  count(violations) > 0
}

reason := "action is not allowed for this principal" if {
  not allow
  count(violations) == 0
}

default rule := "arch.graph.allow"

rule := sprintf("arch.graph.violations.%s", [violations[0].code]) if {
  not allow
  count(violations) > 0
}

# Map a violation code to a machine-stable reason code (see i18n catalogs).
violation_reason_code("nesting") := "policy.graph.nesting"
violation_reason_code("igw-assignment") := "policy.graph.igwAssignment"
violation_reason_code("cidr-invalid") := "policy.graph.cidrInvalid"
violation_reason_code("cidr-outside-network") := "policy.graph.cidrOutsideNetwork"
violation_reason_code("cidr-overlap") := "policy.graph.cidrOverlap"
violation_reason_code("relation-not-allowed") := "policy.graph.relationNotAllowed"

default reason_code := "policy.denied"

reason_code := violation_reason_code(violations[0].code) if {
  not allow
  count(violations) > 0
}

violations := array.concat(relation_violations, array.concat(nesting_violations, array.concat(igw_violations, cidr_violations)))

# --- catalog relation rules (catalog-meta.json arrives as input.resource.catalog)

# A relation is allowed when the source type's catalog entry lists the
# relation type with direction out or both.
relation_allowed(r) if {
  src := post_element_of(r.source)
  some type_name, meta in object.get(input.resource.catalog, "types", {})
  src.type == type_name
  some ar in meta.allowedRelations
  ar.type == r.type
  ar.direction in {"out", "both"}
}

post_element_of(id) := e if {
  some e in post_elements
  e.id == id
}

# Catalog rules apply only when the caller sent the catalog data document.
relation_violations := [v |
  is_object(input.resource.catalog)
  some r in post_relations
  not relation_allowed(r)
  v := {
    "code": "relation-not-allowed",
    "elementId": r.id,
    "message": sprintf("relation \"%s\" of type %s from %s is not allowed by the catalog", [r.id, r.type, r.source]),
  }
]

# --- post-operation model -------------------------------------------------

operations := object.get(input.resource, "operations", [])
model_elements := object.get(object.get(input.resource, "model", {}), "elements", [])
model_relations := object.get(object.get(input.resource, "model", {}), "relations", [])

added_elements := [e |
  some op in operations
  op.op == "add_element"
  e := {
    "id": op.tempId,
    "type": op.type,
    "name": op.name,
    "properties": object.get(op, "set", {}),
  }
]

added_relations := [r |
  some op in operations
  op.op == "add_relation"
  r := {
    "id": object.get(op, "tempId", ""),
    "type": op.type,
    "source": op.source,
    "target": op.target,
  }
]

removed_ids := {op.ref |
  some op in operations
  op.op == "remove"
}

with_updates(e) := e2 if {
  sets := [op.set |
    some op in operations
    op.op == "update_element"
    op.ref == e.id
    is_object(op.set)
  ]
  props := object.union_n(array.concat([object.get(e, "properties", {})], sets))
  e2 := object.union(e, {"properties": props})
}

post_elements := [e2 |
  some e in array.concat(model_elements, added_elements)
  not removed_ids[e.id]
  e2 := with_updates(e)
]

post_relations := [r |
  some r in array.concat(model_relations, added_relations)
  not removed_ids[r.id]
  not removed_ids[r.source]
  not removed_ids[r.target]
]

kind_of(id) := k if {
  some e in post_elements
  e.id == id
  k := object.get(e, "properties", {})["cloud.kind"]
  is_string(k)
}

# COMPOSITION adjacency: target -> [sources].
composition_parents := {t: [s |
  some r in post_relations
  r.type == "COMPOSITION"
  r.target == t
  s := r.source
] |
  some r in post_relations
  r.type == "COMPOSITION"
  t := r.target
}

has_ancestor_of_kind(id, kind) if {
  some a in graph.reachable(composition_parents, {id})
  a != id
  kind_of(a) == kind
}

# --- nesting rules ----------------------------------------------------------

nesting_violations := [v |
  some e in post_elements
  k := kind_of(e.id)
  required := data.cloud.nesting[k]
  not has_ancestor_of_kind(e.id, required)
  v := {
    "code": "nesting",
    "elementId": e.id,
    "message": sprintf("%s \"%s\" must be composed into a %s", [k, e.id, required]),
  }
]

# --- internet gateway assignment -------------------------------------------

igw_ok(id) if {
  some r in post_relations
  r.type == "ASSIGNMENT"
  r.source == id
  kind_of(r.target) == "network"
}

igw_violations := [v |
  some e in post_elements
  kind_of(e.id) == "internet-gateway"
  not igw_ok(e.id)
  v := {
    "code": "igw-assignment",
    "elementId": e.id,
    "message": sprintf("internet gateway \"%s\" must be assigned to a network", [e.id]),
  }
]

# --- CIDR rules --------------------------------------------------------------

mask(p) := 0 if p == 0

mask(p) := bits.and(4294967295, bits.lsh(4294967295, 32 - p)) if p > 0

cidr_parse(s) := {"network": bits.and(raw, mask(p)), "prefix": p} if {
  parts := split(s, "/")
  count(parts) == 2
  p := to_number(parts[1])
  p >= 0
  p <= 32
  octets := [to_number(o) | some o in split(parts[0], ".")]
  count(octets) == 4
  count([o | some o in octets; o < 0]) == 0
  count([o | some o in octets; o > 255]) == 0
  raw := bits.or(bits.or(bits.lsh(octets[0], 24), bits.lsh(octets[1], 16)), bits.or(bits.lsh(octets[2], 8), octets[3]))
}

cidr_contains(outer, inner) if {
  inner.prefix >= outer.prefix
  bits.and(inner.network, mask(outer.prefix)) == outer.network
}

cidr_overlaps(a, b) if {
  m := mask(min([a.prefix, b.prefix]))
  bits.and(a.network, m) == bits.and(b.network, m)
}

subnets_of(net_id) := [sn |
  some r in post_relations
  r.type == "COMPOSITION"
  r.source == net_id
  some sn in post_elements
  sn.id == r.target
  kind_of(sn.id) == "subnet"
]

# Network CIDR invalid: report and stop (mirrors the client validator).
network_cidr_violations(net) := [v] if {
  raw := object.get(net, "properties", {})["cloud.cidr"]
  is_string(raw)
  not cidr_parse(raw)
  v := {
    "code": "cidr-invalid",
    "elementId": net.id,
    "message": sprintf("network \"%s\" has invalid CIDR \"%s\"", [net.id, raw]),
  }
}

# Network CIDR valid: subnet validity, containment, pairwise overlap.
network_cidr_violations(net) := vs if {
  raw := object.get(net, "properties", {})["cloud.cidr"]
  is_string(raw)
  c := cidr_parse(raw)
  subnets := subnets_of(net.id)
  invalid := [v |
    some sn in subnets
    sraw := object.get(sn, "properties", {})["cloud.cidr"]
    is_string(sraw)
    not cidr_parse(sraw)
    v := {
      "code": "cidr-invalid",
      "elementId": sn.id,
      "message": sprintf("subnet \"%s\" has invalid CIDR \"%s\"", [sn.id, sraw]),
    }
  ]
  parsed := [p |
    some sn in subnets
    sraw := object.get(sn, "properties", {})["cloud.cidr"]
    is_string(sraw)
    sc := cidr_parse(sraw)
    p := {"id": sn.id, "cidr": sc, "raw": sraw}
  ]
  outside := [v |
    some p in parsed
    not cidr_contains(c, p.cidr)
    v := {
      "code": "cidr-outside-network",
      "elementId": p.id,
      "message": sprintf("subnet \"%s\" CIDR %s is outside network \"%s\" %s", [p.id, p.raw, net.id, raw]),
    }
  ]
  overlaps := [v |
    some a in parsed
    some b in parsed
    a.id < b.id
    cidr_overlaps(a.cidr, b.cidr)
    v := {
      "code": "cidr-overlap",
      "elementId": b.id,
      "message": sprintf("subnets \"%s\" and \"%s\" have overlapping CIDRs", [a.id, b.id]),
    }
  ]
  vs := array.concat(array.concat(invalid, outside), overlaps)
}

cidr_violations := [v |
  some net in post_elements
  kind_of(net.id) == "network"
  is_string(object.get(net, "properties", {})["cloud.cidr"])
  some v in network_cidr_violations(net)
]
