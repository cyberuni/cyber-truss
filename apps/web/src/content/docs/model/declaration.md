---
title: Declaration
description: Where a repository declares its lattice, what a plugin ships to describe its workflows and controllers, and how truss finds and locks them
---

:::caution[Partly built]
`truss init`, `truss validate`, `truss descriptors`, `truss sync`, and `truss select`
implement the declaration, the npm and Claude Code routes, the lock file, and selection. Codex and Copilot CLI have no
route yet.
:::

## Two records, two writers

The lattice of a repository is recorded in two places, and each has one writer.

| Record | Written by | Says |
| --- | --- | --- |
| The **declaration**, `.agents/truss/declaration.json` | The team | Which sets the repository intends to hold, the controller that holds each, the connections between them, and which workflows may run |
| A **descriptor**, in the plugin | The plugin's author | What one workflow reads, owns, and outputs, or which set one controller holds |

A descriptor makes a workflow or a controller available. Only the declaration puts it to
work. Installing a plugin is not choosing to run it.

The registry is these two records and nothing else. `truss` keeps no third store of the same
relation. The lock file described [below](#the-lock-file) is a copy of descriptors, not a
new source.

**Status: Settled.**

## The declaration file

The declaration is its own committed file, `.agents/truss/declaration.json`. It is JSON, with a
`$schema` URL that editors use to validate and complete it, and a `schemaVersion` integer.
`truss init` writes an empty one at the repository root, and `truss validate` checks it. The
[JSON Schema](https://cyberuni.github.io/cyber-truss/schemas/declaration.v1.json) checks its
shape; `truss validate` also checks every id against the installed descriptors.

The `.agents/truss/` folder holds every file of the repository's own that `truss` reads or
writes: the declaration, and the [lock file](#the-lock-file) beside it.

It has its own file because of who writes it. The team writes the declaration by hand, and
no plugin ever writes into it. Two other homes were rejected:

- **`.agents/universal-plugin.json`.** That file belongs to the universal-plugin CLI, which
  owns its schema and checks its fields. Only legacy plugins write entries into it, and
  those entries are supplier-written: each plugin's init skill records itself. Putting a
  team-written allowlist beside them would give one file two writers with opposite
  authority, owned by a third tool.
- **A `truss` key in `package.json`.** A key in the repository's own `package.json` ties the
  lattice to npm projects, and the lattice also applies to repositories with no
  `package.json`. A key in a dependency's `package.json` is discovery by marker, which the
  [explicit list](#discovery-and-resolution) replaced.

JSON has no comments. Each entry may carry a `description` field instead.

`truss` neither reads nor writes cyber-sdd's own settings. cyber-sdd keeps its role map in
its `sdd.controllers` and `sdd.workflows` settings, so a repository that declares
`sdd:spec-controller` in the declaration records the same fact twice. For `truss`, the
declaration is the only record. Whether cyber-sdd reads the declaration is cyber-sdd's
decision.

**Status: Settled.** The separate, team-written file is load-bearing. The exact path and the
JSON format can change cheaply until a repository adopts them.

## What the declaration holds

```json
{
  "$schema": "https://cyberuni.github.io/cyber-truss/schemas/declaration.v1.json",
  "schemaVersion": 1,
  "plugins": {
    "sdd": { "npm": "cyber-sdd-2" }
  },
  "artifactSets": {
    "spec": {
      "axis": "unit-of-change",
      "members": [".agents/spec/**/*.md", "**/*.feature"],
      "controller": "sdd:spec-controller"
    },
    "code": {
      "axis": "unit-of-change",
      "members": ["packages/*/src/**/*.ts"],
      "controller": "sdd:code-controller"
    },
    "agent": {
      "axis": "governance-target",
      "members": ["AGENTS.md", "packages/*/skills/**/SKILL.md"],
      "controller": "cyber-agentkit:skill-controller"
    },
    "typescript": {
      "axis": "governance-target",
      "members": ["**/*.ts"],
      "controller": "local:tsc"
    },
    "golden-corpus": {
      "axis": "governance-target",
      "description": "Curated eval cases taken from real use",
      "members": ["evals/golden/**/*.jsonl"],
      "controller": "cyber-agentkit:eval-controller",
      "pin": { "hash": "sha256:9f2c...e1" }
    }
  },
  "controllers": {
    "tsc": { "command": "pnpm typecheck" }
  },
  "workflows": [
    "sdd:implement-workflow",
    { "id": "cyber-agentkit:eval-workflow", "bind": { "corpus": "golden-corpus" } }
  ],
  "connections": [
    { "between": ["spec", "code"], "holds": "every criterion in spec is met by code" }
  ]
}
```

The `cyber-agentkit` ids are illustrative. No such descriptors exist.

### Artifact-sets

`artifactSets` is an object keyed by set name. Keying by name makes a duplicate set name
impossible, and gives every other entry a stable handle to refer to.

Each entry has three fields:

- `axis` is `unit-of-change` or `governance-target`. See
  [Two axes](/cyber-truss/model/artifact-sets/#two-axes).
- `members` is a list of globs. A set whose globs match nothing is valid, because declaring a
  set is an act of intent and it may be filled later.
- `controller` is the id of the controller that holds the set.

The controller is a field of the set, and there is no separate list of controllers in use.
A set has one controller, plus those of the sets that enclose it (see
[Between sets, within a set](/cyber-truss/model/controller/#between-sets-within-a-set)), so
one field per set keeps that rule structural. A controller is put to work by being named on
a set.

**Status: Settled.** Set names as the key shared by the declaration, descriptors, and
connections are load-bearing, and so is the controller as a field of the set.

### Workflows

`workflows` is a list of workflow ids, `<plugin>:<name>`. It is an allowlist: an installed
workflow that is not listed does not run. Each workflow's roles stay in its descriptor, so
the list holds ids and nothing else.

The list does not prevent write conflicts, and it does not pick one owner per set. Several
workflows may own one set. The set's [controller](/cyber-truss/model/controller/) sequences
their writes, and contradictory criteria resolve at the [join](/cyber-truss/model/join/).

A descriptor names sets in its plugin's vocabulary, and the repository names its own. They
match by identical name. Where they differ, the workflow entry is an object instead of a bare
id, and `bind` maps the descriptor's set name to the repository's. In the example,
`eval-workflow` reads a set its descriptor calls `corpus`, which this repository calls
`golden-corpus`. `bind` renames sets and never changes roles. A descriptor set name that is
neither declared nor bound fails validation, and the error names the set.

**Status: Settled.** The allowlist, rather than a denylist, is load-bearing. So is matching
descriptor set names by name, since every published descriptor encodes it. `bind` is
additive.

### Connections

`connections` is a top-level list, written by the team. Each entry names the two sets it
relates and what must hold between them. A connection is
[undirected](/cyber-truss/model/connections/#connections-are-undirected), so `between` is a
pair, not a source and a target. A connection that names an undeclared set fails
validation.

Workflows never absorb connections. Three reasons keep them apart:

- One relation has many traversals. The mission loop and backfill cross the same
  connection in opposite directions, so the connection cannot belong to either.
- [Selection step 6](/cyber-truss/model/workflow/#how-workflows-are-selected) raises an
  obligation against a set no declared workflow can restore. It needs the connections even
  where no workflow covers them.
- The [audit loop](/cyber-truss/model/connections/#a-missing-connection-is-found-outside-the-run)
  looks for connections nobody declared. It reads the connections, not the workflows.

A connection has no `degree` field. Nothing in the model reads a degree yet: a change dies out
at [selection step 3](/cyber-truss/model/workflow/#how-workflows-are-selected), where a
controller answers that its set already holds. What could read one is an
[open question](/cyber-truss/model/open-questions/#what-would-read-a-connections-degree).

**Status: Settled.** Connections as a list separate from workflows is load-bearing.

### Controllers no plugin supplies

A tool such as `tsc` or Biome is a
[controller](/cyber-truss/model/controller/#what-a-controller-is), and no plugin ships a
descriptor for it. The declaration may describe such a controller in its own `controllers`
object, keyed by name. A set refers to it as `local:<name>`. `local` is reserved and is
never a plugin name.

A local controller entry has no `holds` field. The set that names it is the only place the
pairing is recorded. The entry says how to run the controller, with `skill` or `command` as
in a [descriptor](#descriptor-fields).

Local controllers are not locked, since they are already in the repository.

**Status: Settled.** Additive, and `local` can be renamed before anyone uses it.

### Pins

Any set may carry an optional `pin`. It is either `{ "hash": "sha256:<hex>" }`, over the
sorted relative paths and bytes of the set's members, or `{ "version": "<string>" }` when
the data carries its own version. A pinned set whose members no longer match the pin is a
strain its controller reports. `truss` rewrites a pin only on an explicit command.

A golden eval corpus is an ordinary set with a pin, as in the example. Nothing in the
declaration is specific to it.

A pin belongs in the declaration, not in the [lock file](#the-lock-file). `truss sync`
rewrites the lock as a whole. Moving a pin is a team decision, and it should show in review.

**Status: Settled.** Optional and additive.

### Plugin names and npm packages

An id uses the plugin's manifest `name`, which can differ from its npm package name.
cyber-sdd's plugin is `sdd`, and its npm package is `cyber-sdd-2`. The optional `plugins`
object maps one to the other. With no entry, the npm package name is taken to equal the
plugin name.

Versions are not repeated here. The package's version comes from `package.json` and its
lockfile, and the resolved version goes in the lock file.

**Status: Settled.** Additive.

## Descriptors

A plugin ships one JSON file per workflow or controller, at a fixed location under the
plugin root:

```
<plugin root>/
  plugin.json
  skills/...
  truss/
    workflows/<name>.json
    controllers/<name>.json
```

The id is `<plugin.json name>:<file name without .json>`, so a name is never written twice.
The folder is the kind: there is no `kind` field, and no collective noun for workflows and
controllers. The `truss/` folder must be in the package's `files` list to reach npm
consumers.

`plugin.json` is not touched. The Agent Plugins manifest is closed, so a descriptor cannot be
a new component type. A pointer in the manifest's `extensions` object would also work, but
how some harnesses treat an unknown `extensions` namespace at load time is unverified. A file
in a folder no harness reads carries no such risk.

**Status: Settled.** The fixed location and the folder names are load-bearing, since every
published plugin encodes them.

### Descriptor fields

A workflow descriptor, `truss/workflows/implement-workflow.json`:

```json
{
  "$schema": "https://cyberuni.github.io/cyber-truss/schemas/workflow.v1.json",
  "schemaVersion": 1,
  "reads": ["spec"],
  "owns": ["code", "agent"],
  "outputs": [],
  "skill": "implement-workflow"
}
```

A controller descriptor, `truss/controllers/spec-controller.json`:

```json
{
  "$schema": "https://cyberuni.github.io/cyber-truss/schemas/controller.v1.json",
  "schemaVersion": 1,
  "holds": "spec",
  "skill": "spec-controller"
}
```

- `reads`, `owns`, and `outputs` are a workflow's
  [three roles](/cyber-truss/model/workflow/#three-roles), each a list of set names. The
  span is their union and is not repeated.
- `holds` names the set a controller is written for. A controller declares no `reads`,
  because the workflow passes it what it needs (see
  [The handoff](/cyber-truss/model/controller/#the-handoff)). The declaration's `controller`
  field decides which repository set the controller actually holds.
- `skill` names the skill in the same plugin that realizes the workflow or controller. A
  deterministic controller carries `command` instead. Neither is part of the lattice. They
  tell a runner what to call.

The other parameters a [workflow declares](/cyber-truss/model/workflow/#what-a-workflow-declares),
discharge, strain policy, and leash, are left out of version 1. Each is additive under
`schemaVersion`. Shape is covered [next](#workflow-shape).

**Status: Settled.** The role field names, and that each is a list of set names, are
load-bearing. `skill`, `command`, and later parameters are additive.

### Relation to cyber-sdd's front matter

cyber-sdd declares a workflow's roles in skill front matter, as `metadata.reads` and
`metadata.owns`, each a space-separated string. Descriptors keep those names, add
`outputs`, and live in the JSON files above instead of in front matter.

The front matter is not the home, for these reasons:

- **Not every workflow or controller is a skill.** A descriptor in `SKILL.md` cannot describe
  `tsc`.
- **Front matter `metadata` holds strings.** The parameters a descriptor will grow are
  structured and do not fit.
- **The third role is missing.** cyber-sdd has reads and owns, and the model also has
  output.
- **Reading descriptors should not mean reading every skill.** A fixed `truss/` folder is
  read without opening any `SKILL.md`. Its hash covers descriptor files only, so an edit to a
  skill's prose does not read as descriptor drift.

cyber-sdd keeps its front matter for its own lookup. Whether it generates its `truss/` files
from that front matter is cyber-sdd's decision.

**Status: Settled.** Front matter against a separate file is load-bearing.

## Workflow shape

A workflow's [shape](/cyber-truss/model/workflow/#what-a-workflow-declares) is the set of
connections it traverses. It is given by reference: a workflow names connections, and never
defines one.

In version 1 the shape is derived, not written. It is every declared connection with both
ends in the workflow's span. A later version may add an explicit `shape` to the descriptor,
in the plugin's set names, to narrow that to fewer connections.

A shape that names a connection the repository has not declared is a gap, and `truss`
reports it. It never creates the connection. Connections are the team's to declare.

**Status: Settled.**

## Discovery and resolution

`truss` finds plugins from an explicit list, never by scanning. The list is the set of
plugins the declaration's ids name. Each one is resolved against what is installed, and
its descriptors are read as data. `truss` never imports or runs plugin code to find them.

Routes are tried in order:

1. **npm.** Node resolution from the repository root finds `node_modules/<package>`, using
   the `plugins` map for the package name. This is the primary route, and the only one whose
   record already lives in the repository, in the package manager's lockfile.
2. **Claude Code's install record.** `plugins/installed_plugins.json` in Claude Code's config
   folder (`$CLAUDE_CONFIG_DIR`, or `~/.claude`) maps `<name>@<marketplace>` to install
   records, and a user-scope record gives the path of the one version in use. Project and
   local scope records are not read, since their shape is unverified. When two marketplaces
   install the same name, `truss` reports it rather than pick one.
3. **The lock file.** A plugin no route resolves is read from the
   [lock file](#the-lock-file).

Codex, Copilot CLI, and Cursor have no route, so a plugin they install is read from the
lock. Codex's plugin list and its `config.toml` give no install path, only a cache layout,
and reading a path off that layout is scanning by another name. Copilot CLI's install record
could not be verified, and Cursor documents none.

`truss` never scans a harness's plugin cache. Cache paths change with every version, and a
cache can hold several versions of one plugin, some of them stale.

**Status: Settled.** The explicit list, reading as data, and never scanning a cache are
load-bearing.

## The lock file

`truss` writes `.agents/truss/lock.json`, beside the declaration. It is committed, and
`truss` owns it. It is never inside the hand-edited declaration, never inside
`.agents/universal-plugin.json`, and never in a user or cache folder. The declaration and the
lock read as a pair, the way `package.json` and its lockfile do.

```json
{
  "lockfileVersion": 1,
  "plugins": {
    "sdd": {
      "version": "0.4.0",
      "route": { "kind": "npm", "locator": "cyber-sdd-2" },
      "descriptorHash": "sha256:4b1e...7a",
      "workflows": {
        "implement-workflow": { "reads": ["spec"], "owns": ["code", "agent"], "outputs": [], "skill": "implement-workflow" }
      },
      "controllers": {
        "spec-controller": { "holds": "spec", "skill": "spec-controller" },
        "code-controller": { "holds": "code", "skill": "code-controller" }
      }
    }
  }
}
```

There is one entry per plugin the declaration uses. An installed plugin the repository does
not use never enters the file.

- `version` is the plugin's resolved version.
- `route` is how the plugin was resolved. `kind` is `npm` or `claude-code`. `locator` is what that route looks the plugin up by: an npm package name,
  or a marketplace install key where it differs from the manifest name. It is never an
  absolute path, which differs per machine.
- `descriptorHash` is a sha256 over the sorted relative paths and bytes of the files under
  the plugin's `truss/` folder. Hashing the descriptor files, not the plugin directory,
  gives the same value on every route.
- `workflows` and `controllers` are the plugin's descriptors, copied in.

The copied descriptors let `truss` run from the lock alone, with nothing installed, as in CI
or on a fresh clone. A hash alone would show that something changed, not what a workflow
reads. The lock copies every descriptor a used plugin ships, not only the enabled ones: the
hash covers the whole `truss/` folder, and enabling another workflow of a locked plugin stays
an edit to the declaration alone.

### One writer

`truss sync` is the only command that writes the lock. It records each declared plugin
installed here, keeps the entry of one that is not installed here, drops one the declaration
no longer names, and writes nothing when any plugin has a problem.

Every other command reads the lock and never writes it. For each plugin the declaration
names:

| Installed here | In the lock | Result |
| --- | --- | --- |
| Yes, same `descriptorHash` | Yes | The installed descriptors |
| Yes, different `descriptorHash` | Yes | Drift: reported, and neither copy is used |
| Yes | No | The installed descriptors, reported as not in the lock |
| No | Yes | The lock's copy |
| No | No | Reported as unresolved |

A locked plugin the declaration no longer names is reported too. Each report names
`truss sync` as the fix. After a plugin upgrade, the lock's diff in review shows what its
workflows now read and own.

A command that rewrote the lock as it read would overwrite the lock with whatever is
installed, which is the silent choice drift reporting exists to prevent, and a CI check
could never fail on drift.

**Status: Settled.** The separate, `truss`-owned file, copying the descriptors in, and
`truss sync` as its one writer are load-bearing. The entry fields and the command's name are
cheap to change.
