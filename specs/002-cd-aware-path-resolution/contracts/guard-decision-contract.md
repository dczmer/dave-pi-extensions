# Guard Decision Contract: cd-aware path resolution

This feature changes one observable behavior of the pi-gate bash guard:
*which absolute path* a relative path in a chained command is classified
against. This document captures the resulting decision contract. It is an
internal contract between the extension and its tests; no external API
changes.

## Inputs

| Input | Description |
|-------|-------------|
| `command` | Raw bash command string from the bash tool call |
| `cwd` | Session working directory at invocation time |
| `configResult` | Merged pi-gate configuration (fake in tests) |
| `ctx` | Pi extension context (UI prompt/notify surface) |

## Outputs (unchanged set)

`checkBashCommand` still resolves to one of: **allow** (`true`), **deny**
(`false`), **prompt** (user confirm for file access / command approval), or
**judge/manual escalation** for unparseable or untrackable-cwd commands.

## Contract Rules

| Rule | Statement pattern | File-path classification | Decision behavior |
|------|-------------------|--------------------------|-------------------|
| R1 | Statement before any `cd` | Resolved against session `cwd` | Unchanged from current behavior |
| R2 | Statement after a statically resolvable `cd` | Resolved against the tracked effective cwd | Prompt/allow applies to the *actual* target file |
| R3 | Plain `cd` statement itself | Bash-allow matched as today; the `cd` update applies only to subsequent statements | Unchanged |
| R4 | `cd` target dynamic / `cd -` / `pushd` / `popd` / `cd` in subshell or statement group | None — evaluation stops | Whole command escalated to judge/manual-approval path |
| R5 | `cd` inside command expansion `$(…)` | Outer effective cwd unchanged | Unchanged (no escalation) |
| R6 | Classification of a resolved path (project vs external, allowlist matching) | — | Unchanged; only the resolution base changes |

## Regression Cases (normative)

| Command (session cwd `/home/dave/source/dave-pi-extensions`) | Expected resolution |
|--------------------------------------------------------------|---------------------|
| `cd test && touch ../README.md` | `…/dave-pi-extensions/README.md` (project; no prompt) |
| `cd /tmp && touch file.txt` | `/tmp/file.txt` (external; prompt/config rules apply) |
| `touch ./README.md && cd /tmp && touch file.txt` | `./README.md` → project; `file.txt` → `/tmp/file.txt` |
| `cd ~/projects && touch x.txt` | `$HOME/projects/x.txt` |
| `cd && touch x.txt` | `$HOME/x.txt` |
| `cd "$(pwd)" && touch x.txt` | Judge/manual escalation |
| `cd - && touch x.txt` | Judge/manual escalation |
| `pushd /tmp && touch x.txt` | Judge/manual escalation |
