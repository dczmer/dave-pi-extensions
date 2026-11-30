# Research: cd-aware path resolution for pi-gate file guard

## Decision 1: Where to track the effective cwd

**Decision**: Track an `effectiveCwd` variable in the `checkBashCommand` loop
in `extensions/pi-gate/bash-guard.ts`, initialized to the session `cwd`, and
pass it to `checkSingleCommand` instead of the loop-invariant `cwd`.

**Rationale**: `parseStatementEntries` already yields statement entries in
shell execution order with AST nodes attached, and `checkSingleCommand` /
`checkFileAccess` already accept a `cwd` parameter. Threading a mutable
effective cwd through the loop is the smallest change that fixes the bug
without touching downstream classification logic (Constitution I/II).

**Alternatives considered**:
- Resolve cwd inside `extractPathsFromAST` / `guards.ts`: rejected — those
  functions are per-statement and have no cross-statement view.
- Pre-resolve all paths before the statement loop: rejected — statements are
  evaluated sequentially (prompting side effects), and early deny must abort
  evaluation as it does today.

## Decision 2: Which cd forms are statically resolvable

**Decision**: A statement counts as a trackable `cd` only when its AST node is
a plain `Command` named `cd` with zero or one `Word` argument containing no
expansion, no redirects, and no prefix assignments. Supported targets:

- Absolute path (`/a/b`)
- Relative path (`test`, `..`, `a/b`) — resolved against the effective cwd
- `~` and `~/path` — resolved against the user's home directory
- Bare `cd` (no argument) — resolves to the home directory

`cd -` and any other form is treated as untrackable.

**Rationale**: Covers the everyday forms from spec User Story 3 while keeping
the matcher trivially verifiable; anything else falls into the fail-safe
bucket rather than a guess (Constitution I).

**Alternatives considered**: Supporting `cd -` (requires tracking previous
cwd) and `CDPATH`-based resolution — rejected as speculative generality with
no current demand.

## Decision 3: Handling untrackable-cwd commands

**Decision**: When a statement's cwd cannot be statically determined — dynamic
`cd` target (command substitution, parameter expansion, glob), `cd -`,
`pushd`/`popd`, or a `cd` inside a subshell/statement-group — the guard
escalates the *whole original command* to the judge/manual-approval path,
identical to the existing "command not parsable" fallback in
`checkBashCommand`.

**Rationale**: Reuses an existing, already-tested escalation path; guarantees
zero silent mis-resolution (spec FR-004 / SC-003); avoids partially evaluating
a command and then changing decision semantics mid-stream.

**Alternatives considered**:
- Escalate only remaining statements: rejected — mixed provenance of decisions
  complicates audit logging for no benefit.
- Fall back to resolving against the session cwd with a warning: rejected —
  this is exactly the mis-resolution bug we're fixing.

## Decision 4: Command-expansion subshells (`$(cd /x)`)

**Decision**: A `cd` appearing inside a command-expansion statement entry
(`cmd === null` raw subshell text) does **not** update the outer effective
cwd. It is statically known that a subshell `cd` cannot affect the parent
shell, so ignoring it is correct tracking, not a guess.

**Rationale**: Over-escalating these to the judge would degrade UX on common
patterns with no safety gain.

**Alternatives considered**: Recursively tracking cwd inside subshells —
rejected (YAGNI); the inner relative paths of such subshells continue to be
evaluated against the outer effective cwd, matching current behavior and the
common case.

## Decision 5: Failed-cd optimism

**Decision**: Track a `cd` target optimistically (assume it succeeds), even if
the directory may not exist.

**Rationale**: With `&&`/`;` chaining, a failed `cd` aborts or short-circuits
before later statements touch files, so no mis-classified access can actually
execute. Verified against the spec's edge case.

**Alternatives considered**: Pre-validating directory existence — rejected;
adds filesystem probing at evaluation time for no safety benefit.
