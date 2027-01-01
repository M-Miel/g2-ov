# Data sources

All requests go through `lib/sources.mjs`, which also does the caching. Keep it that way.

## NS: trains

- Limit: 300 requests per 5 minutes per key.
- Departures: `/api/v2/departures`. NS calls it deprecated, but the successor (`timetable-api`) rejects Ns-App keys.
- It shows about the coming hour and ignores `dateTime` for Dutch stations.
- Times look like `+0100`, without a colon. Use `parseNs`.
- Stations have `lat` and `lng`; Transitous has `lat` and `lon`.
- Answers stay with the key that asked. Only the station list is shared.

## Transitous: bus, tram, metro

- Run by volunteers. Cache, and do not ask more often than needed.
- Wants a contact address in the `User-Agent`, and only open-source, non-commercial projects.
- Stops near a point: `/api/v5/stoptimes` with `center` and `radius`.
- Each side of the road is its own stop. Group by `norm(place.name)`.
- `realTime: false` means timetable only. Show `plan`, never "op tijd".

## When a source fails

Never fail silently: half a list looks like a complete one. Show the source that works and name the one that does not.
