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

test_to_be_write_allowed_for_anonymous if {
  allow with input as {
    "action": "write",
    "resource": {"layer": "toBe"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  }
}

test_to_be_write_allowed_for_maintainer if {
  allow with input as {
    "action": "write",
    "resource": {"layer": "toBe"},
    "principal": {"type": "human", "id": "alice", "role": "maintainer", "authenticated": true},
  }
}

test_to_be_write_allowed_for_admin if {
  allow with input as {
    "action": "write",
    "resource": {"layer": "toBe"},
    "principal": {"type": "human", "id": "root", "role": "admin", "authenticated": true},
  }
}

test_as_is_write_denied_for_human if {
  not allow with input as {
    "action": "write",
    "resource": {"layer": "asIs"},
    "principal": {"type": "human", "id": "alice", "role": "architect", "authenticated": true},
  }
}

test_as_is_write_denied_for_anonymous if {
  not allow with input as {
    "action": "write",
    "resource": {"layer": "asIs"},
    "principal": {"type": "anonymous", "id": "anonymous", "role": "viewer", "authenticated": false},
  }
}

test_as_is_write_allowed_for_arch_agent if {
  allow with input as {
    "action": "write",
    "resource": {"layer": "asIs"},
    "principal": {"type": "agent", "id": "arch-agent", "role": "agent", "authenticated": true},
  }
}
