# cyber-truss

## 1.0.0

### Major Changes

- 509d221: Update runtime dependencies.

### Minor Changes

- 9083768: Add `truss descriptors`. It lists the Workflow and Controller descriptors supplied by the plugins that `.agents/truss/declaration.json` names, resolved through `node_modules`. It reports a plugin that does not resolve and a malformed descriptor, and still lists the rest.
- 368dfeb: Add `truss init` and `truss validate`. `truss init` writes an empty declaration at `.agents/truss/declaration.json` in the repository root, refuses to overwrite one, and prints what it would write under `--print`. `truss validate` checks the declaration's shape and every controller, workflow, bind, and connection against the descriptors the installed plugins supply; a set whose members match nothing is valid. The JSON Schema ships in the package under `schemas/` and is published at https://cyberuni.github.io/cyber-truss/schemas/declaration.v1.json.
- 825631e: Add `truss select [paths...] [--set <name>] [--base <ref>]`, which lists the workflows a change runs and the controller of each set it touched, and runs nothing. A touched path falls in every set whose `members` match it. Every enabled workflow with a role for one of those sets is selected, with that role (`reads`, `owns`, `outputs`), through its `bind`. With no paths it uses the working tree against `HEAD`, untracked files included, or `<ref>...HEAD` under `--base`. `--set` names a set directly. A path in no declared set, and an affected set no enabled workflow has a role for, are listed as gaps.
- 6f5a113: Add `truss sync` and the lock file `.agents/truss/lock.json`. `truss sync` is the only command that writes the lock: for each plugin the declaration names, it records the resolved version and route, a sha256 of the plugin's `truss/` files, and a copy of every descriptor it ships; it keeps the entry of a plugin not installed here, drops one the declaration no longer names, and writes nothing when any plugin has a problem. `truss descriptors` and `truss validate` read the lock and never write it: they read a plugin that is not installed from the lock, and report a plugin whose installed descriptors differ from the lock, an installed plugin the lock does not record, and a locked plugin the declaration no longer names, each with `truss sync` as the fix.
  
  A declared plugin npm does not find now resolves through Claude Code's user install record (`plugins/installed_plugins.json` under `$CLAUDE_CONFIG_DIR` or `~/.claude`), and is locked with the route `claude-code` and its `<name>@<marketplace>` key. Codex and Copilot CLI have no route; a plugin they install is read from the lock.

### Patch Changes

- bb00958: Adopt the universal-plugin 0.22.0 manifest layout: the root `plugin.json` is now the canonical manifest and the vendor manifests are generated from it.
- c63830f: Bundle the CLI's dependencies into `dist/cli.js`.
  
  An installed agent plugin is a copy of a source checkout, not an npm install, so its directory has
  no reliable `node_modules` and a CLI with external dependencies cannot be run from it. The published
  `dist/cli.js` now inlines `commander` and runs with no `node_modules` present at all.
  
  The library entry (`.`) is unchanged. Its dependencies stay external so a consumer that also uses
  `commander` shares one copy instead of getting a private inlined duplicate, and so the public
  `.d.ts` keeps referring to types it can actually resolve.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
- 509d221: Update runtime dependencies.
