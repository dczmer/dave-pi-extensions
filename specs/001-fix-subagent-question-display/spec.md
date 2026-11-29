# Feature Specification: Fix Subagent Supervisor Question Visibility

**Feature Branch**: `001-fix-subagent-question-display`

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Fix bug tasks/001_subagent-question-invisible.md: when a subagent calls `contact_supervisor`, the user sees a dialog titled 'Subagent asks' with an empty input and no question text — the question is silently dropped at the final render. Secondary defect: submitting an empty answer is returned to the child as `Supervisor reply: ` (empty payload), indistinguishable from a real answer."

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Supervisor Sees the Subagent's Question (Priority: P1)

A user running a pi session dispatches a subagent that gets blocked and calls
`contact_supervisor` with a question. The user must see the full question text
in the dialog so they can understand what the subagent is asking and respond
meaningfully.

**Why this priority**: This is the core defect. A supervisor dialog that hides
the question makes the entire `contact_supervisor` escalation path useless —
the user cannot answer what they cannot read, and the subagent remains blocked.

**Independent Test**: Can be fully tested by dispatching a subagent that calls
`contact_supervisor` with a multi-line question and verifying the dialog
renders the question text. Delivers the fundamental value of supervisor
escalation.

**Acceptance Scenarios**:

1. **Given** a running subagent that calls `contact_supervisor` with the question "Which database migration should I run?", **When** the dialog opens in the parent session, **Then** the user sees the full question text displayed in the dialog (not an empty or placeholder-only dialog).
2. **Given** a subagent that calls `contact_supervisor` with a multi-line question, **When** the dialog opens, **Then** all lines of the question are visible to the user.
3. **Given** a subagent that calls `contact_supervisor` with an empty or blank question, **When** the call is processed, **Then** no dialog is shown and the subagent receives a clear error stating a non-empty question is required.

---

### User Story 2 - No-Answer Is Distinguishable from a Real Answer (Priority: P2)

When the user dismisses the dialog or submits an empty answer, the subagent
must receive an unambiguous "no answer was provided" signal — never a reply
formatted as if the supervisor answered with an empty string.

**Why this priority**: The secondary defect. A `Supervisor reply: ` result with
an empty payload teaches the subagent that the user saw and answered the
question, when in fact no meaningful answer exists. This silently corrupts the
supervisor/child protocol.

**Independent Test**: Can be tested independently by dispatching a subagent
that calls `contact_supervisor`, then dismissing the dialog (and separately
submitting an empty answer), and verifying the tool result returned to the
child explicitly states no answer was given and guides the child on what to do
next.

**Acceptance Scenarios**:

1. **Given** a visible `contact_supervisor` dialog, **When** the user dismisses it (e.g., Escape), **Then** the subagent receives a result explicitly stating no answer was provided, with guidance to proceed autonomously or ask again later.
2. **Given** a visible `contact_supervisor` dialog, **When** the user submits an empty answer, **Then** the subagent receives the same explicit "no answer" result — not a string like `Supervisor reply: ` with an empty payload.
3. **Given** a visible `contact_supervisor` dialog, **When** the user submits a non-empty answer, **Then** the subagent receives the answer in the standard `Supervisor reply: <answer>` format.

---

### Edge Cases

- What happens when the question contains newlines or is very long? The full question text must be shown; multi-line content must not be truncated or dropped.
- What happens when the question is empty, whitespace-only, or omitted? No dialog is shown; the child receives a clear error that a non-empty question is required.
- What happens when the user submits whitespace-only text? It is treated the same as an empty answer — the child receives the explicit "no answer" result.
- What happens when the child asks again after receiving a "no answer" result? The dialog flow repeats normally; each call is independent.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: When a subagent calls `contact_supervisor` with a non-empty question, the dialog shown to the user MUST display the full question text.
- **FR-002**: Multi-line question text MUST be rendered in full; no part of the question may be silently discarded between the child's request and the dialog display.
- **FR-003**: A `contact_supervisor` call with an empty or whitespace-only question MUST NOT show a dialog; the child MUST receive a clear error stating that a non-empty question is required.
- **FR-004**: A dismissed dialog MUST result in the child receiving an explicit "no answer" result that is clearly distinguishable from a real supervisor answer.
- **FR-005**: An empty or whitespace-only submitted answer MUST be treated identically to a dismissed dialog (explicit "no answer" result).
- **FR-006**: A non-empty submitted answer MUST be delivered to the child in the existing reply format (`Supervisor reply: <answer>`), preserving current behavior for the success path.
- **FR-007**: The "no answer" result MUST include guidance telling the child how to proceed (e.g., make a reasonable autonomous decision) so the child does not block indefinitely.
- **FR-008**: The fix MUST be covered by unit tests under `test/extensions/subagent/` following the project's test-isolation rules (tempfs directories, no `process.env` mutation, `t.mock.method` for environment-dependent functions).

### Key Entities _(include if feature involves data)_

- **Supervisor Question**: The text a blocked subagent sends to the user via `contact_supervisor`. Must be non-empty; must survive intact from the child to the rendered dialog.
- **Supervisor Reply**: The outcome of a dialog interaction. Has exactly three outcomes: a real answer (non-empty user input), no answer (dismissed or empty/whitespace input), or an error (invalid question). The three outcomes must be distinguishable to the child.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: 100% of `contact_supervisor` calls with a non-empty question display the full question text to the user in the dialog (zero silently dropped questions).
- **SC-002**: 100% of dismissed dialogs and empty/whitespace submissions return an explicit "no answer" result to the child — zero occurrences of a `Supervisor reply: ` result with an empty payload.
- **SC-003**: 100% of empty or whitespace-only questions are rejected without showing a dialog.
- **SC-004**: All existing subagent extension tests continue to pass, and new tests covering the three reply outcomes (real answer, no answer, invalid question) pass.
- **SC-005**: Project quality gates pass: full test suite, type check, lint, and format check.

## Assumptions

- The question text belongs in the dialog's title/content, not the input placeholder: the placeholder argument is never rendered by the interactive input component, so passing the question as the placeholder is the root cause of the invisible-question defect.
- The upstream pi fix (rendering the placeholder in the interactive input component) is out of scope for this feature and will be reported upstream separately.
- The fix is confined to the subagent extension (`extensions/subagent/child-extension.ts`) and its tests; no changes to the pi framework itself.
- The child-relay chain (child RPC emission → runner relay → parent UI input) already forwards the question text intact and requires no changes.
- This is a personal/bespoke tool; no multi-user, localization, or accessibility requirements beyond correct text rendering.
