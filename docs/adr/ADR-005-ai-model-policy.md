# ADR-005. AI model policy

Status: Accepted
Date: 2026-10-27
Updated: 2026-11-27, gateway address example per naming-standard v2.7

## Context

The product agent creates and changes diagrams and pages at the user's request. It currently works through the Vercel AI SDK with any OpenAI-compatible API: address, key and model are set at deployment. Changes from the agent are shown as a proposal and applied after confirmation.

Organisations use different models: external services, AI gateways, their own inference. Requests to the model contain fragments of the architecture model and the wiki, that is, the organisation's data.

## Decision

- The product supports any OpenAI-compatible API (Chat Completions). Address, model and key are set in the instance configuration. Example: `https://gateway.ai.corp.svc.mess.systems/v1`.
- The product does not ship addresses or keys of specific providers by default. Without configuration, AI features are off and the rest of the product works.
- The recommended way to connect is through the contour's AI gateway, which is responsible for keys, usage accounting and logging. A direct connection to a provider is allowed.
- The agent does not apply changes itself: every change is shown as a proposal and applied after a person confirms it. An auto-apply mode is not in the first phases.
- The agent receives only data from the current workspace, and only as much as the request needs.
- Keys are stored in environment variables or in the contour's secret store, not in project files and not in the user's browser.
- The instance log records the fact of a request to the model (who, when, model, volume), without the request text by default.
- The product does not draw conclusions about the quality of specific models. Compatibility is checked by a set of agent tests on reference requests.

## Consequences

- One integration covers external services, AI gateways and local inference with an OpenAI-compatible API.
- Features that exist only at certain providers are not used until there is a separate decision.
- The quality of the agent's work depends on the chosen model. A set of reference requests and expected model changes is needed so an organisation can check its own model.
- The same rule applies to the MCP server (phase 4): an external agent proposes a change, a person applies it.

## Alternatives

- A fixed default provider. Simpler for the first launch, but the data goes to a provider the organisation did not choose. This conflicts with ADR-004.
- A built-in local model. Independent of the network, but increases size and resource needs and still limits the choice of model.
- Separate adapters for each provider's API. More code and tests without a gain for most organisations. This can be added later through the AI SDK if the need appears.
