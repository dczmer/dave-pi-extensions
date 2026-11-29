# Implementation Plan: Fix Subagent Supervisor Question Visibility

**Branch**: `001-fix-subagent-question-display` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-fix-subagent-question-display/spec.md`

## Summary

Fix two defects in the subagent extension's `contact_supervisor` tool:

1. **Invisible question**: `execute` passes the question as the `placeholder`
   argument of `ctx.ui.input('Subagent asks', params.question)`, but pi's
   `ExtensionInputComponent` never renders the placeholder
   (`constructor(title, _placeholder, …)` — parameter unused). Fix: embed the
   question in the **title** argument instead.
2. **Empty-answer ambiguity**: only `undefined` (dismissed) is handled; an
   empty submit returns `Supervisor reply: ` with an empty payload,
   indistinguishable from a real answer. Fix: unify dismissed, empty, and
   whitespace-only submissions into one explicit "no answer" result with
   guidance for the child; additionally reject empty/whitespace-only questions
   without showing a dialog.

Changes are confined to `extensions/subagent/child-extension.ts` (fix) and a
new `test/extensions/subagent/child-extension.test.ts` (coverage). The parent
relay chain (`runner.ts` → TUI) forwards question text intact and needs no
changes.

## Technical Context

**Language/Version**: TypeScript (Node.js, ESM), per repo `package.json`
**Primary Dependencies**: `@earendil-works/pi-coding-agent` (ExtensionAPI), `typebox` — both already present
**Storage**: N/A
**Testing**: `node:test` + `node:assert` (repo standard, see `test/extensions/subagent/runner.test.ts`)
**Target Platform**: pi interactive TUI sessions (any OS running pi)
**Project Type**: pi extension package (library of TUI extensions)
**Performance Goals**: N/A — single dialog interaction, no hot path
**Constraints**: No new dependencies; tests must not touch the filesystem or `process.env` for this module (pure logic, mocked `ctx.ui`)
**Scale/Scope**: One tool definition (~40 lines) + one new test file

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Principle                            | Assessment                                                                                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Simplicity First (YAGNI)          | PASS — three small behavior changes inside one existing `execute` body; no new abstractions                                                                            |
| II. Surgical Changes                 | PASS — touches only `child-extension.ts` + its new test file; `runner.ts`, widget, and other subagent modules untouched; upstream pi fix explicitly out of scope       |
| III. Test Isolation (NON-NEGOTIABLE) | PASS — tool logic is pure given a fake `ctx`; tests use `mock.fn` for `ui.input`, no fs, no `process.env`, no config loading                                           |
| IV. Tests Are Truth                  | PASS — new `child-extension.test.ts` covers all three reply outcomes plus blank-question rejection; full quality gates (`npm test`, typecheck, lint, format) must pass |
| V. Minimal Dependencies              | PASS — no new dependencies                                                                                                                                             |

No violations. No Complexity Tracking entries needed.

## Project Structure

### Documentation (this feature)

```text
specs/001-fix-subagent-question-display/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   └── contact-supervisor-tool.md
└── checklists/
    └── requirements.md  # From /speckit.specify
```

### Source Code (repository root)

```text
extensions/subagent/
└── child-extension.ts   # ONLY file modified: contact_supervisor execute body

test/extensions/subagent/
└── child-extension.test.ts  # NEW: unit tests for the tool
```

**Structure Decision**: Single-project layout already established by the repo
(`extensions/` + mirrored `test/extensions/`). The fix lives in the existing
`child-extension.ts`; tests go in the mirrored test directory per AGENTS.md
test-placement rules. No other directories are touched.

## Phase 0: Research

See [research.md](research.md). Summary of resolved decisions:

- **Question placement**: title argument (`ctx.ui.input(\`Subagent asks: ${question}\`, …)`), per the ticket's RCA recommendation. The placeholder argument is provably discarded by pi's `ExtensionInputComponent`.
- **No-answer semantics**: dismissed (`undefined`), empty string, and whitespace-only submissions all map to one identical explicit "no answer" result; non-empty answers keep the `Supervisor reply: <answer>` format.
- **Blank-question rejection**: validated before any UI call; child gets a clear error, no dialog shown.

## Phase 1: Design

- [data-model.md](data-model.md) — Supervisor Question / Supervisor Reply entities and the three-outcome reply state model.
- [contracts/contact-supervisor-tool.md](contracts/contact-supervisor-tool.md) — the `contact_supervisor` tool contract (parameters, result outcomes, child-visible result text).
- [quickstart.md](quickstart.md) — runnable validation scenarios.

## Constitution Check (Post-Design)

Re-evaluated after Phase 1: design adds no new files beyond the one test file,
no new dependencies, no new interfaces beyond the documented tool contract.
All gates remain PASS.
