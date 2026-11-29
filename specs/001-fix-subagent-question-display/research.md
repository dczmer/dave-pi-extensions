# Research: Fix Subagent Supervisor Question Visibility

**Date**: 2026-11-29
**Status**: Complete — no NEEDS CLARIFICATION items remain

The feature ticket (`tasks/001_subagent-question-invisible.md`) shipped with a
verified root-cause analysis, so research here confirms the RCA against the
current code and settles the remaining design choices.

## Decision 1: Where the question text goes

- **Decision**: Pass the question in the `title` argument of `ctx.ui.input`:
  `ctx.ui.input(\`Subagent asks: ${question}\`, 'Type your answer')`.
- **Rationale**: Verified in
  `node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/components/extension-input.js`
  — `ExtensionInputComponent`'s constructor signature is
  `constructor(title, _placeholder, …)` and `_placeholder` is never used. The
  title is the only argument guaranteed to render. The relay chain
  (`runner.ts` case `'input'`) forwards both `title` and `placeholder` intact,
  confirming the drop happens only at final render.
- **Alternatives considered**:
  - _Fix pi's `ExtensionInputComponent` to render the placeholder_ — correct
    upstream fix, but this repo pins pi via npm and cannot patch
    `node_modules`; out of scope per the ticket (to be reported upstream).
  - _Use `ctx.ui.notify` for the question + bare input for the answer_ — two
    UI interactions instead of one; more complex, noisier UX; violates YAGNI.

## Decision 2: No-answer result semantics

- **Decision**: One unified outcome for dismissed (`undefined`), empty
  (`''`), and whitespace-only submissions. Result text explicitly states the
  supervisor did not answer and instructs the child to proceed autonomously
  with best judgment. Example shape:
  `No answer from supervisor (question dismissed or empty response). Proceed autonomously with your best judgment; do not treat this as confirmation or approval.`
- **Rationale**: FR-004/FR-005 require dismissed and empty submits to be
  indistinguishable from each other and clearly distinguishable from a real
  answer. A single message keeps the child protocol simple and never emits
  `Supervisor reply: ` with an empty payload (FR-005, SC-002). The "do not
  treat as approval" clause matters because `contact_supervisor` is used for
  destructive-action confirmations.
- **Alternatives considered**:
  - _Keep separate messages for dismissed vs empty_ — adds a distinction with
    no actionable difference to the child; more test surface for no value.
  - _Re-prompt on empty submit_ — the tool cannot loop inside one `execute`
    cleanly without fighting the dialog-timeout relay; and a user who
    dismissed once should not be re-prompted.

## Decision 3: Blank-question handling

- **Decision**: If `params.question` is missing, empty, or whitespace-only
  (`trim() === ''`), return an error-style result immediately — before any
  `ctx.ui.input` call — telling the child a non-empty question is required.
- **Rationale**: FR-003 / SC-003. Asking the user an empty question wastes a
  supervisor interaction; failing fast lets the child retry with real content.
- **Alternatives considered**: none reasonable — showing a blank dialog is the
  status-quo defect's sibling and was rejected by the ticket.

## Decision 4: Test strategy

- **Decision**: New `test/extensions/subagent/child-extension.test.ts` using
  `node:test`. Import the default export, invoke it with a minimal fake
  `ExtensionAPI` ({ `registerTool: mock.fn() `}), capture the registered tool
  definition, and call `tool.execute` directly with a fake `ctx`
  ({ `hasUI: true, ui: { input: mock.fn(...) } `}). Assert on returned result
  text and on the arguments passed to `ui.input`.
- **Rationale**: The module has no fs, env, or config dependencies, so the
  AGENTS.md test-isolation rules are satisfied with pure mocks — no tempfs
  needed. This mirrors the mocking style already used in
  `test/extensions/subagent/runner.test.ts`.
- **Alternatives considered**: _spawning a real child process for an
  end-to-end test_ — heavy, flaky in CI, and unnecessary; the relay chain is
  unchanged and already covered by `runner.test.ts`.

## Open upstream item (not this feature)

Report to pi upstream: `ExtensionInputComponent` accepts but never renders the
`placeholder` argument. Either render it or remove it from the signature.
