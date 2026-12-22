package arch.diagram

import rego.v1

# lw-chg-025: rules match the layer KIND (input.resource.layerKind: base |
# override), never a literal layer name. The server derives the kind from the
# write target (base model -> base, any time-slice layer -> override).
#
# Query data.arch.diagram.allow for a boolean, or data.arch.diagram.decision
# for { allow, reason, reasonCode } (reasonCode is a machine-stable code the UI
# localizes; reason is English log text and never reaches the UI).

default allow := false

allow if {
  input.action == "join"
  input.principal.authenticated == true
}

allow if {
  input.action == "join"
  data.env.allow_anonymous_join == true
}

# Anonymous: full read access and override-layer writes (anyone with the room URL).
allow if {
  input.action == "read"
  input.principal.type == "anonymous"
}

allow if {
  input.action == "write"
  input.resource.layerKind == "override"
  input.principal.type == "anonymous"
}

allow if {
  input.action == "read"
  input.resource.field in {"type", "label", "x", "y"}
}

allow if {
  input.action == "read"
  input.resource.field in {"title", "subtitle"}
  input.principal.authenticated == true
}

allow if {
  input.action == "read"
  startswith(input.resource.field, "properties.")
  data.roles[input.principal.role].canReadSensitiveProperties == true
}

allow if {
  input.action == "write"
  input.resource.layerKind == "override"
  input.principal.authenticated == true
  data.roles[input.principal.role].canWriteToBe == true
}

# Base-layer writes are agent-only (arch-agent).
allow if {
  input.action == "write"
  input.resource.layerKind == "base"
  input.principal.type == "agent"
  input.principal.id == "arch-agent"
}

# lw-chg-032 P7.6 (ADR-022 decision 5): set_view_profile writes only the
# view's presentation profile reference (layer L2), never L0 model data.
# Allowed for the agent role; every other write keeps the rules above, so
# denies stay denied (a non-agent role, or any other tool, is still denied).
allow if {
  input.action == "write"
  input.resource.kind == "mcp"
  input.resource.tool == "set_view_profile"
  input.principal.role == "agent"
}

is_arch_agent if {
  input.principal.type == "agent"
  input.principal.id == "arch-agent"
}

# --- decision object with a machine-stable reason code ----------------------

default reason_code := ""

default write_denied_code := "policy.write.denied"

write_denied_code := "policy.write.baseAgentOnly" if {
  input.resource.layerKind == "base"
  not is_arch_agent
}

write_denied_code := "policy.write.roleDenied" if {
  input.resource.layerKind == "override"
  not data.roles[input.principal.role].canWriteToBe == true
}

reason_code := write_denied_code if {
  input.action == "write"
  not allow
}

reason_code := "policy.denied" if {
  not allow
  input.action != "write"
}

default reason := ""

reason := "base layer writes are allowed for the arch-agent only" if {
  reason_code == "policy.write.baseAgentOnly"
}

reason := "principal role may not write override layers" if {
  reason_code == "policy.write.roleDenied"
}

reason := "action denied by policy" if {
  reason_code in {"policy.write.denied", "policy.denied"}
}

decision := {
  "allow": allow,
  "reason": reason,
  "reasonCode": reason_code,
}
