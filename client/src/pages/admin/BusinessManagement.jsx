import { useEffect, useState, useCallback } from "react";
import { fetchBusinesses, fetchBusinessFilters, updateBusiness, deleteBusiness } from "../../services/adminApi";
import "./UserManagement.css"; // shared table / modal / pager styles
import "./BusinessManagement.css";
import { StatStrip, PillTabs, Who, Rating, ExportButton, collectAll, useInsights, trendFrom, fmtDate, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const STATUSES = ["pending", "approved", "rejected", "suspended"];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const errMsg = (e, fallback) => e.response?.data?.message || fallback;

export default function BusinessManagement() {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 1 });
  const [filters, setFilters] = useState({ search: "", status: "", category: "", area: "" });
  const [options, setOptions] = useState({ categories: [], areas: [] });
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("businesses");
  const spark = (ins?.series || []).map((p) => p.value);
  useEffect(() => { reloadIns(); }, [items, reloadIns]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  const [searchInput, setSearchInput] = useState("");
  useEffect(() => {
    const t = setTimeout(() => { setFilters((f) => ({ ...f, search: searchInput })); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    fetchBusinessFilters().then(setOptions).catch(() => {}); // dropdowns are optional
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchBusinesses({ ...filters, page, limit: 10 });
      setItems(data.businesses);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
    } catch (e) {
      setError(errMsg(e, "Could not load businesses. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2500); };
  const changeFilter = (key, value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };

  const openEdit = (b) => {
    setEditing(b);
    setForm({
      name: b.name || "", category: b.category || "", area: b.area || "", address: b.address || "",
      phone: b.phone || "", email: b.email || "", description: b.description || "", isFeatured: !!b.isFeatured,
    });
    setModalError("");
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setModalError("");
    try {
      await updateBusiness(editing._id, form);
      setEditing(null);
      flash("Business updated");
      load();
      fetchBusinessFilters().then(setOptions).catch(() => {});
    } catch (err) {
      setModalError(errMsg(err, "Could not update business"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (b) => {
    if (!window.confirm(`Delete "${b.name}" permanently? This cannot be undone.`)) return;
    try {
      await deleteBusiness(b._id);
      flash("Business deleted");
      // if that was the last row on this page, step back one page
      if (items.length === 1 && page > 1) setPage((p) => p - 1);
      else load();
    } catch (err) {
      flash(errMsg(err, "Could not delete business"));
    }
  };

  return (
    <div className="um-page">
      <header className="um-head">
        <div>
          <h1>Businesses</h1>
          <p>Every listing in the directory. {num(meta.total)} match the current filters.</p>
        </div>
        <div className="pk-actions">
          <ExportButton filename="nagpurdial-businesses" onError={flash}
            headers={["Name", "Category", "Area", "Phone", "Status", "Verified", "Featured", "Rating", "Reviews", "Owner", "Added"]}
            getRows={async () => (await collectAll(async (p) => { const d = await fetchBusinesses({ ...filters, page: p, limit: 50 }); return { items: d.businesses, pages: d.pages }; }))
              .map((b) => [b.name, b.category, b.area, b.phone, b.status, b.isVerified ? "Yes" : "No", b.isFeatured ? "Yes" : "No", b.averageRating || 0, b.reviewCount || 0, b.owner?.name, fmtDate(b.createdAt)])} />
        </div>
      </header>

      <StatStrip loading={insLoading} items={ins ? [
        { label: "Total listings", value: num(ins.kpis.total), hint: `${num(ins.kpis.newToday)} added today`, icon: IC.shop, color: NAVY, series: spark },
        { label: "Live in directory", value: num(ins.kpis.approved), hint: "Approved and visible", icon: IC.check, color: GREEN },
        { label: "Awaiting approval", value: num(ins.kpis.pending), hint: ins.kpis.pending ? "Review them in Listing approval" : "Queue is empty", icon: IC.clock, color: ORANGE, tone: ins.kpis.pending ? "hot" : "" },
        { label: "Verified", value: num(ins.kpis.verified), hint: `${ins.kpis.verifiedPct}% of live listings`, icon: IC.badge, color: BLUE },
        { label: "Average rating", value: ins.kpis.rated ? ins.kpis.avgRating.toFixed(1) + " ★" : "–", hint: `${num(ins.kpis.featured)} featured · ${num(ins.kpis.noPhotos)} without photos`, icon: IC.star, color: PURPLE },
        { label: "New this month", value: num(ins.kpis.newThisMonth), hint: "vs last month", icon: IC.trend, color: TEAL, trend: trendFrom(ins.kpis.changePct), series: spark },
      ] : []} />

      <PillTabs value={filters.status || "all"} onChange={(k) => changeFilter("status", k === "all" ? "" : k)} items={[
        { key: "all", label: "All", count: ins?.kpis.total },
        { key: "approved", label: "Approved", count: ins?.kpis.approved },
        { key: "pending", label: "Pending", count: ins?.kpis.pending },
        { key: "rejected", label: "Rejected", count: ins?.kpis.rejected },
        { key: "suspended", label: "Suspended", count: ins?.kpis.suspended },
      ]} />

      <div className="um-filters">
        <input
          type="search"
          placeholder="Search name, phone or email"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          aria-label="Search businesses"
        />
        <select value={filters.category} onChange={(e) => changeFilter("category", e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {options.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={filters.area} onChange={(e) => changeFilter("area", e.target.value)} aria-label="Filter by area">
          <option value="">All areas</option>
          {options.areas.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      {error && <div className="um-error">{error} <button onClick={load}>Try again</button></div>}

      <div className="um-tablewrap">
        <table className="um-table">
          <thead>
            <tr><th>Business</th><th>Category</th><th>Owner</th><th>Rating</th><th>Added</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="7" className="um-empty">Loading businesses…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan="7" className="um-empty">No businesses match these filters.</td></tr>
            ) : (
              items.map((b) => (
                <tr key={b._id}>
                  <td data-label="Business">
                    <Who name={b.name} sub={[b.area, b.phone].filter(Boolean).join(" · ")}
                      extra={<>{b.isVerified && <span className="pk-ver" title="Verified">✓</span>}{b.isFeatured && <span className="bm-star" title="Featured"> ★</span>}</>} />
                  </td>
                  <td data-label="Category">{b.category || "—"}</td>
                  <td data-label="Owner">
                    {b.owner ? <>{b.owner.name}<br /><span className="um-muted">{b.owner.email}</span></> : <span className="um-muted">Not linked</span>}
                  </td>
                  <td data-label="Rating">{b.reviewCount ? <Rating value={b.averageRating} count={b.reviewCount} /> : <span className="um-muted">No reviews</span>}</td>
                  <td data-label="Added">{date(b.createdAt)}</td>
                  <td data-label="Status"><span className={`bm-status st-${b.status}`}>{cap(b.status)}</span></td>
                  <td data-label="Actions" className="um-actions">
                    <button onClick={() => openEdit(b)}>View / Edit</button>
                    <button className="danger" onClick={() => remove(b)}>Delete</button>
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

      {editing && (
        <div className="um-overlay" onClick={() => setEditing(null)}>
          <form className="um-modal bm-modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2>Edit business</h2>
            <p className="um-muted">
              Added {date(editing.createdAt)} · Status: {cap(editing.status)} (change it from Listing Approval)
            </p>

            <label>Business name
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <div className="bm-row">
              <label>Category
                <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </label>
              <label>Area
                <input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
              </label>
            </div>
            <label>Address
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </label>
            <div className="bm-row">
              <label>Phone
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </label>
              <label>Email
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </label>
            </div>
            <label>Description
              <textarea rows="4" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <label className="bm-check">
              <input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} />
              Show as featured business
            </label>

            {modalError && <p className="um-modal-error">{modalError}</p>}

            <div className="um-modal-actions">
              <button type="button" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
            </div>
          </form>
        </div>
      )}

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
