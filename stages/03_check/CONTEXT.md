# Stage 3: check

Find out whether it works outside the tests.

## Inputs

| Read | Why |
|---|---|
| `work/<feature>/plan.md` | "Done when" and the open questions |
| `work/<feature>/check.md` | what was checked already |

## Process

1. Run `npm test` and `npm run pack`.
2. Look at the screen in the simulator. In two terminals:
   `npx esbuild --servedir=even-app/public --serve=5173` and
   `npx @evenrealities/evenhub-simulator http://localhost:5173`.
   It does not show widgets.
3. Compare real answers with the NS app and 9292.
4. Write each result in `check.md`: what, where, when, pass or fail. Say what was not checked.

## Outputs

`work/<feature>/check.md` and a picture for the owner if the screen changed.

## Check

Nothing says "fail". Items that need real glasses or a real key may stay open, but they are listed. Then go to [stage 4](../04_release/CONTEXT.md).
