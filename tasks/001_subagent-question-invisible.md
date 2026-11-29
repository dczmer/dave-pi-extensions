---
title: "subagent: contact_supervisor question not visible in supervisor dialog"
type: bug
state: complete
author: Dave Czmer
created: 2026-11-29
updated: 2026-11-29
priority: high
tags: [subagent, contact-supervisor, ui]
---

# subagent: contact_supervisor question not visible in supervisor dialog

## Summary

When a subagent calls `contact_supervisor`, the user sees a dialog titled
"Subagent asks" with an empty input and no question text — the question is
silently dropped at the final render. Secondary defect: submitting an empty
answer is returned to the child as `Supervisor reply: ` (empty payload),
indistinguishable from a real answer, so the child cannot tell the user never
saw the question.

## Steps to Reproduce

1. From a pi session in any project, dispatch a worker subagent whose task
   instructs it to call `contact_supervisor` with a multi-line question.
2. Wait for the child to call the tool; observe the dialog in the parent TUI.
3. Submit an empty answer.

## Expected Behavior

- The dialog shows the full question text the child asked.
- An empty or dismissed answer is reported to the child as "no answer",
  never as `Supervisor reply: ` with an empty payload.

## Actual Behavior

- The dialog renders only the title "Subagent asks" and an empty input; the
  question is never shown.
- Submitting an empty answer yields the tool result text `Supervisor reply: `
  (verbatim, with trailing space and empty payload), which the child reads as
  a genuine supervisor answer.

Root cause (verified in code): `extensions/subagent/child-extension.ts`
passes the question as the **placeholder** argument
(`ctx.ui.input('Subagent asks', params.question)`), but pi's
`ExtensionInputComponent` discards it —
`constructor(title, _placeholder, …)` in
`node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/components/extension-input.js`
never uses `_placeholder`. The child RPC emission → `runner.ts` relay →
parent `ui.input` chain forwards the text intact; it is dropped only at the
final render. The empty-submit defect is in the same `execute` body: only
`undefined` (dismissed) is handled, not `''`.

## Environment

- Repository: dave-pi-extensions, master @ 04bc369 (2026-11-29)
- pi-tui / pi-coding-agent: 0.85.1 (node_modules); defect also verified
  against pi 1.5.2 per the RCA
- Observed in the wild during subagent run `20261128-232120-worker-3yy0w3`
  (2026-11-29 blank-prompt incident)

## Evidence

- RCA write-up: formerly `plans/subagent-supervisor-question-visibility.md`
  (untracked; deleted 2026-11-29). Its full problem statement, root cause,
  and recommended fix are captured in this ticket.
- `extensions/subagent/child-extension.ts` — `execute` body passing question
  as placeholder and returning `Supervisor reply: ${answer}` for empty strings
- `node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/components/extension-input.js`
  — `constructor(title, _placeholder, …)`, placeholder unused

## Open Questions

- None. Recommended fix #1 from the RCA: put the question in the `title`
  argument (`ctx.ui.input(\`Subagent asks: ${params.question}\`, 'type your
  answer')`), reject blank questions without prompting, and treat empty or
  dismissed answers as "no answer" with explicit guidance to the child
  (never `Supervisor reply: ` with an empty payload). Add unit tests under
  `test/extensions/subagent/child-extension.test.ts` per AGENTS.md
  test-isolation rules. The upstream pi fix (render `placeholder` in
  `ExtensionInputComponent`) is out of scope here and should be reported
  upstream separately.

## Links
