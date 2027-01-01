# Stage 2: build

Turn the plan into code and tests.

## Inputs

| Read | Why |
|---|---|
| `work/<feature>/plan.md` | the steps, and what is done |
| `CONTEXT.md` of the folder you edit | which file does what, and its rules |
| [docs/sources.md](../../docs/sources.md) | only for work on NS or Transitous |
| [docs/glasses.md](../../docs/glasses.md) | only for work on the screen or widget |

## Process

1. Make a branch with the name of the feature. Set `status: building`.
2. Build one step at a time, with its test. Tests use fixed data and no network.
3. Tick off the step in `plan.md`. If you do something different from the plan, write down what and why.
4. New fact about a source or the glasses? Add it to `docs/`.

## Outputs

Code, tests, and an up-to-date `plan.md`.

## Check

`npm test` passes. Then go to [stage 3](../03_check/CONTEXT.md).
