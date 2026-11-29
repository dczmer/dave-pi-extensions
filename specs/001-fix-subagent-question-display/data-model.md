# Data Model: Fix Subagent Supervisor Question Visibility

**Date**: 2026-11-29

No persistent storage is involved. The feature's data is the ephemeral
request/response between a subagent child process and the supervising user's
dialog.

## Entity: Supervisor Question

The text a blocked subagent sends via the `contact_supervisor` tool.

| Field      | Type   | Validation                                                                             |
| ---------- | ------ | -------------------------------------------------------------------------------------- |
| `question` | string | MUST be non-empty after `trim()`; otherwise rejected without showing a dialog (FR-003) |

Rules:

- Multi-line content is valid and MUST be preserved intact through to the
  rendered dialog (FR-002).
- The question is delivered to the user via the input dialog's **title** (see
  research.md Decision 1); the placeholder argument is not user-visible in
  current pi versions and must not carry essential content.

## Entity: Supervisor Reply

The result returned to the child for one `contact_supervisor` call. Exactly
three mutually exclusive outcomes:

| Outcome              | Trigger                                                                    | Child-visible result                                               | Distinguishable from real answer?               |
| -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------- |
| **Answer**           | User submits non-empty (post-`trim()`) text                                | `Supervisor reply: <answer>`                                       | — (this is the real answer)                     |
| **No answer**        | Dialog dismissed (`undefined`), OR submitted text is empty/whitespace-only | Explicit "no answer" message with guidance to proceed autonomously | Yes — never uses the `Supervisor reply:` prefix |
| **Invalid question** | `question` empty/whitespace-only                                           | Error message stating a non-empty question is required             | Yes — no dialog is shown                        |

### State transition

```text
child calls contact_supervisor(question)
        │
        ▼
  question valid? ── no ──► [Invalid question] → result to child (no dialog)
        │ yes
        ▼
  dialog shown with question text
        │
        ├── dismissed / empty / whitespace ──► [No answer] → result to child
        └── non-empty submission ──► [Answer] → result to child
```

Invariants:

1. A `Supervisor reply: ` result ALWAYS has a non-empty payload (SC-002).
2. Every call produces exactly one of the three outcomes; the child never
   blocks indefinitely (dialog timeout handling remains in `runner.ts`,
   unchanged).
3. The "no answer" result includes explicit guidance so the child does not
   interpret it as approval for destructive actions (research.md Decision 2).
