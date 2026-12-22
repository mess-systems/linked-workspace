package arch.diagram

import rego.v1

test_anonymous_can_join if {
  allow with input as {
    "action": "join",
    "resource": {"room": "demo"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  } with data.env.allow_anonymous_join as true
}

test_anonymous_join_denied_when_env_flag_false if {
  not allow with input as {
    "action": "join",
    "resource": {"room": "demo"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  } with data.env.allow_anonymous_join as false
}

test_anonymous_title_allowed if {
  allow with input as {
    "action": "read",
    "resource": {"field": "title"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  }
}

test_authenticated_title_allowed if {
  allow with input as {
    "action": "read",
    "resource": {"field": "title"},
    "principal": {"type": "human", "id": "alice", "role": "viewer", "authenticated": true},
  }
}

test_anonymous_sensitive_property_allowed if {
  allow with input as {
    "action": "read",
    "resource": {"field": "properties.ip"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  }
}

test_human_viewer_sensitive_property_denied if {
  not allow with input as {
    "action": "read",
    "resource": {"field": "properties.ip"},
    "principal": {"type": "human", "id": "eve", "role": "viewer", "authenticated": true},
  }
}

test_architect_sensitive_property_allowed if {
  allow with input as {
    "action": "read",
    "resource": {"field": "properties.ip"},
    "principal": {"type": "human", "id": "alice", "role": "architect", "authenticated": true},
  }
}

test_override_write_allowed_for_anonymous if {
  allow with input as {
    "action": "write",
    "resource": {"layerKind": "override", "layer": "2026-q4"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  }
}

test_override_write_allowed_for_maintainer if {
  allow with input as {
    "action": "write",
    "resource": {"layerKind": "override", "layer": "2026-q4"},
    "principal": {"type": "human", "id": "alice", "role": "maintainer", "authenticated": true},
  }
}

test_override_write_allowed_for_admin if {
  allow with input as {
    "action": "write",
    "resource": {"layerKind": "override", "layer": "2026-q4"},
    "principal": {"type": "human", "id": "root", "role": "admin", "authenticated": true},
  }
}

test_base_write_denied_for_human if {
  not allow with input as {
    "action": "write",
    "resource": {"layerKind": "base", "layer": "base"},
    "principal": {"type": "human", "id": "alice", "role": "architect", "authenticated": true},
  }
}

test_base_write_denied_for_anonymous if {
  not allow with input as {
    "action": "write",
    "resource": {"layerKind": "base", "layer": "base"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  }
}

test_base_write_allowed_for_arch_agent if {
  allow with input as {
    "action": "write",
    "resource": {"layerKind": "base", "layer": "base"},
    "principal": {"type": "agent", "id": "arch-agent", "role": "agent", "authenticated": true},
  }
}

# lw-chg-025 AC-1: the kind, never the literal layer name, drives the decision.

test_named_override_layer_allowed_for_entitled_role if {
  d := decision with input as {
    "action": "write",
    "resource": {"layerKind": "override", "layer": "2026-q4", "kind": "model", "operation": "save"},
    "principal": {"type": "human", "id": "alice", "role": "architect", "authenticated": true},
  }
  d.allow == true
}

test_base_write_denied_for_human_with_reason_code if {
  d := decision with input as {
    "action": "write",
    "resource": {"layerKind": "base", "layer": "base", "kind": "model", "operation": "save"},
    "principal": {"type": "human", "id": "alice", "role": "architect", "authenticated": true},
  }
  d.allow == false
  d.reasonCode == "policy.write.baseAgentOnly"
}

test_override_write_denied_for_viewer_with_reason_code if {
  d := decision with input as {
    "action": "write",
    "resource": {"layerKind": "override", "layer": "2026-q4"},
    "principal": {"type": "human", "id": "eve", "role": "viewer", "authenticated": true},
  }
  d.allow == false
  d.reasonCode == "policy.write.roleDenied"
}

test_base_write_allowed_for_arch_agent if {
  d := decision with input as {
    "action": "write",
    "resource": {"layerKind": "base", "layer": "base"},
    "principal": {"type": "agent", "id": "arch-agent", "role": "agent", "authenticated": true},
  }
  d.allow == true
}

# --- lw-chg-032 P7.6 (ADR-022 decision 5): set_view_profile ----------------

set_view_profile_input(principal) := {
  "action": "write",
  "resource": {
    "kind": "mcp",
    "tool": "set_view_profile",
    "modelId": "demo",
    "viewId": "default",
    "profileId": "plain",
  },
  "principal": principal,
}

test_agent_role_set_view_profile_allowed if {
  allow with input as set_view_profile_input({
    "type": "agent",
    "id": "mcp-client",
    "role": "agent",
    "authenticated": false,
  })
}

test_non_agent_role_set_view_profile_denied if {
  not allow with input as set_view_profile_input({
    "type": "human",
    "id": "eve",
    "role": "viewer",
    "authenticated": true,
  })
}

test_set_view_profile_denial_carries_stable_reason_code if {
  d := decision with input as set_view_profile_input({
    "type": "human",
    "id": "eve",
    "role": "viewer",
    "authenticated": true,
  })
  d.allow == false
  d.reasonCode == "policy.write.denied"
}

# Denies stay denied: the new rule must not leak to other tools or actions.
test_agent_role_other_mcp_tool_write_stay_denied if {
  not allow with input as {
    "action": "write",
    "resource": {"kind": "mcp", "tool": "canvas_act", "modelId": "demo"},
    "principal": {"type": "agent", "id": "mcp-client", "role": "agent", "authenticated": false},
  }
}

test_agent_role_set_view_profile_read_action_not_matched if {
  not allow with input as {
    "action": "read",
    "resource": {"kind": "mcp", "tool": "set_view_profile"},
    "principal": {"type": "agent", "id": "mcp-client", "role": "agent", "authenticated": false},
  }
}
