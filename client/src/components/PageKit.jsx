// Shared building blocks for the admin modules: KPI strip, avatars, ratings, CSV export, live summary hook.
import { useCallback, useEffect, useRef, useState } from "react";
import { AreaChart, Area, ResponsiveContainer } from "recharts";
import { fetchInsights } from "../services/adminApi";
import "./PageKit.css";

export const NAVY = "#14375d", ORANGE = "#f58b27", BLUE = "#0176d6", GREEN = "#2aa87a", RED = "#e5484d", PURPLE = "#7c5cdb", TEAL = "#14b8c4", GREY = "#98a2b3";
export const num = (n) => Number(n || 0).toLocaleString("en-IN");
export const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
export const inrShort = (n) => {
  n = Number(n || 0);
  if (n >= 1e7) return "₹" + (n / 1e7).toFixed(1) + "Cr";
  if (n >= 1e5) return "₹" + (n / 1e5).toFixed(1) + "L";
  if (n >= 1e3) return "₹" + (n / 1e3).toFixed(1) + "K";
  return "₹" + n;
};
export const compact = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? (n / 1e3).toFixed(1) + "K" : num(n));

export const Icon = ({ d, size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const IC = {
  users: <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  shop: <><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" /></>,
  check: <><path d="M20 6 9 17l-5-5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  ban: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>,
  star: <><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z" /></>,
  badge: <><path d="M12 2 4 6v6c0 5 3.4 8.5 8 10 4.6-1.5 8-5 8-10V6z" /><path d="m9 12 2 2 4-4" /></>,
  flag: <><path d="M5 21V4M5 4h12l-2 4 2 4H5" /></>,
  chat: <><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></>,
  layers: <><path d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" /></>,
  rupee: <><path d="M6 4h12M6 9h12M9 4c6 0 6 9 0 9H6l8 7" /></>,
  card: <><rect x="2" y="5" width="20" height="14" rx="2.5" /><path d="M2 10h20" /></>,
  mega: <><path d="m3 11 18-6v14L3 13z" /><path d="M11 15v4a2 2 0 0 1-4 0v-3" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  click: <><path d="m9 9 11 4-5 2-2 5z" /><path d="M5 3v3M3 5h3M14 3l-1 2" /></>,
  percent: <><path d="M19 5 5 19" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></>,
  trend: <><path d="M3 17l6-6 4 4 8-8M15 7h6v6" /></>,
  calendar: <><rect x="3" y="4" width="18" height="17" rx="2.5" /><path d="M3 10h18M8 2v4M16 2v4" /></>,
  download: <><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></>,
  bolt: <><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></>,
};

/** { dir, text } for a percent change. null -> "New", undefined -> no badge */
export function trendFrom(pct, suffix = "") {
  if (pct === undefined) return null;
  if (pct === null) return { dir: "up", text: "New" };
  if (pct === 0) return { dir: "flat", text: "0%" };
  return { dir: pct > 0 ? "up" : "down", text: `${pct > 0 ? "+" : ""}${pct}%${suffix}` };
}

/** Loads /admin/insights/:key and refreshes it every `poll` ms (also after reload()). */
export function useInsights(key, poll = 60000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const reload = useCallback(async () => {
    try { const d = await fetchInsights(key); if (alive.current) { setData(d); setError(""); } }
    catch (e) { if (alive.current) setError(e.response?.data?.message || "Could not load the summary"); }
  }, [key]);
  useEffect(() => {
    alive.current = true;
    reload();
    const t = poll ? setInterval(reload, poll) : null;
    return () => { alive.current = false; if (t) clearInterval(t); };
  }, [reload, poll]);
  return { data, error, reload, loading: !data && !error };
}

function Spark({ series, color, id }) {
  if (!series || series.length < 2) return null;
  const rows = series.map((v, i) => ({ i, v }));
  return (
    <div className="pk-spark" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 3, right: 0, left: 0, bottom: 0 }}>
          <defs><linearGradient id={`pks-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.32} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#pks-${id})`} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** items: [{ label, value, hint, icon, color, trend, series, tone: "hot" }] */
export function StatStrip({ items, loading }) {
  if (loading) return <section className="pk-strip">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="pk-card pk-skel" />)}</section>;
  return (
    <section className="pk-strip">
      {items.map((it, i) => (
        <div key={it.label} className={`pk-card ${it.tone === "hot" ? "hot" : ""}`} style={{ "--c": it.color || NAVY }}>
          <div className="pk-top">
            <span className="pk-ico"><Icon d={it.icon} size={18} /></span>
            {it.trend && <span className={`pk-trend ${it.trend.dir}`}>{it.trend.dir === "up" ? "▲" : it.trend.dir === "down" ? "▼" : "–"} {it.trend.text}</span>}
          </div>
          <p className="pk-val">{it.value}</p>
          <p className="pk-label">{it.label}</p>
          {it.hint && <p className="pk-hint">{it.hint}</p>}
          <Spark series={it.series} color={it.color || NAVY} id={`${i}-${it.label.replace(/\W/g, "")}`} />
        </div>
      ))}
    </section>
  );
}

const AV = [NAVY, BLUE, GREEN, ORANGE, PURPLE, TEAL, "#e5484d"];
export const initials = (s = "?") => s.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
export function Avatar({ name, round, size = 38 }) {
  let h = 0;
  for (const c of name || "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const c = AV[h % AV.length];
  return <span className="pk-av" style={{ width: size, height: size, borderRadius: round ? "50%" : 12, background: `color-mix(in srgb, ${c} 14%, #fff)`, color: c }}>{initials(name)}</span>;
}
/** avatar + two lines of text, used in the first table column */
export const Who = ({ name, sub, round, extra }) => (
  <div className="pk-who"><Avatar name={name} round={round} /><div><strong>{name}{extra}</strong>{sub && <small>{sub}</small>}</div></div>
);

export const Rating = ({ value, count }) => (
  <span className="pk-rate"><span>★</span> {Number(value || 0).toFixed(1)}{count !== undefined && <small> ({count})</small>}</span>
);

/** thin horizontal bar, `pct` 0-100 */
export const Meter = ({ pct, color = NAVY }) => <span className="pk-meter"><i style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} /></span>;

/** days-waiting chip: green < 1 day, orange 1-3, red 3+ */
export const Wait = ({ date }) => {
  const d = Math.floor((Date.now() - new Date(date)) / 86400000);
  const tone = d >= 3 ? "bad" : d >= 1 ? "warn" : "good";
  return <span className={`pk-wait ${tone}`}>{d < 1 ? "Today" : `${d}d waiting`}</span>;
};

export function downloadCsv(filename, headers, rows) {
  const cell = (v) => {
    if (v === null || v === undefined) return "";
    let s = v instanceof Date ? v.toISOString() : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;           // stop spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\ufeff" + [headers, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

/** Button that gathers every page of the current list (max 40 pages) and saves it as CSV. */
export function ExportButton({ label = "Export CSV", getRows, filename, headers, onError }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const rows = await getRows();
      downloadCsv(`${filename}-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    } catch (e) { onError?.(e.response?.data?.message || "Could not export. Please try again."); }
    finally { setBusy(false); }
  };
  return <button type="button" className="pk-export" onClick={run} disabled={busy}><Icon d={IC.download} size={16} /> {busy ? "Preparing…" : label}</button>;
}
/** walks page 1..n of a list API: fetchPage(page) -> { items, pages } */
export async function collectAll(fetchPage, max = 40) {
  const out = [];
  let page = 1, pages = 1;
  do { const r = await fetchPage(page); out.push(...r.items); pages = r.pages || 1; page += 1; } while (page <= pages && page <= max);
  return out;
}
export const fmtDate = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "");

/** pill tabs with counts; items: [{ key, label, count }] */
export const PillTabs = ({ value, onChange, items }) => (
  <div className="pk-tabs" role="tablist">
    {items.map((t) => (
      <button key={t.key} type="button" role="tab" aria-selected={value === t.key} className={value === t.key ? "on" : ""} onClick={() => onChange(t.key)}>
        {t.label}{t.count !== undefined && <span>{num(t.count)}</span>}
      </button>
    ))}
  </div>
);
