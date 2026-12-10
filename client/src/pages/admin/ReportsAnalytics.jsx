import { useEffect, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { fetchReport, downloadReport } from "../../services/adminApi";
import "./UserManagement.css";    // page shell, buttons, error box, toast
import "./ReportsAnalytics.css";
import { StatStrip, Who, fmtDate, IC, trendFrom, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL } from "../../components/PageKit";

const TYPES = [
  { key: "business", label: "Business" },
  { key: "users", label: "Users" },
  { key: "revenue", label: "Revenue" },
];
const PRESETS = [
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "90", label: "Last 90 days" },
  { key: "year", label: "This year" },
];
const MODE_LABEL = { cash: "Cash", upi: "UPI", bank_transfer: "Bank transfer", online: "Online", free: "Free" };

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const presetRange = (key) => {
  const to = new Date();
  const from = new Date();
  if (key === "year") from.setMonth(0, 1);
  else from.setDate(from.getDate() - (Number(key) - 1));
  return { from: ymd(from), to: ymd(to) };
};
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const num = (n) => Number(n || 0).toLocaleString("en-IN");
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const label = (key) =>
  key.length === 7
    ? new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" })
    : new Date(`${key}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

async function errorText(e, fallback) {
  const d = e.response?.data;
  try {
    if (d instanceof Blob) return JSON.parse(await d.text()).message || fallback; // errors arrive as a blob on downloads
  } catch { /* ignore */ }
  return d?.message || fallback;
}

function Bars({ title, rows, valueOf, textOf, empty }) {
  const max = Math.max(...rows.map(valueOf), 1);
  return (
    <section className="rp-panel">
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p className="um-muted">{empty}</p>
      ) : (
        <ul className="rp-bars">
          {rows.map((r) => (
            <li key={r.name}>
              <span className="rp-bar-name" title={r.name}>{r.name}</span>
              <span className="rp-bar"><i style={{ width: `${(valueOf(r) / max) * 100}%` }} /></span>
              <span className="rp-bar-n">{textOf(r)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function ReportsAnalytics() {
  const [type, setType] = useState("business");
  const [preset, setPreset] = useState("30");
  const [{ from, to }, setRange] = useState(presetRange("30"));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [growthView, setGrowthView] = useState("new");   // business chart: "new" per period | "total" running total
  const [updatedAt, setUpdatedAt] = useState(null);
  const [live, setLive] = useState(true);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 3000); };
  const rangeProblem = !from || !to ? "Choose both dates." : from > to ? "The start date must be before the end date." : "";

  useEffect(() => {
    if (rangeProblem) return;
    let stale = false; // ignore answers that arrive after the person changed the filters again
    setLoading(true);
    setError("");
    fetchReport(type, { from, to })
      .then((d) => { if (!stale) { setData({ ...d, _type: type }); setUpdatedAt(new Date()); } })
      .catch((e) => { if (!stale) { setData(null); setError(e.response?.data?.message || "Could not load the report. Check that the server is running."); } })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [type, from, to, rangeProblem, reloadKey]);

  // quiet refresh every 30 seconds so newly added businesses show up without touching anything
  useEffect(() => {
    if (!live || rangeProblem) return undefined;
    let stop = false;
    const t = setInterval(() => {
      if (document.hidden) return;
      fetchReport(type, { from, to })
        .then((d) => { if (!stop) { setData({ ...d, _type: type }); setUpdatedAt(new Date()); } })
        .catch(() => {});
    }, 30000);
    return () => { stop = true; clearInterval(t); };
  }, [live, type, from, to, rangeProblem]);

  const pickPreset = (key) => { setPreset(key); setRange(presetRange(key)); };
  const changeDate = (field, value) => { setPreset("custom"); setRange((r) => ({ ...r, [field]: value })); };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await downloadReport(type, { from, to });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nagpurdial-${type}-${from}-to-${to}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      flash(await errorText(e, "Could not export the report"));
    } finally {
      setExporting(false);
    }
  };

  const series = data?.series || [];
  const hasData = series.some((p) => (type === "revenue" ? p.revenue : p.count) > 0);
  const valueKey = type === "revenue" ? "revenue" : "count";
  const chartTitle =
    type === "business" ? "New businesses" : type === "users" ? "New sign-ups" : "Revenue";
  const s = data?.summary;
  const sparkVals = series.map((p) => p[valueKey]);

  return (
    <div className="um-page">
      <header className="um-head rp-head">
        <div>
          <h1>Reports</h1>
          <p>See how the directory is growing and earning.</p>
        </div>
        <div className="pk-actions">
          <button className={`rp-live ${live ? "on" : ""}`} onClick={() => setLive((v) => !v)} aria-pressed={live} title="Refresh automatically every 30 seconds">
            <i /> {live ? "Live" : "Paused"}{updatedAt && <small>{updatedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</small>}
          </button>
          <button className="rp-export" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>Refresh</button>
          <button className="rp-export" onClick={exportCsv} disabled={exporting || Boolean(rangeProblem) || loading}>
            {exporting ? "Preparing…" : "Export CSV"}
          </button>
        </div>
      </header>

      <div className="rp-controls">
        <div className="rp-switch" role="tablist">
          {TYPES.map((t) => (
            <button key={t.key} role="tab" aria-selected={type === t.key} className={type === t.key ? "on" : ""} onClick={() => setType(t.key)}>{t.label}</button>
          ))}
        </div>

        <div className="rp-range">
          {PRESETS.map((p) => (
            <button key={p.key} className={preset === p.key ? "on" : ""} onClick={() => pickPreset(p.key)}>{p.label}</button>
          ))}
          <label>From <input type="date" value={from} max={to || undefined} onChange={(e) => changeDate("from", e.target.value)} /></label>
          <label>To <input type="date" value={to} min={from || undefined} onChange={(e) => changeDate("to", e.target.value)} /></label>
        </div>
      </div>

      {rangeProblem && <div className="um-error">{rangeProblem}</div>}
      {error && <div className="um-error">{error} <button onClick={() => setReloadKey((k) => k + 1)}>Try again</button></div>}

      {loading && !rangeProblem && <p className="um-empty">Building report…</p>}

      {!loading && data && data._type === type && !rangeProblem && (
        <>
          <StatStrip items={
            type === "business" ? [
              { label: "New businesses", value: num(s.total), hint: `${s.perDay} per day on average`, icon: IC.shop, color: NAVY, trend: trendFrom(s.changePct), series: sparkVals },
              { label: "Added today", value: num(s.newToday), hint: `${num(s.newWeek)} in the last 7 days`, icon: IC.bolt, color: ORANGE, tone: s.newToday ? "hot" : "" },
              { label: "Approved", value: num(s.approved), hint: s.approvedPct === null ? "No businesses in this period" : `${s.approvedPct}% of new businesses`, icon: IC.check, color: GREEN },
              { label: "Still pending", value: num(s.pending), hint: "Waiting for admin review", icon: IC.clock, color: RED, tone: s.pending ? "hot" : "" },
              { label: "Approval speed", value: s.avgApprovalHours === null ? "–" : s.avgApprovalHours < 48 ? `${s.avgApprovalHours}h` : `${(s.avgApprovalHours / 24).toFixed(1)}d`, hint: "Sign-up to decision", icon: IC.bolt, color: BLUE },
              { label: "Verified", value: s.verifiedPct === null ? "–" : `${s.verifiedPct}%`, hint: `${num(s.verified)} verified · ${num(s.rejected)} rejected`, icon: IC.badge, color: PURPLE },
              { label: "All businesses ever", value: num(s.allTimeTotal), hint: "Whole directory", icon: IC.layers, color: TEAL },
            ] : type === "users" ? [
              { label: "New sign-ups", value: num(s.total), hint: `${s.perDay} per day on average`, icon: IC.users, color: NAVY, trend: trendFrom(s.changePct), series: sparkVals },
              { label: "All users", value: num(s.allTimeTotal), hint: "Everyone on the platform", icon: IC.user, color: BLUE },
              { label: "Blocked users", value: num(s.blocked), hint: "Right now, all time", icon: IC.ban, color: RED, tone: s.blocked ? "hot" : "" },
            ] : [
              { label: "Revenue", value: inr(s.revenue), hint: "Paid subscriptions in this period", icon: IC.rupee, color: ORANGE, trend: trendFrom(s.changePct), series: sparkVals },
              { label: "Subscriptions sold", value: num(s.subscriptions), hint: `Average paid: ${inr(s.averagePaid)}`, icon: IC.card, color: NAVY },
              { label: "Renewals due", value: num(s.renewalsDue30), hint: "Plans ending in the next 30 days", icon: IC.clock, color: BLUE, tone: s.renewalsDue30 ? "hot" : "" },
              { label: "Cancelled", value: num(s.cancelledCount), hint: `${inr(s.cancelledAmount)} not counted as revenue`, icon: IC.flag, color: RED },
            ]
          } />

          <section className="rp-panel">
            <div className="rp-charthead">
              <h2>{type === "business" && growthView === "total" ? "Total businesses over time" : chartTitle} <span className="um-muted">{type === "business" && growthView === "total" ? "running total" : data.range.group === "day" ? "per day" : "per month"}</span></h2>
              {type === "business" && (
                <div className="rp-mini" role="tablist">
                  <button role="tab" aria-selected={growthView === "new"} className={growthView === "new" ? "on" : ""} onClick={() => setGrowthView("new")}>New</button>
                  <button role="tab" aria-selected={growthView === "total"} className={growthView === "total" ? "on" : ""} onClick={() => setGrowthView("total")}>Total</button>
                </div>
              )}
            </div>
            {hasData && type === "business" && growthView === "total" ? (
              <div className="rp-chart" role="img" aria-label={`Running total of businesses from ${from} to ${to}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <defs><linearGradient id="rp-cum" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={NAVY} stopOpacity={0.3} /><stop offset="100%" stopColor={NAVY} stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e8ecf3" />
                    <XAxis dataKey="key" tickFormatter={label} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                    <Tooltip labelFormatter={label} formatter={(v) => [num(v), "Total businesses"]} />
                    <Area type="monotone" dataKey="cumulative" stroke={NAVY} strokeWidth={2.6} fill="url(#rp-cum)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : hasData ? (
              <div className="rp-chart" role="img" aria-label={`${chartTitle} ${data.range.group === "day" ? "per day" : "per month"} from ${from} to ${to}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e8ecf3" />
                    <XAxis dataKey="key" tickFormatter={label} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false}
                      tickFormatter={type === "revenue" ? (v) => (v >= 1000 ? `${v / 1000}k` : v) : undefined} />
                    <Tooltip cursor={{ fill: "rgba(20,55,93,.05)" }} labelFormatter={label}
                      formatter={(v) => [type === "revenue" ? inr(v) : num(v), chartTitle]} />
                    <Bar dataKey={valueKey} fill={type === "revenue" ? ORANGE : NAVY} radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="um-muted">No data in this period. Try a longer date range.</p>
            )}
          </section>

          <div className="rp-grid">
            {type === "business" && (
              <>
                <Bars title="By status" empty="No businesses in this period."
                  rows={Object.entries(data.byStatus).map(([name, count]) => ({ name: cap(name), count })).filter((r) => r.count > 0)}
                  valueOf={(r) => r.count} textOf={(r) => num(r.count)} />
                <Bars title="Top categories" empty="No businesses in this period." rows={data.byCategory} valueOf={(r) => r.count} textOf={(r) => num(r.count)} />
                <Bars title="Top areas" empty="No businesses in this period." rows={data.byArea} valueOf={(r) => r.count} textOf={(r) => num(r.count)} />
              </>
            )}
            {type === "users" && (
              <Bars title="By role" empty="No sign-ups in this period."
                rows={data.byRole.map((r) => ({ ...r, name: cap(r.name) }))} valueOf={(r) => r.count} textOf={(r) => num(r.count)} />
            )}
            {type === "revenue" && (
              <>
                <Bars title="Revenue by plan" empty="No paid subscriptions in this period." rows={data.byPlan}
                  valueOf={(r) => r.revenue} textOf={(r) => `${inr(r.revenue)} · ${r.count} sold`} />
                <Bars title="Revenue by payment mode" empty="No paid subscriptions in this period."
                  rows={data.byMode.map((m) => ({ ...m, name: MODE_LABEL[m.name] || m.name }))}
                  valueOf={(r) => r.revenue} textOf={(r) => `${inr(r.revenue)} · ${r.count}`} />
              </>
            )}
          </div>

          {type === "business" && (
            <section className="rp-panel">
              <h2>Newly registered businesses <span className="um-muted">latest {data.latest?.length || 0} in this period</span></h2>
              {!data.latest?.length ? <p className="um-muted">No businesses registered in this period.</p> : (
                <div className="rp-tablewrap">
                  <table className="um-table">
                    <thead><tr><th>Business</th><th>Category</th><th>Area</th><th>Owner</th><th>Status</th><th>Registered</th></tr></thead>
                    <tbody>
                      {data.latest.map((b) => (
                        <tr key={b._id}>
                          <td><Who name={b.name} extra={b.isVerified ? <span className="pk-ver" title="Verified">✓</span> : null} /></td>
                          <td>{b.category || "—"}</td>
                          <td>{b.area || "—"}</td>
                          <td>{b.ownerName || "—"}</td>
                          <td><span className={`pk-st ${b.status}`}>{cap(b.status)}</span></td>
                          <td>{fmtDate(b.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {type === "users" && (
            <section className="rp-panel">
              <h2>Latest sign-ups <span className="um-muted">newest {data.latest?.length || 0} in this period</span></h2>
              {!data.latest?.length ? <p className="um-muted">No sign-ups in this period.</p> : (
                <div className="rp-tablewrap">
                  <table className="um-table">
                    <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Joined</th></tr></thead>
                    <tbody>
                      {data.latest.map((u) => (
                        <tr key={u._id}>
                          <td><Who round name={u.name} sub={u.email} /></td>
                          <td>{cap(u.role)}</td>
                          <td><span className={`pk-st ${u.isBlocked ? "rejected" : "approved"}`}>{u.isBlocked ? "Blocked" : "Active"}</span></td>
                          <td>{fmtDate(u.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {type === "revenue" && (
            <section className="rp-panel">
              <h2>Latest payments <span className="um-muted">newest {data.latest?.length || 0} in this period</span></h2>
              {!data.latest?.length ? <p className="um-muted">No subscriptions sold in this period.</p> : (
                <div className="rp-tablewrap">
                  <table className="um-table">
                    <thead><tr><th>Business</th><th>Plan</th><th>Amount</th><th>Mode</th><th>Date</th></tr></thead>
                    <tbody>
                      {data.latest.map((p) => (
                        <tr key={p._id}>
                          <td><Who name={p.business} /></td>
                          <td>{p.plan}</td>
                          <td><b>{inr(p.amount)}</b>{p.status === "cancelled" && <span className="pk-st rejected" style={{ marginLeft: 8 }}>Cancelled</span>}</td>
                          <td>{MODE_LABEL[p.mode] || p.mode}</td>
                          <td>{fmtDate(p.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
