# Feature Specification: cd-aware path resolution for pi-gate file guard

**Feature Branch**: `[002-cd-aware-path-resolution]`

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "pi-gate: file guard misresolves relative paths in commands chained after 'cd' (tasks/002_pi-gate-file-guard-misresolves.md). The guard resolves every statement in a chained bash command against the session's original cwd, ignoring cd statements, so it prompts for access to a file that is not the one the command will actually touch."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Correct classification of paths after a cd (Priority: P1)

A user approves a chained bash command such as
`cd /home/dave/source/dave-pi-extensions/test && touch ../README.md`. The
file-access guard must classify `../README.md` against the effective working
directory after the `cd`, so the file that the command will actually touch is
the file the user is asked to approve (or that is auto-allowed).

**Why this priority**: This is the core bug. A mis-resolved path means the
user can be asked to approve a nonexistent external file while the command
actually touches an unvetted project file — a false approval path for a
security guard. Fixing it restores the guard's trustworthiness.

**Independent Test**: Run the reproduction command from the bug report in a
session whose cwd is the project root and verify the resolved path equals
`/home/dave/source/dave-pi-extensions/README.md` (classified as a project
path, no prompt).

**Acceptance Scenarios**:

1. **Given** a session cwd of `/home/dave/source/dave-pi-extensions`, **When**
   the guard evaluates `cd /home/dave/source/dave-pi-extensions/test && touch
   ../README.md`, **Then** `../README.md` is resolved against
   `/home/dave/source/dave-pi-extensions/test`, yielding the project file
   `/home/dave/source/dave-pi-extensions/README.md`, and no prompt is shown.
2. **Given** a session cwd of `/home/dave/source/dave-pi-extensions`, **When**
   the guard evaluates `cd /tmp && touch file.txt`, **Then** `file.txt` is
   resolved as `/tmp/file.txt` and classified/prompted accordingly.
3. **Given** a chained command with statements before any `cd`, **When** the
   guard evaluates those statements, **Then** their relative paths resolve
   against the original session cwd.
4. **Given** multiple `cd` statements in one command, **When** the guard
   evaluates statements between them, **Then** each statement's paths resolve
   against the cwd in effect at that statement's position.

---

### User Story 2 - Safe fallback when the cwd cannot be statically tracked (Priority: P2)

When a chained command contains constructs the guard cannot statically resolve
into a concrete working directory (e.g. a `cd` target produced by command
substitution, `pushd`/`popd`, or a `cd` inside a subshell or statement group),
the guard must not silently mis-resolve subsequent relative paths. Instead it
escalates the command to the judge / manual-approval path.

**Why this priority**: A security guard that guesses wrong is worse than one
that asks. This closes the remaining ambiguity left by Story 1's scope
boundaries and preserves the guard's fail-safe posture.

**Independent Test**: Submit a chained command whose later cwd depends on a
construct outside the statically supported set and verify it is routed to the
judge/manual-approval path rather than classified against the stale cwd.

**Acceptance Scenarios**:

1. **Given** a command containing a `cd` target that is not statically
   resolvable (e.g. `cd "$(some_cmd)" && rm ./foo`), **When** the guard
   evaluates it, **Then** the command is handed to the judge/manual-approval
   path instead of having `./foo` mis-resolved.
2. **Given** a command using `pushd`/`popd` or a `cd` inside a subshell,
   **When** the guard evaluates it, **Then** it is likewise escalated rather
   than silently resolved against the session cwd.

---

### User Story 3 - Common cd target forms resolve correctly (Priority: P3)

The guard recognizes the everyday forms of `cd`: absolute targets, relative
targets (including `..`), `~` expansion, and bare `cd` (home directory), and
updates the tracked working directory accordingly.

**Why this priority**: These forms are common in real agent sessions; without
them Story 1's fix would mis-track on ordinary commands and route too much to
the fallback path.

**Independent Test**: Evaluate chained commands using each cd target form and
verify subsequent relative paths resolve against the correctly tracked
directory.

**Acceptance Scenarios**:

1. **Given** a command `cd ../other && touch x.txt`, **When** the guard
   evaluates it, **Then** `x.txt` resolves against the sibling directory.
2. **Given** a command `cd ~/projects && touch x.txt`, **When** the guard
   evaluates it, **Then** `x.txt` resolves against `$HOME/projects`.
3. **Given** a command `cd && touch x.txt`, **When** the guard evaluates it,
   **Then** `x.txt` resolves against the user's home directory.

---

### Edge Cases

- **cd to a nonexistent directory**: The guard tracks the target
  optimistically (assumes the `cd` succeeds). At runtime the shell fails the
  `cd` and never executes the chained statements, so no mis-classified access
  can actually occur.
- **Relative `cd` chains** (`cd a && cd b/c && touch ../x`): the tracked cwd
  composes step by step.
- **`cd -` and other less common builtins forms**: treated as not statically
  resolvable and routed to the judge/manual-approval fallback.
- **Statements before the first `cd`** resolve against the session cwd.
- **No statements after `cd`** (e.g. `cd /etc` alone): behavior unchanged.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The guard MUST track an effective working directory across the
  statements of a chained command, initialized to the session's cwd.
- **FR-002**: When a statement is a plain `cd` with a statically resolvable
  target (absolute, relative, `~`-prefixed, or bare `cd` meaning home), the
  guard MUST update the effective working directory accordingly before
  evaluating subsequent statements.
- **FR-003**: Relative file paths in each statement MUST be resolved against
  the effective working directory in effect at that statement's position.
- **FR-004**: When the effective working directory cannot be statically
  determined for a statement (dynamic `cd` targets, `cd -`, `pushd`/`popd`,
  `cd` inside a subshell or statement group), the guard MUST escalate the
  command to the judge/manual-approval path instead of resolving relative
  paths against a stale or guessed directory.
- **FR-005**: The classification and prompt behavior applied to a resolved
  path MUST remain unchanged; only the directory against which relative paths
  are resolved changes.
- **FR-006**: Statements appearing before any `cd` statement MUST continue to
  resolve relative paths against the session's original cwd.
- **FR-007**: The reproduction case from the bug report (`cd .../test &&
  touch ../README.md` from the project root) MUST resolve to the project file
  and MUST NOT produce a file-access prompt.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of chained commands containing statically resolvable `cd`
  statements have their subsequent relative paths classified against the
  effective cwd, verified by regression tests derived from the bug report's
  reproduction and the acceptance scenarios above.
- **SC-002**: The bug's reproduction command produces zero file-access prompts
  (the touched file is a project file) after the fix.
- **SC-003**: Zero false approvals: every command whose effective cwd cannot
  be statically tracked is escalated to the judge/manual-approval path
  (100% of such cases in tests), never silently resolved against a stale cwd.
- **SC-004**: No regression in existing guard behavior: the full existing
  pi-gate test suite passes unchanged apart from tests covering the new
  tracking behavior.

## Assumptions

- Only plain `cd` statements are tracked. `pushd`/`popd` and subshell- or
  group-scoped `cd` are treated as untrackable and routed to the
  judge/manual-approval fallback (Simplicity First / YAGNI; can be extended
  later if real usage demands it).
- A `cd` target is tracked optimistically: the guard assumes the `cd` will
  succeed. A failed `cd` aborts the shell chain before later statements run,
  so no mis-classified access can occur.
- `~` expansion resolves to the current user's home directory; bare `cd`
  (no argument) targets the home directory.
- The effective-cwd tracking happens at guard-evaluation time only; it does
  not change how the shell actually executes the command.
