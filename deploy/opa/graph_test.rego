package arch.graph

import rego.v1

# Tests ported from apps/workspace/src/client/cloud-rules.test.ts (lw-chg-020
# AC-6): the same fixtures, evaluated through data.arch.graph.decision.

base_model := {
  "name": "t",
  "elements": [
    {"id": "region", "type": "GROUPING", "name": "r", "properties": {"cloud.kind": "region"}},
    {"id": "net", "type": "GROUPING", "name": "n", "properties": {"cloud.kind": "network", "cloud.cidr": "192.0.2.0/24"}},
    {"id": "sn1", "type": "GROUPING", "name": "s1", "properties": {"cloud.kind": "subnet", "cloud.cidr": "192.0.2.0/26"}},
    {"id": "sn2", "type": "GROUPING", "name": "s2", "properties": {"cloud.kind": "subnet", "cloud.cidr": "192.0.2.64/26"}},
    {"id": "vm1", "type": "NODE", "name": "v", "properties": {"cloud.kind": "vm"}},
    {"id": "igw", "type": "TECHNOLOGY_SERVICE", "name": "g", "properties": {"cloud.kind": "internet-gateway"}},
  ],
  "relations": [
    {"id": "c1", "type": "COMPOSITION", "source": "region", "target": "net"},
    {"id": "c2", "type": "COMPOSITION", "source": "net", "target": "sn1"},
    {"id": "c3", "type": "COMPOSITION", "source": "net", "target": "sn2"},
    {"id": "c4", "type": "COMPOSITION", "source": "sn1", "target": "vm1"},
    {"id": "a1", "type": "ASSIGNMENT", "source": "igw", "target": "net"},
  ],
  "views": [{"id": "default", "name": "Default", "viewNodes": [], "viewEdges": []}],
}

principal := {"type": "human", "id": "alice", "role": "architect", "authenticated": true}

write_input(model, operations) := {
  "action": "write",
  "principal": principal,
  "resource": {"kind": "mcp", "tool": "canvas_act", "modelId": "demo", "model": model, "operations": operations},
}

test_valid_layout_allowed if {
  d := decision with input as write_input(base_model, []) with data.arch.diagram.allow as true
  d.allow == true
  count(d.violations) == 0
}

test_subnet_outside_any_network_denied_with_reason if {
  bad := object.union(base_model, {"relations": [r | some r in base_model.relations; r.id != "c3"]})
  d := decision with input as write_input(bad, []) with data.arch.diagram.allow as true
  d.allow == false
  d.reason == "subnet \"sn2\" must be composed into a network"
  some v in d.violations
  v.code == "nesting"
  v.elementId == "sn2"
}

test_vm_not_composed_into_subnet_denied if {
  bad := object.union(base_model, {"relations": [r | some r in base_model.relations; r.id != "c4"]})
  d := decision with input as write_input(bad, []) with data.arch.diagram.allow as true
  d.allow == false
  some v in d.violations
  v.code == "nesting"
  v.elementId == "vm1"
}

test_igw_assigned_to_subnet_denied if {
  rels := array.concat([r | some r in base_model.relations; r.id != "a1"], [{"id": "a9", "type": "ASSIGNMENT", "source": "igw", "target": "sn1"}])
  bad := object.union(base_model, {"relations": rels})
  d := decision with input as write_input(bad, []) with data.arch.diagram.allow as true
  d.allow == false
  some v in d.violations
  v.code == "igw-assignment"
  v.elementId == "igw"
}

test_overlapping_sibling_subnets_denied if {
  els := array.concat([e | some e in base_model.elements; e.id != "sn2"], [{"id": "sn2", "type": "GROUPING", "name": "s2", "properties": {"cloud.kind": "subnet", "cloud.cidr": "192.0.2.32/27"}}])
  bad := object.union(base_model, {"elements": els})
  d := decision with input as write_input(bad, []) with data.arch.diagram.allow as true
  d.allow == false
  some v in d.violations
  v.code == "cidr-overlap"
  v.elementId == "sn2"
}

test_subnet_cidr_outside_network_denied if {
  els := array.concat([e | some e in base_model.elements; e.id != "sn2"], [{"id": "sn2", "type": "GROUPING", "name": "s2", "properties": {"cloud.kind": "subnet", "cloud.cidr": "198.51.100.0/24"}}])
  bad := object.union(base_model, {"elements": els})
  d := decision with input as write_input(bad, []) with data.arch.diagram.allow as true
  d.allow == false
  some v in d.violations
  v.code == "cidr-outside-network"
  v.elementId == "sn2"
}

test_operation_creating_a_violation_is_denied if {
  ops := [{"op": "add_element", "tempId": "sn9", "type": "GROUPING", "name": "s9", "set": {"cloud.kind": "subnet", "cloud.cidr": "192.0.2.128/26"}}]
  d := decision with input as write_input(base_model, ops) with data.arch.diagram.allow as true
  d.allow == false
  d.reason == "subnet \"sn9\" must be composed into a network"
}

test_operation_fixing_nothing_but_valid_is_allowed if {
  ops := [{"op": "add_element", "tempId": "sn9", "type": "GROUPING", "name": "s9", "set": {"cloud.kind": "subnet", "cloud.cidr": "192.0.2.128/26"}}, {"op": "add_relation", "tempId": "c9", "type": "COMPOSITION", "source": "net", "target": "sn9"}]
  d := decision with input as write_input(base_model, ops) with data.arch.diagram.allow as true
  d.allow == true
}

test_base_policy_denial_reason if {
  d := decision with input as write_input(base_model, []) with data.arch.diagram.allow as false
  d.allow == false
  d.reason == "action is not allowed for this principal"
}

test_no_model_passthrough if {
  d := decision with input as {"action": "join", "principal": principal, "resource": {"room": "demo"}} with data.arch.diagram.allow as true
  d.allow == true
  count(d.violations) == 0
}

# lw-chg-022: catalog relation rules come from the catalog data document.
catalog := {"types": {"NODE": {"allowedRelations": [{"type": "ACCESS", "direction": "out"}]}, "GROUPING": {"allowedRelations": [{"type": "COMPOSITION", "direction": "out"}]}, "TECHNOLOGY_SERVICE": {"allowedRelations": [{"type": "ASSIGNMENT", "direction": "out"}]}}}

test_relation_not_in_catalog_denied_with_reason_code if {
  ops := [{"op": "add_relation", "tempId": "rx", "type": "FLOW", "source": "vm1", "target": "net"}]
  d := decision with input as object.union(write_input(base_model, ops), {"resource": object.union(write_input(base_model, ops).resource, {"catalog": catalog})}) with data.arch.diagram.allow as true
  d.allow == false
  d.reasonCode == "policy.graph.relationNotAllowed"
  d.rule == "arch.graph.violations.relation-not-allowed"
  some v in d.violations
  v.code == "relation-not-allowed"
}

test_relation_in_catalog_allowed if {
  ops := [{"op": "add_relation", "tempId": "rx", "type": "ACCESS", "source": "vm1", "target": "net"}]
  inp := write_input(base_model, ops)
  inp2 := object.union(inp, {"resource": object.union(inp.resource, {"catalog": catalog})})
  d := decision with input as inp2 with data.arch.diagram.allow as true
  d.allow == true
}

test_violation_carries_reason_code if {
  bad := object.union(base_model, {"relations": [r | some r in base_model.relations; r.id != "c3"]})
  d := decision with input as write_input(bad, []) with data.arch.diagram.allow as true
  d.reasonCode == "policy.graph.nesting"
  d.rule == "arch.graph.violations.nesting"
}
