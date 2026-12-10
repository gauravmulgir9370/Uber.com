import { useState } from "react";
import { Link, useOutletContext, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { owner, errText } from "./api";
import { useTitle } from "./components";

const OK_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const empty = { name: "", category: "", subcategory: "", area: "", address: "", phone: "", whatsapp: "", email: "", website: "", description: "", tags: "" };

export default function ListBusiness() {
  const { user } = useAuth();
  const { areas, cats } = useOutletContext();
  const nav = useNavigate();
  const [f, setF] = useState(empty), [files, setFiles] = useState([]), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState(null);
  useTitle("List your business free");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === "category" ? { subcategory: "" } : {}) });
  const subs = cats.find((c) => c.name === f.category)?.children || [];

  const pickFiles = (e) => {
    const list = [...e.target.files];
    if (list.length > 3) { setErr("Please choose at most 3 documents."); e.target.value = ""; return; }
    const bad = list.find((x) => !OK_TYPES.includes(x.type) || x.size > 3 * 1024 * 1024);
    if (bad) { setErr(`“${bad.name}” is not allowed. Use PDF, JPG, PNG or WebP files up to 3 MB.`); e.target.value = ""; return; }
    setErr(""); setFiles(list);
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!files.length) return setErr("Please add at least one document so we can verify your business.");
    setBusy(true); setErr("");
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => fd.append(k, v));
    files.forEach((x) => fd.append("documents", x));
    try { setDone(await owner.create(fd)); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };

  if (!user) return (
    <div className="pb-wrap pb-pad pb-landing">
      <h1>List your business on NagpurDial, free</h1>
      <p className="pb-lead">Reach customers in Nagpur who are searching for what you sell, right now.</p>
      <ul className="pb-benefits"><li>📞 Get calls, WhatsApp messages and enquiries</li><li>⭐ Collect reviews and build trust</li><li>📈 See how many people viewed your business</li><li>🆓 Free listing, no hidden charges</li></ul>
      <p><Link className="pb-btn" to="/register?as=business" state={{ from: "/list-your-business" }}>Create a business account</Link> <Link className="pb-btn ghost" to="/login" state={{ from: "/list-your-business" }}>I already have an account</Link></p>
    </div>
  );
  if (user.role !== "business") return <div className="pb-wrap pb-empty"><h1>Business account needed</h1><p>You are logged in with a {user.role} account. Please log out and create a “business owner” account to list a business.</p></div>;
  if (done) return (
    <div className="pb-wrap pb-empty"><h1>Your business was submitted ✓</h1><p>We will check your documents. Once it is approved it will appear in search. You can follow the status and add photos, hours and services now.</p>
      <p><Link className="pb-btn" to={`/owner/business/${done.id}`}>Complete your listing</Link> <Link className="pb-btn ghost" to="/owner">Go to dashboard</Link></p></div>
  );

  return (
    <div className="pb-wrap pb-pad">
      <h1>List your business</h1><p className="pb-muted">It takes about 3 minutes. You can add photos, opening hours and services after this.</p>
      <form className="pb-form pb-bigform" onSubmit={submit} noValidate={false}>
        <fieldset><legend>Business details</legend>
          <label>Business name<input required minLength={3} maxLength={120} value={f.name} onChange={set("name")} /></label>
          <div className="pb-two">
            <label>Category<select required value={f.category} onChange={set("category")}><option value="">Choose…</option>{cats.map((c) => <option key={c.slug}>{c.name}</option>)}</select></label>
            <label>Subcategory<select value={f.subcategory} onChange={set("subcategory")} disabled={!subs.length}><option value="">{subs.length ? "Choose…" : "None"}</option>{subs.map((s) => <option key={s.slug}>{s.name}</option>)}</select></label>
          </div>
          <label>Describe your business<textarea required minLength={20} maxLength={2000} rows={4} value={f.description} onChange={set("description")} placeholder="What do you offer? What makes you special?" /></label>
          <label>Search keywords (optional, separate with commas)<input value={f.tags} onChange={set("tags")} placeholder="e.g. root canal, braces, teeth whitening" /></label>
        </fieldset>
        <fieldset><legend>Where are you?</legend>
          <div className="pb-two">
            <label>Area in Nagpur<select required value={f.area} onChange={set("area")}><option value="">Choose…</option>{areas.map((a) => <option key={a}>{a}</option>)}</select></label>
            <label>Full address<input required minLength={8} maxLength={200} value={f.address} onChange={set("address")} placeholder="Shop no., street, landmark" /></label>
          </div>
        </fieldset>
        <fieldset><legend>How should customers reach you?</legend>
          <div className="pb-two">
            <label>Phone number<input required inputMode="tel" value={f.phone} onChange={set("phone")} placeholder="Mobile or 0712… landline" /></label>
            <label>WhatsApp number (optional)<input inputMode="numeric" value={f.whatsapp} onChange={set("whatsapp")} placeholder="10-digit mobile" /></label>
            <label>Email (optional)<input type="email" value={f.email} onChange={set("email")} /></label>
            <label>Website (optional)<input type="url" value={f.website} onChange={set("website")} placeholder="https://" /></label>
          </div>
        </fieldset>
        <fieldset><legend>Verification documents</legend>
          <label>Shop licence, GST certificate, Udyam or similar (1 to 3 files)<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={pickFiles} required /></label>
          <p className="pb-muted">PDF, JPG, PNG or WebP, up to 3 MB each. Documents are private and seen only by our verification team.</p>
          {files.length > 0 && <ul className="pb-files">{files.map((x) => <li key={x.name}>{x.name} <small>({Math.round(x.size / 1024)} KB)</small></li>)}</ul>}
        </fieldset>
        {err && <p className="pb-err" role="alert">{err}</p>}
        <button className="pb-btn big" disabled={busy}>{busy ? "Submitting…" : "Submit for approval"}</button>
      </form>
    </div>
  );
}
