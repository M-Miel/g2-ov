# G2 OV: start here

Dutch public transport on Even Realities G2 glasses. A web app inside the Even phone app draws on the glasses; one Netlify function fetches the data. There is no other hardware.

This repository follows ICM (Interpretable Context Methodology): folders carry the instructions. Read this file, go to one folder, read its `CONTEXT.md`, and load only what that file names.

## Where to go

| You want to | Go to |
|---|---|
| Know what is being worked on | the top lines of each `work/*/plan.md` |
| Plan something new | [stages/01_plan](stages/01_plan/CONTEXT.md) |
| Write code | [stages/02_build](stages/02_build/CONTEXT.md) |
| Check a change | [stages/03_check](stages/03_check/CONTEXT.md) |
| Ship it | [stages/04_release](stages/04_release/CONTEXT.md) |
| Find the file to edit | [lib](lib/CONTEXT.md) (server), [even-app](even-app/CONTEXT.md) (glasses, phone, widget), [test](test/CONTEXT.md) |
| Know why it is built this way | [docs/decisions.md](docs/decisions.md) |
| Install or use the app | [README.md](README.md) |

## Folders

- `stages/`: how work is done. Numbered, in order. Changes rarely.
- `work/`: what is being done, one folder per feature. Changes all the time.
- `docs/`: stable facts about the data sources, the glasses and past decisions.
- `lib/`, `netlify/`, `even-app/`, `site/`, `test/`: the product.

## Always

- Never log, store or commit an NS key. Keep locations out of logs.
- This repository is public. Write nothing private in it, also not in `work/`.
- `main` deploys to Netlify by itself. Work on a branch; the owner reviews and merges.
- Show a picture of large visual changes before they are merged.
- `npm test` must pass. It also checks this structure.
- One fact has one home. Link to it instead of copying it.
- A `HANDOFF*.md` is a messenger, not a home: move what it says into `work/` and `docs/`, and do not commit it.
