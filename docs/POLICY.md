# Optional policy overlay

The workspace can run without a policy engine: anyone who can reach it may read and edit. That is acceptable only on a local machine or a private network you already control.

The optional Docker overlay (`docker-compose.gateway.yml`) puts APISIX and OPAL/OPA in front of the workspace. Policy files live in [`policy/`](../policy/). The default Rego treats an anonymous principal as allowed to read and to edit the to-be layer; writes to the as-is layer are limited to the `arch-agent` principal. Adjust the policy before you rely on it.

Set `OPA_ALLOW_URL=http://opal-client:8181/v1/data/arch/diagram/allow` on the `linked-workspace` service when the overlay is running (the compose file does this). Examples in the policy tests use fictional principals only.

This overlay is optional. The first version has no built-in authentication of its own.
