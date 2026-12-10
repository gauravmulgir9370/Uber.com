import { useEffect, useState, useCallback } from "react";
import {
  fetchPlans, createPlan, updatePlan, setPlanActive, deletePlan,
  fetchSubscriptions, searchBusinessesForPlan, createSubscription, cancelSubscription,
} from "../../services/adminApi";
import "./UserManagement.css";   // shared table / modal / pager styles
import "./ListingApproval.css";  // tabs
import "./SubscriptionManagement.css";
import { StatStrip, PillTabs, Who, Rating, Meter, Wait, ExportButton, collectAll, useInsights, trendFrom, fmtDate, inrShort, IC, NAVY, BLUE, GREEN, ORANGE, RED, PURPLE, TEAL, num } from "../../components/PageKit";

const EXPIRING_DAYS = 7; // same number as the backend
const MODES = [
  { key: "cash", label: "Cash" },
  { key: "upi", label: "UPI" },
  { key: "bank_transfer", label: "Bank transfer" },
  { key: "online", label: "Online (gateway)" },
  { key: "free", label: "Free / complimentary" },
];
const STATE_TABS = [
  { key: "", label: "All", count: "all" },
  { key: "active", label: "Active", count: "active" },
  { key: "expiring", label: "Expiring soon", count: "expiring" },
  { key: "expired", label: "Expired", count: "expired" },
  { key: "cancelled", label: "Cancelled", count: "cancelled" },
];

const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const date = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const modeLabel = (k) => MODES.find((m) => m.key === k)?.label || k;
const errMsg = (e, fallback) => e.response?.data?.message || fallback;
const daysLeft = (end) => Math.ceil((new Date(end) - Date.now()) / 86400000);
const emptyPlan = () => ({ name: "", description: "", price: "", durationDays: 365, featuresText: "", featuredListing: false, isActive: true });

export default function SubscriptionManagement() {
  const [view, setView] = useState("subscriptions"); // "subscriptions" | "plans"
  const [toast, setToast] = useState("");
  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 3000); };

  // ---------- plans ----------
  const [plans, setPlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState("");
  const [planModal, setPlanModal] = useState(null); // { mode, plan }
  const [planForm, setPlanForm] = useState(emptyPlan());
  const [planSaving, setPlanSaving] = useState(false);
  const [planModalError, setPlanModalError] = useState("");

  const loadPlans = useCallback(async () => {
    setPlansLoading(true);
    setPlansError("");
    try {
      setPlans((await fetchPlans()).plans);
    } catch (e) {
      setPlansError(errMsg(e, "Could not load plans. Check that the server is running."));
    } finally {
      setPlansLoading(false);
    }
  }, []);
  useEffect(() => { loadPlans(); }, [loadPlans]);

  const openNewPlan = () => { setPlanModal({ mode: "create" }); setPlanForm(emptyPlan()); setPlanModalError(""); };
  const openEditPlan = (p) => {
    setPlanModal({ mode: "edit", plan: p });
    setPlanForm({
      name: p.name, description: p.description || "", price: p.price, durationDays: p.durationDays,
      featuresText: (p.features || []).join("\n"), featuredListing: p.featuredListing, isActive: p.isActive,
    });
    setPlanModalError("");
  };

  const savePlan = async (e) => {
    e.preventDefault();
    const { featuresText, ...rest } = planForm;
    const body = { ...rest, features: featuresText.split("\n").map((s) => s.trim()).filter(Boolean) };
    setPlanSaving(true);
    setPlanModalError("");
    try {
      if (planModal.mode === "create") await createPlan(body);
      else await updatePlan(planModal.plan._id, body);
      flash(planModal.mode === "create" ? "Plan created" : "Plan updated");
      setPlanModal(null);
      loadPlans();
    } catch (err) {
      setPlanModalError(errMsg(err, "Could not save plan"));
    } finally {
      setPlanSaving(false);
    }
  };

  const togglePlan = async (p) => {
    try { await setPlanActive(p._id, !p.isActive); flash(p.isActive ? "Plan deactivated" : "Plan activated"); loadPlans(); }
    catch (err) { flash(errMsg(err, "Could not update plan")); }
  };
  const removePlan = async (p) => {
    if (!window.confirm(`Delete the plan "${p.name}"?`)) return;
    try { await deletePlan(p._id); flash("Plan deleted"); loadPlans(); }
    catch (err) { flash(errMsg(err, "Could not delete plan")); }
  };

  // ---------- subscriptions ----------
  const [subs, setSubs] = useState([]);
  const [counts, setCounts] = useState({ all: 0, active: 0, expiring: 0, expired: 0, cancelled: 0 });
  const [revenue, setRevenue] = useState(0);
  const { data: ins, loading: insLoading, reload: reloadIns } = useInsights("subscriptions");
  const spark = (ins?.series || []).map((p) => p.value);
  useEffect(() => { reloadIns(); }, [counts, revenue, reloadIns]);
  const [meta, setMeta] = useState({ page: 1, pages: 1 });
  const [tab, setTab] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchSubscriptions({ state: tab, search, page, limit: 10 });
      setSubs(data.subscriptions);
      setCounts(data.counts);
      setRevenue(data.revenueThisMonth);
      setMeta({ page: data.page, pages: data.pages });
    } catch (e) {
      setError(errMsg(e, "Could not load subscriptions. Check that the server is running."));
    } finally {
      setLoading(false);
    }
  }, [tab, search, page]);
  useEffect(() => { load(); }, [load]);

  // ---------- add / renew subscription ----------
  const [subModal, setSubModal] = useState(false);
  const [subForm, setSubForm] = useState({ planId: "", amount: "", paymentMode: "cash", paymentRef: "" });
  const [picked, setPicked] = useState(null);     // chosen business { _id, name, area }
  const [bizQuery, setBizQuery] = useState("");
  const [bizResults, setBizResults] = useState([]);
  const [subSaving, setSubSaving] = useState(false);
  const [subError, setSubError] = useState("");

  const activePlans = plans.filter((p) => p.isActive);

  const openAddSub = (preset = {}) => {
    setSubModal(true);
    setPicked(preset.business || null);
    setBizQuery("");
    setBizResults([]);
    const plan = activePlans.find((p) => p._id === preset.planId);
    setSubForm({ planId: plan ? plan._id : "", amount: plan ? plan.price : "", paymentMode: "cash", paymentRef: "" });
    setSubError("");
  };

  // business typeahead (ignores out-of-date responses)
  useEffect(() => {
    if (!subModal || picked || bizQuery.trim().length < 2) { setBizResults([]); return; }
    let stale = false;
    const t = setTimeout(async () => {
      try { const d = await searchBusinessesForPlan(bizQuery.trim()); if (!stale) setBizResults(d.businesses); }
      catch { if (!stale) setBizResults([]); }
    }, 300);
    return () => { stale = true; clearTimeout(t); };
  }, [bizQuery, picked, subModal]);

  const onPlanChange = (planId) => {
    const plan = plans.find((p) => p._id === planId);
    setSubForm((f) => ({ ...f, planId, amount: plan ? plan.price : "" }));
  };

  const saveSub = async (e) => {
    e.preventDefault();
    if (!picked) { setSubError("Please search and choose a business."); return; }
    if (!subForm.planId) { setSubError("Please choose a plan."); return; }
    setSubSaving(true);
    setSubError("");
    try {
      const res = await createSubscription({ businessId: picked._id, ...subForm });
      flash(res.renewed ? "Renewal saved. It starts when the current plan ends." : "Subscription started");
      setSubModal(false);
      load();
    } catch (err) {
      setSubError(errMsg(err, "Could not save subscription"));
    } finally {
      setSubSaving(false);
    }
  };

  // ---------- cancel ----------
  const [cancelFor, setCancelFor] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");

  const doCancel = async () => {
    if (!cancelReason.trim()) { setCancelError("Please write a reason."); return; }
    setCancelBusy(true);
    setCancelError("");
    try {
      await cancelSubscription(cancelFor._id, cancelReason);
      flash("Subscription cancelled");
      setCancelFor(null);
      load();
    } catch (err) {
      setCancelError(errMsg(err, "Could not cancel"));
    } finally {
      setCancelBusy(false);
    }
  };

  const chosenPlan = plans.find((p) => p._id === subForm.planId);

  return (
    <div className="um-page">
      <header className="um-head sub-head">
        <div>
          <h1>Subscriptions</h1>
          <p>Plans, payments and renewals for premium business listings.</p>
        </div>
        <div className="pk-actions">
        {view === "subscriptions" && (
          <ExportButton filename="nagpurdial-subscriptions" onError={flash}
            headers={["Business", "Area", "Plan", "Amount (INR)", "Payment mode", "Reference", "Start", "End", "Status", "Created"]}
            getRows={async () => (await collectAll(async (p) => { const d = await fetchSubscriptions({ state: tab, search, page: p, limit: 50 }); return { items: d.subscriptions, pages: d.pages }; }))
              .map((s) => [s.business?.name, s.business?.area, s.planName, s.amount, s.paymentMode, s.paymentRef, fmtDate(s.startDate), fmtDate(s.endDate), s.state, fmtDate(s.createdAt)])} />
        )}
        <div className="sub-switch" role="tablist">
          <button role="tab" aria-selected={view === "subscriptions"} className={view === "subscriptions" ? "on" : ""} onClick={() => setView("subscriptions")}>Subscriptions</button>
          <button role="tab" aria-selected={view === "plans"} className={view === "plans" ? "on" : ""} onClick={() => setView("plans")}>Plans</button>
        </div>
        </div>
      </header>

      {view === "subscriptions" && (
        <>
          <StatStrip loading={insLoading} items={ins ? [
            { label: "Active plans", value: num(ins.kpis.active), hint: `${num(ins.kpis.paidBusinesses)} paying businesses (${ins.kpis.adoptionPct}%)`, icon: IC.card, color: NAVY },
            { label: "Monthly recurring", value: inrShort(ins.kpis.mrr), hint: `${inrShort(ins.kpis.arr)} a year at this pace`, icon: IC.rupee, color: GREEN, series: spark },
            { label: "Revenue this month", value: inr(ins.kpis.revenueThisMonth), hint: `${num(ins.kpis.salesThisMonth)} plan${ins.kpis.salesThisMonth === 1 ? "" : "s"} sold · last month ${inrShort(ins.kpis.revenueLastMonth)}`, icon: IC.trend, color: ORANGE, trend: trendFrom(ins.kpis.changePct) },
            { label: `Expiring in ${EXPIRING_DAYS} days`, value: num(counts.expiring), hint: `${num(ins.kpis.expiring30)} in the next 30 days`, icon: IC.clock, color: RED, tone: counts.expiring ? "hot" : "" },
            { label: "Recently lapsed", value: num(ins.kpis.lapsed30), hint: ins.kpis.lapsed30 ? "Ended in the last 30 days, follow up" : "No lapses lately", icon: IC.flag, color: PURPLE },
          ] : []} />

          <div className="la-tabs" role="tablist">
            {STATE_TABS.map((t) => (
              <button key={t.label} role="tab" aria-selected={tab === t.key} className={tab === t.key ? "active" : ""}
                onClick={() => { setTab(t.key); setPage(1); }}>
                {t.label} <span className="la-count">{counts[t.count]}</span>
              </button>
            ))}
          </div>

          <div className="um-filters">
            <input type="search" placeholder="Search business, plan or payment reference" value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)} aria-label="Search subscriptions" />
            <button className="sub-add" onClick={() => openAddSub()} disabled={activePlans.length === 0}
              title={activePlans.length === 0 ? "Create an active plan first" : ""}>Add subscription</button>
          </div>

          {error && <div className="um-error">{error} <button onClick={load}>Try again</button></div>}

          <div className="um-tablewrap">
            <table className="um-table">
              <thead>
                <tr><th>Business</th><th>Plan</th><th>Payment</th><th>Period</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="6" className="um-empty">Loading subscriptions…</td></tr>
                ) : subs.length === 0 ? (
                  <tr><td colSpan="6" className="um-empty">
                    {counts.all === 0 ? "No subscriptions yet. Create a plan, then use “Add subscription” when a business pays." : "No subscriptions match these filters."}
                  </td></tr>
                ) : (
                  subs.map((s) => {
                    const left = daysLeft(s.endDate);
                    return (
                      <tr key={s._id}>
                        <td data-label="Business">
                          <Who name={s.business?.name || "Deleted business"} sub={s.business?.area} />
                        </td>
                        <td data-label="Plan">{s.planName}<br /><span className="um-muted">{s.durationDays} days</span></td>
                        <td data-label="Payment">
                          <strong>{inr(s.amount)}</strong><br />
                          <span className="um-muted">{modeLabel(s.paymentMode)}{s.paymentRef ? ` · ${s.paymentRef}` : ""}</span>
                        </td>
                        <td data-label="Period">
                          {date(s.startDate)}<br /><span className="um-muted">to {date(s.endDate)}</span>
                          {(s.state === "active" || s.state === "expiring") && left >= 0 && (
                            <span className={`sub-left ${s.state === "expiring" ? "warn" : ""}`}> {left} day{left === 1 ? "" : "s"} left</span>
                          )}
                        </td>
                        <td data-label="Status">
                          <span className={`sub-state st-${s.state}`}>{s.state === "expiring" ? "Expiring soon" : cap(s.state)}</span>
                          {s.state === "cancelled" && s.cancelReason && <div className="um-muted sub-reason">{s.cancelReason}</div>}
                        </td>
                        <td data-label="Actions" className="um-actions">
                          {s.business && s.state !== "cancelled" && (
                            <button onClick={() => openAddSub({ business: { _id: s.business._id, name: s.business.name, area: s.business.area }, planId: s.plan })}>Renew</button>
                          )}
                          {s.status === "active" && <button className="danger" onClick={() => { setCancelFor(s); setCancelReason(""); setCancelError(""); }}>Cancel</button>}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="um-pager">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <span>Page {meta.page} of {meta.pages}</span>
            <button disabled={page >= meta.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </>
      )}

      {view === "plans" && (
        <>
          <div className="sub-planbar">
            <p className="um-muted">Changing a plan does not affect businesses that already bought it.</p>
            <button className="sub-add" onClick={openNewPlan}>New plan</button>
          </div>

          {plansError && <div className="um-error">{plansError} <button onClick={loadPlans}>Try again</button></div>}

          {plansLoading ? (
            <p className="um-empty">Loading plans…</p>
          ) : plans.length === 0 ? (
            <p className="um-empty">No plans yet. Create your first plan, for example “Premium – 1 year”.</p>
          ) : (
            <div className="sub-plans">
              {plans.map((p) => (
                <article key={p._id} className={`sub-plan ${p.isActive ? "" : "is-off"}`}>
                  <div className="sub-plan-top">
                    <h2>{p.name}</h2>
                    {!p.isActive && <span className="sub-state st-cancelled">Inactive</span>}
                  </div>
                  <p className="sub-price">{p.price === 0 ? "Free" : inr(p.price)} <span>for {p.durationDays} days</span></p>
                  {p.description && <p className="um-muted">{p.description}</p>}
                  <ul className="sub-features">
                    {p.featuredListing && <li className="star">Featured listing</li>}
                    {p.features.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                  <p className="um-muted">{p.activeSubscribers} active subscriber{p.activeSubscribers === 1 ? "" : "s"}</p>
                  <div className="um-actions">
                    <button onClick={() => openEditPlan(p)}>Edit</button>
                    <button onClick={() => togglePlan(p)}>{p.isActive ? "Deactivate" : "Activate"}</button>
                    <button className="danger" onClick={() => removePlan(p)}>Delete</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {planModal && (
        <div className="um-overlay" onClick={() => setPlanModal(null)}>
          <form className="um-modal sub-modal" onClick={(e) => e.stopPropagation()} onSubmit={savePlan}>
            <h2>{planModal.mode === "create" ? "New plan" : `Edit ${planModal.plan.name}`}</h2>
            <label>Plan name
              <input required maxLength={40} autoFocus value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
            </label>
            <div className="sub-row">
              <label>Price (₹)
                <input type="number" required min="0" step="1" value={planForm.price} onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })} />
              </label>
              <label>Duration (days)
                <input type="number" required min="1" max="3650" step="1" value={planForm.durationDays} onChange={(e) => setPlanForm({ ...planForm, durationDays: e.target.value })} />
              </label>
            </div>
            <label>Short description (optional)
              <input maxLength={200} value={planForm.description} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })} />
            </label>
            <label>Features (one per line, max 10)
              <textarea rows="4" value={planForm.featuresText} placeholder={"Top of search results\nUnlimited photos\nPriority support"}
                onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })} />
            </label>
            <label className="sub-check">
              <input type="checkbox" checked={planForm.featuredListing} onChange={(e) => setPlanForm({ ...planForm, featuredListing: e.target.checked })} />
              Includes featured listing
            </label>
            <label className="sub-check">
              <input type="checkbox" checked={planForm.isActive} onChange={(e) => setPlanForm({ ...planForm, isActive: e.target.checked })} />
              Active (can be sold)
            </label>
            {planModalError && <p className="um-modal-error">{planModalError}</p>}
            <div className="um-modal-actions">
              <button type="button" onClick={() => setPlanModal(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={planSaving}>{planSaving ? "Saving…" : "Save plan"}</button>
            </div>
          </form>
        </div>
      )}

      {subModal && (
        <div className="um-overlay" onClick={() => setSubModal(false)}>
          <form className="um-modal sub-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveSub}>
            <h2>Add subscription</h2>
            <p className="um-muted">If the business already has a running plan, this one starts when it ends.</p>

            <div className="sub-biz">
              <span className="sub-label">Business</span>
              {picked ? (
                <div className="sub-chip">
                  <span><strong>{picked.name}</strong>{picked.area ? ` · ${picked.area}` : ""}</span>
                  <button type="button" onClick={() => setPicked(null)}>Change</button>
                </div>
              ) : (
                <>
                  <input autoFocus placeholder="Type at least 2 letters of the business name" value={bizQuery}
                    onChange={(e) => setBizQuery(e.target.value)} aria-label="Search business" />
                  {bizQuery.trim().length >= 2 && (
                    <ul className="sub-results">
                      {bizResults.length === 0 ? (
                        <li className="um-muted">No approved business found.</li>
                      ) : bizResults.map((b) => (
                        <li key={b._id}><button type="button" onClick={() => setPicked(b)}>{b.name}{b.area ? ` · ${b.area}` : ""}</button></li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>

            <label>Plan
              <select required value={subForm.planId} onChange={(e) => onPlanChange(e.target.value)}>
                <option value="">Choose a plan</option>
                {activePlans.map((p) => <option key={p._id} value={p._id}>{p.name} · {inr(p.price)} · {p.durationDays} days</option>)}
              </select>
            </label>

            <div className="sub-row">
              <label>Amount paid (₹)
                <input type="number" min="0" step="1" value={subForm.paymentMode === "free" ? 0 : subForm.amount}
                  disabled={subForm.paymentMode === "free"} onChange={(e) => setSubForm({ ...subForm, amount: e.target.value })} />
                {chosenPlan && subForm.paymentMode !== "free" && <span className="um-muted sub-hint">Plan price {inr(chosenPlan.price)}. Change it for a discount.</span>}
              </label>
              <label>Payment mode
                <select value={subForm.paymentMode} onChange={(e) => setSubForm({ ...subForm, paymentMode: e.target.value })}>
                  {MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </label>
            </div>

            <label>Payment reference (optional)
              <input maxLength={80} placeholder="UPI transaction ID, cheque number…" value={subForm.paymentRef} onChange={(e) => setSubForm({ ...subForm, paymentRef: e.target.value })} />
            </label>

            {subError && <p className="um-modal-error">{subError}</p>}
            <div className="um-modal-actions">
              <button type="button" onClick={() => setSubModal(false)}>Cancel</button>
              <button type="submit" className="primary" disabled={subSaving}>{subSaving ? "Saving…" : "Save subscription"}</button>
            </div>
          </form>
        </div>
      )}

      {cancelFor && (
        <div className="um-overlay" onClick={() => setCancelFor(null)}>
          <div className="um-modal sub-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Cancel subscription</h2>
            <p>{cancelFor.business?.name || "This business"} · {cancelFor.planName} ({inr(cancelFor.amount)})</p>
            <p className="um-muted">This stops the plan right away. Any refund must be handled separately.</p>
            <label className="sub-reasonbox">Reason
              <textarea rows="3" maxLength={300} autoFocus value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Business closed, payment bounced" />
            </label>
            {cancelError && <p className="um-modal-error">{cancelError}</p>}
            <div className="um-modal-actions">
              <button onClick={() => setCancelFor(null)}>Back</button>
              <button className="primary sub-danger" disabled={cancelBusy} onClick={doCancel}>{cancelBusy ? "Cancelling…" : "Cancel subscription"}</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="um-toast" role="status">{toast}</div>}
    </div>
  );
}
