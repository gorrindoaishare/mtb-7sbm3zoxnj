# Milan transit board

A personal setup for live ATM bus and tram arrivals in Milan. Everything lives in this repo.

- **Web app** (GitHub Pages) — where you add favorite stops and route groups.
  Saves them to `widget/stops.txt`.
- **Scriptable widget** (iPhone) — reads `widget/stops.txt` and shows live waits.
  Live times come straight from your phone to ATM. (A cloud proxy was tried and removed: ATM's network blocks it.)

App: https://gorrindoaishare.github.io/mtb-7sbm3zoxnj/

## Files

| File | What it is |
|---|---|
| `index.html` | Web app: stop search (place → line and direction), favorites, route groups, Save/Load to GitHub |
| `app.css` | Pre-built Tailwind styles for `index.html` (no CDN script runs on the page) |
| `build/` | Tailwind config and input used to rebuild `app.css` |
| `scriptable/milan-board.js` | **Scriptable widget code** — widget plus a full-screen board (opened from the app or a home-screen icon) styled like the web app; tap a stop name to open it in Google Maps. The copy on the phone should match this file |
| `widget/stops.txt` | Your stops and groups (written by the web app; hand edits are fine) |
| `stops.txt` | Official stop list, tab-separated: id, name, lines, lat, lon |
| `directions.json` | Per line: tram/bus (`mode` 1/3) and ordered stop codes for each direction |
| `atm-names.json` | ATM's own name for each stop code (e.g. 12425 → "P.za Ferravilla"); search matches these as well as the city's street-address names |

## `widget/stops.txt` format

```
11783, 9, Monte Nero        ← stop code, line, optional label (favorite stops)

[Ways to Centrale]          ← group heading; lines below belong to the group
11492, 19
11783, 9
```

Lines starting with `#` are ignored.

## Setup from scratch

1. **Widget:** install Scriptable, create a script named `Milan Board`, paste
   `scriptable/milan-board.js`, add a large Scriptable widget, set When Interacting to Run Script.
2. **Web app key** (to Save from the web app): GitHub → Settings → Developer settings →
   Fine-grained tokens → Generate. Repository access: only this repo. Permissions:
   Contents = Read and write. Set an expiry. Paste it in the web app's ⚙︎ Settings on each device.
   Revoke it on GitHub any time.

## Making changes

- **Web app:** edit `index.html`. If you add new Tailwind classes, rebuild the CSS:
  `npx tailwindcss@3 -c build/tailwind.config.js -i build/input.css -o app.css --minify`
- **Widget:** edit `scriptable/milan-board.js` here, then paste it into Scriptable again
  (the phone runs its own copy; it does not auto-update from the repo).
- **Refresh stop data:** `stops.txt` comes from the Comune di Milano CSV below;
  `directions.json` from ATM journey patterns. Both were fetched 2026-11-28.

## Data sources

- **Stops:** Comune di Milano open data, "ATM - Fermate linee di superficie urbane"
  (`tpl_fermate.csv`), CC BY 4.0.
- **Directions and ATM stop names:** ATM GiroMilano `/tpl/journeyPatterns/{line}|{0,1}` (unofficial), fetched 2026-11-28.
- **Live arrivals:** ATM GiroMilano `/tpl/stops/{code}/linesummary` (unofficial; can change without notice).

No placeholder or simulated data anywhere: unknown values show as "—" or an error.

## Security notes

- The web app stores the GitHub key in the browser's local storage on each device.
- A Content-Security-Policy limits the page to talking to GitHub's API, and no third-party scripts load.
- The key should be fine-grained: this repo only, Contents read/write.
