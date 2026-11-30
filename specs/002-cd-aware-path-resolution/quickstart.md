# Quickstart: validating cd-aware path resolution

## Prerequisites

- Repository root: `/home/dave/source/dave-pi-extensions`
- Node.js with dev dependencies installed (`npm install`)

## Automated validation

```bash
npm test                # all tests, including new regression tests
npm run typecheck       # type check
npx eslint .            # lint
npm run format:check    # formatting
```

The regression tests in `test/extensions/pi-gate/bash-guard.test.ts` cover the
normative cases in [contracts/guard-decision-contract.md](contracts/guard-decision-contract.md),
including the original bug repro (R2: `cd test && touch ../README.md`
resolves to the project README with no file-access prompt) and the escalation
cases (R4).

## Manual validation (end-to-end)

1. Start a pi session with cwd `/home/dave/source/dave-pi-extensions` and
   pi-gate enabled with default config.
2. Run the bash tool with:
   `cd /home/dave/source/dave-pi-extensions/test && touch ../README.md`
3. **Expected (fixed)**: no file-access prompt — `../README.md` resolves to
   the project README and is auto-allowed. (Before the fix this prompted for
   the nonexistent external path `/home/dave/source/README.md`.)
4. Run: `cd /tmp && touch pi-gate-quickstart-check.txt`
   **Expected**: file-access prompt for `/tmp/pi-gate-quickstart-check.txt`
   (external path correctly identified). Deny it, then delete nothing — the
   file was never created.
5. Run: `cd "$(pwd)" && touch ./README.md`
   **Expected**: command escalates to the judge/manual-approval path rather
   than silently classifying `./README.md`.

## Definition of done

- All four quality-gate commands above pass.
- Regression tests for every contract rule R1–R6 exist and pass.
- Manual scenarios 2–5 behave as expected.

See [data-model.md](data-model.md) for the effective-cwd state model and
[research.md](research.md) for design decisions.
