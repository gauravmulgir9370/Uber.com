import { useEffect, useState, useCallback } from "react";
import { fetchListings, fetchListing, changeListingStatus, openPrivateDocument } from "../../services/adminApi";
import "./UserManagement.css";      // shared table / modal / pager styles
import "./BusinessManagement.css";  // status badges
import { safeHref } from "../../utils/safeUrl";
import "./ListingApproval.css";
import { StatStrip, PillTabs, Who, Rating, Meter, Wait, ExportButton, collectAll, useInsights, trendFrom, fmtDate, inr, inrShort, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const TABS = ["pending", "approved", "rejected", "suspended"];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const dateTime = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const errMsg = (e, fallback) => e.response?.data?.message || fallback;

// which actions are possible from each status
const ACTIONS_FOR = {
  pending:   [{ key: "approve", label: "Approve" }, { key: "reject", label: "Reject", needsReason: true }],
  approved:  [{ key: "suspend", label: "Suspend", needsReason: true }],
  rejected:  [{ key: "approve", label: "Approve after re-check" }],
  suspended: [{ key: "approve", label: "Reinstate" }],
};

export default function ListingApproval() {
  const [tab, setTab] = useState("pending");
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, suspended: 0 });
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("listings");
  const spark = (ins?.series || []).map((p) => p.value);
  useEffect(() => { reloadIns(); }, [counts, reloadIns]);   // refresh after every approve / reject
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const [review, setReview] = useState(null);      // full listing in modal
  const [reviewLoading, setReviewLoading] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // { key, label, needsReason }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchListings({ status: tab, search, page, limit: 10 });
      setItems(data.listings);
      setCounts(data.counts);
      setMeta({ page: data.page, pages: data.pages, total: data.total });
    } catch (e) {
      setError(errMsg(e, "Could not load listings. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, [tab, search, page]);

  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2800); };

  const openReview = async (id) => {
    setReview({ _id: id }); // show modal immediately
    setReviewLoading(true);
    setPendingAction(null);
    setReason("");
    setModalError("");
    try {
      setReview(await fetchListing(id));
    } catch (e) {
      setReview(null);
      flash(errMsg(e, "Could not open listing"));
    } finally {
      setReviewLoading(false);
    }
  };

  const closeReview = () => { setReview(null); setPendingAction(null); };

  const submitAction = async () => {
    if (pendingAction.needsReason && !reason.trim()) {
      setModalError("Please write a reason. The business owner will see it.");
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await changeListingStatus(review._id, pendingAction.key, reason);
      flash(`${review.name}: ${pendingAction.key === "approve" ? "approved" : pendingAction.key === "reject" ? "rejected" : "suspended"}`);
      closeReview();
      load();
    } catch (e) {
      setModalError(errMsg(e, "Could not update listing"));
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (t) => { setTab(t); setPage(1); };

  return (
    <div className="um-page">
      <header className="um-head">
        <div>
          <h1>Listing approval</h1>
          <p>Review new businesses before they appear in search.</p>
        </div>
        <div className="pk-actions">
          <ExportButton filename={`nagpurdial-${tab}-listings`} onError={flash}
            headers={["Name", "Category", "Subcategory", "Area", "Phone", "Owner", "Owner phone", "Status", "Submitted"]}
            getRows={async () => (await collectAll(async (p) => { const d = await fetchListings({ status: tab, search, page: p, limit: 50 }); return { items: d.listings, pages: d.pages }; }))
              .map((b) => [b.name, b.category, b.subcategory, b.area, b.phone, b.owner?.name, b.owner?.phone, b.status, fmtDate(b.createdAt)])} />
        </div>
      </header>

      <StatStrip loading={insLoading} items={ins ? [
        { label: "Waiting for review", value: num(ins.kpis.pending), hint: ins.kpis.pending ? `Oldest waiting ${ins.kpis.oldestDays} day${ins.kpis.oldestDays === 1 ? "" : "s"}` : "All caught up", icon: IC.clock, color: ORANGE, tone: ins.kpis.pending ? "hot" : "", series: spark },
        { label: "Overdue (3+ days)", value: num(ins.kpis.overdue), hint: ins.kpis.overdue ? "Review these first" : "Nothing is overdue", icon: IC.flag, color: RED, tone: ins.kpis.overdue ? "hot" : "" },
        { label: "Avg review time", value: ins.kpis.avgReviewHours === null ? "–" : ins.kpis.avgReviewHours < 48 ? `${ins.kpis.avgReviewHours}h` : `${(ins.kpis.avgReviewHours / 24).toFixed(1)}d`, hint: "From sign-up to decision", icon: IC.bolt, color: BLUE },
        { label: "Approved this month", value: num(ins.kpis.approvedThisMonth), hint: "Went live", icon: IC.check, color: GREEN },
        { label: "Approval rate", value: ins.kpis.approvalRate === null ? "–" : `${ins.kpis.approvalRate}%`, hint: `${num(ins.kpis.rejectedThisMonth)} rejected this month`, icon: IC.percent, color: PURPLE },
      ] : []} />

      <div className="la-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => switchTab(t)}>
            {cap(t)} <span className="la-count">{counts[t]}</span>
          </button>
        ))}
      </div>

      <div className="um-filters">
        <input type="search" placeholder="Search name, phone or area" value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)} aria-label="Search listings" />
      </div>

      {error && <div className="um-error">{error} <button onClick={load}>Try again</button></div>}

      <div className="um-tablewrap">
        <table className="um-table">
          <thead>
            <tr><th>Business</th><th>Category</th><th>Owner</th><th>Submitted</th><th>Action</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="5" className="um-empty">Loading listings…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan="5" className="um-empty">
                {tab === "pending" ? "No listings waiting for review. All caught up." : `No ${tab} listings.`}
              </td></tr>
            ) : (
              items.map((b) => (
                <tr key={b._id}>
                  <td data-label="Business">
                    <Who name={b.name} sub={[b.area, b.phone].filter(Boolean).join(" · ")} />
                  </td>
                  <td data-label="Category">{[b.category, b.subcategory].filter(Boolean).join(" › ") || "—"}</td>
                  <td data-label="Owner">
                    {b.owner ? <>{b.owner.name}<br /><span className="um-muted">{b.owner.phone || b.owner.email}</span></> : <span className="um-muted">Not linked</span>}
                  </td>
                  <td data-label="Submitted">{date(b.createdAt)}{tab === "pending" && <><br /><Wait date={b.createdAt} /></>}</td>
                  <td data-label="Action" className="um-actions">
                    <button className={tab === "pending" ? "la-primary" : ""} onClick={() => openReview(b._id)}>
                      {tab === "pending" ? "Review" : "View"}
                    </button>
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

      {review && (
        <div className="um-overlay" onClick={closeReview}>
          <div className="um-modal la-modal" onClick={(e) => e.stopPropagation()}>
            {reviewLoading || !review.name ? (
              <p className="um-empty">Loading listing…</p>
            ) : (
              <>
                <div className="la-title">
                  <h2>{review.name}</h2>
                  <span className={`bm-status st-${review.status}`}>{cap(review.status)}</span>
                </div>

                <dl className="la-details">
                  <dt>Category</dt><dd>{[review.category, review.subcategory].filter(Boolean).join(" › ") || "—"}</dd>
                  <dt>Area</dt><dd>{review.area || "—"}</dd>
                  <dt>Address</dt><dd>{review.address || "—"}</dd>
                  <dt>Phone</dt><dd>{review.phone || "—"}</dd>
                  <dt>Email</dt><dd>{review.email || "—"}</dd>
                  <dt>Owner</dt>
                  <dd>{review.owner ? `${review.owner.name} (${review.owner.phone || review.owner.email})` : "Not linked"}</dd>
                  <dt>Submitted</dt><dd>{date(review.createdAt)}</dd>
                  <dt>Description</dt><dd>{review.description || "—"}</dd>
                </dl>

                <h3>Documents</h3>
                {review.documents?.length ? (
                  <ul className="la-docs">
                    {review.documents.map((d, i) => (
                      <li key={i}>
                        {String(d.url).startsWith("/api/") ? (
                          <button type="button" className="la-doc" onClick={() => openPrivateDocument(d.url).catch(() => flash("Could not open the document"))}>{d.name || d.type || `Document ${i + 1}`}</button>
                        ) : (
                          <a href={safeHref(d.url)} target="_blank" rel="noopener noreferrer">{d.name || d.type || `Document ${i + 1}`}</a>
                        )}
                        {d.type && d.name && <span className="um-muted"> {d.type}</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="um-muted">No documents uploaded. You can still approve, but check the details carefully.</p>
                )}

                {review.statusReason && (
                  <p className="la-reason"><strong>Last reason:</strong> {review.statusReason}</p>
                )}

                {review.statusHistory?.length > 0 && (
                  <>
                    <h3>History</h3>
                    <ul className="la-history">
                      {[...review.statusHistory].reverse().map((h, i) => (
                        <li key={i}>
                          <span className={`bm-status st-${h.status}`}>{cap(h.status)}</span>
                          <span className="um-muted"> {dateTime(h.at)}{h.by?.name ? ` by ${h.by.name}` : ""}</span>
                          {h.reason && <div>{h.reason}</div>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {pendingAction ? (
                  <div className="la-confirm">
                    <strong>{pendingAction.label}: {review.name}</strong>
                    {pendingAction.needsReason && (
                      <label>Reason (the owner will see this)
                        <textarea rows="3" maxLength={500} autoFocus value={reason} onChange={(e) => setReason(e.target.value)}
                          placeholder={pendingAction.key === "reject" ? "e.g. GST certificate is not readable, please upload again" : "e.g. Multiple customer complaints"} />
                      </label>
                    )}
                    {modalError && <p className="um-modal-error">{modalError}</p>}
                    <div className="um-modal-actions">
                      <button onClick={() => { setPendingAction(null); setModalError(""); }}>Back</button>
                      <button className={`primary ${pendingAction.key !== "approve" ? "la-danger" : ""}`} disabled={busy} onClick={submitAction}>
                        {busy ? "Saving…" : `Confirm ${pendingAction.label.toLowerCase()}`}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="um-modal-actions">
                    <button onClick={closeReview}>Close</button>
                    {(ACTIONS_FOR[review.status] || []).map((a) => (
                      <button key={a.key} className={a.key === "approve" ? "primary" : "la-reject"}
                        onClick={() => { setPendingAction(a); setReason(""); setModalError(""); }}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
