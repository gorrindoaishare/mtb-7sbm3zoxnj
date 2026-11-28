// Milan transit board — Scriptable widget + in-app screen
// Live ATM waits for the stops listed in widget/stops.txt in the GitHub repo.
// Edit stops in the web app (or on GitHub), then tap "Sync". No code changes needed.
// No placeholder data: anything unknown shows as "—" or an error message.
// Styling mirrors the web app (index.html): dark slate, group cards, coloured line badges.

const REPO = "gorrindoaishare/mtb-7sbm3zoxnj";
const STOPS_PATH = "widget/stops.txt";
const EDIT_URL = `https://github.com/${REPO}/edit/main/${STOPS_PATH}`;
const STOPS_URL = `https://api.github.com/repos/${REPO}/contents/${STOPS_PATH}`; // always fresh
const DIRECTIONS_URL = `https://raw.githubusercontent.com/${REPO}/main/directions.json`;
const ATM = (code) => `https://giromilano.atm.it/proxy.tpportal/api/tpPortal/tpl/stops/${code}/linesummary`;
const MAPS = (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`; // opens the Google Maps app if installed
const AUTO_SYNC_MINUTES = 5; // re-check the repo at most this often (falls back to the saved copy if offline)

// ---------- palette (same values as the web app) ----------
const C = {
  bg: "#0b0f17",
  card: "#131a26",
  border: "#243044",
  text: "#f1f5f9",
  sub: "#94a3b8",
  muted: "#64748b",
  orange: "#f97316",
  amber: "#fbbf24",
  amberSoft: "#fcd34d",
  green: "#34d399",
  groupText: "#6ee7b7",
  red: "#f87171",
  blue: "#93c5fd",
};

function badgeColors(line, mode) {
  const u = String(line).toUpperCase();
  const metro = { M1: "#e11d48", M2: "#16a34a", M3: "#eab308", M4: "#2563eb", M5: "#9333ea" };
  if (metro[u]) return { bg: metro[u], fg: u === "M3" ? "#020617" : "#ffffff" };
  if (mode === "bus") return { bg: "#0ea5e9", fg: "#020617" };
  return { bg: C.orange, fg: "#020617" }; // tram (and unknown) = ATM orange
}

function waitColor(wait) {
  if (wait === null) return C.muted;
  if (wait === 0) return C.green;
  if (wait === 1) return C.amber;
  if (wait <= 5) return C.amberSoft;
  return C.text;
}

// ---------- storage ----------
const fm = FileManager.local();
const dir = fm.joinPath(fm.documentsDirectory(), "milan-board");
if (!fm.fileExists(dir)) fm.createDirectory(dir);
const CACHE = {
  stops: fm.joinPath(dir, "stops.txt"),
  directions: fm.joinPath(dir, "directions.json"),
  synced: fm.joinPath(dir, "synced-at.txt"),
};

// ---------- sync with repo ----------
async function syncFromRepo() {
  const s = new Request(STOPS_URL);
  s.headers = { Accept: "application/vnd.github.raw" };
  const stopsText = await s.loadString();
  if (s.response.statusCode !== 200) throw new Error(`stops.txt: HTTP ${s.response.statusCode}`);
  const d = new Request(DIRECTIONS_URL);
  const dirText = await d.loadString();
  if (d.response.statusCode !== 200) throw new Error(`directions.json: HTTP ${d.response.statusCode}`);
  JSON.parse(dirText); // validate before saving
  fm.writeString(CACHE.stops, stopsText);
  fm.writeString(CACHE.directions, dirText);
  fm.writeString(CACHE.synced, String(Date.now()));
}

function lastSync() {
  return fm.fileExists(CACHE.synced) ? Number(fm.readString(CACHE.synced)) : 0;
}

// Lines before any [Group name] are favorites (group ""); later lines belong to that group.
function parseStops(text) {
  let group = "";
  const out = [];
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .forEach((l) => {
      const h = l.match(/^\[(.*)\]$/);
      if (h) {
        group = h[1].trim() || "Group";
        return;
      }
      const [code, line, ...label] = l.split(",").map((x) => x.trim());
      const s = { code, line: (line || "").toUpperCase(), label: label.join(", "), group };
      if (/^\d{5}$/.test(s.code) && s.line) out.push(s);
    });
  return out;
}

function parseWait(msg) {
  if (!msg) return null;
  if (/arrivo/i.test(msg)) return 0;
  const m = msg.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}

// ---------- data ----------
async function loadBoard(forceSync) {
  let syncError = null;
  if (forceSync || !fm.fileExists(CACHE.stops) || Date.now() - lastSync() > AUTO_SYNC_MINUTES * 60000) {
    try {
      await syncFromRepo();
    } catch (e) {
      syncError = String(e.message || e);
    }
  }

  const stops = fm.fileExists(CACHE.stops) ? parseStops(fm.readString(CACHE.stops)) : [];
  const directions = fm.fileExists(CACHE.directions) ? JSON.parse(fm.readString(CACHE.directions)) : {};

  // One ATM request per unique stop code
  const codes = [...new Set(stops.map((s) => s.code))];
  const live = {};
  await Promise.all(
    codes.map(async (code) => {
      try {
        const r = new Request(ATM(code));
        r.headers = { Accept: "application/json" };
        const j = JSON.parse(await r.loadString());
        const loc = j?.StopPoint?.Location || {};
        live[code] = {
          ok: true,
          name: j?.StopPoint?.Description || "",
          lines: j?.Lines || [],
          lat: Number.isFinite(loc.Y) ? loc.Y : null,
          lon: Number.isFinite(loc.X) ? loc.X : null,
        };
      } catch (e) {
        live[code] = { ok: false, error: "ATM unavailable" };
      }
    })
  );

  const rows = stops.map((s) => {
    const info = directions[s.line];
    const dirHit = info ? Object.values(info.dirs).filter((d) => d.stops.includes(s.code)) : [];
    const dest = dirHit.length === 1 ? dirHit[0].dest : null;
    const mode = info?.mode === 1 ? "tram" : info?.mode === 3 ? "bus" : null;
    const L = live[s.code];
    let waitText = "—";
    let note = "";
    if (!L?.ok) note = L?.error || "";
    else {
      const hit = L.lines.find((x) => String(x.Line?.LineCode).toUpperCase() === s.line);
      if (hit) waitText = hit.WaitMessage || "—";
      else note = "line not reported here";
    }
    return {
      ...s,
      dest,
      mode,
      waitText,
      wait: parseWait(waitText === "—" ? "" : waitText),
      note,
      stopName: L?.name || "",
      lat: L?.lat ?? null,
      lon: L?.lon ?? null,
    };
  });

  // Sections: favorites first, then each group in file order; soonest first within each.
  const sections = [];
  for (const r of rows) {
    let sec = sections.find((x) => x.name === r.group);
    if (!sec) sections.push((sec = { name: r.group, rows: [] }));
    sec.rows.push(r);
  }
  sections.forEach((sec) => sec.rows.sort((a, b) => (a.wait ?? 9999) - (b.wait ?? 9999)));
  return { stops, sections, syncError };
}

const wantSync = args.queryParameters?.sync === "1";
let { stops, sections, syncError } = await loadBoard(wantSync);
const runUrl = (q) => `scriptable:///run/${encodeURIComponent(Script.name())}${q}`;

// ---------- home-screen widget ----------
function buildWidget() {
  const family = config.widgetFamily || "large";
  const maxRows = family === "small" ? 3 : family === "medium" ? 4 : 9; // group headers count as rows

  const w = new ListWidget();
  w.backgroundColor = new Color(C.bg);
  w.setPadding(12, 12, 10, 12);
  w.url = runUrl(""); // tap anywhere else: open the full screen

  // Header: ATM badge, title, clock
  const head = w.addStack();
  head.centerAlignContent();
  const atm = head.addStack();
  atm.backgroundColor = new Color(C.orange);
  atm.cornerRadius = 3;
  atm.setPadding(1, 3, 1, 3);
  const atmT = atm.addText("ATM");
  atmT.font = Font.heavyMonospacedSystemFont(9);
  atmT.textColor = new Color("#020617");
  head.addSpacer(6);
  const title = head.addText("Milano");
  title.font = Font.heavySystemFont(14);
  title.textColor = Color.white();
  head.addSpacer();
  const clock = head.addDate(new Date());
  clock.applyTimeStyle();
  clock.font = Font.boldMonospacedSystemFont(11);
  clock.textColor = new Color(C.amber);
  w.addSpacer(8);

  if (stops.length === 0) {
    const t = w.addText(syncError ? `Couldn't load stops: ${syncError}` : "No stops yet. Tap Edit to add some.");
    t.font = Font.systemFont(11);
    t.textColor = new Color(syncError ? C.red : C.sub);
  }

  let budget = maxRows;
  for (const sec of sections) {
    if (budget <= 0) break;
    if (sec.name && budget < 2) break; // no orphan group headers

    const card = w.addStack();
    card.layoutVertically();
    card.backgroundColor = new Color(C.card);
    card.cornerRadius = 10;
    card.borderWidth = 1;
    card.borderColor = new Color(sec.name ? "#10b981" : C.border, sec.name ? 0.35 : 1);
    card.setPadding(6, 8, 6, 8);

    if (sec.name) {
      const gh = card.addStack();
      gh.centerAlignContent();
      const pill = gh.addStack();
      pill.backgroundColor = new Color("#10b981", 0.2);
      pill.cornerRadius = 3;
      pill.setPadding(1, 4, 1, 4);
      const pt = pill.addText("GROUP");
      pt.font = Font.heavySystemFont(7);
      pt.textColor = new Color(C.groupText);
      gh.addSpacer(5);
      const gn = gh.addText(sec.name);
      gn.font = Font.heavySystemFont(11);
      gn.textColor = Color.white();
      gn.lineLimit = 1;
      card.addSpacer(3);
      budget -= 1;
    }

    for (const r of sec.rows) {
      if (budget <= 0) break;
      const row = card.addStack();
      row.centerAlignContent();
      const bc = badgeColors(r.line, r.mode);
      const badge = row.addStack();
      badge.backgroundColor = new Color(bc.bg);
      badge.cornerRadius = 4;
      badge.size = new Size(28, 16);
      badge.centerAlignContent();
      const bt = badge.addText(r.line);
      bt.font = Font.heavyMonospacedSystemFont(10);
      bt.textColor = new Color(bc.fg);
      bt.minimumScaleFactor = 0.6;
      row.addSpacer(6);
      const label = r.label || r.stopName || `#${r.code}`;
      const txt = row.addText(r.note ? `${label} · ${r.note}` : r.dest ? `${label} → ${r.dest}` : label);
      txt.font = Font.mediumSystemFont(10);
      txt.textColor = new Color(r.note ? C.red : C.text);
      txt.lineLimit = 1;
      row.addSpacer();
      const wt = row.addText(r.wait === 0 ? "In arrivo" : r.waitText);
      wt.font = Font.boldMonospacedSystemFont(11);
      wt.textColor = new Color(waitColor(r.wait));
      card.addSpacer(2);
      budget -= 1;
    }
    w.addSpacer(5);
  }

  w.addSpacer();
  const foot = w.addStack();
  foot.centerAlignContent();
  const sync = foot.addText("↻ Sync");
  sync.font = Font.semiboldSystemFont(11);
  sync.textColor = new Color(C.green);
  sync.url = runUrl("?sync=1");
  foot.addSpacer(14);
  const edit = foot.addText("✎ Edit stops");
  edit.font = Font.semiboldSystemFont(11);
  edit.textColor = new Color(C.blue);
  edit.url = EDIT_URL;
  foot.addSpacer();
  if (syncError && stops.length) {
    const e = foot.addText("sync failed");
    e.font = Font.systemFont(9);
    e.textColor = new Color(C.red);
  }
  w.refreshAfterDate = new Date(Date.now() + 60 * 1000); // iOS decides actual timing
  return w;
}

// ---------- in-app screen: a small web page styled like the web app ----------
function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderHtml(status) {
  const time = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const rowHtml = (r) => {
    const bc = badgeColors(r.line, r.mode);
    const stopName = r.stopName || `Stop #${r.code}`;
    const top = r.label || stopName;
    const where = r.label ? stopName : "";
    const whereHtml =
      where && r.lat !== null && r.lon !== null
        ? `<a class="map" href="${esc(MAPS(r.lat, r.lon))}">${esc(where)}</a>`
        : esc(where);
    const topHtml =
      !r.label && r.lat !== null && r.lon !== null ? `<a class="map" href="${esc(MAPS(r.lat, r.lon))}">${esc(top)}</a>` : esc(top);
    let sub;
    if (r.note) sub = `${whereHtml}${where ? " · " : ""}<span class="err">${esc(r.note)}</span>`;
    else if (r.dest) sub = `${whereHtml}${where ? " " : ""}→ ${esc(r.dest)}`;
    else sub = whereHtml || '<span class="muted">Direction not listed</span>';
    const waitLabel = r.wait === 0 ? "In arrivo" : r.waitText;
    return `<div class="row">
      <span class="badge" style="background:${bc.bg};color:${bc.fg}">${esc(r.line)}</span>
      <div class="info"><div class="top">${topHtml}</div><div class="sub">${sub}</div></div>
      <span class="wait${r.wait !== null && r.wait <= 1 ? " pulse" : ""}" style="color:${waitColor(r.wait)}">${esc(waitLabel)}</span>
    </div>`;
  };
  const body = sections
    .map(
      (sec) => `<section class="card${sec.name ? " group" : ""}">
      ${sec.name ? `<div class="gh"><span class="pill">GROUP</span><h2>${esc(sec.name)}</h2></div>` : ""}
      ${sec.rows.map(rowHtml).join("")}
    </section>`
    )
    .join("");
  const empty = stops.length === 0 ? `<p class="muted pad">No stops yet. Tap Edit to add some.</p>` : "";
  const err = syncError ? `<p class="err pad">Sync failed: ${esc(syncError)}</p>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin:0; background:${C.bg}; color:${C.text}; font:15px/1.35 -apple-system, system-ui, sans-serif;
         padding: env(safe-area-inset-top) 12px calc(env(safe-area-inset-bottom) + 16px); -webkit-text-size-adjust:100%; }
  header { position:sticky; top:0; z-index:2; background:rgba(11,15,23,.95); -webkit-backdrop-filter:blur(8px);
           display:flex; align-items:center; gap:8px; padding:12px 2px 10px; border-bottom:1px solid ${C.border}; }
  .atm { background:${C.orange}; color:#020617; font:800 11px ui-monospace, Menlo, monospace; border-radius:4px; padding:3px 5px; }
  h1 { margin:0; font-size:18px; font-weight:800; }
  .clock { font:700 12px ui-monospace, Menlo, monospace; color:${C.amber}; background:${C.card}; border:1px solid ${C.border}; border-radius:5px; padding:2px 6px; }
  .status { font-size:11px; color:${C.sub}; }
  .actions { margin-left:auto; display:flex; gap:6px; }
  .btn { text-decoration:none; font-size:12px; font-weight:700; padding:6px 9px; border-radius:7px; border:1px solid ${C.border}; background:${C.card}; color:${C.text}; }
  .btn.sync { background:#10b981; border-color:#10b981; color:#020617; }
  .btn.edit { color:${C.blue}; }
  .card { background:${C.card}; border:1px solid ${C.border}; border-radius:12px; padding:10px 12px; margin-top:12px; box-shadow:0 8px 20px rgba(0,0,0,.25); }
  .card.group { border-color:rgba(16,185,129,.3); }
  .gh { display:flex; align-items:center; gap:8px; padding-bottom:8px; border-bottom:1px solid ${C.border}; }
  .pill { background:rgba(16,185,129,.2); color:${C.groupText}; border:1px solid rgba(16,185,129,.3); border-radius:4px; font-size:10px; font-weight:800; letter-spacing:.06em; padding:1px 5px; }
  h2 { margin:0; font-size:16px; font-weight:800; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .row { display:flex; align-items:center; gap:10px; padding:10px 0; border-bottom:1px solid rgba(36,48,68,.6); }
  .row:last-child { border-bottom:0; }
  .badge { flex:none; width:44px; text-align:center; font:800 13px ui-monospace, Menlo, monospace; border-radius:5px; padding:3px 0; }
  .info { flex:1; min-width:0; }
  .top { font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .sub { font-size:12px; color:${C.sub}; margin-top:2px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .wait { flex:none; min-width:68px; text-align:right; font:700 14px ui-monospace, Menlo, monospace; font-variant-numeric:tabular-nums; }
  a.map { color:inherit; text-decoration:underline dotted; text-underline-offset:3px; }
  a.map::before { content:"⌖ "; color:${C.blue}; }
  .err { color:${C.red}; } .muted { color:${C.muted}; } .pad { padding:10px 2px; }
  @keyframes led { 0%,100% { opacity:1 } 50% { opacity:.45 } }
  .pulse { animation: led 1.4s ease-in-out infinite; }
</style></head><body>
<header>
  <span class="atm">ATM</span><h1>Milano</h1><span class="clock">${esc(time)}</span>
  <span class="status">${esc(status || "")}</span>
  <div class="actions">
    <a class="btn" href="mtb://refresh">⟳</a>
    <a class="btn sync" href="mtb://sync">↻ Sync</a>
    <a class="btn edit" href="mtb://edit">✎ Edit</a>
  </div>
</header>
${err}${empty}${body}
</body></html>`;
}

async function presentScreen() {
  const wv = new WebView();
  let busy = false;

  async function reload(sync) {
    if (busy) return;
    busy = true;
    await wv.loadHTML(renderHtml(sync ? "Syncing…" : "Refreshing…"));
    ({ stops, sections, syncError } = await loadBoard(sync));
    await wv.loadHTML(renderHtml(""));
    busy = false;
  }

  // Taps on links: our buttons use mtb://…, stop names open Google Maps.
  wv.shouldAllowRequest = (req) => {
    const url = String(req.url || "");
    if (url.startsWith("mtb://")) {
      const action = url.slice(6).replace(/\/$/, "");
      if (action === "sync") reload(true);
      else if (action === "refresh") reload(false);
      else if (action === "edit") Safari.open(EDIT_URL);
      return false;
    }
    if (url.startsWith("https://www.google.com/maps")) {
      Safari.open(url);
      return false;
    }
    return true; // the page itself
  };

  await wv.loadHTML(renderHtml(""));
  await wv.present(false);
}

if (config.runsInWidget) {
  Script.setWidget(buildWidget());
} else if (wantSync && !config.runsInApp) {
  // Sync tapped on the widget while Scriptable wasn't in front: confirm briefly
  const a = new Alert();
  a.title = syncError ? "Sync failed" : "Synced";
  a.message = syncError || `${stops.length} stop${stops.length === 1 ? "" : "s"} loaded from GitHub. The widget updates on its next refresh.`;
  a.addAction("OK");
  await a.present();
} else {
  await presentScreen();
}
Script.complete();
