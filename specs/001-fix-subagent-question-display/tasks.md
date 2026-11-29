---
description: 'Task list for Fix Subagent Supervisor Question Visibility'
---

# Tasks: Fix Subagent Supervisor Question Visibility

**Input**: Design documents from `/specs/001-fix-subagent-question-display/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/contact-supervisor-tool.md, quickstart.md

**Tests**: Included — the spec requires unit tests (FR-008) and the constitution mandates "Tests are Truth". Tests are written FIRST (TDD) per story.

**Organization**: Tasks grouped by user story. Both stories modify the same two files (`extensions/subagent/child-extension.ts`, `test/extensions/subagent/child-extension.test.ts`), so stories are executed sequentially, not in parallel.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Establish a green baseline before changing code. No new files, directories, or dependencies are needed — the repo structure already matches plan.md.

- [x] T001 Run `npm test` and confirm the existing suite is green as a baseline; record the passing test count for comparison after the change

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: None. `contact_supervisor` is a self-contained tool in `extensions/subagent/child-extension.ts` with no shared infrastructure dependencies. Story work can begin immediately after Phase 1.

**Checkpoint**: Baseline green — user story implementation can begin

---

## Phase 3: User Story 1 - Supervisor Sees the Subagent's Question (Priority: P1) 🎯 MVP

**Goal**: The dialog shown to the supervisor displays the full question text (including multi-line questions) instead of an empty input.

**Independent Test**: Dispatch a subagent that calls `contact_supervisor` with a multi-line question (quickstart.md Scenario 2) and verify the dialog renders the full question text; unit tests assert the question is passed in the `title` argument of `ctx.ui.input`.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [x] T002 [US1] Create `test/extensions/subagent/child-extension.test.ts`: import the default export from `../../../extensions/subagent/child-extension.ts`, invoke it with a fake `ExtensionAPI` (`registerTool: mock.fn()`), capture the registered tool, and write failing tests asserting (a) `execute` with a non-empty question calls `ctx.ui.input` with the full question embedded in the **title** argument (per research.md Decision 1 and data-model.md `Supervisor Question.question`, including a multi-line question preserved intact), and (b) `execute` with `hasUI: false` returns `No supervisor channel available.` without calling `ui.input` (regression guard). Use `node:test` + `node:assert` + `mock.fn` only — no filesystem, no `process.env` (constitution III).

### Implementation for User Story 1

- [x] T003 [US1] In `extensions/subagent/child-extension.ts`, change the `execute` body to pass the question in the title argument: `ctx.ui.input(\`Subagent asks: ${params.question}\`, 'Type your answer')`— the placeholder carries only hint text and must not carry essential content (data-model.md`Supervisor Question.question`; contracts/contact-supervisor-tool.md "User-facing dialog contract")
- [x] T004 [US1] Run `npm test -- --test-name-pattern` (or full `npm test`) and confirm the new US1 tests pass and the baseline count from T001 is unchanged for all pre-existing tests

**Checkpoint**: User Story 1 complete — supervisor dialogs show the full question; verifiable independently via quickstart.md Scenario 2 step 3

---

## Phase 4: User Story 2 - No-Answer Is Distinguishable from a Real Answer (Priority: P2)

**Goal**: Dismissed dialogs and empty/whitespace submissions return one explicit "no answer" result; blank questions are rejected without a dialog; real answers keep the `Supervisor reply: <answer>` format.

**Independent Test**: Unit tests drive `execute` with `ui.input` mocks returning a real answer, `undefined`, `''`, and whitespace-only, plus blank-question inputs, asserting the three distinct outcomes in the contracts/contact-supervisor-tool.md result contract.

### Tests for User Story 2 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [x] T005 [US2] Extend `test/extensions/subagent/child-extension.test.ts` with failing tests for the three-outcome reply model in data-model.md `Supervisor Reply`: (a) non-empty submission → result starts with `Supervisor reply: ` followed by the non-empty answer; (b) dismissed (`undefined`) → explicit "no answer" result with guidance to proceed autonomously and a warning not to treat it as confirmation, containing NO `Supervisor reply:` prefix; (c) empty string submission → identical "no answer" result; (d) whitespace-only submission → identical "no answer" result; (e) empty and whitespace-only `question` → error result stating a non-empty question is required, with `ui.input` NOT called (data-model.md `Supervisor Question.question` validation: non-empty after `trim()`)

### Implementation for User Story 2

- [x] T006 [US2] In `extensions/subagent/child-extension.ts` `execute`: (a) before any UI call, reject empty/whitespace-only `params.question` with an error result per data-model.md `Supervisor Question.question`; (b) after `ui.input`, map `undefined`, `''`, and whitespace-only answers to the single unified "no answer" result per data-model.md `Supervisor Reply` outcome "No answer" (states no answer was provided, instructs the child to proceed autonomously with best judgment, warns not to treat it as confirmation or approval — contracts/contact-supervisor-tool.md outcome #2); (c) return `Supervisor reply: ${answer}` only for non-empty answers, preserving the success path (contracts/contact-supervisor-tool.md outcome #1)
- [x] T007 [US2] Run full `npm test` and confirm all US1 and US2 tests pass and no pre-existing test regressed (compare against T001 baseline count)

**Checkpoint**: User Stories 1 and 2 both work; the reply contract's three outcomes are all covered by passing tests

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: Quality gates and end-to-end validation

- [x] T008 [P] Run `npm run typecheck` and `npx eslint .` — both must pass
- [x] T009 [P] Run `npm run format:check` — must pass
- [x] T010 Run the manual smoke test in quickstart.md Scenario 2 (dispatch a worker subagent that calls `contact_supervisor` with a multi-line question; verify the question renders, an empty submit yields a "no answer" report, and a real answer yields `Supervisor reply: <answer>`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **User Story 1 (Phase 3)**: Depends on Phase 1 baseline
- **User Story 2 (Phase 4)**: Depends on US1 completion — both stories edit the same two files, so they cannot run in parallel; TDD within each story (tests fail → implement → pass)
- **Polish (Phase 5)**: Depends on US1 + US2

### User Story Dependencies

- **US1 (P1)**: Independent — delivers the MVP (question visibility)
- **US2 (P2)**: Logically independent behavior, but shares the same `execute` body and test file as US1; implement sequentially after US1

### Within Each User Story

- Tests MUST be written and FAIL before implementation (T002 → T003; T005 → T006)
- Verification task closes each story (T004, T007)

### Parallel Opportunities

- Only the Polish-phase quality gates (T008, T009) are parallelizable
- Story phases are sequential due to shared files — intentional (smallest diff, single module)

---

## Parallel Example

```bash
# Polish phase only — independent quality gates:
Task: "Run npm run typecheck and npx eslint ."
Task: "Run npm run format:check"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. T001 baseline → T002 failing tests → T003 fix → T004 verify
2. **STOP and VALIDATE**: quickstart.md Scenario 2 step 3 — dialog shows the question
3. This alone fixes the primary defect (invisible question)

### Incremental Delivery

1. US1 → question visible (MVP)
2. US2 → unambiguous no-answer semantics + blank-question rejection
3. Polish → full quality gates + manual smoke test

---

## Notes

- [Story] labels map to spec.md user stories: US1 = "Supervisor Sees the Subagent's Question", US2 = "No-Answer Is Distinguishable from a Real Answer"
- All constrained fields are cited to data-model.md: `Supervisor Question.question` (T005, T006) and `Supervisor Reply` outcomes (T005, T006); T003 cites the question-placement rule
- No new dependencies; no fs/env access in tests (constitution III, V)
- Upstream pi fix (render `placeholder` in `ExtensionInputComponent`) is out of scope — report separately (research.md)

---

## Phase 6: Convergence

- [x] T011 Run `npx prettier --write` on the feature-owned markdown artifacts (`specs/001-fix-subagent-question-display/**/*.md`, `tasks/001_subagent-question-invisible.md`) and verify `npm run format:check` reports no remaining failures attributable to this feature per SC-005 (partial). Note: 13 other flagged files (`.specify/`, `plans/`, `README.md`, `tasks/templates/`) are pre-existing failures outside this feature's scope (Constitution II) — surface them for a separate cleanup task, do not format them here
- [x] T012 Add a TSDoc comment block to the default-exported extension function in `extensions/subagent/child-extension.ts` (currently the module doc sits above the imports, detached from the export; see `extensions/pi-gate/index.ts` for the convention) per the constitution's exported-function TSDoc requirement (contradicts)

---

## Phase 7: Convergence

- [x] T013 Run `npx prettier --write specs/001-fix-subagent-question-display/tasks.md` (prettier normalizes task markers to lowercase `[x]`; the T011/T012 marks were written uppercase `[X]`) and verify `npm run format:check` flags no feature-owned files per SC-005 (partial)
