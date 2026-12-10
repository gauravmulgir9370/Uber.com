import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";
import { owner, errText } from "./api";
import { Stars, Pagination, useTitle, useToast, fmtDate } from "./components";

const BADGE = { pending: "Waiting for approval", approved: "Live", rejected: "Needs changes", suspended: "Suspended" };

function Overview() {
  const [s, setS] = useState(null), [list, setList] = useState(null), [err, setErr] = useState("");
  useEffect(() => { Promise.all([owner.summary(), owner.list()]).then(([a, b]) => { setS(a); setList(b.businesses); }).catch((e) => setErr(errText(e))); }, []);
  if (err) return <div className="pb-error">{err}</div>;
  if (!s) return <p className="pb-muted">Loading…</p>;
  return (
    <>
      <div className="pb-tiles">
        <div><b>{s.businesses}</b><span>Businesses</span></div><div><b>{s.approved}</b><span>Live</span></div>
        <div className={s.newLeads ? "hot" : ""}><b>{s.newLeads}</b><span>New enquiries</span></div><div className={s.reviewsToAnswer ? "hot" : ""}><b>{s.reviewsToAnswer}</b><span>Reviews to answer</span></div>
      </div>
      <div className="pb-row-head"><h2>My businesses</h2><Link className="pb-btn" to="/list-your-business">+ Add a business</Link></div>
      {list.length === 0 && <div className="pb-empty"><h2>You have not listed a business yet</h2><Link className="pb-btn" to="/list-your-business">List your business free</Link></div>}
      <ul className="pb-rows">{list.map((b) => (
        <li key={b._id}><div><b>{b.name}</b><small>{b.category} · {b.area}</small></div>
          <span className={`pb-status ${b.status}`}>{BADGE[b.status]}</span>
          {b.statusReason && b.status !== "approved" && <p className="pb-warn">Reason: {b.statusReason}</p>}
          <p><Link className="pb-btn ghost" to={`/owner/business/${b._id}`}>Manage</Link> {b.status === "approved" && <Link className="pb-btn ghost" to={`/b/${b.slug}`}>View public page</Link>}</p></li>
      ))}</ul>
    </>
  );
}

function Leads() {
  const [d, setD] = useState(null), [status, setStatus] = useState(""), [page, setPage] = useState(1), [err, setErr] = useState(""), [toast, flash] = useToast();
  const load = () => owner.leads({ status, page }).then(setD).catch((e) => setErr(errText(e)));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [status, page]);
  const change = async (id, s) => { try { await owner.setLead(id, s); flash("Updated"); load(); } catch (e) { flash(errText(e)); } };
  return (
    <>
      <div className="pb-row-head"><h2>Enquiries from customers</h2>
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option><option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select></div>
      {err && <div className="pb-error">{err}</div>}
      {d && d.leads.length === 0 && <div className="pb-empty"><h2>No enquiries yet</h2><p>They will appear here as soon as customers contact you.</p></div>}
      <ul className="pb-rows">{d?.leads.map((l) => (
        <li key={l._id}><div><b>{l.name}</b><small>{fmtDate(l.createdAt)} · for {l.business?.name}</small></div>
          <p>{l.message}</p><p><a className="pb-btn call" href={`tel:${l.phone}`}>📞 {l.phone}</a> {l.email && <a href={`mailto:${l.email}`}>{l.email}</a>}</p>
          <label className="pb-inline">Status <select value={l.status} onChange={(e) => change(l._id, e.target.value)}><option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select></label></li>
      ))}</ul>
      {d && <Pagination page={d.page} pages={d.pages} onPage={setPage} />}{toast}
    </>
  );
}

function Reviews() {
  const [list, setList] = useState(null), [text, setText] = useState({}), [err, setErr] = useState(""), [toast, flash] = useToast();
  const load = () => owner.reviews().then((d) => setList(d.reviews)).catch((e) => setErr(errText(e)));
  useEffect(() => { load(); }, []);
  const send = async (id) => { try { await owner.reply(id, text[id] || ""); flash("Reply posted"); setText({ ...text, [id]: "" }); load(); } catch (e) { flash(errText(e)); } };
  return (
    <>
      <h2>Reviews</h2>{err && <div className="pb-error">{err}</div>}
      {list && list.length === 0 && <div className="pb-empty"><h2>No reviews yet</h2><p>Reviews appear here after our team approves them.</p></div>}
      <ul className="pb-rows">{list?.map((r) => (
        <li key={r.id}><div><b>{r.reviewer}</b><Stars value={r.rating} /><small>{fmtDate(r.date)} · {r.business}</small></div><p>{r.comment}</p>
          {r.reply ? <div className="pb-reply"><b>Your reply</b><p>{r.reply.text}</p></div> : (
            <div className="pb-replyform"><label className="pb-sr" htmlFor={`r${r.id}`}>Your reply</label><textarea id={`r${r.id}`} rows={2} maxLength={500} placeholder="Write a polite reply" value={text[r.id] || ""} onChange={(e) => setText({ ...text, [r.id]: e.target.value })} /><button className="pb-btn" onClick={() => send(r.id)}>Reply</button></div>)}</li>
      ))}</ul>{toast}
    </>
  );
}

function Analytics() {
  const [days, setDays] = useState(30), [bid, setBid] = useState(""), [list, setList] = useState([]), [d, setD] = useState(null), [err, setErr] = useState("");
  useEffect(() => { owner.list().then((x) => setList(x.businesses)).catch(() => {}); }, []);
  useEffect(() => { setD(null); owner.analytics({ days, businessId: bid }).then(setD).catch((e) => setErr(errText(e))); }, [days, bid]);
  const lab = (k) => new Date(k + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <>
      <div className="pb-row-head"><h2>How customers find you</h2>
        <span className="pb-controls"><select aria-label="Business" value={bid} onChange={(e) => setBid(e.target.value)}><option value="">All my businesses</option>{list.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</select>
          <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></span></div>
      {err && <div className="pb-error">{err}</div>}
      {d && (
        <>
          <div className="pb-tiles"><div><b>{d.totals.views}</b><span>Page views</span></div><div><b>{d.totals.phoneViews}</b><span>Phone number views</span></div><div><b>{d.totals.whatsapp}</b><span>WhatsApp clicks</span></div><div><b>{d.totals.enquiries}</b><span>Enquiries</span></div></div>
          <div className="pb-chart" role="img" aria-label="Views and enquiries per day"><ResponsiveContainer width="100%" height="100%"><BarChart data={d.series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e2da" /><XAxis dataKey="day" tickFormatter={lab} tickLine={false} axisLine={false} minTickGap={24} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} /><Tooltip labelFormatter={lab} /><Legend /><Bar dataKey="views" name="Page views" fill="#c2410c" radius={[3, 3, 0, 0]} /><Bar dataKey="enquiries" name="Enquiries" fill="#1f5f5b" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </>
      )}
    </>
  );
}

export default function OwnerDashboard() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "overview";
  useTitle("Business dashboard");
  const tabs = [["overview", "Overview"], ["leads", "Enquiries"], ["reviews", "Reviews"], ["analytics", "Analytics"]];
  return (
    <div className="pb-wrap pb-pad">
      <h1>Business dashboard</h1>
      <div className="pb-tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setParams({ tab: k })}>{l}</button>)}</div>
      {tab === "overview" && <Overview />}{tab === "leads" && <Leads />}{tab === "reviews" && <Reviews />}{tab === "analytics" && <Analytics />}
    </div>
  );
}
