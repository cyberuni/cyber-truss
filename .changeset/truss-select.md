---
"cyber-truss": minor
---

Add `truss select [paths...] [--set <name>] [--base <ref>]`, which lists the workflows a change runs and the controller of each set it touched, and runs nothing. A touched path falls in every set whose `members` match it. Every enabled workflow with a role for one of those sets is selected, with that role (`reads`, `owns`, `outputs`), through its `bind`. With no paths it uses the working tree against `HEAD`, untracked files included, or `<ref>...HEAD` under `--base`. `--set` names a set directly. A path in no declared set, and an affected set no enabled workflow has a role for, are listed as gaps.
