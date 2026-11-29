# Quickstart: Validate the Fix

**Feature**: Fix Subagent Supervisor Question Visibility
**Spec**: [spec.md](spec.md) | **Contract**: [contracts/contact-supervisor-tool.md](contracts/contact-supervisor-tool.md)

## Prerequisites

- Repo checkout of `dave-pi-extensions` with dependencies installed (`npm install`)
- pi available on PATH (for the manual scenario)

## Scenario 1 — Automated tests (primary validation)

```bash
npm test
```

Expected: all tests pass, including the new
`test/extensions/subagent/child-extension.test.ts` covering:

1. Non-empty question → `ui.input` called with the question embedded in the
   title argument.
2. User submits a real answer → result is `Supervisor reply: <answer>`.
3. User dismisses the dialog (`undefined`) → explicit "no answer" result,
   no `Supervisor reply:` prefix.
4. User submits empty string → same explicit "no answer" result as #3.
5. User submits whitespace-only text → same explicit "no answer" result.
6. Empty/whitespace-only question → error result, `ui.input` NOT called.
7. `hasUI === false` → `No supervisor channel available.` (regression).

Also run the full quality gates:

```bash
npm run typecheck && npx eslint . && npm run format:check
```

Expected: all pass (SC-004, SC-005).

## Scenario 2 — Manual end-to-end (interactive smoke test)

Reproduces the original bug report steps:

1. Start a pi session in any project.
2. Dispatch a worker subagent whose task instructs it to call
   `contact_supervisor` with a multi-line question, e.g.:

   > "Dispatch a worker subagent that immediately calls contact_supervisor
   > asking 'Which of these should I do?\n1. Option A\n2. Option B', then
   > report back what happened."

3. Observe the dialog in the parent TUI.

**Expected** (SC-001): the dialog shows the full multi-line question, not just
the title "Subagent asks" with an empty input.

4. Submit an empty answer.

**Expected** (SC-002): the child reports it received no answer and proceeds
autonomously — it must NOT report receiving an empty `Supervisor reply:`.

5. Repeat with a real answer ("Option A").

**Expected**: the child reports `Supervisor reply: Option A` and acts on it.

## Failure signals

- Dialog shows only "Subagent asks" with no question text → fix not applied.
- Child reports `Supervisor reply:` with nothing after it → FR-005 violated.
- Any blank-question call that opens a dialog → FR-003 violated.
