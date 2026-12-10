import { useEffect, useState, useCallback } from "react";
import { fetchAds, createAd, updateAd, setAdActive, deleteAd, assetUrl } from "../../services/adminApi";
import "./UserManagement.css";   // shared table / modal / pager styles
import "./ListingApproval.css";  // tabs
import "./AdvertisementManagement.css";
import { StatStrip, PillTabs, Who, Rating, Meter, Wait, ExportButton, collectAll, useInsights, trendFrom, fmtDate, inr, inrShort, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const PLACEMENTS = [
  { key: "home_banner",    label: "Home page banner",  size: "1200 × 400 px" },
  { key: "category_page",  label: "Category page top", size: "970 × 250 px" },
  { key: "search_results", label: "Search results",    size: "728 × 90 px" },
  { key: "sidebar",        label: "Sidebar",           size: "300 × 250 px" },
];
const TABS = [
  { key: "", label: "All", count: "all" },
  { key: "live", label: "Live", count: "live" },
  { key: "scheduled", label: "Scheduled", count: "scheduled" },
  { key: "paused", label: "Paused", count: "paused" },
  { key: "expired", label: "Expired", count: "expired" },
];
const MAX_MB = 2;

const placementLabel = (k) => PLACEMENTS.find((p) => p.key === k)?.label || k;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const istDay = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const errMsg = (e, fallback) => e.response?.data?.message || fallback;
const ctr = (a) => (a.impressions > 0 ? ((a.clicks / a.impressions) * 100).toFixed(1) + "%" : "—");

const emptyForm = () => {
  const start = new Date();
  const end = new Date(); end.setDate(end.getDate() + 30);
  return { title: "", placement: "home_banner", linkUrl: "", advertiser: "", startDate: ymd(start), endDate: ymd(end), priority: 0, isActive: true };
};

export default function AdvertisementManagement() {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ all: 0, live: 0, scheduled: 0, paused: 0, expired: 0 });
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("ads");
  useEffect(() => { reloadIns(); }, [counts, reloadIns]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [tab, setTab] = useState("");
  const [placement, setPlacement] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const [modal, setModal] = useState(null); // { mode: "create"|"edit", ad }
  const [form, setForm] = useState(emptyForm());
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  // local preview of the chosen image (freed when it changes)
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchAds({ state: tab, placement, search, page, limit: 10 });
      setItems(data.ads);
      setCounts(data.counts);
      setMeta({ page: data.page, pages: data.pages, total: data.total });
    } catch (e) {
      setError(errMsg(e, "Could not load advertisements. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, [tab, placement, search, page]);

  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2800); };

  const openCreate = () => { setModal({ mode: "create" }); setForm(emptyForm()); setFile(null); setModalError(""); };
  const openEdit = (ad) => {
    setModal({ mode: "edit", ad });
    setForm({
      title: ad.title, placement: ad.placement, linkUrl: ad.linkUrl || "", advertiser: ad.advertiser || "",
      startDate: istDay(ad.startDate), endDate: istDay(ad.endDate),
      priority: ad.priority, isActive: ad.isActive,
    });
    setFile(null);
    setModalError("");
  };
  const closeModal = () => { setModal(null); setFile(null); };

  const onFile = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) { setModalError("Only JPG, PNG or WebP images are allowed."); e.target.value = ""; return; }
    if (f.size > MAX_MB * 1024 * 1024) { setModalError(`Image is too large. Maximum size is ${MAX_MB} MB.`); e.target.value = ""; return; }
    setModalError("");
    setFile(f);
  };

  const save = async (e) => {
    e.preventDefault();
    if (modal.mode === "create" && !file) { setModalError("Please upload a banner image."); return; }
    if (form.endDate < form.startDate) { setModalError("End date cannot be before the start date."); return; }

    const body = new FormData();
    Object.entries(form).forEach(([k, v]) => body.append(k, v));
    if (file) body.append("image", file);

    setSaving(true);
    setModalError("");
    try {
      if (modal.mode === "create") await createAd(body);
      else await updateAd(modal.ad._id, body);
      flash(modal.mode === "create" ? "Advertisement created" : "Changes saved");
      closeModal();
      load();
    } catch (err) {
      setModalError(errMsg(err, "Could not save advertisement"));
    } finally {
      setSaving(false);
    }
  };

  const togglePause = async (ad) => {
    try {
      await setAdActive(ad._id, !ad.isActive);
      flash(ad.isActive ? "Ad paused" : "Ad resumed");
      load();
    } catch (err) {
      flash(errMsg(err, "Could not update ad"));
    }
  };

  const remove = async (ad) => {
    if (!window.confirm(`Delete "${ad.title}" permanently? Its banner image will also be removed.`)) return;
    try {
      await deleteAd(ad._id);
      flash("Advertisement deleted");
      if (items.length === 1 && page > 1) setPage((p) => p - 1);
      else load();
    } catch (err) {
      flash(errMsg(err, "Could not delete ad"));
    }
  };

  const hint = PLACEMENTS.find((p) => p.key === form.placement);
  const shownImage = preview || (modal?.ad ? assetUrl(modal.ad.image) : "");

  return (
    <div className="um-page">
      <header className="um-head ads-head">
        <div>
          <h1>Advertisements</h1>
          <p>Banners and ads shown on the public website.</p>
        </div>
        <div className="pk-actions">
          <ExportButton filename="nagpurdial-ads" onError={flash}
            headers={["Title", "Placement", "Advertiser", "Start", "End", "Status", "Impressions", "Clicks", "CTR %"]}
            getRows={async () => (await collectAll(async (p) => { const d = await fetchAds({ state: tab, placement, search, page: p, limit: 50 }); return { items: d.ads, pages: d.pages }; }))
              .map((a) => [a.title, a.placement, a.advertiser, fmtDate(a.startDate), fmtDate(a.endDate), a.state, a.impressions, a.clicks, a.impressions ? ((a.clicks / a.impressions) * 100).toFixed(2) : 0])} />
          <button className="ads-new" onClick={openCreate}>New advertisement</button>
        </div>
      </header>

      <StatStrip loading={insLoading} items={ins ? [
        { label: "Live now", value: num(ins.kpis.live), hint: ins.kpis.endingSoon ? `${ins.kpis.endingSoon} ending within 7 days` : `${num(ins.kpis.scheduled)} scheduled · ${num(ins.kpis.paused)} paused`, icon: IC.mega, color: GREEN, tone: ins.kpis.endingSoon ? "hot" : "" },
        { label: "Impressions", value: num(ins.kpis.impressions), hint: "Times banners were shown", icon: IC.eye, color: NAVY },
        { label: "Clicks", value: num(ins.kpis.clicks), hint: "Visitors who tapped", icon: IC.click, color: BLUE },
        { label: "Click-through rate", value: `${ins.kpis.ctr}%`, hint: ins.kpis.bestTitle !== "—" ? `Best: ${ins.kpis.bestTitle} (${ins.kpis.bestCtr}%)` : "Needs more impressions", icon: IC.percent, color: ORANGE },
        { label: "Expired", value: num(ins.kpis.expired), hint: `${num(ins.kpis.total)} ads in total`, icon: IC.clock, color: "#98a2b3" },
      ] : []} />

      <div className="la-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.label} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "active" : ""}
            onClick={() => { setTab(t.key); setPage(1); }}>
            {t.label} <span className="la-count">{counts[t.count]}</span>
          </button>
        ))}
      </div>

      <div className="um-filters">
        <input type="search" placeholder="Search title or advertiser" value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)} aria-label="Search advertisements" />
        <select value={placement} onChange={(e) => { setPlacement(e.target.value); setPage(1); }} aria-label="Filter by placement">
          <option value="">All placements</option>
          {PLACEMENTS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      </div>

      {error && <div className="um-error">{error} <button onClick={load}>Try again</button></div>}

      <div className="um-tablewrap">
        <table className="um-table">
          <thead>
            <tr><th>Banner</th><th>Details</th><th>Schedule</th><th>Performance</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" className="um-empty">Loading advertisements…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan="6" className="um-empty">
                {counts.all === 0 ? "No advertisements yet. Click “New advertisement” to add your first banner." : "No advertisements match these filters."}
              </td></tr>
            ) : (
              items.map((a) => (
                <tr key={a._id}>
                  <td data-label="Banner">
                    <img className="ads-thumb" src={assetUrl(a.image)} alt={`Banner for ${a.title}`} loading="lazy" />
                  </td>
                  <td data-label="Details">
                    <strong>{a.title}</strong><br />
                    <span className="um-muted">{placementLabel(a.placement)}{a.advertiser ? ` · ${a.advertiser}` : ""}</span>
                  </td>
                  <td data-label="Schedule">{date(a.startDate)}<br /><span className="um-muted">to {date(a.endDate)}</span></td>
                  <td data-label="Performance">
                    {a.impressions.toLocaleString("en-IN")} views · {a.clicks.toLocaleString("en-IN")} clicks
                    <Meter pct={a.impressions ? Math.min(100, (a.clicks / a.impressions) * 100 * 12) : 0} color={ORANGE} />
                    <span className="um-muted">CTR {ctr(a)}</span>
                  </td>
                  <td data-label="Status"><span className={`ads-state st-${a.state}`}>{cap(a.state)}</span></td>
                  <td data-label="Actions" className="um-actions">
                    <button onClick={() => openEdit(a)}>Edit</button>
                    {a.state !== "expired" && <button onClick={() => togglePause(a)}>{a.isActive ? "Pause" : "Resume"}</button>}
                    <button className="danger" onClick={() => remove(a)}>Delete</button>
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

      {modal && (
        <div className="um-overlay" onClick={closeModal}>
          <form className="um-modal ads-modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2>{modal.mode === "create" ? "New advertisement" : "Edit advertisement"}</h2>

            <label>Title
              <input required maxLength={80} autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>

            <label>Where should it appear?
              <select value={form.placement} onChange={(e) => setForm({ ...form, placement: e.target.value })}>
                {PLACEMENTS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <span className="um-muted ads-hint">Best size for this spot: {hint?.size}</span>
            </label>

            <div className="ads-file">
              <span className="ads-file-label">Banner image (JPG, PNG or WebP, max {MAX_MB} MB)</span>
              {shownImage && <img className="ads-preview" src={shownImage} alt="Banner preview" />}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} aria-label="Banner image" />
              {modal.mode === "edit" && <span className="um-muted ads-hint">Leave empty to keep the current image.</span>}
            </div>

            <label>Link when clicked (optional)
              <input type="url" placeholder="https://example.com/offer" value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} />
            </label>

            <label>Advertiser (optional)
              <input maxLength={80} placeholder="Business or company name" value={form.advertiser} onChange={(e) => setForm({ ...form, advertiser: e.target.value })} />
            </label>

            <div className="ads-row">
              <label>Start date
                <input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              </label>
              <label>End date
                <input type="date" required min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              </label>
            </div>

            <div className="ads-row">
              <label>Priority (0 to 100)
                <input type="number" min="0" max="100" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
                <span className="um-muted ads-hint">Higher shows first when several ads share a spot.</span>
              </label>
              <label className="ads-check">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                Active (uncheck to keep it paused)
              </label>
            </div>

            {modalError && <p className="um-modal-error">{modalError}</p>}

            <div className="um-modal-actions">
              <button type="button" onClick={closeModal}>Cancel</button>
              <button type="submit" className="primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
            </div>
          </form>
        </div>
      )}

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
