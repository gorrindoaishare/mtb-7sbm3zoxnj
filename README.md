# Milan transit board

A personal, phone-first dashboard of live ATM bus and tram arrivals in Milan.
Static site (GitHub Pages); settings are saved only in your browser.

## Files

| File | What it is |
|---|---|
| `index.html` | The app |
| `stops.txt` | Surface stop poles (tab-separated: id, name, lines, lat, lon) |
| `directions.json` | Per line: tram/bus and the ordered stops for each direction |
| `worker/worker.js` | Cloudflare Worker that forwards ATM live-arrival requests (CORS) |

## Data sources

- **Stops:** Comune di Milano open data, "ATM - Fermate linee di superficie urbane"
  (`tpl_fermate.csv`), CC BY 4.0. Converted to `stops.txt` on 2026-11-28.
- **Directions:** ATM GiroMilano journey patterns (`/tpl/journeyPatterns/{line}|{0,1}`),
  fetched 2026-11-28. Unofficial endpoint.
- **Live arrivals:** ATM GiroMilano `/tpl/stops/{code}/linesummary`, via the Worker.
  Unofficial endpoint; it can change without notice.

No placeholder or simulated data: a line with no live data shows "—".
