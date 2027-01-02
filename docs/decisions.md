# Decisions

What was chosen, why, and what was not chosen. Newest first.

| Decision | Why | Not chosen |
|---|---|---|
| The new widget has its own route, `/api/cards` (2027-01) | The installed 1.3.0 keeps working after a merge. `/api/widget` can lose its nearby view once nobody uses 1.3.0 | Changing `/api/widget` |
| New text settles with a scramble of at most 0.45 seconds; on a refresh only in lines that changed (2027-01) | The owner's choice. It shows what is new without moving the rest | An arrow driving through the boxes: built, and rejected by the owner |
| The widget does not animate (2027-01) | Even refreshes it at most once a minute with fixed text, runs no code in it, and shows only the first frame of a GIF | - |
| `/api/widget` shows what is near; `{ view: 'trip' }` still gives the old trip widget (2027-01) | Its tests keep guarding the parked trip planner | Deleting the trip widget |
| The phone page gets its list from the running glasses screen (2027-01) | One request for both, and they always show the same | A request of its own |
| ICM folders around the code; the code itself did not move (2027-01) | `netlify.toml`, the pack script and the tests depend on the paths | Moving the code into stage folders |
| The app screen is the main view, the widget is second (2027-01) | Only an opened app can read GPS, and Even AI opens features, not widgets | Widget only: its location would be old |
| "Closest" is a straight line, and skips stops with nothing left to show (2027-01) | Simple and fast; a stop with only ignored lines is useless | Walking distance: more requests. Look again if a canal, railway or motorway gives wrong picks |
| The ignore list is on the server, edited on the phone (2027-01) | Glasses and widget follow the same list | Storage in the Even app: the server makes the widget |
| The trip planner is parked, not deleted (2027-01) | The first version stays small and the work is not lost | Deleting it |
| Trains from NS, other transport from Transitous | Train times from Transitous did not match the NS app | Transitous for everything |
| The repository is public | Transitous allows only open-source, non-commercial projects | Private |
| Everyone uses their own NS key, which is also the login | The backend needs no secrets | One shared key |

## Tried and rejected

- **A widget that finds your location.** Even's widget documentation shows no GPS access.
- **G2 OV as the "Hey Even" agent for daily use.** Even's own commands then stop working, and the agent gets no location.
- **OVapi for buses.** Could not be reached from any test environment.
- **All stops within 300 m of a station.** It mixed in buses from 18 Septemberplein. Group by stop name.
