# Stage 4: release

Bring it to the glasses.

## Inputs

| Read | Why |
|---|---|
| `work/<feature>/check.md` | what the owner must still try |
| [README.md](../../README.md) | how users install it; update it if that changed |

## Process

1. Raise `version` in `even-app/app.json`.
2. Open a pull request: what changes, a picture, and what was not checked.
3. The owner reviews and merges. Netlify then deploys the backend.
4. Build the app: `npm run backend -- https://g2-ov.netlify.app && npm run pack`.
   Do not commit what the first command changes.
5. The owner uploads `g2-ov.ehpk` and tries it on the glasses.

## Outputs

A merged pull request and an installed app.

## Check

"Done when" in `plan.md` is true on real glasses. Set `status: done`.
