# Tasks: cd-aware path resolution for pi-gate file guard

**Input**: Design documents from `/specs/002-cd-aware-path-resolution/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/guard-decision-contract.md, quickstart.md

**Tests**: Included — the spec's success criteria (SC-001/SC-003) require regression tests, and Constitution IV makes executed tests the definition of done.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Source: `extensions/pi-gate/bash-guard.ts`
- Tests: `test/extensions/pi-gate/bash-guard.test.ts` (+ existing helpers in `test/extensions/pi-gate/utils/`)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Establish a green baseline before touching guard code

- [ ] T001 Run `npm test` and `npm run typecheck` at the repo root to confirm a green baseline; record any pre-existing failures so they are not mistaken for regressions

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: None required — per plan.md and Constitution I/II the change is confined to `extensions/pi-gate/bash-guard.ts` and its test file; no shared infrastructure needs to be built before the user stories.

**Checkpoint**: Proceed directly to user stories after Phase 1.

---

## Phase 3: User Story 1 - Correct classification of paths after a cd (Priority: P1) 🎯 MVP

**Goal**: Relative file paths in statements following a statically resolvable plain `cd` are classified against the effective working directory, so the guard prompts for (or auto-allows) the file the command will actually touch.

**Independent Test**: The bug repro — session cwd `/home/dave/source/dave-pi-extensions`, command `cd /home/dave/source/dave-pi-extensions/test && touch ../README.md` — resolves to the project README with no file-access prompt (spec US1 acceptance scenario 1, contract rule R2).

### Tests for User Story 1

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [ ] T002 [US1] Add failing regression tests to `test/extensions/pi-gate/bash-guard.test.ts` for contract rules R1–R3 from `contracts/guard-decision-contract.md`: (a) repro case `cd test && touch ../README.md` classifies the project README with no prompt; (b) `cd /tmp && touch file.txt` resolves to `/tmp/file.txt`; (c) `touch ./README.md && cd /tmp && touch file.txt` resolves `./README.md` against the session cwd and `file.txt` against `/tmp`; (d) `cd a && cd b/c && touch ../x` composes relative cd steps. Use the existing `createConfigResult` fake-config helper; no `process.env` mutation (Constitution III)

### Implementation for User Story 1

- [ ] T003 [US1] Implement effective-cwd tracking in `checkBashCommand` in `extensions/pi-gate/bash-guard.ts`: initialize an `effectiveCwd` from the session `cwd` and pass it (not the loop-invariant `cwd`) to `checkSingleCommand` per statement. Model the state per `EffectiveWorkingDirectory` in `data-model.md`: initial value = session cwd; statements before the first `cd` resolve against the initial value; updates compose across chained relative `cd`s
- [ ] T004 [US1] Add an exported helper (with TSDoc/JSDoc per repo convention) in `extensions/pi-gate/bash-guard.ts` that classifies a statement entry's cwd impact and resolves statically resolvable plain-`cd` targets (absolute and relative, including `..`) against the current effective cwd, normalizing to an absolute path per `CdResolution.resolvable(dir)` in `data-model.md`. Plain `cd` statements are evaluated with the pre-`cd` cwd; the update applies only to subsequent statements (contract rule R3)
- [ ] T005 [US1] Run `npm test` and confirm the T002 tests pass and no prior tests regress

**Checkpoint**: At this point, User Story 1 is fully functional — the repro case produces no prompt, and absolute/relative `cd` targets track correctly.

---

## Phase 4: User Story 2 - Safe fallback when the cwd cannot be statically tracked (Priority: P2)

**Goal**: Commands whose effective cwd cannot be statically determined escalate to the judge/manual-approval path instead of silently mis-resolving relative paths (spec FR-004 / SC-003).

**Independent Test**: Submit `cd "$(pwd)" && touch ./README.md` and verify the command is routed to the judge/manual-approval path rather than classified against the stale cwd (spec US2 acceptance scenario 1, contract rule R4).

### Tests for User Story 2

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [ ] T006 [US2] Add failing tests to `test/extensions/pi-gate/bash-guard.test.ts` for contract rule R4: (a) `cd "$(pwd)" && touch x.txt` (dynamic target) escalates; (b) `cd - && touch x.txt` escalates; (c) `pushd /tmp && touch x.txt` escalates; (d) `popd && touch x.txt` escalates; (e) a `cd` inside a subshell/statement-group node escalates. Each test asserts the judge path is invoked (inject a fake completer via existing `BashGuardOptions`) and that per-statement path classification is NOT attempted against a stale cwd

### Implementation for User Story 2

- [ ] T007 [US2] Extend the cwd-impact helper from T004 in `extensions/pi-gate/bash-guard.ts` to return `CdResolution.untrackable` (per `data-model.md`) for: `cd` targets containing any expansion/substitution/glob, `cd -`, `pushd`/`popd`, and `cd` statements flagged as occurring under a `Subshell`/statement-group node. In `checkBashCommand`, on `untrackable` stop per-statement evaluation and escalate the whole original command to the judge/manual-approval path, mirroring the existing unparseable-command fallback (research.md Decision 3)
- [ ] T008 [US2] Extend `parseStatementEntries` in `extensions/pi-gate/bash-guard.ts` to mark entries that appear under `Subshell` or statement-group nodes so the helper from T007 can detect them; keep command-expansion subshell entries (`cmd === null`) unaffected per `CdResolution.ignored-subshell-cd` in `data-model.md` (research.md Decision 4)
- [ ] T009 [US2] Run `npm test` and confirm the T006 tests pass and no prior tests regress

**Checkpoint**: At this point, every untrackable-cwd command escalates with zero silent mis-resolution (SC-003).

---

## Phase 5: User Story 3 - Common cd target forms resolve correctly (Priority: P3)

**Goal**: `~`-prefixed and bare `cd` targets track correctly so ordinary commands are not over-escalated to the judge.

**Independent Test**: Evaluate `cd ~/projects && touch x.txt` and `cd && touch x.txt` and verify subsequent paths resolve against `$HOME/projects` and `$HOME` respectively (spec US3 acceptance scenarios 2–3).

### Tests for User Story 3

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [ ] T010 [US3] Add failing tests to `test/extensions/pi-gate/bash-guard.test.ts` for spec US3: (a) `cd ../other && touch x.txt` resolves against the sibling directory; (b) `cd ~/projects && touch x.txt` resolves against the home directory; (c) bare `cd && touch x.txt` resolves against the home directory. Mock `homedir()` with `t.mock.method` per Constitution III — no env mutation

### Implementation for User Story 3

- [ ] T011 [US3] Extend the cwd-impact helper from T004 in `extensions/pi-gate/bash-guard.ts` to resolve `~` and `~/path` targets and bare `cd` (no argument) against the user's home directory, normalizing to absolute paths per `CdResolution.resolvable(dir)` in `data-model.md`. A bare `cd` statement itself still evaluates with the pre-`cd` cwd (contract rule R3)
- [ ] T012 [US3] Run `npm test` and confirm the T010 tests pass and no prior tests regress

**Checkpoint**: All user stories are independently functional; the full contract table in `contracts/guard-decision-contract.md` is covered by tests.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Quality gates and end-to-end validation

- [ ] T013 Run all quality gates from the repo root: `npm test`, `npm run typecheck`, `npx eslint .`, `npm run format:check` — all must pass (Constitution IV)
- [ ] T014 Execute the manual validation scenarios in `quickstart.md` (scenarios 2–5) in a live pi session and confirm the expected outcomes; do not run any skill trigger/retrieval/shaping/pressure tests — those are manual-only for the user (AGENTS.md)
- [ ] T015 Verify JSDoc completeness on all new/changed exported functions in `extensions/pi-gate/bash-guard.ts` (every `@param` and `@returns` carries text)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: No content — proceed directly after Phase 1
- **User Stories (Phases 3–5)**: Sequential — US2 extends the helper built in US1, and US3 extends it further; the same two files are touched throughout
- **Polish (Phase 6)**: Depends on all user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Depends on T001 only — delivers the MVP (repro fixed)
- **User Story 2 (P2)**: Builds on the T004 helper and T008 AST flagging from the US1/US2 boundary; independently testable via escalation assertions
- **User Story 3 (P3)**: Extends the T004 helper with home-directory forms; independently testable via resolution assertions

### Within Each User Story

- Tests MUST be written first and FAIL before implementation (noted per phase)
- Implementation tasks in the same file run sequentially (no intra-story parallelism)

### Parallel Opportunities

- None identified. All test tasks write to the single file `test/extensions/pi-gate/bash-guard.test.ts` and all implementation tasks edit the single file `extensions/pi-gate/bash-guard.ts`; marking them [P] would violate the same-file conflict rule. Stories are executed sequentially in priority order.

---

## Parallel Example: User Story 1

```bash
# Not applicable — tests and implementation share files; run T002 → T003 → T004 → T005 sequentially.
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 (T001 baseline)
2. Complete Phase 3 (T002–T005)
3. **STOP and VALIDATE**: the bug repro resolves to the project README with no prompt (SC-002)
4. This alone is a shippable fix; US2/US3 harden edge behavior

### Incremental Delivery

1. Setup → US1 → validate (MVP: repro fixed, basic `cd` tracking)
2. Add US2 → validate escalation cases (fail-safe posture restored for untrackable cwd)
3. Add US3 → validate `~`/bare-`cd` forms (no over-escalation)
4. Phase 6 quality gates + quickstart validation

---

## Notes

- [Story] labels map tasks to spec.md user stories; Setup and Polish tasks carry no label
- Tests first, fail first, then implement (Constitution IV: tests are truth)
- Test isolation: use `createConfigResult` fakes and `t.mock.method` — never mutate `process.env` or touch real config files (Constitution III)
- Constrained-field citations: `EffectiveWorkingDirectory` init/update rules and the four `CdResolution` variants are canonically defined in `data-model.md` and cited in T003, T004, T007, T008, T011
- Commit after each task or logical group; stop at any checkpoint to validate the story independently
