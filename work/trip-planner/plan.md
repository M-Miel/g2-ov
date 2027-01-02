---
status: parked
next: wait for the owner
---
# Trip planner

**Goal:** "I want to go to Oisterwijk" gives one trip: when to leave, each ride, track and delays.

It was the main feature up to v1.2.0 (`523bda6`). The code and its tests stay, and the tests must stay green.

**Done when:** it is a second screen, opened from the nearby screen, with the nearby screen still first.

## What exists

- `bestTrip` and `trip` in `lib/ov.mjs`, `parse` in `lib/parse.mjs`, notices in `lib/notices.mjs`.
- Routes `/api/start`, `/api/go` and `/v1/chat/completions`.
- The old widget: `/api/widget` with `{ view: 'trip' }`, layout in `widget-layout.json`. Known fault: the large time is wider than its two pictures, so it is never shown (`tiles` in `lib/digits.mjs`).
- The old glasses menu: `git show 523bda6:even-app/src/glasses.js`.

## Open questions

- [ ] How do you open it? Single and double tap are taken.
- [ ] How do you give a destination without the phone?
