---
title: CLI
description: The truss command
---

The binary is `truss`. It follows the
[10 agent-CLI principles](https://github.com/kunchenguid/axi#the-10-principles):
structured output on demand, definitive empty states, and exit codes a caller can
branch on.

## Global options

| Option | Effect |
| --- | --- |
| `--json` | Emit JSON instead of human-readable text |
| `-v, --version` | Print the version and exit `0` |
| `-h, --help` | Print usage and exit `0` |

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success, including `--help` and `--version` |
| `1` | The command ran and failed |
| `2` | Usage error: unknown flag or subcommand |

## Commands

Each command reads the [declaration](/cyber-truss/model/declaration/) at
`.agents/truss/declaration.json`, found by walking up from the current folder to the
repository root.

| Command | Does |
| --- | --- |
| `truss init [--print]` | Writes an empty declaration at the repository root. Refuses to overwrite one. |
| `truss validate` | Checks the declaration against its schema and the descriptors its plugins supply. |
| `truss descriptors` | Lists the workflow and controller descriptors the declared plugins ship. |
| `truss sync` | Writes the [lock file](/cyber-truss/model/declaration/#the-lock-file). The only command that does. |
| `truss select [paths...] [--set <name>] [--base <ref>]` | Lists the workflows a change runs and the controller of each set it touched. Runs nothing. |

Every command except `truss sync` reads the lock and never writes it. A problem with a
plugin or descriptor is listed with the result, and the command exits `1`.

### truss select

`truss select` answers *what runs for this change*. A touched path falls in every set whose
`members` match it. Every enabled workflow with a role for one of those sets is selected,
with the role the set has in it: `reads`, `owns`, or `outputs`. A `bind` maps the
workflow's set names to the repository's. The lookup reads declarations only, as the
[model](/cyber-truss/model/workflow/#every-workflow-over-the-set-picks-the-change-up)
requires.

- Paths are given relative to the current folder and reported relative to the repository
  root. With none, the change is the working tree against `HEAD`, untracked files included.
  `--base <ref>` takes `<ref>...HEAD` instead, as a pull request sees it.
- `--set <name>` names a set directly, for a question asked before anything is edited, or
  for a set whose members match nothing yet. An undeclared name is a usage error.
- A path in no declared set, and an affected set no enabled workflow has a role for, are
  listed under `gaps` rather than dropped.
