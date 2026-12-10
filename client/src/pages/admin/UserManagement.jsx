import { useEffect, useState, useCallback } from "react";
import { fetchUsers, updateUser, setUserBlocked } from "../../services/adminApi";
import "./UserManagement.css";
import { StatStrip, PillTabs, Who, ExportButton, collectAll, useInsights, trendFrom, fmtDate, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const ROLES = ["customer", "business", "staff", "admin"];
const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const errMsg = (e, fallback) => e.response?.data?.message || fallback;

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 1 });
  const [filters, setFilters] = useState({ search: "", role: "", status: "" });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState(null); // user object being viewed/edited
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("users");
  useEffect(() => { reloadIns(); }, [users, reloadIns]);   // keep the summary in step after block / edit
  const spark = (ins?.series || []).map((p) => p.value);

  // debounce the search box
  const [searchInput, setSearchInput] = useState("");
  useEffect(() => {
    const t = setTimeout(() => { setFilters((f) => ({ ...f, search: searchInput })); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchUsers({ ...filters, page, limit: 10 });
      setUsers(data.users);
      setMeta({ total: data.total, page: data.page, pages: data.pages });
    } catch (e) {
      setError(errMsg(e, "Could not load users. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2500); };

  const changeFilter = (key, value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };

  const openEdit = (u) => {
    setEditing(u);
    setForm({ name: u.name || "", email: u.email || "", phone: u.phone || "", role: u.role });
    setModalError("");
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setModalError("");
    try {
      await updateUser(editing._id, form);
      setEditing(null);
      flash("User updated");
      load();
    } catch (err) {
      setModalError(errMsg(err, "Could not update user"));
    } finally {
      setSaving(false);
    }
  };

  const toggleBlock = async (u) => {
    const block = !u.isBlocked;
    let reason = "";
    if (block) {
      reason = window.prompt(`Block ${u.name}? Enter a reason (optional):`);
      if (reason === null) return; // cancelled
    } else if (!window.confirm(`Unblock ${u.name}?`)) return;

    try {
      await setUserBlocked(u._id, block, reason);
      flash(block ? "User blocked" : "User unblocked");
      load();
    } catch (err) {
      flash(errMsg(err, "Action failed"));
    }
  };

  return (
    <div className="um-page">
      <header className="um-head">
        <div>
          <h1>Users</h1>
          <p>Customers, business owners and staff. {num(meta.total)} match the current filters.</p>
        </div>
        <div className="pk-actions">
          <ExportButton filename="nagpurdial-users" onError={flash}
            headers={["Name", "Email", "Phone", "Role", "Status", "Joined"]}
            getRows={async () => (await collectAll(async (p) => { const d = await fetchUsers({ ...filters, page: p, limit: 50 }); return { items: d.users, pages: d.pages }; }))
              .map((u) => [u.name, u.email, u.phone, u.role, u.isBlocked ? "Blocked" : "Active", fmtDate(u.createdAt)])} />
        </div>
      </header>

      <StatStrip loading={insLoading} items={ins ? [
        { label: "Total users", value: num(ins.kpis.total), hint: `${num(ins.kpis.active)} active`, icon: IC.users, color: NAVY, series: spark },
        { label: "Customers", value: num(ins.kpis.customer), hint: "Browse and review", icon: IC.user, color: BLUE },
        { label: "Business owners", value: num(ins.kpis.business), hint: "Manage listings", icon: IC.shop, color: GREEN },
        { label: "Blocked", value: num(ins.kpis.blocked), hint: ins.kpis.blocked ? "Cannot sign in" : "No blocked accounts", icon: IC.ban, color: RED, tone: ins.kpis.blocked ? "hot" : "" },
        { label: "New this month", value: num(ins.kpis.newThisMonth), hint: `${num(ins.kpis.newToday)} joined today`, icon: IC.trend, color: ORANGE, trend: trendFrom(ins.kpis.changePct), series: spark },
      ] : []} />

      <PillTabs value={filters.role || "all"} onChange={(k) => changeFilter("role", k === "all" ? "" : k)} items={[
        { key: "all", label: "All", count: ins?.kpis.total },
        { key: "customer", label: "Customers", count: ins?.kpis.customer },
        { key: "business", label: "Owners", count: ins?.kpis.business },
        { key: "staff", label: "Staff", count: ins?.kpis.staff },
        { key: "admin", label: "Admins", count: ins?.kpis.admin },
      ]} />

      <div className="um-filters">
        <input
          type="search"
          placeholder="Search name, email or phone"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          aria-label="Search users"
        />
        <select value={filters.status} onChange={(e) => changeFilter("status", e.target.value)} aria-label="Filter by status">
          <option value="">All status</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      {error && (
        <div className="um-error">
          {error} <button onClick={load}>Try again</button>
        </div>
      )}

      <div className="um-tablewrap">
        <table className="um-table">
          <thead>
            <tr><th>Name</th><th>Contact</th><th>Role</th><th>Joined</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" className="um-empty">Loading users…</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan="6" className="um-empty">No users match these filters.</td></tr>
            ) : (
              users.map((u) => (
                <tr key={u._id} className={u.isBlocked ? "is-blocked" : ""}>
                  <td data-label="Name"><Who round name={u.name} sub={u.email} /></td>
                  <td data-label="Contact">{u.phone || <span className="um-muted">No phone</span>}</td>
                  <td data-label="Role"><span className={`um-role r-${u.role}`}>{u.role}</span></td>
                  <td data-label="Joined">{date(u.createdAt)}</td>
                  <td data-label="Status">
                    {u.isBlocked
                      ? <span className="um-badge blocked" title={u.blockedReason || ""}>Blocked</span>
                      : <span className="um-badge active">Active</span>}
                  </td>
                  <td data-label="Actions" className="um-actions">
                    <button onClick={() => openEdit(u)}>View / Edit</button>
                    <button className={u.isBlocked ? "ok" : "danger"} onClick={() => toggleBlock(u)}>
                      {u.isBlocked ? "Unblock" : "Block"}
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

      {editing && (
        <div className="um-overlay" onClick={() => setEditing(null)}>
          <form className="um-modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h2>Edit user</h2>
            <p className="um-muted">
              Joined {date(editing.createdAt)}
              {editing.isBlocked && editing.blockedReason ? ` · Blocked: ${editing.blockedReason}` : ""}
            </p>

            <label>Name
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>Email
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label>Phone
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            <label>Role
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {ROLES.map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</option>)}
              </select>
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
