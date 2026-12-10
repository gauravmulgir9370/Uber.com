import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getWishlist, getMyEnquiries, getMyReviews, updateProfile, errText } from "./api";
import { BusinessCard, Stars, useTitle, useToast, fmtDate } from "./components";

const STATUS = { pending: "Waiting for approval", approved: "Published", removed: "Removed" };

export default function Account() {
  const { user, setUser } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "saved";
  const [d, setD] = useState(null), [err, setErr] = useState(""), [toast, flash] = useToast();
  const [prof, setProf] = useState({ name: user.name, phone: user.phone || "" }), [busy, setBusy] = useState(false);
  useTitle("My account");
  useEffect(() => {
    setD(null); setErr("");
    const fn = { saved: getWishlist, enquiries: getMyEnquiries, reviews: getMyReviews }[tab];
    if (fn) fn().then(setD).catch((e) => setErr(errText(e)));
  }, [tab]);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { setUser({ ...user, ...(await updateProfile(prof)) }); flash("Profile saved"); } catch (x) { flash(errText(x)); } finally { setBusy(false); }
  };
  const tabs = [["saved", "Saved businesses"], ["enquiries", "My enquiries"], ["reviews", "My reviews"], ["profile", "Profile"]];
  return (
    <div className="pb-wrap pb-pad">
      <h1>My account</h1>
      <div className="pb-tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setParams({ tab: k })}>{l}</button>)}</div>
      {err && <div className="pb-error">{err}</div>}
      {tab === "saved" && d && (d.results.length ? <div className="pb-list">{d.results.map((b) => <BusinessCard key={b.id} b={b} />)}</div> : <div className="pb-empty"><h2>Nothing saved yet</h2><p>Tap the heart on any business to keep it here.</p><Link className="pb-btn" to="/">Find businesses</Link></div>)}
      {tab === "enquiries" && d && (d.enquiries.length ? <ul className="pb-rows">{d.enquiries.map((e) => <li key={e._id}><div><b>{e.business ? <Link to={`/b/${e.business.slug}`}>{e.business.name}</Link> : "Removed business"}</b><small>{fmtDate(e.createdAt)}</small></div><p>{e.message}</p><span className={`pb-status ${e.status}`}>{e.status === "new" ? "Sent" : e.status === "contacted" ? "Business replied" : "Closed"}</span></li>)}</ul> : <div className="pb-empty"><h2>No enquiries yet</h2></div>)}
      {tab === "reviews" && d && (d.reviews.length ? <ul className="pb-rows">{d.reviews.map((r) => <li key={r._id}><div><b>{r.business ? <Link to={`/b/${r.business.slug}`}>{r.business.name}</Link> : "Removed business"}</b><Stars value={r.rating} /><small>{fmtDate(r.createdAt)}</small></div><p>{r.comment}</p><span className={`pb-status ${r.status}`}>{STATUS[r.status]}</span>{r.reply?.text && <div className="pb-reply"><b>Reply from the business</b><p>{r.reply.text}</p></div>}</li>)}</ul> : <div className="pb-empty"><h2>No reviews yet</h2></div>)}
      {tab === "profile" && (
        <form className="pb-form pb-narrow" onSubmit={save}>
          <label>Email<input value={user.email} disabled /></label>
          <label>Full name<input required minLength={2} value={prof.name} onChange={(e) => setProf({ ...prof, name: e.target.value })} /></label>
          <label>Mobile number<input inputMode="numeric" value={prof.phone} onChange={(e) => setProf({ ...prof, phone: e.target.value })} /></label>
          <button className="pb-btn" disabled={busy}>Save profile</button>
        </form>
      )}
      {toast}
    </div>
  );
}
