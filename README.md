# G2 OV

See what leaves near you on Even G2 glasses: live buses of the closest stop and live trains of the closest station.

- Open G2 OV on your glasses. Buses are on top, trains below, with delay and track or bay.
- Times refresh every 30 seconds, your location every 2 minutes. Tap to refresh now, double tap to close.
- The time of the last refresh is at the top right. `OUD` in front of it means the last refresh failed. `gps 16:20` beside the station means your location is from 16:20.
- A `!` after a track means it has changed.

"Closest" is a straight line. A stop or station with nothing to show in the next hour is skipped. Trams and metros count as buses.

## Hide what you never use

Open G2 OV on your phone. "Nu in de buurt" lists the lines, stop and station near you, each with a "Negeer" button. A line is hidden in one direction at a time. "Genegeerd" shows what you have hidden and brings it back. The glasses and the widget follow the same list.

## Widget

The Dashboard widget shows the same departures for the last place where you opened the app, because a widget cannot ask for your location. If that is more than 5 minutes ago, it says when, for example "gps 16:20".

## Trip planning

Trip planning comes back later as a second screen. The backend still answers questions such as "ik wil naar Oisterwijk om 9 uur" for a custom Even AI agent (URL `https://your-site.netlify.app/v1/chat/completions`, token: your NS key). Even's own voice commands do not work while a custom agent is selected.

## Where the data comes from

| Part | Source |
|---|---|
| Trains: times, delays, tracks, cancellations | NS Reisinformatie API |
| Bus, tram, metro: times and bays | Transitous (openOV data) |

"plan" means timetable only: buses that start at a station often get live times only once they have left. If one source does not answer, the other is still shown and the problem is named.

## Your own NS key

Everyone uses their own free NS key. You enter it in the Even app, and it is also your login.

- The backend needs no secret settings. It passes your key on to NS and nothing else.
- The backend never saves the key. It saves your last location and ignore list under a hash of the key.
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
3. Open G2 OV, fill in your NS key and tap "Opslaan en testen". Allow location when asked.
4. Add G2 OV to your Dashboard.

Your location is sent to the backend, and from there to Transitous to find stops. It is rounded to about 10 metres, and the newest one replaces the last.

The widget updates once a minute while the Even app is running. Check the time at the top right of the expanded view: if it is old, the data is old.

## Working on the code

Start at [AGENTS.md](AGENTS.md). It says where everything is, for people and for AI tools.
