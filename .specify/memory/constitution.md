# dave-pi-extensions Constitution

## Core Principles

### I. Simplicity First (YAGNI)

Every change MUST be the smallest change that works. No premature abstraction, no speculative
generality, no scaffolding for hypothetical future needs. Features are added when required, not
in anticipation. Rationale: this repository is a bespoke, personal pi package; complexity is a
liability, not an asset.

### II. Surgical Changes and Scope Discipline

Changes MUST touch only what the task names. Drive-by edits to neighboring code are forbidden,
even when the neighboring code looks improvable. Refactors, cleanups, and unrelated fixes are
deferred to their own explicitly scoped tasks. Rationale: small, reviewable diffs keep the
agent's work verifiable and prevent silent scope creep.

### III. Test Isolation (NON-NEGOTIABLE)

Tests MUST NEVER modify real user configuration files or mutate `process.env` to redirect
behavior. Filesystem isolation uses real `node:fs` against temporary directories created with
`mkdtempSync` (the `withTempDir` helper), with automatic cleanup. Tests that consume a
`ConfigResult` MUST build a fake with the `createConfigResult` helper and pass it directly to
the function under test — they MUST NOT call `loadConfig` with temp directories and env
overrides. Environment-dependent functions (e.g., `homedir()`) are mocked with `t.mock.method`,
which auto-cleans up on test completion. Rationale: a test suite that writes to real config
destroys user trust and produces non-reproducible failures.

### IV. Tests Are Truth

A task is not done until the relevant tests run and pass. Verification MUST include actual
counts and outcomes, not summaries — a migration that reports "completed" while silently
skipping 14% of rows is the canonical failure mode this principle exists to prevent. Claims of
completion without executed verification are forbidden. Rationale: self-reported success has
burned this project before; only executed checks count.

### V. Minimal Dependencies

The project MUST prefer Node.js built-ins and the pi SDK over new dependencies. Extensions use
shared dependencies from the project-root `package.json` only; extension directories MUST NOT
contain their own `package.json`. Any new dependency requires justification of its value and
its transitive footprint (the single accepted exception to date is `bash-parser`, adopted to
replace fragile regex parsing in pi-gate). Rationale: minimal dependencies keep the package
auditable, installable, and aligned with the project's minimalist intent.

## Project Structure & Conventions

The repository layout is fixed and MUST be respected:

- `extensions/` — pi extensions (TypeScript), one directory per extension.
- `test/` — tests, mirroring the extension layout: `test/extensions/<extension-name>/`.
  Tests MUST live outside `extensions/` so pi never mistakes them for extensions.
- `themes/`, `prompts/`, `skills/` — pi resources discovered via `package.json`.
- `src/` — shared source code and type declarations.
- `plans/` — implementation plans (not a pi resource).

All exported functions and interfaces MUST carry TSDoc/JSDoc comments. Every `@param` and
`@returns` tag MUST carry text; empty JSDoc blocks are forbidden. Interfaces exported from a
module carry a descriptive one-liner.

`AGENTS.md` is the runtime guidance file and MUST be kept honest: when the agent is corrected,
the lesson is added to `AGENTS.md` so the next session starts ahead.

## Development Workflow & Quality Gates

Plan before editing: state the goal and the definition of done up front, outline the approach,
and surface tradeoffs. Do not hide confusion behind a confident edit; when the spec is
ambiguous, ask rather than guessing and shipping the guess as fact.

Quality gates that MUST pass before claiming done:

- `npm test` — run all tests
- `npm run typecheck` — type check
- `npx eslint .` — lint
- `npm run format:check` — formatting
- `mdl README.md docs/**/*.md` — markdown lint (only when those files change)

## Governance

This constitution supersedes other informal practices where they conflict. `AGENTS.md` remains
the operational runtime guidance; the constitution is the governance layer above it.

Amendments require: (1) a documented rationale for the change, (2) an explicit semantic version
bump recorded in this file, and (3) a Sync Impact Report (temporary, removed before commit)
describing what changed. Versioning follows semantic rules: MAJOR for backward-incompatible
principle removals or redefinitions, MINOR for new principles or materially expanded guidance,
PATCH for clarifications and non-semantic refinements.

All work performed by the agent or contributors MUST be checked against these principles before
completion is claimed; complexity introduced beyond the Simplicity First principle MUST be
justified in the task's own record.

**Version**: 1.0.0 | **Ratified**: 2026-11-29 | **Last Amended**: 2026-11-29
