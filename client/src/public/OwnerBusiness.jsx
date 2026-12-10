import { useEffect, useState } from "react";
import { Link, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { owner, errText } from "./api";
import { useTitle, useToast, DAYS } from "./components";

const OK_DOC = ["application/pdf", "image/jpeg", "image/png", "image/webp"], OK_IMG = ["image/jpeg", "image/png", "image/webp"];

function Profile({ b, reload, flash }) {
  const { areas, cats } = useOutletContext();
  const [f, setF] = useState({ name: b.name, category: b.category, subcategory: b.subcategory || "", area: b.area, address: b.address, phone: b.phone, whatsapp: b.whatsapp || "", email: b.email || "", website: b.website || "", description: b.description, tags: (b.tags || []).join(", ") });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === "category" ? { subcategory: "" } : {}) });
  const subs = cats.find((c) => c.name === f.category)?.children || [];
  const save = async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { await owner.update(b._id, f); flash("Saved"); reload(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } };
  return (
    <form className="pb-form pb-bigform" onSubmit={save}>
      <label>Business name<input required value={f.name} onChange={set("name")} /></label>
      <div className="pb-two"><label>Category<select value={f.category} onChange={set("category")}>{cats.map((c) => <option key={c.slug}>{c.name}</option>)}</select></label>
        <label>Subcategory<select value={f.subcategory} onChange={set("subcategory")}><option value="">None</option>{subs.map((s) => <option key={s.slug}>{s.name}</option>)}</select></label></div>
      <label>Description<textarea required rows={4} minLength={20} value={f.description} onChange={set("description")} /></label>
      <label>Search keywords (comma separated)<input value={f.tags} onChange={set("tags")} /></label>
      <div className="pb-two"><label>Area<select value={f.area} onChange={set("area")}>{areas.map((a) => <option key={a}>{a}</option>)}</select></label><label>Address<input required value={f.address} onChange={set("address")} /></label>
        <label>Phone<input required value={f.phone} onChange={set("phone")} /></label><label>WhatsApp<input value={f.whatsapp} onChange={set("whatsapp")} /></label>
        <label>Email<input type="email" value={f.email} onChange={set("email")} /></label><label>Website<input type="url" value={f.website} onChange={set("website")} /></label></div>
      {err && <p className="pb-err" role="alert">{err}</p>}<button className="pb-btn" disabled={busy}>Save changes</button>
    </form>
  );
}

function Hours({ b, reload, flash }) {
  const base = Array.from({ length: 7 }, (_, day) => b.hours?.find((h) => h.day === day) || { day, closed: day === 0, open: "09:00", close: "21:00" });
  const [h, setH] = useState(base), [hol, setHol] = useState(b.holidays || []), [newHol, setNewHol] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const upd = (i, k, v) => setH(h.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => { setBusy(true); setErr(""); try { await owner.setHours(b._id, { hours: h, holidays: hol }); flash("Hours saved"); reload(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } };
  return (
    <div className="pb-form pb-narrow">
      <table className="pb-hours-edit"><tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => { const i = d; const x = h[i]; return (
        <tr key={d}><th scope="row">{DAYS[d]}</th><td><label className="pb-check"><input type="checkbox" checked={x.closed} onChange={(e) => upd(i, "closed", e.target.checked)} /> Closed</label></td>
          <td><input type="time" aria-label={`${DAYS[d]} opens`} disabled={x.closed} value={x.open} onChange={(e) => upd(i, "open", e.target.value)} /> to <input type="time" aria-label={`${DAYS[d]} closes`} disabled={x.closed} value={x.close} onChange={(e) => upd(i, "close", e.target.value)} /></td></tr>); })}</tbody></table>
      <h3>Holidays</h3>
      <p>{hol.length === 0 && <span className="pb-muted">No holidays added.</span>}{hol.map((d) => <span key={d} className="pb-tag">{d} <button onClick={() => setHol(hol.filter((x) => x !== d))} aria-label={`Remove ${d}`}>×</button></span>)}</p>
      <div className="pb-inline"><input type="date" aria-label="Holiday date" value={newHol} onChange={(e) => setNewHol(e.target.value)} /><button className="pb-btn ghost" type="button" disabled={!newHol} onClick={() => { if (!hol.includes(newHol)) setHol([...hol, newHol].sort()); setNewHol(""); }}>Add holiday</button></div>
      {err && <p className="pb-err" role="alert">{err}</p>}<button className="pb-btn" onClick={save} disabled={busy}>Save hours</button>
    </div>
  );
}

function Services({ b, reload, flash }) {
  const [list, setList] = useState(b.services?.length ? b.services.map((s) => ({ ...s, price: s.price ?? "" })) : []), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const upd = (i, k, v) => setList(list.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => { setBusy(true); setErr(""); try { await owner.setServices(b._id, list.map((s) => ({ name: s.name, price: s.price === "" ? null : s.price, description: s.description }))); flash("Saved"); reload(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); } };
  return (
    <div className="pb-form pb-narrow">
      {list.length === 0 && <p className="pb-muted">Add the products or services you offer, with prices if you like.</p>}
      {list.map((s, i) => (
        <div key={i} className="pb-svc"><input aria-label="Name" placeholder="Name" value={s.name} onChange={(e) => upd(i, "name", e.target.value)} /><input aria-label="Price in rupees" placeholder="Price (₹)" inputMode="decimal" value={s.price} onChange={(e) => upd(i, "price", e.target.value)} />
          <input aria-label="Short note" placeholder="Short note (optional)" value={s.description || ""} onChange={(e) => upd(i, "description", e.target.value)} /><button type="button" className="pb-x" onClick={() => setList(list.filter((_, j) => j !== i))} aria-label="Remove item">×</button></div>
      ))}
      <p><button type="button" className="pb-btn ghost" onClick={() => setList([...list, { name: "", price: "", description: "" }])} disabled={list.length >= 30}>+ Add item</button></p>
      {err && <p className="pb-err" role="alert">{err}</p>}<button className="pb-btn" onClick={save} disabled={busy}>Save</button>
    </div>
  );
}

function Photos({ b, reload, flash }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const upload = async (e, kind) => {
    const list = [...e.target.files]; e.target.value = ""; if (!list.length) return;
    const bad = list.find((x) => !OK_IMG.includes(x.type) || x.size > 2 * 1024 * 1024);
    if (bad) return setErr(`“${bad.name}” is not allowed. Use JPG, PNG or WebP up to 2 MB.`);
    setBusy(true); setErr("");
    const fd = new FormData(); list.forEach((x) => fd.append(kind, x));
    try { await (kind === "photos" ? owner.addPhotos(b._id, fd) : owner.setLogo(b._id, fd)); flash("Uploaded"); reload(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  const remove = async (url) => { try { await owner.removePhoto(b._id, url); flash("Photo removed"); reload(); } catch (x) { setErr(errText(x)); } };
  return (
    <div>
      <h3>Photos ({b.photos.length}/8)</h3>
      <div className="pb-photo-grid">{b.photos.map((p) => <figure key={p}><img src={p} alt="" /><button onClick={() => remove(p)} className="pb-btn ghost">Remove</button></figure>)}</div>
      <label className="pb-form">Add photos (JPG, PNG, WebP, up to 2 MB each)<input type="file" multiple accept=".jpg,.jpeg,.png,.webp" disabled={busy || b.photos.length >= 8} onChange={(e) => upload(e, "photos")} /></label>
      <h3>Logo</h3>{b.logo && <img className="pb-logo-prev" src={b.logo} alt="Current logo" />}
      <label className="pb-form">Upload logo<input type="file" accept=".jpg,.jpeg,.png,.webp" disabled={busy} onChange={(e) => upload(e, "logo")} /></label>
      {err && <p className="pb-err" role="alert">{err}</p>}
    </div>
  );
}

function Status({ b, reload, flash }) {
  const [err, setErr] = useState("");
  const send = async (e) => {
    const list = [...e.target.files]; e.target.value = ""; if (!list.length) return;
    const bad = list.find((x) => !OK_DOC.includes(x.type) || x.size > 3 * 1024 * 1024);
    if (bad) return setErr(`“${bad.name}” is not allowed. Use PDF, JPG, PNG or WebP up to 3 MB.`);
    const fd = new FormData(); list.forEach((x) => fd.append("documents", x));
    try { await owner.resubmit(b._id, fd); flash("Documents sent"); setErr(""); reload(); } catch (x) { setErr(errText(x)); }
  };
  return (
    <div>
      <p><span className={`pb-status ${b.status}`}>{{ pending: "Waiting for approval", approved: "Live on NagpurDial", rejected: "Needs changes", suspended: "Suspended" }[b.status]}</span></p>
      {b.statusReason && b.status !== "approved" && <p className="pb-warn">Reason from our team: {b.statusReason}</p>}
      {b.status === "approved" && <p>Your business is live. <Link to={`/b/${b.slug}`}>View public page</Link></p>}
      <h3>Documents sent ({b.documents.length})</h3>
      <ul className="pb-files">{b.documents.map((d, i) => <li key={i}>{d.name}</li>)}</ul>
      {(b.status === "rejected" || b.status === "pending") && <label className="pb-form">Send more documents{b.status === "rejected" && " (this puts your listing back in the queue)"}<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={send} /></label>}
      {err && <p className="pb-err" role="alert">{err}</p>}
    </div>
  );
}

export default function OwnerBusiness() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "profile";
  const [b, setB] = useState(null), [err, setErr] = useState(""), [toast, flash] = useToast();
  useTitle(b ? `Manage ${b.name}` : "Manage business");
  const reload = () => owner.get(id).then(setB).catch((e) => setErr(e.response?.status === 404 ? "Business not found" : errText(e)));
  useEffect(() => { reload(); /* eslint-disable-next-line */ }, [id]);
  if (err) return <div className="pb-wrap pb-error">{err}</div>;
  if (!b) return <div className="pb-wrap pb-muted pb-pad">Loading…</div>;
  const tabs = [["profile", "Details"], ["hours", "Opening hours"], ["services", "Products & services"], ["photos", "Photos & logo"], ["status", "Verification"]];
  const C = { profile: Profile, hours: Hours, services: Services, photos: Photos, status: Status }[tab] || Profile;
  return (
    <div className="pb-wrap pb-pad">
      <p className="pb-crumbs"><Link to="/owner">Business dashboard</Link> › {b.name}</p>
      <h1>{b.name}</h1>
      <div className="pb-tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setParams({ tab: k })}>{l}</button>)}</div>
      <C key={tab + (b.updatedAt || "")} b={b} reload={reload} flash={flash} />{toast}
    </div>
  );
}
