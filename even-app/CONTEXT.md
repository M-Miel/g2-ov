# even-app: glasses, phone page and widget

| File | Job |
|---|---|
| `src/glasses.js` | The screen on the glasses |
| `src/scramble.js` | The text scramble |
| `src/settings.js` | The page on the phone; starts the glasses screen |
| `public/index.html` | The phone page itself |
| `public/widget/` | Dashboard widget: layout and where its data comes from |
| `app.json` | Name, version and permissions |

## Rules

- `app.json` and `manifest.json` say `YOUR-SITE` on purpose. `npm run backend` fills it in; do not commit that.
- `public/settings.js` is built. Edit `src/`.
- Everything in `public/` ends up in the app, so keep notes out of it.

## Check

`npm test`, then look at it in the simulator: [stage 3](../stages/03_check/CONTEXT.md). Limits of the screen: [docs/glasses.md](../docs/glasses.md).
