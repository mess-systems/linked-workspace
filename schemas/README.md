# `.archjson` contract

The single model format for linked-workspace. There is **one format and no version
field**; the schema revision is declared by the document's `$schema` value.

- Published schema (this revision): [`archjson/1.json`](archjson/1.json), absolute URI
  `https://mess.systems/schemas/linked-workspace/archjson/1.json`.
- Minimal valid example (one element, one view): [`archjson/minimal-example.archjson`](archjson/minimal-example.archjson).
  It carries `$schema` with the URI above and passes `mess-arch validate:archjson`
  without manual edits.
- Terminology and full field semantics: [`docs/ARCH-DIAGRAM-MODEL-FOR-AI.md`](../docs/ARCH-DIAGRAM-MODEL-FOR-AI.md).

The JSON Schema describes the document structure. Referential-integrity rules
(unique ids, valid relation endpoints, composite membership, time-layer references)
are enforced by the product validator, not by JSON Schema alone.

## Forbidden forms

A document is rejected (and never rewritten) when it:

1. Has a `$schema` value other than the published URI of this revision.
2. Uses a flat `nodes`/`edges` shape instead of `elements`/`relations`/`views`.
3. Puts coordinates or sizes (`x`, `y`, `width`, `height`) inside an `element` or
   `relation` - layout belongs only to `views[].viewNodes`.
4. Has a relation `source`/`target` that is not an existing element id.
5. Has a `viewNode.elementId` or `viewEdge.relationId` that does not resolve in the
   composed state (baseline plus the selected time layers).
6. Reuses an id within `elements`, within `relations`, or within `views`.
7. Uses non-string `properties` values, empty property keys, or more than 100 keys.
8. Uses an element or relation `type` outside the active catalog
   ([`metamodel/archimate-4.json`](../metamodel/archimate-4.json)).
9. Encodes a time-layer patch as a second fake `view` instead of `timeLayers` deltas.

## Validate

```bash
bun run mess-arch -- validate:archjson path/to/model.archjson
```

Exit code is non-zero when the schema or any rule above is violated; the message
names the offending field path.

## Groups and requirement links

Only `GROUPING` elements carry `memberIds`, an optional array of distinct existing
element IDs. The membership graph must be acyclic. View nodes control placement.
A group can own outgoing `AGGREGATION` links to requirements and principles.
Use string properties for `sourceMultiplicity` and `targetMultiplicity`.
See the [migration command](../metamodel/README.md) before opening older documents.
