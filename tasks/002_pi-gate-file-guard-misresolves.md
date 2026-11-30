---
title: "pi-gate: file guard misresolves relative paths in commands chained after 'cd'"
type: bug
state: open
author: Dave Czmer
created: 2026-11-29
updated: 2026-11-29
priority: medium
tags: [pi-gate]
---

# pi-gate: file guard misresolves relative paths in commands chained after 'cd'

## Summary
The pi-gate external-file guard resolves every statement in a chained bash
command against the session's original cwd, ignoring `cd` statements. A
relative path used after a `cd` is therefore resolved (and prompted for)
against the wrong directory, so the user approves or denies access to a file
that is not the one the command will actually touch.

## Steps to Reproduce
1. Start a pi session with cwd `/home/dave/source/dave-pi-extensions`.
2. Run the bash tool with:
   `cd /home/dave/source/dave-pi-extensions/test && touch ../README.md`
3. Observe the file-access prompt for the `touch` path.

## Expected Behavior
`../README.md` is resolved against the effective cwd after the `cd`, i.e.
`/home/dave/source/dave-pi-extensions/README.md`, which is classified as a
project path and allowed without a prompt.

## Actual Behavior
`../README.md` is resolved against the original cwd
(`/home/dave/source/dave-pi-extensions`), yielding
`/home/dave/source/README.md`. The user is prompted to allow access to a
nonexistent external path, while the actual target
(`/home/dave/source/dave-pi-extensions/README.md`) is a project file that
should not have prompted at all.

Root cause (verified by reading the code):
`checkBashCommand` in `extensions/pi-gate/bash-guard.ts` splits the command
into statements and calls `checkSingleCommand(entry.text, cwd, ...)` with
the same unmodified `cwd` for every statement. No statement updates the
effective working directory, and neither `extractPathsFromAST` nor
`extractPathsFromCommand` treats `cd` specially. Relative paths are
resolved in `normalizePath(filePath, cwd)` (`extensions/pi-gate/guards.ts`),
which joins them to that stale cwd.

## Environment
repo dave-pi-extensions @ 81cb60b (pi-gate last touched in 9fb59a0),
Linux, bash AST parser from `src/bash-parser.ts`.

## Evidence
Reading `extensions/pi-gate/bash-guard.ts:236`: the loop over statement
entries passes the loop-invariant `cwd` to `checkSingleCommand` for every
statement, including ones following a `cd`.

## Open Questions
- Desired handling for `cd` targets that are relative, use `~`, or fail
  (`cd` to a nonexistent dir): track optimistically, or fall back to the
  judge/manual-approval path?
- Should `pushd`/`popd` and subshell-scoped `cd` be tracked too, or only
  plain `cd`?
- Should a multi-statement command whose cwd cannot be statically tracked
  be handed to the judge instead of mis-resolved?

## Links
