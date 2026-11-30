# Data Model: cd-aware path resolution

## Entities

### StatementEntry (existing, unchanged)

An ordered unit of evaluation produced by `parseStatementEntries`.

| Field | Type | Notes |
|-------|------|-------|
| `text` | `string` | Statement source text |
| `cmd` | `AstCommand \| null` | AST node; `null` for raw command-expansion subshell text |

New derived context per entry (not stored): whether the entry appeared under a
`Subshell` or statement-group node, used only to mark `cd` as untrackable.

### EffectiveWorkingDirectory (new, loop-local state)

The directory against which relative paths in the current statement resolve.

| Attribute | Value |
|-----------|-------|
| Initial value | Session cwd passed to `checkBashCommand` |
| Update rule | Replaced when a statement is a statically resolvable plain `cd` |
| Scope | One `checkBashCommand` invocation; discarded afterward |

**Validation rules** (from spec FR-001–FR-003, FR-006):
- Must be initialized before the first statement is evaluated.
- Statements before the first `cd` must resolve against the initial value.
- Updates must compose for chained relative `cd`s (`cd a && cd b/c` → `a/b/c`).

### CdResolution (new helper result)

Result of inspecting a statement for cwd impact. One of:

| Variant | Meaning | Effect |
|---------|---------|--------|
| `not-cd` | Statement has no cwd impact | Effective cwd unchanged |
| `resolvable(dir)` | Plain `cd` with static target | Effective cwd becomes `dir` (absolute, normalized) |
| `untrackable` | cwd impact cannot be statically determined | Whole command escalates to judge/manual-approval |
| `ignored-subshell-cd` | `cd` inside a command-expansion subshell | Effective cwd unchanged (statically known no-op) |

**Validation rules** (from spec FR-002, FR-004):
- `resolvable` targets normalize to absolute paths (relative against the
  current effective cwd; `~`/bare `cd` against the user's home).
- `untrackable` covers: dynamic `cd` targets (expansion, substitution, glob),
  `cd -`, `pushd`/`popd`, and `cd` under a subshell/statement-group node.

## State Transitions

```text
effectiveCwd = sessionCwd
for each StatementEntry:
  classify cd impact (CdResolution)
  not-cd / ignored-subshell-cd → evaluate statement with effectiveCwd
  resolvable(dir)              → evaluate statement with effectiveCwd;
                                 then effectiveCwd = dir
  untrackable                  → escalate whole command to judge/manual approval;
                                 stop per-statement evaluation
```

Note: a plain `cd` statement itself is evaluated (bash-allow matching) with the
cwd in effect *before* it runs; the update applies to subsequent statements.

## Relationships

- `checkBashCommand` owns `EffectiveWorkingDirectory` and consumes
  `StatementEntry` × `CdResolution` per iteration.
- `checkSingleCommand` / `checkFileAccess` receive the effective cwd as their
  existing `cwd` parameter — their contracts are unchanged (spec FR-005).
