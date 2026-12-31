# G2 OV

Ask for Dutch public transport by voice on Even G2 glasses. The answer also stays in a Dashboard widget.

- "Laat de bussen zien die vertrekken vanaf Eindhoven Centraal" gives a list of departures.
- "Show me the trains arriving Tilburg" gives a list of arrivals.
- "Ik wil naar Oisterwijk om 9 uur" gives one trip: when to leave, each ride, track or bay, and delays.
- "I want to go to Breda by 17:30" plans for arrival. "om" and "at" mean departure; "voor", "by" and "aankomst" mean arrival.

## Where you start, and how you get to the station

Open G2 OV on your glasses. It takes your location, lets you pick a place, and compares walking, cycling and the bus with real leaving times. Tap one and the trip goes to your widget.

By voice: "Ik wil naar Oisterwijk" gives the same comparison. Answer with "Hey Even, fiets", "lopen" or "bus", or say it at once: "ik wil met de fiets naar Oisterwijk".

- Your trip starts where you say, else at your location, else at home.
- Voice cannot ask for your location itself. It uses the last one from G2 OV, for 15 minutes.
- You leave 3 minutes early by default, plus 3 minutes to park a bike. You can change the 3 minutes, or always use one way to travel.

## Where the data comes from

| Part | Source |
|---|---|
| Trains in a trip: times, delays, tracks, cancellations | NS Reisinformatie API, `/api/v3/trips` (any date) |
| Train departure and arrival lists | NS Reisinformatie API (about the coming hour; later times use the timetable and say so) |
| Bus, tram, metro times and bays | Transitous (openOV data) |
| Route, transfers and walking time | Transitous; each train is then looked up at NS by train number |

If a train could not be checked with NS, the answer says so. "plan" means timetable only: buses that start at a station often get live times only once they have left, and trains more than two hours ahead have none yet.

## Notices

The widget shows notices that affect the trip you chose, for example "Let op IC: rijdt minder vaak". The expanded view and the voice answer give the full text.

- Shown: cancelled or fewer services, detours, closed stops, replacement buses, extra travel time and early last rides.
- Left out: notices about other lines, other stretches or other days, and news that does not change your ride.
- Notices come from Transitous and are refreshed about every five minutes. Operators write them as free text, so a notice can be missed. Delays and cancellations of your own ride are checked separately.

## Your own NS key

Everyone uses their own free NS key. You enter it in the Even app, and it is also your login.

- The backend needs no secret settings. It passes your key on to NS and nothing else.
- The backend never saves the key. It saves your home, work and last trip under a hash of the key.
- Whoever runs the backend could technically read keys while they pass through, so only use a backend you trust, or run your own.

Get a key at https://apiportal.ns.nl: make an account and subscribe to **Ns-App**.

## 1. Test on your computer (Node 20 or newer)

```sh
npm install
npm test
```

Mac or Linux:

```sh
NS_API_KEY="your-key" HOME_PLACE="Eindhoven, Centraal Station" npm run ask -- "ik wil naar Oisterwijk om 9 uur"
```

Windows (PowerShell):

```powershell
$env:NS_API_KEY="your-key"
$env:HOME_PLACE="Eindhoven, Centraal Station"
node ask.mjs "ik wil naar Oisterwijk om 9 uur"
```

Compare a few answers with the NS app and 9292 before you go on.

## 2. Put the backend on Netlify

Import this repository in Netlify and deploy. You do not need to set any keys. If you use your own copy, set `CONTACT` to your repository address, because Transitous wants to know who is calling.

Keep the repository public: Transitous only allows open-source, non-commercial projects.

## 3. Build and install the app

```sh
npm run backend -- https://your-site.netlify.app
npm run pack
```

1. Upload `g2-ov.ehpk` at https://hub.evenrealities.com/login, tab Builds.
2. In the Even app, install it from Me > Apps > Private builds. The widget needs Even app 2.5.0 or newer.
3. Open G2 OV and fill in your NS key, home and work. Tap "Opslaan en testen".
4. Add G2 OV to your Dashboard.

Your location is sent to the backend and to Transitous to plan the route. It is rounded to about 10 metres, the newest one replaces the last, and it is not saved with your trips.

Home and work are sent to Transitous to find them. A stop near your home is more private than your address.

## 4. Voice

Even keeps voice settings separately, so enter the key once more: Even AI > Settings > Agent configuration > Custom agent.

- URL: `https://your-site.netlify.app/v1/chat/completions`
- Token: your NS key

The widget updates once a minute while the Even app is running. Check the time of the last update: "Bijgewerkt" on the trip card before you leave, and top right in the expanded view. If it is old, the data is old.
