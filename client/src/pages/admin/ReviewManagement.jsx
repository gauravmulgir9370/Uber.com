import { useEffect, useState, useCallback } from "react";
import { fetchReviews, moderateReview } from "../../services/adminApi";
import "./UserManagement.css";   // page shell, filters, pager, toast
import "./ListingApproval.css";  // tabs + confirm panel
import { safeHref } from "../../utils/safeUrl";
import "./ReviewManagement.css";
import { StatStrip, PillTabs, Who, Rating, Meter, Wait, ExportButton, collectAll, useInsights, trendFrom, fmtDate, inr, inrShort, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const TABS = [
  { key: "pending", label: "Pending" },
  { key: "reported", label: "Reported" },
  { key: "approved", label: "Approved" },
  { key: "removed", label: "Removed" },
];

const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const errMsg = (e, fallback) => e.response?.data?.message || fallback;

function Stars({ value }) {
  return (
    <span className="rv-stars" role="img" aria-label={`${value} out of 5 stars`}>
      {"★".repeat(value)}<span className="rv-stars-off">{"★".repeat(5 - value)}</span>
    </span>
  );
}

export default function ReviewManagement() {
  const [tab, setTab] = useState("pending");
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, reported: 0, approved: 0, removed: 0 });
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("reviews");
  const spark = (ins?.series || []).map((p) => p.value);
  useEffect(() => { reloadIns(); }, [counts, reloadIns]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [rating, setRating] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const [acting, setActing] = useState(null); // { id, action }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [actError, setActError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchReviews({ tab, rating, search, page, limit: 10 });
      setItems(data.reviews);
      setCounts(data.counts);
      setMeta({ page: data.page, pages: data.pages, total: data.total });
    } catch (e) {
      setError(errMsg(e, "Could not load reviews. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, [tab, rating, search, page]);

  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2800); };
  const switchTab = (t) => { setTab(t); setPage(1); setActing(null); };

  const startAction = (id, action) => { setActing({ id, action }); setReason(""); setActError(""); };

  const run = async (id, action, reasonText = "") => {
    setBusy(true);
    setActError("");
    try {
      await moderateReview(id, action, reasonText);
      flash({ approve: "Review approved", remove: "Review removed", dismiss: "Reports dismissed" }[action]);
      setActing(null);
      if (items.length === 1 && page > 1) setPage((p) => p - 1);
      else load();
    } catch (e) {
      setActError(errMsg(e, "Could not update review"));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = (id) => {
    if (!reason.trim()) { setActError("Please write a reason for removing this review."); return; }
    run(id, "remove", reason);
  };

  return (
    <div className="um-page">
      <header className="um-head">
        <div>
          <h1>Reviews</h1>
          <p>Approve new reviews, handle reports and remove abusive content.</p>
        </div>
        <div className="pk-actions">
          <ExportButton filename={`nagpurdial-${tab}-reviews`} onError={flash}
            headers={["Business", "Reviewer", "Rating", "Comment", "Status", "Reports", "Date"]}
            getRows={async () => (await collectAll(async (p) => { const d = await fetchReviews({ tab, rating, search, page: p, limit: 50 }); return { items: d.reviews, pages: d.pages }; }))
              .map((r) => [r.business?.name, r.user?.name, r.rating, r.comment, r.status, r.reportCount || 0, fmtDate(r.createdAt)])} />
        </div>
      </header>

      <StatStrip loading={insLoading} items={ins ? [
        { label: "Average rating", value: ins.kpis.average ? ins.kpis.average.toFixed(2) + " ★" : "–", hint: `${ins.kpis.positivePct}% are 4 or 5 stars`, icon: IC.star, color: ORANGE, series: spark },
        { label: "To moderate", value: num(ins.kpis.pending), hint: ins.kpis.pending ? "Waiting for approval" : "Nothing pending", icon: IC.clock, color: BLUE, tone: ins.kpis.pending ? "hot" : "" },
        { label: "Reported", value: num(ins.kpis.reported), hint: ins.kpis.reported ? "Flagged by visitors" : "No reports", icon: IC.flag, color: RED, tone: ins.kpis.reported ? "hot" : "" },
        { label: "Published", value: num(ins.kpis.approved), hint: `${num(ins.kpis.removed)} removed`, icon: IC.check, color: GREEN },
        { label: "New in 7 days", value: num(ins.kpis.last7), hint: "vs the 7 days before", icon: IC.trend, color: PURPLE, trend: trendFrom(ins.kpis.changePct), series: spark },
      ] : []} />

      {ins && ins.kpis.approved > 0 && (
        <section className="pk-panel">
          <h2>Rating breakdown</h2>
          <p>How customers rate businesses across the directory</p>
          <ul className="pk-bars">
            {[5, 4, 3, 2, 1].map((r) => (
              <li key={r}><span>{r} star{r > 1 ? "s" : ""}</span><Meter pct={(ins.distribution[r] / Math.max(...Object.values(ins.distribution), 1)) * 100} color={r >= 4 ? GREEN : r === 3 ? ORANGE : RED} /><em>{num(ins.distribution[r])}</em></li>
            ))}
          </ul>
        </section>
      )}

      <div className="la-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "active" : ""} onClick={() => switchTab(t.key)}>
            {t.label} <span className="la-count">{counts[t.key]}</span>
          </button>
        ))}
      </div>

      <div className="um-filters">
        <input type="search" placeholder="Search in review text" value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)} aria-label="Search reviews" />
        <select value={rating} onChange={(e) => { setRating(e.target.value); setPage(1); }} aria-label="Filter by rating">
          <option value="">All ratings</option>
          {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} star{r > 1 ? "s" : ""}</option>)}
        </select>
      </div>

      {error && <div className="um-error">{error} <button onClick={load}>Try again</button></div>}

      <div className="rv-list">
        {loading ? (
          <p className="um-empty">Loading reviews…</p>
        ) : items.length === 0 ? (
          <p className="um-empty">
            {tab === "pending" ? "No reviews waiting for approval." : tab === "reported" ? "No reported reviews. Nothing to handle." : `No ${tab} reviews.`}
          </p>
        ) : (
          items.map((r) => {
            const isActing = acting?.id === r._id;
            return (
              <article key={r._id} className={`rv-card ${r.status === "removed" ? "is-removed" : ""}`}>
                <div className="rv-top">
                  <div>
                    <Stars value={r.rating} />
                    <strong className="rv-biz"> {r.business?.name || "Deleted business"}</strong>
                  </div>
                  <span className="um-muted">{r.user?.name || "Deleted user"} · {date(r.createdAt)}</span>
                </div>

                <p className="rv-text">{r.comment || <em className="um-muted">No written comment.</em>}</p>

                {r.photos?.length > 0 && (
                  <div className="rv-photos">
                    {r.photos.slice(0, 4).map((url, i) => (
                      <a key={i} href={safeHref(url)} target="_blank" rel="noopener noreferrer">
                        <img src={safeHref(url)} alt={`Review photo ${i + 1}`} loading="lazy" />
                      </a>
                    ))}
                  </div>
                )}

                {r.reportCount > 0 && (
                  <div className="rv-reports">
                    <strong>{r.reportCount} report{r.reportCount > 1 ? "s" : ""}</strong>
                    <ul>
                      {r.reports.slice(0, 3).map((rep, i) => (
                        <li key={i}>{rep.reason || "No reason given"} <span className="um-muted">· {rep.by?.name || "Unknown"}</span></li>
                      ))}
                      {r.reports.length > 3 && <li className="um-muted">and {r.reports.length - 3} more</li>}
                    </ul>
                  </div>
                )}

                {r.status === "removed" && r.moderationReason && (
                  <p className="rv-removed-note"><strong>Removed:</strong> {r.moderationReason}</p>
                )}

                {isActing && acting.action === "remove" ? (
                  <div className="la-confirm">
                    <label>Reason for removing (the reviewer may see this)
                      <textarea rows="2" maxLength={500} autoFocus value={reason} onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Contains abusive language" />
                    </label>
                    {actError && <p className="um-modal-error">{actError}</p>}
                    <div className="um-modal-actions">
                      <button onClick={() => setActing(null)}>Back</button>
                      <button className="primary la-danger" disabled={busy} onClick={() => confirmRemove(r._id)}>
                        {busy ? "Removing…" : "Confirm remove"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rv-actions">
                    {r.status === "pending" && <button className="rv-ok" disabled={busy} onClick={() => run(r._id, "approve")}>Approve</button>}
                    {r.status === "removed" && <button className="rv-ok" disabled={busy} onClick={() => run(r._id, "approve")}>Restore</button>}
                    {r.reportCount > 0 && r.status !== "removed" && (
                      <button disabled={busy} onClick={() => run(r._id, "dismiss")}>Dismiss reports</button>
                    )}
                    {r.status !== "removed" && <button className="danger" onClick={() => startAction(r._id, "remove")}>Remove</button>}
                    {isActing && actError && acting.action !== "remove" && <span className="um-modal-error">{actError}</span>}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      <div className="um-pager">
        <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
        <span>Page {meta.page} of {meta.pages}</span>
        <button disabled={page >= meta.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
      </div>

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
