import { useEffect, useState, useCallback } from "react";
import { fetchEnquiries, setEnquirySpam } from "../../services/adminApi";
import "./UserManagement.css"; // shared table / modal / pager styles
import "./EnquiryManagement.css";
import { StatStrip, PillTabs, Who, Rating, Meter, Wait, ExportButton, collectAll, useInsights, trendFrom, fmtDate, inr, inrShort, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const UNANSWERED_HOURS = 48; // same number as the backend
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const dateTime = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const errMsg = (e, fallback) => e.response?.data?.message || fallback;
const isStale = (q) => q.status === "new" && Date.now() - new Date(q.createdAt).getTime() > UNANSWERED_HOURS * 3600 * 1000;
const preview = (s, n = 70) => (s && s.length > n ? s.slice(0, n).trimEnd() + "…" : s || "");

export default function EnquiryManagement() {
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({ total: 0, today: 0, week: 0, unanswered: 0, spam: 0 });
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("enquiries");
  const spark = (ins?.series || []).map((p) => p.value);
  useEffect(() => { reloadIns(); }, [stats, reloadIns]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ search: "", status: "", from: "", to: "", spam: "" });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  useEffect(() => {
    const t = setTimeout(() => { setFilters((f) => ({ ...f, search: searchInput })); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchEnquiries({ ...filters, page, limit: 10 });
      setItems(data.enquiries);
      setStats(data.stats);
      setMeta({ page: data.page, pages: data.pages, total: data.total });
    } catch (e) {
      setError(errMsg(e, "Could not load enquiries. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2500); };
  const changeFilter = (key, value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };
  const showingSpam = filters.spam === "only";

  const toggleSpam = async (q) => {
    setBusy(true);
    try {
      await setEnquirySpam(q._id, !q.isSpam);
      flash(q.isSpam ? "Moved back to enquiries" : "Marked as spam");
      setSelected(null);
      if (items.length === 1 && page > 1) setPage((p) => p - 1);
      else load();
    } catch (e) {
      flash(errMsg(e, "Could not update enquiry"));
    } finally {
      setBusy(false);
    }
  };

  const clearFilters = () => {
    setSearchInput("");
    setFilters({ search: "", status: "", from: "", to: "", spam: "" });
    setPage(1);
  };

  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="um-page">
      <header className="um-head">
        <div>
          <h1>Enquiries</h1>
          <p>Monitor what customers are asking and whether businesses are replying.</p>
        </div>
        <div className="pk-actions">
          <ExportButton filename="nagpurdial-enquiries" onError={flash}
            headers={["Customer", "Phone", "Email", "Business", "Area", "Message", "Status", "Spam", "Date"]}
            getRows={async () => (await collectAll(async (p) => { const d = await fetchEnquiries({ ...filters, page: p, limit: 50 }); return { items: d.enquiries, pages: d.pages }; }))
              .map((q) => [q.name, q.phone, q.email, q.business?.name, q.business?.area, q.message, q.status, q.isSpam ? "Yes" : "No", fmtDate(q.createdAt)])} />
        </div>
      </header>

      <StatStrip loading={insLoading} items={ins ? [
        { label: "Total enquiries", value: num(ins.kpis.total), hint: `${num(ins.kpis.spam)} marked as spam`, icon: IC.chat, color: NAVY, series: spark },
        { label: "Today", value: num(ins.kpis.today), hint: "Since midnight", icon: IC.calendar, color: BLUE },
        { label: "Last 7 days", value: num(ins.kpis.week), hint: "vs the 7 days before", icon: IC.trend, color: GREEN, trend: trendFrom(ins.kpis.changePct), series: spark },
        { label: "Response rate", value: ins.kpis.responseRate === null ? "–" : `${ins.kpis.responseRate}%`, hint: `${num(ins.kpis.contacted)} contacted · ${num(ins.kpis.closed)} closed`, icon: IC.percent, color: PURPLE },
        { label: `No reply ${UNANSWERED_HOURS}h+`, value: num(stats.unanswered), hint: stats.unanswered ? "Businesses are not replying" : "Everyone is replying", icon: IC.flag, color: RED, tone: stats.unanswered ? "hot" : "" },
      ] : []} />

      <div className="um-filters">
        <input type="search" placeholder="Search customer, business or message" value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)} aria-label="Search enquiries" />
        <select value={filters.status} onChange={(e) => changeFilter("status", e.target.value)} aria-label="Filter by status">
          <option value="">All status</option>
          <option value="new">New</option>
          <option value="contacted">Contacted</option>
          <option value="closed">Closed</option>
        </select>
        <label className="em-date">From
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => changeFilter("from", e.target.value)} />
        </label>
        <label className="em-date">To
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => changeFilter("to", e.target.value)} />
        </label>
        <select value={filters.spam} onChange={(e) => changeFilter("spam", e.target.value)} aria-label="Spam filter">
          <option value="">Hide spam</option>
          <option value="only">Spam only ({stats.spam})</option>
        </select>
        {hasFilters && <button onClick={clearFilters}>Clear filters</button>}
      </div>

      {error && <div className="um-error">{error} <button onClick={load}>Try again</button></div>}

      <div className="um-tablewrap">
        <table className="um-table">
          <thead>
            <tr><th>Customer</th><th>Business</th><th>Message</th><th>Date</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" className="um-empty">Loading enquiries…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan="6" className="um-empty">
                {hasFilters ? "No enquiries match these filters." : "No enquiries yet. They will appear here when customers contact businesses."}
              </td></tr>
            ) : (
              items.map((q) => (
                <tr key={q._id}>
                  <td data-label="Customer">
                    <Who round name={q.name || "Guest"} sub={q.phone || q.email} />
                  </td>
                  <td data-label="Business">
                    {q.business?.name || <span className="um-muted">Deleted business</span>}
                    {q.business?.area && <><br /><span className="um-muted">{q.business.area}</span></>}
                  </td>
                  <td data-label="Message" className="em-msg">{preview(q.message)}</td>
                  <td data-label="Date">{date(q.createdAt)}</td>
                  <td data-label="Status">
                    <span className={`em-status st-${q.status}`}>{cap(q.status)}</span>
                    {isStale(q) && <span className="em-late" title={`No reply for over ${UNANSWERED_HOURS} hours`}>No reply</span>}
                  </td>
                  <td data-label="Action" className="um-actions">
                    <button onClick={() => setSelected(q)}>View</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="um-pager">
        <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
        <span>Page {meta.page} of {meta.pages}</span>
        <button disabled={page >= meta.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
      </div>

      {selected && (
        <div className="um-overlay" onClick={() => setSelected(null)}>
          <div className="um-modal em-modal" onClick={(e) => e.stopPropagation()}>
            <div className="em-title">
              <h2>Enquiry from {selected.name || "Guest"}</h2>
              <span className={`em-status st-${selected.status}`}>{cap(selected.status)}</span>
            </div>
            <p className="um-muted">{dateTime(selected.createdAt)}</p>

            <dl className="em-details">
              <dt>Phone</dt><dd>{selected.phone || "—"}</dd>
              <dt>Email</dt><dd>{selected.email || "—"}</dd>
              <dt>Business</dt><dd>{selected.business?.name || "Deleted business"}</dd>
              <dt>Owner</dt>
              <dd>{selected.business?.owner ? `${selected.business.owner.name}${selected.business.owner.phone ? ` (${selected.business.owner.phone})` : ""}` : "—"}</dd>
            </dl>

            <h3>Message</h3>
            <p className="em-full">{selected.message || "No message."}</p>

            {isStale(selected) && (
              <p className="em-warn">The business has not replied for over {UNANSWERED_HOURS} hours. You may want to remind the owner.</p>
            )}

            <div className="um-modal-actions">
              <button onClick={() => setSelected(null)}>Close</button>
              <button className={selected.isSpam ? "" : "danger"} disabled={busy} onClick={() => toggleSpam(selected)}>
                {busy ? "Saving…" : selected.isSpam ? "Not spam" : "Mark as spam"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
