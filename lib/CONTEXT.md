# lib: the server

Plain ES modules without a framework. `netlify/functions/ov.mjs` connects them to Netlify.

| File | Job |
|---|---|
| `server.mjs` | Routes, login, and everything that is stored |
| `nearby.mjs` | What leaves near you, and the ignore list |
| `sources.mjs` | Every request to NS and Transitous, and the caching |
| `ov.mjs` | Lists and trips, as voice answer and as widget |
| `notices.mjs` | Which service notices affect a trip |
| `parse.mjs` | Spoken question to request |
| `fit.mjs` | Cuts text so it fits a column |
| `time.mjs` | Dutch local time |
| `digits.mjs` | Large digits as images, for the widget |

## Rules

- A new route goes in `server.mjs` and in `config.path` of `netlify/functions/ov.mjs`.
- Storage is per user, under a hash of the key: `user/`, `loc/`, `ignore/`, `last/`, `recent/`, `ask/`.
- Round a location to 4 decimals before it is stored or sent on.
- Errors a user may read are an `OvError` in Dutch or in the language of the question.

## Check

`npm test`. Facts about the sources: [docs/sources.md](../docs/sources.md).
