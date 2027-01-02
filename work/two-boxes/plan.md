---
status: checking
next: owner reviews the pull request and tries the opening on the glasses
---
# Two boxes and an opening

**Goal:** see at a glance what is bus and what is train, in the app and the widget, with a short opening.

**Done when:** on real glasses the cards are clear, nothing flashes, and the opening takes at most half a second.

Design: version B on the owner's canvas, changed by him: stop card on top of the departures, clock in the top right corner.

## Steps

- [x] 1. Cards in the app.
- [x] 2. Opening: a bus and a train drive through their boxes while the location is looked up.
- [x] 3. The same cards in the widget, on the new route `/api/cards`.
- [x] 4. Tests and pictures.
- [ ] 5. Try it on the glasses.

## Different from the plan

- All corners of a card are round: the glasses allow one radius per box.
- The widget shows `gps 16:20` when the place is more than 5 minutes old. This is not in the design, but without it old departures look like they are near.

## Open questions

- [ ] Is the glasses' Bluetooth fast enough to show the steps of the opening? If not, it skips steps.
- [ ] Is the dim text of the stop name readable outdoors?
