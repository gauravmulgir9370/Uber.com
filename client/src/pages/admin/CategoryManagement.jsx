import { useEffect, useState, useCallback } from "react";
import { fetchCategories, createCategory, updateCategory, deleteCategory } from "../../services/adminApi";
import "./UserManagement.css"; // shared modal / toast / button styles
import "./CategoryManagement.css";
import { StatStrip, PillTabs, Who, Rating, Meter, Wait, ExportButton, collectAll, useInsights, trendFrom, fmtDate, inr, inrShort, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const errMsg = (e, fallback) => e.response?.data?.message || fallback;

export default function CategoryManagement() {
  const [cats, setCats] = useState([]);
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("categories");
  useEffect(() => { reloadIns(); }, [cats, reloadIns]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [open, setOpen] = useState({}); // expanded category ids
  const [modal, setModal] = useState(null); // { mode: "create"|"edit", parent, item }
  const [form, setForm] = useState({ name: "", description: "", isActive: true });
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchCategories();
      setCats(data.categories);
    } catch (e) {
      setError(errMsg(e, "Could not load categories. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2800); };

  const openCreate = (parent = null) => {
    setModal({ mode: "create", parent, item: null });
    setForm({ name: "", description: "", isActive: true });
    setModalError("");
  };

  const openEdit = (item, parent = null) => {
    setModal({ mode: "edit", parent, item });
    setForm({ name: item.name, description: item.description || "", isActive: item.isActive });
    setModalError("");
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setModalError("");
    try {
      if (modal.mode === "create") {
        await createCategory({ ...form, parent: modal.parent?._id });
        if (modal.parent) setOpen((o) => ({ ...o, [modal.parent._id]: true }));
        flash(modal.parent ? "Subcategory added" : "Category added");
      } else {
        await updateCategory(modal.item._id, form);
        flash("Changes saved");
      }
      setModal(null);
      load();
    } catch (err) {
      setModalError(errMsg(err, "Could not save"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    try {
      await deleteCategory(item._id);
      flash("Deleted");
      load();
    } catch (err) {
      flash(errMsg(err, "Could not delete")); // e.g. "3 businesses are using this category..."
    }
  };

  const toggleActive = async (item) => {
    try {
      await updateCategory(item._id, { isActive: !item.isActive });
      flash(item.isActive ? "Deactivated" : "Activated");
      load();
    } catch (err) {
      flash(errMsg(err, "Could not update"));
    }
  };

  const Row = ({ item, parent }) => (
    <div className={`cm-row ${parent ? "is-sub" : ""} ${item.isActive ? "" : "is-off"}`}>
      <div className="cm-name">
        {!parent && (
          <button
            className="cm-expand"
            onClick={() => setOpen((o) => ({ ...o, [item._id]: !o[item._id] }))}
            aria-expanded={!!open[item._id]}
            aria-label={`${open[item._id] ? "Collapse" : "Expand"} ${item.name}`}
          >
            {open[item._id] ? "▾" : "▸"}
          </button>
        )}
        <div>
          <strong>{item.name}</strong>
          {item.description && <span className="um-muted"> {item.description}</span>}
        </div>
      </div>
      <span className="cm-count">{item.businessCount} {item.businessCount === 1 ? "business" : "businesses"}</span>
      <button className={`cm-toggle ${item.isActive ? "on" : ""}`} onClick={() => toggleActive(item)}>
        {item.isActive ? "Active" : "Inactive"}
      </button>
      <div className="um-actions">
        {!parent && <button onClick={() => openCreate(item)}>Add subcategory</button>}
        <button onClick={() => openEdit(item, parent)}>Edit</button>
        <button className="danger" onClick={() => remove(item)}>Delete</button>
      </div>
    </div>
  );

  return (
    <div className="um-page">
      <header className="um-head cm-head">
        <div>
          <h1>Categories</h1>
          <p>Organise the directory so customers can find businesses quickly.</p>
        </div>
        <div className="pk-actions">
          <ExportButton filename="nagpurdial-categories" onError={flash}
            headers={["Category", "Parent", "Active", "Businesses"]}
            getRows={async () => cats.flatMap((c) => [[c.name, "", c.isActive ? "Yes" : "No", c.businessCount], ...c.children.map((s) => [s.name, c.name, s.isActive ? "Yes" : "No", s.businessCount])])} />
          <button className="cm-add" onClick={() => openCreate(null)}>Add category</button>
        </div>
      </header>

      <StatStrip loading={insLoading} items={ins ? [
        { label: "Categories", value: num(ins.kpis.parents), hint: `${num(ins.kpis.subs)} subcategories`, icon: IC.layers, color: NAVY },
        { label: "Active", value: num(ins.kpis.active), hint: ins.kpis.inactive ? `${ins.kpis.inactive} hidden from visitors` : "All visible", icon: IC.check, color: GREEN },
        { label: "In use", value: num(ins.kpis.usedCategories), hint: "Have at least one live business", icon: IC.shop, color: BLUE },
        { label: "Empty categories", value: num(ins.kpis.emptyCategories), hint: ins.kpis.emptyCategories ? "No businesses yet" : "Every category has businesses", icon: IC.flag, color: ORANGE, tone: ins.kpis.emptyCategories ? "hot" : "" },
        { label: "Most popular", value: ins.kpis.topName, hint: `${num(ins.kpis.topCount)} live businesses`, icon: IC.trend, color: PURPLE },
      ] : []} />

      {ins && ins.top.length > 0 && (
        <section className="pk-panel">
          <h2>Top categories by businesses</h2>
          <p>Where most live listings are</p>
          <ul className="pk-bars">
            {ins.top.map((c, i) => (
              <li key={c.name}><span>{c.name}</span><Meter pct={(c.count / ins.top[0].count) * 100} color={[NAVY, BLUE, GREEN, ORANGE, PURPLE, TEAL][i % 6]} /><em>{num(c.count)}</em></li>
            ))}
          </ul>
        </section>
      )}

      {error && <div className="um-error">{error} <button onClick={load}>Try again</button></div>}

      <div className="cm-list">
        {loading ? (
          <p className="um-empty">Loading categories…</p>
        ) : cats.length === 0 ? (
          <p className="um-empty">No categories yet. Add your first one, for example Restaurants or Doctors.</p>
        ) : (
          cats.map((c) => (
            <div key={c._id} className="cm-group">
              <Row item={c} />
              {open[c._id] && (
                c.children.length === 0
                  ? <p className="cm-none">No subcategories yet.</p>
                  : c.children.map((s) => <Row key={s._id} item={s} parent={c} />)
              )}
            </div>
          ))
        )}
      </div>

      {modal && (
        <div className="um-overlay" onClick={() => setModal(null)}>
          <form className="um-modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2>
              {modal.mode === "create"
                ? modal.parent ? `New subcategory in ${modal.parent.name}` : "New category"
                : `Edit ${modal.item.name}`}
            </h2>

            <label>Name
              <input required maxLength={60} autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>Description (optional)
              <textarea rows="3" maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <label className="cm-check">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Active (visible on the website)
            </label>

            {modal.mode === "edit" && (
              <p className="um-muted">Renaming also updates the businesses listed under it.</p>
            )}
            {modalError && <p className="um-modal-error">{modalError}</p>}

            <div className="um-modal-actions">
              <button type="button" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
            </div>
          </form>
        </div>
      )}

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
