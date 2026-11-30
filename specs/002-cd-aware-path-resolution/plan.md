# Implementation Plan: cd-aware path resolution for pi-gate file guard

**Branch**: `002-cd-aware-path-resolution` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-cd-aware-path-resolution/spec.md`

## Summary

Fix the pi-gate bash guard so that relative file paths in chained commands are
resolved against the working directory in effect at each statement, not the
session's original cwd. Approach: track an effective cwd across the statement
entries in `checkBashCommand`, updating it when a statement is a statically
resolvable plain `cd`, and escalating the command to the judge/manual-approval
path when the cwd cannot be statically determined (dynamic `cd` target,
`cd -`, `pushd`/`popd`, or `cd` inside a subshell/statement group).

## Technical Context

**Language/Version**: TypeScript (Node.js, ESM with `.ts` extension imports)

**Primary Dependencies**: `bash-parser` (via `src/bash-parser.ts` wrapper) — no new dependencies

**Storage**: N/A

**Testing**: `node --test` (node:test), run via `npm test`; tests in `test/extensions/pi-gate/`

**Target Platform**: Linux, pi coding-agent extension runtime

**Project Type**: pi extension (agent guardrail)

**Performance Goals**: Guard evaluation remains per-tool-call interactive; no measurable change expected (cwd tracking is O(1) per statement)

**Constraints**: No new dependencies (Constitution V); surgical change limited to `extensions/pi-gate/bash-guard.ts` plus its tests (Constitution II); test isolation per Constitution III (fake `ConfigResult` via `createConfigResult`, no `process.env` mutation)

**Scale/Scope**: Single bug fix to one guard module; ~1 helper function + loop change

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Evidence |
|-----------|--------|----------|
| I. Simplicity First (YAGNI) | PASS | One helper + a loop-local variable; untrackable constructs escalate instead of adding pushd/popd/subshell tracking machinery |
| II. Surgical Changes | PASS | Touches only `extensions/pi-gate/bash-guard.ts` and `test/extensions/pi-gate/bash-guard.test.ts` (plus shared test utils if needed) |
| III. Test Isolation | PASS | New tests reuse existing `createConfigResult` fake-config helper and tempfs patterns; no env mutation |
| IV. Tests Are Truth | PASS | Definition of done includes `npm test`, `npm run typecheck`, `npx eslint .`, `npm run format:check` all passing with the bug's repro as a regression test |
| V. Minimal Dependencies | PASS | Reuses the existing `bash-parser` AST wrapper; zero new dependencies |

No violations — Complexity Tracking table omitted.

## Project Structure

### Documentation (this feature)

```text
specs/002-cd-aware-path-resolution/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   └── guard-decision-contract.md
└── tasks.md             # Phase 2 output (/speckit.tasks — NOT created here)
```

### Source Code (repository root)

```text
extensions/pi-gate/
└── bash-guard.ts        # checkBashCommand: add effective-cwd tracking;
                         # new helper to resolve cd targets (exported for tests)

test/extensions/pi-gate/
├── bash-guard.test.ts   # regression tests: repro case + acceptance scenarios
└── utils/               # existing helpers (createConfigResult, tempfs)
```

**Structure Decision**: Existing single-extension layout; no new directories.
The fix is confined to `bash-guard.ts` because `parseStatementEntries` already
yields ordered statement entries with AST nodes — tracking cwd in the
`checkBashCommand` loop is the smallest change that works.

## Phase 0: Research

All Technical Context fields were resolvable from the repository; no external
NEEDS CLARIFICATION remained. Findings are consolidated in
[research.md](research.md), including the cd-target resolution decision,
untrackable-construct handling, and subshell semantics.

## Phase 1: Design

- [data-model.md](data-model.md) — effective-cwd state and cd-resolution result model
- [contracts/guard-decision-contract.md](contracts/guard-decision-contract.md) — observable decision contract for command evaluation
- [quickstart.md](quickstart.md) — runnable validation scenarios (repro before/after + test commands)

## Constitution Check (post-design)

Re-evaluated after Phase 1 design: all five gates still PASS. The design adds
one small resolution helper and a loop variable, introduces no new
dependencies, and confines edits to the two named files. No complexity
justifications required.
