# Contract: `contact_supervisor` Tool

**Date**: 2026-11-29
**Provider**: `extensions/subagent/child-extension.ts` (registered in subagent child processes)
**Consumer**: subagent child sessions (LLM tool calls); the supervising user's TUI dialog is the interaction surface

This tool is the project's only external interface affected by the feature.

## Parameters

| Parameter  | Type   | Required | Constraint                                   |
| ---------- | ------ | -------- | -------------------------------------------- |
| `question` | string | yes      | Non-empty after trimming; multi-line allowed |

## User-facing dialog contract

- The dialog MUST display the full question text. The question is carried in
  the input dialog's **title** (`Subagent asks: <question>`); the input
  placeholder carries only auxiliary hint text (e.g. `Type your answer`) and
  must not be relied on for content delivery.

## Result contract (child-visible)

The tool returns a single text result. Exactly one of:

| #   | Condition                                       | Result text contract                                                                                                                                                                                                            |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | User submitted a non-empty answer               | `Supervisor reply: <answer>` — `<answer>` is the trimmed, non-empty user input (success path unchanged from current behavior)                                                                                                   |
| 2   | Dismissed, empty, or whitespace-only submission | Message that (a) contains NO `Supervisor reply:` prefix, (b) states no answer was provided, (c) instructs the child to proceed autonomously with best judgment, (d) warns the child not to treat it as confirmation or approval |
| 3   | Empty/whitespace-only `question`                | Error message stating a non-empty question is required; no dialog was shown                                                                                                                                                     |

## Compatibility notes

- Outcome #1 format is unchanged — existing children relying on
  `Supervisor reply: <answer>` are unaffected.
- Outcomes #2 and #3 replace two prior behaviors: (a) the ambiguous
  `Supervisor reply: ` empty payload, and (b) showing a dialog with an
  invisible question. Both prior behaviors were defects; no consumer could
  have depended on them meaningfully.
- `hasUI === false` (headless child) continues to return
  `No supervisor channel available.` — unchanged.
