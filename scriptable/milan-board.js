// Milan transit board — Scriptable widget
// Live ATM waits for the stops listed in widget/stops.txt in the GitHub repo.
// Edit stops on GitHub, then tap "Sync" on the widget. No code changes needed.
// No placeholder data: anything unknown shows as "—" or an error message.

const REPO = "gorrindoaishare/mtb-7sbm3zoxnj";
const STOPS_PATH = "widget/stops.txt";
const EDIT_URL = `https://github.com/${REPO}/edit/main/${STOPS_PATH}`;
const STOPS_URL = `https://api.github.com/repos/${REPO}/contents/${STOPS_PATH}`; // always fresh
const DIRECTIONS_URL = `https://raw.githubusercontent.com/${REPO}/main/directions.json`;
const ATM = (code) => `https://giromilano.atm.it/proxy.tpportal/api/tpPortal/tpl/stops/${code}/linesummary`;
const AUTO_SYNC_MINUTES = 5; // re-check the repo at most this often (falls back to the saved copy if offline)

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
      const raw = await r.loadString();
      const j = JSON.parse(raw);
      live[code] = { ok: true, name: j?.StopPoint?.Description || "", lines: j?.Lines || [] };
    } catch (e) {
      live[code] = { ok: false, error: "ATM unavailable" };
    }
  })
);

// A group stop without its own nickname borrows one from a stop at the same code
// (same line first, then any line) that has a label.
function nicknameFor(s) {
  if (s.label) return s.label;
  const same = stops.find((x) => x.code === s.code && x.line === s.line && x.label);
  if (same) return same.label;
  const any = stops.find((x) => x.code === s.code && x.label);
  return any ? any.label : "";
}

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
    label: nicknameFor(s),
    dest,
    mode,
    waitText,
    wait: parseWait(waitText === "—" ? "" : waitText),
    note,
    stopName: L?.name || "",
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

// ---------- widget ----------
const family = config.widgetFamily || "large";
const maxRows = family === "small" ? 3 : family === "medium" ? 4 : 10; // headings count as rows
const runUrl = (q) => `scriptable:///run/${encodeURIComponent(Script.name())}${q}`;

const w = new ListWidget();
w.backgroundColor = new Color("#0b0f17");
w.setPadding(12, 14, 10, 14);
w.url = runUrl(""); // tap anywhere else: refresh

const head = w.addStack();
head.centerAlignContent();
const h = head.addText("Milano");
h.font = Font.boldSystemFont(13);
h.textColor = new Color("#f97316");
head.addSpacer();
const now = head.addDate(new Date());
now.applyTimeStyle();
now.font = Font.systemFont(10);
now.textColor = Color.gray();
w.addSpacer(6);

if (stops.length === 0) {
  const t = w.addText(syncError ? `Couldn't load stops: ${syncError}` : "No stops yet. Tap Edit to add some.");
  t.font = Font.systemFont(11);
  t.textColor = syncError ? new Color("#f87171") : Color.gray();
}

let budget = maxRows;
function addRow(r) {
  const s = w.addStack();
  s.centerAlignContent();
  const badge = s.addStack();
  badge.backgroundColor = new Color(r.mode === "bus" ? "#0ea5e9" : "#f97316");
  badge.cornerRadius = 4;
  badge.setPadding(1, 5, 1, 5);
  const b = badge.addText(r.line);
  b.font = Font.boldMonospacedSystemFont(12);
  b.textColor = new Color("#0b0f17");
  s.addSpacer(6);
  const wt = s.addText(r.waitText);
  wt.font = Font.boldMonospacedSystemFont(13);
  wt.textColor = r.wait === null ? Color.gray() : r.wait <= 1 ? new Color("#34d399") : new Color("#fbbf24");
  s.addSpacer(8);
  const label = r.label || r.stopName || `#${r.code}`;
  const d = s.addText(r.note ? `${label} · ${r.note}` : r.dest ? `${label} → ${r.dest}` : label);
  d.font = Font.systemFont(10);
  d.textColor = r.note ? new Color("#f87171") : Color.lightGray();
  d.lineLimit = 1;
  w.addSpacer(3);
}
for (const sec of sections) {
  if (budget <= 0) break;
  if (sec.name) {
    if (budget < 2) break; // no orphan headings
    const gh = w.addText(sec.name);
    gh.font = Font.semiboldSystemFont(10);
    gh.textColor = new Color("#34d399");
    w.addSpacer(2);
    budget -= 1;
  }
  for (const r of sec.rows) {
    if (budget <= 0) break;
    addRow(r);
    budget -= 1;
  }
}

w.addSpacer();
const foot = w.addStack();
foot.centerAlignContent();
const sync = foot.addText("↻ Sync");
sync.font = Font.mediumSystemFont(11);
sync.textColor = new Color("#34d399");
sync.url = runUrl("?sync=1");
foot.addSpacer(14);
const edit = foot.addText("✎ Edit stops");
edit.font = Font.mediumSystemFont(11);
edit.textColor = new Color("#93c5fd");
edit.url = EDIT_URL;
foot.addSpacer();
if (syncError && stops.length) {
  const e = foot.addText("sync failed");
  e.font = Font.systemFont(9);
  e.textColor = new Color("#f87171");
}

w.refreshAfterDate = new Date(Date.now() + 60 * 1000); // iOS decides actual timing

// ---------- in-app screen (opened from the app or a home-screen icon) ----------
async function presentTable() {
  const table = new UITable();
  table.showSeparators = true;
  let busy = "";

  function build() {
    table.removeAllRows();
    const head = new UITableRow();
    head.isHeader = true;
    head.height = 52;
    const t = head.addText("Milano", busy || `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    t.titleColor = new Color("#f97316");
    t.titleFont = Font.boldSystemFont(22);
    t.subtitleColor = Color.gray();
    table.addRow(head);

    const actions = new UITableRow();
    actions.height = 50;
    const bRefresh = actions.addButton("⟳ Refresh");
    bRefresh.onTap = () => reload(false);
    const bSync = actions.addButton("↻ Sync");
    bSync.onTap = () => reload(true);
    const bEdit = actions.addButton("✎ Edit stops");
    bEdit.onTap = () => Safari.open(EDIT_URL);
    table.addRow(actions);

    if (syncError) {
      const e = new UITableRow();
      e.addText(`Sync failed: ${syncError}`).titleColor = new Color("#f87171");
      table.addRow(e);
    }
    if (stops.length === 0) {
      const e = new UITableRow();
      e.addText("No stops yet. Tap Edit stops to add some.");
      table.addRow(e);
    }

    for (const sec of sections) {
      if (sec.name) {
        const h = new UITableRow();
        h.height = 36;
        const ht = h.addText(sec.name);
        ht.titleFont = Font.semiboldSystemFont(15);
        ht.titleColor = new Color("#10b981");
        table.addRow(h);
      }
      for (const r of sec.rows) {
        const row = new UITableRow();
        row.height = 56;
        const ln = row.addText(r.line);
        ln.widthWeight = 12;
        ln.titleFont = Font.boldMonospacedSystemFont(17);
        ln.titleColor = new Color(r.mode === "bus" ? "#0ea5e9" : "#f97316");
        const wt = row.addText(r.waitText);
        wt.widthWeight = 22;
        wt.titleFont = Font.boldMonospacedSystemFont(17);
        const stopName = r.stopName || `Stop #${r.code}`;
        const top = r.label || stopName;
        const where = r.label ? stopName : "";
        const bottom = r.note
          ? [where, r.note].filter(Boolean).join(" · ")
          : r.dest
          ? `${where ? `${where} ` : ""}→ ${r.dest}`
          : where;
        const d = row.addText(top, bottom);
        d.widthWeight = 66;
        d.titleFont = Font.systemFont(15);
        d.subtitleFont = Font.systemFont(12);
        d.subtitleColor = r.note ? new Color("#f87171") : Color.gray();
        table.addRow(row);
      }
    }
    table.reload();
  }

  async function reload(sync) {
    busy = sync ? "Syncing with GitHub…" : "Refreshing…";
    build();
    ({ stops, sections, syncError } = await loadBoard(sync));
    busy = "";
    build();
  }

  build();
  await table.present(false);
}

if (config.runsInWidget) {
  Script.setWidget(w);
} else if (wantSync && !config.runsInApp) {
  // Sync tapped on the widget while Scriptable wasn't foreground: confirm briefly
  const a = new Alert();
  a.title = syncError ? "Sync failed" : "Synced";
  a.message = syncError || `${stops.length} stop${stops.length === 1 ? "" : "s"} loaded from GitHub. The widget updates on its next refresh.`;
  a.addAction("OK");
  await a.present();
} else {
  await presentTable();
}
Script.complete();
