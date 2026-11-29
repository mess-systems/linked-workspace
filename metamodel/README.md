# Type catalog

The workspace needs a catalog of element and relation types: a short name, a layer (aspect) and a label. That catalog is a resource you supply.

This directory ships one **example** file, [`archimate-3.2.json`](archimate-3.2.json). It lists type names and layers commonly used when a model is drawn in an ArchiMate style. It is not the ArchiMate specification, it contains no specification text, and it is not an official resource of The Open Group.

"ArchiMate" is a registered trademark of The Open Group. It appears here only as an adjective for that style of model, and in the example file name so you can tell which example you have.

To use your own catalog later, replace this file or point the workspace at another JSON file with the same shape (`elements` and `relations`). The first version still compiles the same catalog into `packages/arch-core` so the browser build does not depend on a runtime path; a test checks that the TypeScript table and this file stay in sync.
