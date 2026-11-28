// Milan transit board — Scriptable proof of concept
// Shows ATM live waits for ONE stop. No placeholder data: errors are shown as errors.
//
// Stop code: set it as the widget's "Parameter", or change DEFAULT_STOP below.
// Default 11783 = V.le M.te Nero, 22 prima di Via Pier Lombardo (tram 9 → Centrale FS).

const DEFAULT_STOP = "11783";
const STOP = (args.widgetParameter || DEFAULT_STOP).trim();
const URL_ = `https://giromilano.atm.it/proxy.tpportal/api/tpPortal/tpl/stops/${STOP}/linesummary`;

let data = null;
let error = null;
try {
  const req = new Request(URL_);
  req.headers = { Accept: "application/json" };
  const raw = await req.loadString();
  const status = req.response.statusCode;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    error = `HTTP ${status}: not JSON (${raw.slice(0, 60)})`;
  }
  if (data && !Array.isArray(data.Lines)) error = `HTTP ${status}: no Lines in response`;
} catch (e) {
  error = `Request failed: ${e}`;
}

const rows = error
  ? []
  : data.Lines.map((l) => ({
      line: l.Line?.LineCode ?? "?",
      wait: l.WaitMessage || "—",
      desc: l.Line?.LineDescription ?? "",
    }));
const title = data?.StopPoint?.Description || `Stop ${STOP}`;

// Log for debugging (visible in Scriptable's console)
console.log(error ? `ERROR ${error}` : JSON.stringify(rows));

// Widget
const w = new ListWidget();
w.backgroundColor = new Color("#0b0f17");
const t = w.addText(`${title} · #${STOP}`);
t.font = Font.boldSystemFont(13);
t.textColor = new Color("#f97316");
w.addSpacer(6);

if (error) {
  const e = w.addText(error);
  e.font = Font.systemFont(11);
  e.textColor = new Color("#f87171");
} else if (rows.length === 0) {
  const e = w.addText("No lines returned for this stop.");
  e.font = Font.systemFont(11);
  e.textColor = Color.gray();
} else {
  for (const r of rows.slice(0, 5)) {
    const s = w.addStack();
    s.centerAlignContent();
    const ln = s.addText(r.line.padEnd(4, " "));
    ln.font = Font.boldMonospacedSystemFont(14);
    ln.textColor = Color.white();
    s.addSpacer(6);
    const wt = s.addText(r.wait);
    wt.font = Font.boldMonospacedSystemFont(14);
    wt.textColor = new Color("#fbbf24");
    s.addSpacer(8);
    const d = s.addText(r.desc);
    d.font = Font.systemFont(10);
    d.textColor = Color.gray();
    d.lineLimit = 1;
  }
}
w.addSpacer();
const upd = w.addDate(new Date());
upd.applyTimeStyle();
upd.font = Font.systemFont(9);
upd.textColor = Color.gray();
w.refreshAfterDate = new Date(Date.now() + 60 * 1000); // iOS decides actual refresh timing

if (config.runsInWidget) {
  Script.setWidget(w);
} else {
  await w.presentMedium();
}
Script.complete();
