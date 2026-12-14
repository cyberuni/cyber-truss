---
"cyber-truss": minor
---

Add `truss sync` and the lock file `.agents/truss/lock.json`. `truss sync` is the only command that writes the lock: for each plugin the declaration names, it records the resolved version and route, a sha256 of the plugin's `truss/` files, and a copy of every descriptor it ships; it keeps the entry of a plugin not installed here, drops one the declaration no longer names, and writes nothing when any plugin has a problem. `truss descriptors` and `truss validate` read the lock and never write it: they read a plugin that is not installed from the lock, and report a plugin whose installed descriptors differ from the lock, an installed plugin the lock does not record, and a locked plugin the declaration no longer names, each with `truss sync` as the fix.

A declared plugin npm does not find now resolves through Claude Code's user install record (`plugins/installed_plugins.json` under `$CLAUDE_CONFIG_DIR` or `~/.claude`), and is locked with the route `claude-code` and its `<name>@<marketplace>` key. Codex and Copilot CLI have no route; a plugin they install is read from the lock.
