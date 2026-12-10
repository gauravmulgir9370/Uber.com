import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, Cell, PieChart, Pie,
  XAxis, YAxis, Tooltip, CartesianGrid,
} from "recharts";
import { fetchDashboard } from "../../services/adminApi";
import { useAuth } from "../../auth/AuthContext";
import "./AdminDashboard.css";

const NAVY = "#14375d", ORANGE = "#f58b27", BLUE = "#0176d6", GREEN = "#2aa87a", RED = "#e5484d", GREY = "#98a2b3", PURPLE = "#7c5cdb";
const STATUS_COLOR = { approved: GREEN, pending: ORANGE, rejected: RED, suspended: GREY };
const PALETTE = [NAVY, BLUE, GREEN, ORANGE, PURPLE, "#14b8c4"];

const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const inrShort = (n) => {
  n = Number(n || 0);
  if (n >= 1e7) return "₹" + (n / 1e7).toFixed(1) + "Cr";
  if (n >= 1e5) return "₹" + (n / 1e5).toFixed(1) + "L";
  if (n >= 1e3) return "₹" + (n / 1e3).toFixed(1) + "K";
  return "₹" + n;
};
const num = (n) => Number(n || 0).toLocaleString("en-IN");
const compact = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? (n / 1e3).toFixed(1) + "K" : num(n));
const day = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const initials = (s = "?") => s.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const cap = (s = "") => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
const ago = (d) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(d)) / 60000));
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};
const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 86400000));

// % change of a value against the previous period
function change(cur, prev) {
  if (prev == null) return null;
  if (!prev) return cur > 0 ? { dir: "up", text: "New" } : { dir: "flat", text: "0%" };
  const pct = ((cur - prev) / prev) * 100;
  return { dir: pct > 0.5 ? "up" : pct < -0.5 ? "down" : "flat", text: `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%` };
}
const lastTwo = (arr) => (arr && arr.length > 1 ? [arr[arr.length - 1], arr[arr.length - 2]] : [null, null]);

const Icon = ({ d, size = 20 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></>,
  funnel: <><path d="M3 4h18l-7 8v6l-4 2v-8z" /></>,
  rupee: <><path d="M6 4h12M6 9h12M9 4c6 0 6 9 0 9H6l8 7" /></>,
  shop: <><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" /></>,
  users: <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6" /></>,
  refresh: <><path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  download: <><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  star: <><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z" /></>,
  flag: <><path d="M5 21V4M5 4h12l-2 4 2 4H5" /></>,
  chat: <><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></>,
  card: <><rect x="2" y="5" width="20" height="14" rx="2.5" /><path d="M2 10h20" /></>,
  mega: <><path d="m3 11 18-6v14L3 13z" /><path d="M11 15v4a2 2 0 0 1-4 0v-3" /></>,
  pay: <><circle cx="12" cy="12" r="9" /><path d="M9 12l2 2 4-4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  check: <><path d="M20 6 9 17l-5-5" /></>,
};
const FEED_ICON = { business: [I.shop, NAVY], review: [I.star, ORANGE], enquiry: [I.chat, GREEN], payment: [I.pay, PURPLE], user: [I.user, BLUE] };

function Spark({ data, color, id }) {
  if (!data || data.length < 2) return <div className="dx-spark" />;
  const rows = data.map((v, i) => ({ i, v }));
  return (
    <div className="dx-spark" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2.2} fill={`url(#sp-${id})`} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

const Trend = ({ t, suffix }) => t && <span className={`dx-trend ${t.dir}`}>{t.dir === "up" ? "▲" : t.dir === "down" ? "▼" : "–"} {t.text}{suffix}</span>;

function Kpi({ id, label, value, hint, icon, color, series, trend }) {
  return (
    <div className="dx-kpi" style={{ "--c": color }}>
      <div className="dx-kpi-top">
        <span className="dx-kpi-ico"><Icon d={icon} /></span>
        <Trend t={trend} />
      </div>
      <p className="dx-kpi-value">{value}</p>
      <p className="dx-kpi-label">{label}</p>
      {hint && <p className="dx-kpi-hint">{hint}</p>}
      <Spark data={series} color={color} id={id} />
    </div>
  );
}

const Card = ({ title, sub, action, children, className = "" }) => (
  <div className={`dx-card ${className}`}>
    {(title || action) && (
      <div className="dx-card-head">
        <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
        {action}
      </div>
    )}
    {children}
  </div>
);
const More = ({ to, children = "View all" }) => <Link className="dx-link" to={to}>{children} <Icon d={I.arrow} size={14} /></Link>;
const Seg = ({ value, onChange, options, dark }) => (
  <div className={`dx-seg ${dark ? "dark" : ""}`} role="tablist">
    {options.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}
  </div>
);

const ChartTip = ({ active, payload, label, money }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="dx-tip">
      <b>{label || payload[0]?.payload?.name}</b>
      {payload.map((p) => (
        <span key={p.dataKey + p.name}><i style={{ background: p.color || p.stroke || p.payload?.fill }} />{p.name}: <strong>{money ? inr(p.value) : num(p.value)}</strong></span>
      ))}
    </div>
  );
};

function Skeleton() {
  return (
    <div className="ad-page">
      <div className="dx-sk dx-sk-hero" />
      <div className="dx-grid6">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="dx-sk dx-sk-kpi" />)}</div>
      <div className="dx-row dx-r-main"><div className="dx-sk dx-sk-chart" /><div className="dx-sk dx-sk-chart" /></div>
    </div>
  );
}

function downloadCsv(data, range) {
  const t = data.traffic.totals;
  const rows = [
    ["NagpurDial dashboard summary", new Date().toLocaleString("en-IN")],
    ["Traffic range", `Last ${range} days (${data.traffic.from} to ${data.traffic.to})`],
    [],
    ["Metric", "Value"],
    ["Page views", t.views], ["Phone clicks", t.phone], ["WhatsApp clicks", t.whatsapp], ["Enquiries", t.enquiries], ["Total leads", t.leads],
    ["Conversion rate %", t.views ? ((t.leads / t.views) * 100).toFixed(2) : 0],
    ["Revenue this month (INR)", data.cards.revenueThisMonth], ["Revenue last month (INR)", data.cards.revenueLastMonth], ["Revenue all time (INR)", data.cards.revenueAllTime],
    ["Total businesses", data.cards.totalBusinesses], ["Approved businesses", data.cards.approvedBusinesses], ["Pending approvals", data.cards.pendingApprovals],
    ["Customers", data.cards.totalUsers], ["Average rating", data.reviews.average], ["Approved reviews", data.reviews.count],
    ["Ad impressions", data.ads.impressions], ["Ad clicks", data.ads.clicks], ["Ad CTR %", data.ads.ctr],
    [],
    ["Date", "Views", "Phone", "WhatsApp", "Enquiries", "Leads"],
    ...data.traffic.series.map((r) => [r.date, r.views, r.phone, r.whatsapp, r.enquiries, r.leads]),
  ];
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `nagpurdial-dashboard-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState("30");
  const [trafficView, setTrafficView] = useState("both");
  const [trendView, setTrendView] = useState("revenue");
  const [mixView, setMixView] = useState("categories");
  const req = useRef(0);

  const load = async (r = range) => {
    const id = ++req.current;
    setLoading(true);
    setError("");
    try {
      const d = await fetchDashboard(Number(r));
      if (id === req.current) setData(d);
    } catch (e) {
      if (id === req.current) setError(e.response?.data?.message || "Could not load dashboard. Check that the server is running.");
    } finally {
      if (id === req.current) setLoading(false);
    }
  };
  useEffect(() => { load(range); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [range]);

  const s = useMemo(() => {
    if (!data) return null;
    const g = data.growth || [];
    const col = (k) => g.map((r) => r[k] || 0);
    const tr = data.traffic;
    return {
      users: col("users"), businesses: col("businesses"), revenue: col("revenue"), enquiries: col("enquiries"),
      views: tr.series.map((r) => r.views), leads: tr.series.map((r) => r.leads),
      conv: tr.series.map((r) => (r.views ? (r.leads / r.views) * 100 : 0)),
    };
  }, [data]);

  if (!data && loading) return <Skeleton />;
  if (!data)
    return (
      <div className="ad-state">
        <p>{error}</p>
        <button className="ad-btn" onClick={() => load()}>Try again</button>
      </div>
    );

  const { cards, businessStatus, topCategories, topAreas, recentPending, recentEnquiries, growth, traffic, topBusinesses, reviews, subscriptions, ads, attention, activity } = data;
  const T = traffic.totals, P = traffic.previous;
  const conv = T.views ? (T.leads / T.views) * 100 : 0;
  const convPrev = P.views ? (P.leads / P.views) * 100 : 0;
  const convTrend = P.views ? { dir: conv - convPrev > 0.05 ? "up" : conv - convPrev < -0.05 ? "down" : "flat", text: `${conv - convPrev > 0 ? "+" : ""}${(conv - convPrev).toFixed(1)} pt` } : null;
  const [revNow, revPrev] = [cards.revenueThisMonth, cards.revenueLastMonth];
  const [usersLast, usersPrev] = lastTwo(s.users);
  const [bizLast, bizPrev] = lastTwo(s.businesses);
  const hasTraffic = T.views > 0;
  const statusTotal = Object.values(businessStatus).reduce((a, b) => a + b, 0);
  const donut = Object.entries(businessStatus).map(([k, v]) => ({ name: cap(k), key: k, value: v }));
  const leadMix = [
    { name: "Phone calls", value: T.phone, color: NAVY }, { name: "WhatsApp", value: T.whatsapp, color: GREEN }, { name: "Enquiry forms", value: T.enquiries, color: ORANGE },
  ];
  const mixRows = mixView === "categories" ? topCategories : topAreas;
  const mixTotal = mixRows.reduce((a, c) => a + c.count, 0) || 1;
  const planTotal = subscriptions.byPlan.reduce((a, p) => a + p.amount, 0) || 1;
  const maxView = Math.max(...topBusinesses.map((b) => b.views), 1);
  const ratingMax = Math.max(...Object.values(reviews.distribution), 1);
  const adMax = Math.max(...ads.top.map((a) => a.impressions), 1);
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const approvedPct = statusTotal ? Math.round((cards.approvedBusinesses / statusTotal) * 100) : 0;
  const attentionTiles = [
    { k: "pendingApprovals", label: "Listings to approve", icon: I.clock, to: "/admin/listings", color: ORANGE },
    { k: "pendingReviews", label: "Reviews to moderate", icon: I.star, to: "/admin/reviews", color: BLUE },
    { k: "reportedReviews", label: "Reported reviews", icon: I.flag, to: "/admin/reviews", color: RED },
    { k: "newEnquiries", label: "Unanswered enquiries", icon: I.chat, to: "/admin/enquiries", color: GREEN },
    { k: "expiringSubs", label: "Plans expiring in 7 days", icon: I.card, to: "/admin/subscriptions", color: PURPLE },
    { k: "adsEnding", label: "Ads ending in 7 days", icon: I.mega, to: "/admin/ads", color: NAVY },
  ];
  const attentionTotal = attentionTiles.reduce((a, t) => a + (attention[t.k] || 0), 0);

  return (
    <div className={`ad-page ${loading ? "is-loading" : ""}`}>
      {/* ---------- hero ---------- */}
      <header className="ad-head dx-hero">
        <div>
          <span className="dx-pill">{today}</span>
          <h1>{greet}, {user?.name?.split(" ")[0] || "Admin"} 👋</h1>
          <p>{attentionTotal > 0 ? `You have ${attentionTotal} item${attentionTotal > 1 ? "s" : ""} that need attention today.` : "Everything is up to date. Nice work!"}</p>
        </div>
        <div className="dx-hero-actions">
          <Seg dark value={range} onChange={setRange} options={[["7", "7D"], ["30", "30D"], ["90", "90D"]]} />
          <button className="dx-btn-ghost" onClick={() => downloadCsv(data, range)}><Icon d={I.download} size={16} /> Export</button>
          <button className="dx-btn-ghost" onClick={() => load()} disabled={loading}><Icon d={I.refresh} size={16} /> {loading ? "Updating…" : "Refresh"}</button>
        </div>
      </header>

      {/* ---------- KPIs ---------- */}
      <section className="dx-grid6">
        <Kpi id="views" label="Page views" value={compact(T.views)} hint={`Last ${range} days`} icon={I.eye} color={NAVY} series={s.views} trend={change(T.views, P.views)} />
        <Kpi id="leads" label="Leads generated" value={compact(T.leads)} hint="Calls + WhatsApp + enquiries" icon={I.target} color={GREEN} series={s.leads} trend={change(T.leads, P.leads)} />
        <Kpi id="conv" label="Conversion rate" value={`${conv.toFixed(1)}%`} hint="Leads per 100 views" icon={I.funnel} color={PURPLE} series={s.conv} trend={convTrend} />
        <Kpi id="rev" label="Revenue this month" value={inrShort(revNow)} hint={`Last month ${inrShort(revPrev)}`} icon={I.rupee} color={ORANGE} series={s.revenue} trend={change(revNow, revPrev)} />
        <Kpi id="biz" label="Active listings" value={num(cards.approvedBusinesses)} hint={`${approvedPct}% of ${num(statusTotal)} total`} icon={I.shop} color={BLUE} series={s.businesses} trend={change(bizLast, bizPrev)} />
        <Kpi id="usr" label="Customers" value={num(cards.totalUsers)} hint={`+${num(cards.newUsersThisMonth)} this month`} icon={I.users} color="#14b8c4" series={s.users} trend={change(usersLast, usersPrev)} />
      </section>

      {/* ---------- needs attention ---------- */}
      <Card className="dx-attn" title="Needs your attention" sub="Pending work across the platform" action={attentionTotal === 0 && <span className="dx-allgood"><Icon d={I.check} size={14} /> All clear</span>}>
        <div className="dx-attn-grid">
          {attentionTiles.map((t) => {
            const n = attention[t.k] || 0;
            return (
              <Link key={t.k} to={t.to} className={`dx-attn-tile ${n ? "hot" : ""}`} style={{ "--c": t.color }}>
                <span className="dx-attn-ico"><Icon d={t.icon} size={18} /></span>
                <b>{num(n)}</b>
                <span>{t.label}</span>
              </Link>
            );
          })}
        </div>
      </Card>

      {/* ---------- traffic ---------- */}
      <section className="dx-row dx-r-main">
        <Card title="Traffic & leads" sub={`Daily activity on the public website, last ${range} days`}
          action={<Seg value={trafficView} onChange={setTrafficView} options={[["both", "All"], ["views", "Views"], ["leads", "Leads"]]} />}>
          <div className="dx-totals">
            {[["Page views", T.views, P.views, NAVY], ["Phone clicks", T.phone, P.phone, BLUE], ["WhatsApp", T.whatsapp, P.whatsapp, GREEN], ["Enquiries", T.enquiries, P.enquiries, ORANGE]].map(([l, v, p, c]) => (
              <div key={l}><i style={{ background: c }} /><span>{l}</span><b>{compact(v)}</b><Trend t={change(v, p)} /></div>
            ))}
          </div>
          {hasTraffic ? (
            <div className="dx-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={traffic.series} margin={{ top: 10, right: 8, left: -14, bottom: 0 }}>
                  <defs>
                    <linearGradient id="g-views" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={NAVY} stopOpacity={0.25} /><stop offset="100%" stopColor={NAVY} stopOpacity={0} /></linearGradient>
                    <linearGradient id="g-leads" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={ORANGE} stopOpacity={0.35} /><stop offset="100%" stopColor={ORANGE} stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e8ecf3" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#667085", fontSize: 12 }} minTickGap={28} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#667085", fontSize: 12 }} tickFormatter={compact} />
                  <Tooltip content={<ChartTip />} cursor={{ stroke: "#cbd5e1", strokeDasharray: "4 4" }} />
                  {trafficView !== "leads" && <Area type="monotone" dataKey="views" name="Views" stroke={NAVY} strokeWidth={2.4} fill="url(#g-views)" dot={false} activeDot={{ r: 5 }} />}
                  {trafficView !== "views" && <Area type="monotone" dataKey="leads" name="Leads" stroke={ORANGE} strokeWidth={2.4} fill="url(#g-leads)" dot={false} activeDot={{ r: 5 }} />}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="dx-empty">No traffic recorded yet. It appears here as visitors browse the public website.<br />For demo data run <code>npm run seed:analytics</code> in the server folder.</p>
          )}
        </Card>

        <Card title="Lead sources" sub="Where enquiries come from">
          <div className="dx-donut">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={T.leads ? leadMix : [{ name: "None", value: 1, color: "#e8ecf3" }]} dataKey="value" innerRadius="68%" outerRadius="95%" paddingAngle={T.leads ? 3 : 0} cornerRadius={6} stroke="none" isAnimationActive={false}>
                  {(T.leads ? leadMix : [{ color: "#e8ecf3", name: "x" }]).map((d) => <Cell key={d.name} fill={d.color} />)}
                </Pie>
                {T.leads > 0 && <Tooltip content={<ChartTip />} />}
              </PieChart>
            </ResponsiveContainer>
            <div className="dx-donut-mid"><b>{compact(T.leads)}</b><span>Total leads</span></div>
          </div>
          <ul className="dx-legend">
            {leadMix.map((d) => (
              <li key={d.name}><i style={{ background: d.color }} /><span>{d.name}</span><b>{compact(d.value)}</b><em>{T.leads ? Math.round((d.value / T.leads) * 100) : 0}%</em></li>
            ))}
          </ul>
        </Card>
      </section>

      {/* ---------- revenue ---------- */}
      <section className="dx-row dx-r-main">
        <Card title={trendView === "revenue" ? "Revenue overview" : trendView === "enquiries" ? "Enquiries trend" : "New listings"} sub="Month by month, last 6 months"
          action={<Seg value={trendView} onChange={setTrendView} options={[["revenue", "Revenue"], ["enquiries", "Enquiries"], ["businesses", "Listings"]]} />}>
          <div className="dx-totals">
            <div><i style={{ background: ORANGE }} /><span>This month</span><b>{inr(cards.revenueThisMonth)}</b><Trend t={change(revNow, revPrev)} /></div>
            <div><i style={{ background: NAVY }} /><span>Last month</span><b>{inr(cards.revenueLastMonth)}</b></div>
            <div><i style={{ background: GREEN }} /><span>All-time revenue</span><b>{inrShort(cards.revenueAllTime)}</b></div>
          </div>
          <div className="dx-chart dx-chart-sm">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={growth} margin={{ top: 10, right: 8, left: -6, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e8ecf3" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#667085", fontSize: 12 }} />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} tick={{ fill: "#667085", fontSize: 12 }} tickFormatter={trendView === "revenue" ? inrShort : undefined} />
                <Tooltip content={<ChartTip money={trendView === "revenue"} />} cursor={{ fill: "rgba(20,55,93,.05)" }} />
                <Bar dataKey={trendView} name={cap(trendView === "businesses" ? "listings" : trendView)} radius={[8, 8, 0, 0]} isAnimationActive={false}>
                  {growth.map((_, i) => <Cell key={i} fill={i === growth.length - 1 ? ORANGE : NAVY} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Plans & payments" sub="Active subscription revenue" action={<More to="/admin/subscriptions" children="Manage" />}>
          <div className="dx-minis">
            <div><b>{num(subscriptions.active)}</b><span>Active plans</span></div>
            <div><b>{num(subscriptions.expiringSoon)}</b><span>Expiring in 7d</span></div>
            <div><b>{num(subscriptions.totalSold)}</b><span>Sold overall</span></div>
          </div>
          {subscriptions.byPlan.length === 0 ? <p className="dx-empty">No subscriptions sold yet.</p> : (
            <ul className="dx-bars">
              {subscriptions.byPlan.map((p, i) => (
                <li key={p.name}>
                  <div className="dx-bars-top"><span>{p.name}</span><b>{inr(p.amount)} <em>· {p.count} sold</em></b></div>
                  <span className="dx-track"><i style={{ width: `${(p.amount / planTotal) * 100}%`, background: PALETTE[i % 6] }} /></span>
                </li>
              ))}
            </ul>
          )}
          {subscriptions.byMode.length > 0 && (
            <div className="dx-chips">
              {subscriptions.byMode.map((m) => <span key={m.name} className="dx-tag">{cap(m.name)} <b>{inrShort(m.amount)}</b></span>)}
            </div>
          )}
        </Card>
      </section>

      {/* ---------- top businesses + mix ---------- */}
      <section className="dx-row dx-r-main">
        <Card title="Top performing businesses" sub={`Most viewed in the last ${range} days`} action={<More to="/admin/businesses" />}>
          {topBusinesses.length === 0 ? <p className="dx-empty">No traffic yet, so no ranking to show.</p> : (
            <div className="dx-tablewrap">
              <table className="dx-table">
                <thead><tr><th>#</th><th>Business</th><th>Views</th><th>Leads</th><th>Rating</th></tr></thead>
                <tbody>
                  {topBusinesses.map((b, i) => (
                    <tr key={b._id}>
                      <td><span className={`dx-rank r${i + 1}`}>{i + 1}</span></td>
                      <td>
                        <div className="dx-cell"><span className="dx-av">{initials(b.name)}</span>
                          <div><strong>{b.name}{b.isVerified && <span className="dx-ver" title="Verified">✓</span>}{b.isFeatured && <span className="dx-feat">Featured</span>}</strong><small>{[b.category, b.area].filter(Boolean).join(" · ")}</small></div>
                        </div>
                      </td>
                      <td className="dx-viewcell"><b>{compact(b.views)}</b><span className="dx-track slim"><i style={{ width: `${(b.views / maxView) * 100}%` }} /></span></td>
                      <td><b>{num(b.leads)}</b></td>
                      <td>{b.reviewCount ? <span className="dx-rate"><span>★</span> {b.rating.toFixed(1)} <small>({b.reviewCount})</small></span> : <span className="dx-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={mixView === "categories" ? "Top categories" : "Top areas"} sub="Approved businesses" action={<Seg value={mixView} onChange={setMixView} options={[["categories", "Categories"], ["areas", "Areas"]]} />}>
          {mixRows.length === 0 ? <p className="dx-empty">Nothing to show yet.</p> : (
            <ul className="dx-bars">
              {mixRows.map((c, i) => {
                const share = Math.round((c.count / mixTotal) * 100);
                return (
                  <li key={c.name || i}>
                    <div className="dx-bars-top"><span>{c.name || "Uncategorised"}</span><b>{num(c.count)} <em>({share}%)</em></b></div>
                    <span className="dx-track"><i style={{ width: `${share}%`, background: PALETTE[i % 6] }} /></span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      {/* ---------- ratings / ads / status ---------- */}
      <section className="dx-row dx-r-3">
        <Card title="Ratings & reviews" sub="Approved reviews across all businesses" action={<More to="/admin/reviews" children="Moderate" />}>
          <div className="dx-rating">
            <div className="dx-rating-big"><b>{reviews.count ? reviews.average.toFixed(1) : "–"}</b>
              <span className="dx-stars" aria-label={`${reviews.average} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={reviews.average >= n - 0.25 ? "on" : reviews.average >= n - 0.75 ? "half" : ""}>★</i>)}</span>
              <small>{num(reviews.count)} reviews</small></div>
            <ul className="dx-dist">
              {[5, 4, 3, 2, 1].map((r) => (
                <li key={r}><span>{r}★</span><span className="dx-track slim"><i style={{ width: `${(reviews.distribution[r] / ratingMax) * 100}%`, background: r >= 4 ? GREEN : r === 3 ? ORANGE : RED }} /></span><em>{num(reviews.distribution[r])}</em></li>
              ))}
            </ul>
          </div>
          <div className="dx-chips">
            <span className={`dx-tag ${reviews.pending ? "warn" : ""}`}>Pending <b>{reviews.pending}</b></span>
            <span className={`dx-tag ${reviews.reported ? "bad" : ""}`}>Reported <b>{reviews.reported}</b></span>
          </div>
        </Card>

        <Card title="Advertising" sub="Banner performance, all time" action={<More to="/admin/ads" children="Manage" />}>
          <div className="dx-minis">
            <div><b>{compact(ads.impressions)}</b><span>Impressions</span></div>
            <div><b>{compact(ads.clicks)}</b><span>Clicks</span></div>
            <div><b>{ads.ctr}%</b><span>CTR</span></div>
          </div>
          {ads.top.length === 0 ? <p className="dx-empty">No advertisements yet.</p> : (
            <ul className="dx-adlist">
              {ads.top.map((a) => (
                <li key={a._id}>
                  <div className="dx-adtop"><strong>{a.title}</strong><span className={`dx-dot ${a.isActive && new Date(a.endDate) >= new Date() ? "live" : ""}`}>{a.isActive && new Date(a.endDate) >= new Date() ? "Live" : "Off"}</span></div>
                  <small>{cap(a.placement)}{a.advertiser ? ` · ${a.advertiser}` : ""}</small>
                  <span className="dx-track slim"><i style={{ width: `${(a.impressions / adMax) * 100}%`, background: BLUE }} /></span>
                  <small>{num(a.impressions)} views · {num(a.clicks)} clicks</small>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Listing status" sub="Business listings by state">
          <div className="dx-donut sm">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusTotal ? donut : [{ name: "None", value: 1, key: "none" }]} dataKey="value" innerRadius="68%" outerRadius="95%" paddingAngle={statusTotal ? 3 : 0} cornerRadius={6} stroke="none" isAnimationActive={false}>
                  {(statusTotal ? donut : [{ key: "none" }]).map((d) => <Cell key={d.key} fill={STATUS_COLOR[d.key] || "#e8ecf3"} />)}
                </Pie>
                {statusTotal > 0 && <Tooltip content={<ChartTip />} />}
              </PieChart>
            </ResponsiveContainer>
            <div className="dx-donut-mid"><b>{num(statusTotal)}</b><span>Listings</span></div>
          </div>
          <ul className="dx-legend">
            {donut.map((d) => (
              <li key={d.key}><i style={{ background: STATUS_COLOR[d.key] }} /><span>{d.name}</span><b>{num(d.value)}</b><em>{statusTotal ? Math.round((d.value / statusTotal) * 100) : 0}%</em></li>
            ))}
          </ul>
          <div className="dx-chips">
            <span className="dx-tag">Verified <b>{cards.verifiedBusinesses}</b></span>
            <span className="dx-tag">Featured <b>{cards.featuredBusinesses}</b></span>
          </div>
        </Card>
      </section>

      {/* ---------- tables ---------- */}
      <section className="dx-row dx-r-even">
        <Card title="Waiting for approval" sub="Newest listings that need a decision" action={<More to="/admin/listings" />}>
          {recentPending.length === 0 ? <p className="dx-empty">🎉 Nothing to review right now.</p> : (
            <div className="dx-tablewrap">
              <table className="dx-table">
                <thead><tr><th>Business</th><th>Area</th><th>Date</th><th /></tr></thead>
                <tbody>
                  {recentPending.map((b) => (
                    <tr key={b._id}>
                      <td><div className="dx-cell"><span className="dx-av">{initials(b.name)}</span><div><strong>{b.name}</strong><small>{b.category || "Uncategorised"}</small></div></div></td>
                      <td>{b.area || "—"}</td>
                      <td>{day(b.createdAt)}</td>
                      <td><Link className="dx-chip" to="/admin/listings">Review</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Latest enquiries" sub="What customers are asking" action={<More to="/admin/enquiries" />}>
          {recentEnquiries.length === 0 ? <p className="dx-empty">No enquiries yet.</p> : (
            <div className="dx-tablewrap">
              <table className="dx-table">
                <thead><tr><th>Customer</th><th>Business</th><th>Date</th></tr></thead>
                <tbody>
                  {recentEnquiries.map((q) => (
                    <tr key={q._id}>
                      <td><div className="dx-cell"><span className="dx-av alt">{initials(q.name)}</span><div><strong>{q.name}</strong>{q.message && <small>{q.message.length > 38 ? q.message.slice(0, 38) + "…" : q.message}</small>}</div></div></td>
                      <td>{q.business?.name || <span className="dx-muted">Deleted business</span>}</td>
                      <td>{day(q.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      {/* ---------- activity + renewals ---------- */}
      <section className="dx-row dx-r-even">
        <Card title="Recent activity" sub="Live feed from across the platform">
          {activity.length === 0 ? <p className="dx-empty">No activity yet.</p> : (
            <ul className="dx-feed">
              {activity.map((a, i) => {
                const [ic, c] = FEED_ICON[a.type] || FEED_ICON.business;
                return (
                  <li key={i}>
                    <span className="dx-feed-ico" style={{ "--c": c }}><Icon d={ic} size={16} /></span>
                    <div><strong>{a.title}</strong><small>{a.sub}</small></div>
                    <time>{ago(a.at)}</time>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Renewals due" sub="Plans ending in the next 30 days" action={<More to="/admin/subscriptions" />}>
          {subscriptions.renewalsDue.length === 0 ? <p className="dx-empty">No renewals due in the next 30 days.</p> : (
            <div className="dx-tablewrap">
              <table className="dx-table">
                <thead><tr><th>Business</th><th>Plan</th><th>Ends</th></tr></thead>
                <tbody>
                  {subscriptions.renewalsDue.map((r) => {
                    const d = daysLeft(r.endDate);
                    return (
                      <tr key={r._id}>
                        <td><div className="dx-cell"><span className="dx-av">{initials(r.business)}</span><div><strong>{r.business}</strong><small>{r.area || "—"}</small></div></div></td>
                        <td><span className="dx-tag">{r.plan}</span></td>
                        <td><span className={`dx-due ${d <= 7 ? "soon" : ""}`}>{d === 0 ? "Today" : `${d} day${d > 1 ? "s" : ""}`}</span><small className="dx-after">{day(r.endDate)}</small></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
