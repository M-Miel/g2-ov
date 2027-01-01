---
status: checking
next: owner reviews the pull request and tries the items under "Not checked" in check.md
---
# Nearby departures

**Goal:** open G2 OV and see what leaves near you: live buses of the closest stop and live trains of the closest station. Hide lines, stops and stations you never use with a list on the phone.

**Done when:** opening the app outdoors shows the right stop, station, tracks and times within about 5 seconds, they match the NS app and 9292 at two different places, and an ignored line stays hidden after a restart.

## Steps

- [ ] 1. **Owner:** try opening the app by voice, see "Voice test" below.
- [ ] 2. **Owner:** tag the old version: `git tag v1.2.0-trip-planner 523bda6 && git push origin v1.2.0-trip-planner`. GitHub refused the tag from the build workspace.
- [x] 3. `nearestStations(lat, lon, n)` in `lib/sources.mjs`: unique Dutch stations by straight-line distance.
- [x] 4. `nearbyStops(lat, lon)` in `lib/sources.mjs`: bus, tram and metro within 200, then 500, then 1200 m, grouped by stop name.
- [x] 5. `lib/nearby.mjs`: drop ignored rows, then take the closest stop and station with a departure in the next 60 minutes, at most 4 rows each.
- [x] 6. Ignore list, stored as `ignore/<user id>`: a line (in one direction or all), a stop or a station. At most 100.
- [x] 7. Routes `POST /api/nearby` and `POST /api/ignore`.
- [x] 8. One glasses screen: buses on top, trains below. New times every 30 seconds, new location every 2 minutes. Tap refreshes, double tap closes.
- [x] 9. Phone page: "Nu in de buurt" with "Negeer", and "Genegeerd" with "Toon weer". Saved home and work are not erased.
- [x] 10. Tests with fixed data.
- [x] 11. Widget: the same rows for the last known location, with its age in the title.
- [x] 12. Park the trip planner: off the glasses and the widget, backend and tests stay. See [trip-planner](../trip-planner/plan.md).
- [ ] 13. Pull request; the owner merges; build the final app.

## Voice test

Takes 10 minutes. Select **Even Agent** in the Even app and install `g2-ov.ehpk`.

1. Say "Hey Even, open G2 OV", "start G2 OV" and "launch G2 OV".
2. Set `name` in `even-app/app.json` to an easy English word pair such as `Nearby Transit`, raise `version`, run `npm run pack`, install it and try again.
3. Write the result in `check.md`. If it works, keep that name. If not, the app opens from the glasses menu; ask the owner before building another voice route.

## Different from the plan

- The search for stops also widens when everything close by is ignored. Otherwise a stop at 300 m would stay hidden behind an ignored one at 100 m.
- Double tap does not stop the timers. The glasses first ask whether you want to close, and you can stay. They stop at the real exit.
- One timer instead of two: every fourth refresh also asks for the location.
- If the location cannot be refreshed, the old place stays and the screen shows `gps 16:20`.
- The voice answer no longer says "Staat in je widget", because the widget does not show trips now.

## Open questions

- [ ] Can Even AI open an app from Even Hub, or a private build? A review says "specific apps"; Even's help page names only built-in features.
- [ ] Does opening by voice work in Dutch? Assume English.
- [ ] Does the app keep refreshing with the phone locked in a pocket?
- [ ] Do trams and metros count as "bus"? The plan says yes.
- [ ] Ignore one direction or both? The plan offers one direction first.
