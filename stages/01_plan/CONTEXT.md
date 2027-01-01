# Stage 1: plan

Turn a wish into steps that someone else could build.

## Inputs

| Read | Why |
|---|---|
| the owner's request | what it is for |
| [docs/decisions.md](../../docs/decisions.md) | what was already decided or rejected |
| [docs/sources.md](../../docs/sources.md) | only if it needs transport data |
| [docs/glasses.md](../../docs/glasses.md) | only if it shows something on the glasses |

## Process

1. Copy `work/_template/` to `work/<feature-name>/`.
2. Fill in `plan.md`: goal, steps, and "done when" as something you can see or measure.
3. Put questions only the owner or real glasses can answer under "Open questions".
4. A choice that outlives this feature goes in `docs/decisions.md`.

## Outputs

`work/<feature>/plan.md` with `status: planned`.

## Check

The owner agrees with the goal and "done when". Then go to [stage 2](../02_build/CONTEXT.md).
