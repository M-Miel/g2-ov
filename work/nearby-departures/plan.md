---
status: planned
next: step 1 (owner, with the glasses) and step 3 (code) can go side by side
---
# Nearby departures

**Goal:** open G2 OV and see what leaves near you: live buses of the closest stop and live trains of the closest station. Hide lines, stops and stations you never use with a list on the phone.

**Done when:** opening the app outdoors shows the right stop, station, tracks and times within about 5 seconds, they match the NS app and 9292 at two different places, and an ignored line stays hidden after a restart.

## Steps

- [ ] 1. **Owner:** try opening the app by voice, see "Voice test" below.
- [ ] 2. Tag the old version: `v1.2.0-trip-planner` on `523bda6`.
- [ ] 3. `nearestStations(lat, lon, n)` in `lib/sources.mjs`: unique Dutch stations by straight-line distance.
- [ ] 4. `nearbyStops(lat, lon)` in `lib/sources.mjs`: bus, tram and metro within 200, then 500, then 1200 m, grouped by stop name.
- [ ] 5. `lib/nearby.mjs`: drop ignored rows, then take the closest stop and station with a departure in the next 60 minutes, at most 4 rows each.
- [ ] 6. Ignore list, stored as `ignore/<user id>`: a line (in one direction or all), a stop or a station. At most 100.
- [ ] 7. Routes `POST /api/nearby` and `POST /api/ignore`.
- [ ] 8. One glasses screen: buses on top, trains below. New times every 30 seconds, new location every 2 minutes. Tap refreshes, double tap closes.
- [ ] 9. Phone page: "Nu in de buurt" with "Negeer", and "Genegeerd" with "Toon weer". Saved home and work are not erased.
- [ ] 10. Tests with fixed data.
- [ ] 11. Widget: the same rows for the last known location, with its age in the title.
- [ ] 12. Park the trip planner: off the glasses and the widget, backend and tests stay. See [trip-planner](../trip-planner/plan.md).
- [ ] 13. Pull request; the owner merges; build the final app.

## Voice test

Takes 10 minutes. Select **Even Agent** in the Even app and install `g2-ov.ehpk`.

1. Say "Hey Even, open G2 OV", "start G2 OV" and "launch G2 OV".
2. Set `name` in `even-app/app.json` to an easy English word pair such as `Nearby Transit`, raise `version`, run `npm run pack`, install it and try again.
3. Write the result in `check.md`. If it works, keep that name. If not, the app opens from the glasses menu; ask the owner before building another voice route.

## Different from the plan

Nothing yet.

## Open questions

- [ ] Can Even AI open an app from Even Hub, or a private build? A review says "specific apps"; Even's help page names only built-in features.
- [ ] Does opening by voice work in Dutch? Assume English.
- [ ] Does the app keep refreshing with the phone locked in a pocket?
- [ ] Do trams and metros count as "bus"? The plan says yes.
- [ ] Ignore one direction or both? The plan offers one direction first.
