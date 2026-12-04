# ADR-001. Licence

Status: Accepted
Date: 2026-10-27

## Context

The source tree had no licence file. Without a licence the code cannot be used, changed or distributed lawfully, so publication is impossible until this is decided.

The project is self-hosted and runs as a network service: people use it in a browser and do not receive the source code. Similar tools exist in open and commercial forms: Structurizr (open server, paid licence for ready-made builds), Archi (free desktop ArchiMate editor), LikeC4 (open DSL), IcePanel and Eraser (cloud services).

Direct dependencies are distributed under MIT (yjs, y-websocket, y-leveldb, ws, zod, @napi-rs/canvas) and Apache-2.0 (ai, @ai-sdk/openai). Both are compatible with the two options under consideration. A full scan of the dependency tree is a phase 1 task.

Two options are considered: AGPL-3.0 and Apache-2.0.

| Criterion | AGPL-3.0 | Apache-2.0 |
|---|---|---|
| Type | copyleft with a network clause | permissive |
| Who must disclose changes | anyone who distributes the code or lets users work with a modified version over a network (section 13) | no one |
| Use inside an organisation without changes | unrestricted | unrestricted |
| A third-party service based on the product | possible; changes must be opened to the service's users | possible without opening changes |
| Patent licence from the authors | yes | yes, explicit (section 3) |
| Including the code in proprietary products | not without opening the code | yes |
| Corporate legal stance | some companies ban AGPL dependencies | usually allowed |
| Including Apache-2.0 code in the project | yes | yes |
| Protection against a closed fork offered as a cloud service | yes | no |

## Decision

Application and package code is distributed under AGPL-3.0-only.

Documentation, ADRs, example models and diagrams are distributed under CC BY 4.0, as in the other public mess.systems repositories.

Contributions are accepted with a Developer Certificate of Origin (`Signed-off-by` in the commit), without a separate copyright assignment.

Rationale: the product runs as a network service, and a permissive licence would let third parties offer a modified version as their own service without returning the changes. AGPL-3.0 does not stop an organisation from deploying the product itself and does not require disclosing model data, only code changes.

## Consequences

- `LICENSE` (AGPL-3.0), `LICENSE-docs` (CC BY 4.0) and SPDX headers in source files are added to the repository root.
- The UI needs a link to the source of the running version, to satisfy section 13 for modified builds.
- Some companies will not be able to embed the packages (`arch-core`, `arch-render`) in proprietary products. If there is external demand for that, individual packages can move to Apache-2.0 under a separate ADR.
- Without a copyright assignment, a later licence change needs the consent of every contributor. This limit is accepted.
- Phase 1 adds a dependency-licence check in CI.

## Alternatives

- Apache-2.0 for the whole project. Easier for company adoption and for embedding packages, but does not protect against a closed cloud fork. Fits if the goal is maximum spread of the format and libraries, not of the application.
- A split: AGPL-3.0 for the application (`apps/workspace`), Apache-2.0 for the format and render packages. Lets other tools read and draw `.archjson`, but complicates licence tracking from the start. This option can be revisited later.
- Licences that restrict commercial use (BSL, Elastic License). These are not open under the OSI definition and do not fit a public company project.
- No licence. Publication is impossible.

> This is not legal advice. Before the status became Accepted, the licence texts and dependency compatibility needed a separate review.
