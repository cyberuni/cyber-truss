---
"cyber-truss": minor
---

Add `truss init` and `truss validate`. `truss init` writes an empty declaration at `.agents/truss/declaration.json` in the repository root, refuses to overwrite one, and prints what it would write under `--print`. `truss validate` checks the declaration's shape and every controller, workflow, bind, and connection against the descriptors the installed plugins supply; a set whose members match nothing is valid. The JSON Schema ships in the package under `schemas/` and is published at https://cyberuni.github.io/cyber-truss/schemas/declaration.v1.json.
