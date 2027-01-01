# Check: nearby departures

| What | How | When | Result |
|---|---|---|---|
| Choice, ignore list, failures, column widths, timers | `npm test` | 2027-01-01 | pass |
| Glasses screen, first view | simulator 0.10.0, example data | 2027-01-01 | pass |
| Refresh after 30 seconds | simulator, example data | 2027-01-01 | pass |
| Both sources down after a good screen: rows stay, `OUD` | simulator, example data | 2027-01-01 | pass |
| Hide a line on the phone page and show it again | Chrome, example data | 2027-01-01 | pass |
| `npm run pack` | command line | 2027-01-01 | pass |

## Not checked

- [ ] Real NS and Transitous answers: the workspace could not reach them. Most important: `/api/v5/stoptimes` with `radius` 200 and `mode=BUS,TRAM,SUBWAY`.
- [ ] Two places outdoors, compared with the NS app and 9292, and within 5 seconds.
- [ ] Real glasses: text width, tap, double tap, closing.
- [ ] An ignored line stays hidden after a restart.
- [ ] Refreshing with the phone locked in a pocket.
- [ ] The widget on the Dashboard.
- [ ] Opening by voice: see "Voice test" in [plan.md](plan.md).

Pictures, with example data: [glasses](glasses.png), [phone](phone.png).
