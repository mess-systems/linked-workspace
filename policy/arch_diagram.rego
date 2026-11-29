package arch.diagram

import rego.v1

default allow := false

allow if {
  input.action == "join"
  input.principal.authenticated == true
}

allow if {
  input.action == "join"
  data.env.allow_anonymous_join == true
}

# Anonymous: full read access and toBe writes (anyone with the room URL).
allow if {
  input.action == "read"
  input.principal.type == "anonymous"
}

allow if {
  input.action == "write"
  input.resource.layer == "toBe"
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
  data.policy.roles[input.principal.role].canReadSensitiveProperties == true
}

allow if {
  input.action == "read"
  startswith(input.resource.field, "properties.")
  data.roles[input.principal.role].canReadSensitiveProperties == true
}

allow if {
  input.action == "write"
  input.resource.layer == "toBe"
  input.principal.authenticated == true
  data.policy.roles[input.principal.role].canWriteToBe == true
}

allow if {
  input.action == "write"
  input.resource.layer == "toBe"
  input.principal.authenticated == true
  data.roles[input.principal.role].canWriteToBe == true
}

allow if {
  input.action == "write"
  input.resource.layer == "asIs"
  input.principal.type == "agent"
  input.principal.id == "arch-agent"
}
