# cyber-truss

The convergence layer. It holds a repository in its settled state across every change.

> **Early stage.** Run `truss --help` for the commands that exist; no skills have shipped
> yet. The design is recorded on the [docs site](https://cyberuni.github.io/cyber-truss/).

This package ships three things:

- the `truss` CLI
- an agent plugin for Claude Code, Cursor, Codex, and Copilot CLI
- a small library entry that exposes the CLI's building blocks

It is part of [cyber-civitas](https://cyber-civitas.github.io), where it is the process layer.
The concept it implements is [the lattice](https://cyberuni.github.io/cyber-truss/model/lattice/).

## Install

Requires Node.js 22 or later.

```sh
npm install -g cyber-truss
```

Or run it without installing:

```sh
npx cyber-truss --version
```

## CLI

The binary is `truss`.

```sh
truss --help
truss --version
truss --json <command>   # structured output
```

| Exit code | Meaning |
| --- | --- |
| `0` | Success, including `--help` and `--version` |
| `1` | The command ran and failed |
| `2` | Usage error: unknown flag or subcommand |

`dist/cli.js` bundles its dependencies. It runs from an installed plugin directory that has
no `node_modules`.

## Plugin

The package root is the plugin root. The tarball ships `plugin.json` and a manifest for each
vendor.

```sh
# Claude Code
/plugin marketplace add cyberuni/cyber-truss
/plugin install cyber-truss
```

## Library

The package entry exports the pieces the CLI is built from:

| Export | What it does |
| --- | --- |
| `createProgram(version?)` | Builds a fresh Commander program with the global options |
| `output(data, readable)` | Prints `data` as JSON under `--json`, otherwise prints the string `readable()` returns |
| `printEmpty(entity)` | Prints an empty state that names what was empty |
| `getOutputFormat()`, `setOutputFormat(format)` | Read or set the output format (`OutputFormat`: `'text'` or `'json'`) |
| `TrussError` | An error that carries an exit code |
| `renderCliError(error)`, `exitCodeFor(error)` | Render an error and pick its exit code |
| `EXIT_OK`, `EXIT_FAILURE`, `EXIT_USAGE` | The exit codes `0`, `1`, and `2` |
| `readPackageVersion()` | Reads the version from `package.json` at runtime |

`commander` stays an external dependency of the library entry, so a consumer that also uses
it shares one copy.

## Documentation

<https://cyberuni.github.io/cyber-truss>

## License

[MIT](https://github.com/cyberuni/cyber-truss/blob/main/license)
