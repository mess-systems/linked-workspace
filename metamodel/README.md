# Type catalog

The workspace needs a catalog of element and relation types: a short name, a layer (aspect) and a label. That catalog is a resource you supply.

This directory ships one **example** file, [`archimate-4.json`](archimate-4.json). It lists type names and layers commonly used when a model is drawn in an ArchiMate style. It is not the ArchiMate specification, it contains no specification text, and it is not an official resource of The Open Group.

"ArchiMate" is a registered trademark of The Open Group. It appears here only as an adjective for that style of model, and in the example file name so you can tell which example you have.

Select a catalog by changing the single JSON import in
[`arch-types.ts`](../packages/arch-core/src/schema/arch-types.ts) and rebuilding.
The loader checks element domains and relation flows. The palette, validator and
MCP tools read these entries. Optional sizes and examples live in `catalog-meta.json`.
Back up existing models, then run `bun metamodel/migrate.ts path/to/model.archjson`
once before opening them. Conversion writes only after validating the result.
