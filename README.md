# G2 OV

Ask for Dutch public transport by voice on Even G2 glasses. The answer also stays in a Dashboard widget.

- "Laat de bussen zien die vertrekken vanaf Eindhoven Centraal" gives a list of departures.
- "Show me the trains arriving Tilburg" gives a list of arrivals.
- "Ik wil naar Oisterwijk om 9 uur" gives one trip: when to leave, each ride, track or bay, and delays.
- "I want to go to Breda by 17:30" plans for arrival. "om" and "at" mean departure; "voor", "by" and "aankomst" mean arrival.

## Where the data comes from

| Part | Source |
|---|---|
| Trains in a trip: times, delays, tracks, cancellations | NS Reisinformatie API, `/api/v3/trips` (any date) |
| Train departure and arrival lists | NS Reisinformatie API (about the coming hour; later times use the timetable and say so) |
| Bus, tram, metro times and bays | Transitous (openOV data) |
| Route, transfers and walking time | Transitous; each train is then looked up at NS by train number |

If a train could not be checked with NS, the answer says so. "plan" means timetable only, no live data.

## 1. Test on your computer (Node 20 or newer)

1. Get a key at https://apiportal.ns.nl: make an account and subscribe to Ns-App.
2. Run:

```sh
npm install
npm test
NS_API_KEY=your-key HOME_PLACE="Eindhoven, Centraal Station" npm run ask -- "ik wil naar Oisterwijk om 9 uur"
```

Compare a few answers with the NS app and 9292 before you go on.

## 2. Put the backend on Netlify

1. Push this folder to a public GitHub repository. Transitous only allows open-source, non-commercial projects.
2. In Netlify, import the repository.
3. Under Environment variables, set:

| Name | Value |
|---|---|
| `NS_API_KEY` | your NS key |
| `OV_TOKEN` | a long random password, for example from `openssl rand -hex 24` |
| `CONTACT` | your repository address, which Transitous requires |
| `HOME_PLACE` | your usual start: a stop name, an address, or `51.44,5.48` |
| `PLACES` | optional, `{"werk":"Oisterwijk","uni":"TU Eindhoven"}` |

Never put these values in the repository. `HOME_PLACE` is sent to Transitous, so a stop near your home is more private than your address.

## 3. Voice

In the Even app: Even AI > Settings > Agent configuration > Custom agent.

- URL: `https://your-site.netlify.app/v1/chat/completions`
- Token: your `OV_TOKEN`

## 4. Widget

```sh
npm run backend -- https://your-site.netlify.app
npm run pack
```

Upload `g2-ov.ehpk` in the Even Hub developer portal and install it as a private build. Open G2 OV, paste `OV_TOKEN`, then add the widget to your Dashboard. The widget needs Even app 2.5.0 or newer.

The widget updates once a minute while the Even app is running. Check the time of the last update: "Bijgewerkt" on the trip card before you leave, and top right in the expanded view. If it is old, the data is old.
