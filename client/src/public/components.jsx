import { useEffect, useRef, useState, useCallback } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getContact, sendEnquiry, saveBusiness, unsaveBusiness, getSuggestions, errText } from "./api";

export const ICONS = { Restaurants: "🍽️", Doctors: "🩺", "Salons & Spa": "💇", "Coaching Classes": "🎓", Electronics: "📱", "Gyms & Fitness": "🏋️", "Hotels & Lodging": "🏨", "Home Services": "🛠️", "Packers & Movers": "🚚", "Real Estate": "🏠" };
export const catIcon = (name) => ICONS[name] || "🏪";
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const useTitle = (title) => useEffect(() => { document.title = title ? `${title} | NagpurDial` : "NagpurDial - Find the best local businesses in Nagpur"; }, [title]);
export const fmtDate = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const fmtTime = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

export function useToast() {
  const [msg, setMsg] = useState("");
  const timer = useRef();
  const flash = useCallback((m) => { setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(""), 3200); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [msg ? <div className="pb-toast" role="status">{msg}</div> : null, flash];
}

export function Stars({ value, size }) {
  const v = Math.round(value || 0);
  return <span className="pb-stars" style={size ? { fontSize: size } : undefined} role="img" aria-label={`${value || 0} out of 5 stars`}>{"★".repeat(v)}<i>{"★".repeat(5 - v)}</i></span>;
}

export function RatingPill({ rating, count }) {
  if (!count) return <span className="pb-new">New</span>;
  return <span className="pb-rating"><b className={`pb-pill ${rating >= 4 ? "good" : rating >= 3 ? "ok" : "low"}`}>{Number(rating).toFixed(1)} ★</b><span>{count} {count === 1 ? "rating" : "ratings"}</span></span>;
}

export function Pagination({ page, pages, onPage }) {
  if (pages <= 1) return null;
  return (
    <nav className="pb-pager" aria-label="Pages">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages}</span>
      <button disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}

export function Modal({ title, onClose, children }) {
  const ref = useRef();
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    ref.current?.querySelector("input, textarea, button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="pb-overlay" onClick={onClose}>
      <div className="pb-modal" role="dialog" aria-modal="true" aria-label={title} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="pb-modal-head"><h2>{title}</h2><button className="pb-x" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}

// The enquiry form. The hidden "company" box is a trap for spam robots: real people never see or fill it.
export function EnquiryForm({ business, onSent }) {
  const { user } = useAuth();
  const [f, setF] = useState({ name: user?.name || "", phone: user?.phone || "", email: "", message: "", company: "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await sendEnquiry(business.slug, f); setDone(true); onSent?.(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  if (done) return <div className="pb-sent"><b>Enquiry sent</b><p>{business.name} will contact you on {f.phone}.</p></div>;
  return (
    <form className="pb-form" onSubmit={submit}>
      <label>Your name<input required minLength={2} maxLength={80} value={f.name} onChange={set("name")} autoComplete="name" /></label>
      <label>Mobile number<input required inputMode="numeric" maxLength={14} value={f.phone} onChange={set("phone")} autoComplete="tel" placeholder="10-digit mobile number" /></label>
      <label>Email (optional)<input type="email" maxLength={120} value={f.email} onChange={set("email")} autoComplete="email" /></label>
      <label>What do you need?<textarea required minLength={10} maxLength={500} rows={3} value={f.message} onChange={set("message")} placeholder="Tell the business what you are looking for" /></label>
      <input className="pb-trap" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.company} onChange={set("company")} />
      {err && <p className="pb-err" role="alert">{err}</p>}
      <button className="pb-btn" disabled={busy}>{busy ? "Sending…" : "Send enquiry"}</button>
    </form>
  );
}

// Heart button: saves a business for later (needs a login)
export function SaveButton({ business, onChange }) {
  const { user } = useAuth();
  const nav = useNavigate(), loc = useLocation();
  const [on, setOn] = useState(!!business.wishlisted), [busy, setBusy] = useState(false);
  useEffect(() => setOn(!!business.wishlisted), [business.wishlisted, business.id]);
  const toggle = async () => {
    if (!user) return nav("/login", { state: { from: loc.pathname + loc.search } });
    setBusy(true);
    try { on ? await unsaveBusiness(business.id) : await saveBusiness(business.id); setOn(!on); onChange?.(!on); } catch { /* keep state */ } finally { setBusy(false); }
  };
  return <button className={`pb-save ${on ? "on" : ""}`} onClick={toggle} disabled={busy} aria-pressed={on} aria-label={on ? "Remove from saved" : "Save this business"} title={on ? "Saved" : "Save"}>{on ? "♥" : "♡"}</button>;
}

export function ContactButtons({ business, onEnquire }) {
  const [phone, setPhone] = useState(""), [err, setErr] = useState("");
  const show = async () => { try { setPhone((await getContact(business.slug, "phone")).phone); setErr(""); } catch (e) { setErr(errText(e)); } };
  const wa = async () => { try { window.open((await getContact(business.slug, "whatsapp")).url, "_blank", "noopener"); } catch (e) { setErr(errText(e)); } };
  return (
    <div className="pb-actions">
      {phone ? <a className="pb-btn call" href={`tel:${phone}`}>📞 {phone}</a> : <button className="pb-btn call" onClick={show}>📞 Show number <small>{business.phoneMasked}</small></button>}
      {business.hasWhatsapp && <button className="pb-btn wa" onClick={wa}>WhatsApp</button>}
      <button className="pb-btn ghost" onClick={onEnquire}>Send enquiry</button>
      {err && <p className="pb-err" role="alert">{err}</p>}
    </div>
  );
}

export function BusinessCard({ b }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="pb-card">
      <Link to={`/b/${b.slug}`} className="pb-thumb" aria-label={b.name}>{b.photo ? <img src={b.photo} alt="" loading="lazy" /> : <span>{catIcon(b.category)}</span>}</Link>
      <div className="pb-card-body">
        <div className="pb-card-top">
          <h3><Link to={`/b/${b.slug}`}>{b.name}</Link></h3>
          <div className="pb-badges">
            {b.verified && <span className="pb-badge ver">✔ Verified</span>}
            {b.featured && <span className="pb-badge spon">Featured</span>}
          </div>
          <SaveButton business={b} />
        </div>
        <div className="pb-meta"><RatingPill rating={b.rating} count={b.reviewCount} />
          {b.openNow === true && <span className="pb-open">Open now</span>}{b.openNow === false && <span className="pb-closed">Closed now</span>}
        </div>
        <p className="pb-addr">📍 {b.area}, Nagpur · <span>{b.address}</span></p>
        <p className="pb-cats"><span>{catIcon(b.category)} {b.category}</span>{b.subcategory && <span>{b.subcategory}</span>}</p>
        <ContactButtons business={b} onEnquire={() => setOpen(true)} />
      </div>
      {open && <Modal title={`Enquiry to ${b.name}`} onClose={() => setOpen(false)}><EnquiryForm business={b} /></Modal>}
    </article>
  );
}

// Search box with suggestions. variant "hero" is the big one on the home page.
export function SearchBar({ areas = [], variant, initial = {} }) {
  const nav = useNavigate();
  const [q, setQ] = useState(initial.q || ""), [area, setArea] = useState(initial.area || localStorage.getItem("nd_area") || "");
  const [sugg, setSugg] = useState([]), [active, setActive] = useState(-1), [show, setShow] = useState(false);
  useEffect(() => { setQ(initial.q || ""); if (initial.area !== undefined) setArea(initial.area || ""); }, [initial.q, initial.area]);
  useEffect(() => {
    if (q.trim().length < 2) { setSugg([]); return; }
    let stale = false;
    const t = setTimeout(() => getSuggestions(q.trim()).then((d) => { if (!stale) setSugg(d.suggestions); }).catch(() => {}), 220);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);
  const go = (params) => { const p = new URLSearchParams(); Object.entries(params).forEach(([k, v]) => v && p.set(k, v)); setShow(false); nav(`/search?${p}`); };
  const pick = (s) => {
    if (s.type === "business") { setShow(false); return nav(`/b/${s.slug}`); }
    if (s.type === "category") return go({ category: s.slug, area });
    go({ area: s.label });
  };
  const submit = (e) => { e.preventDefault(); if (active >= 0 && sugg[active]) return pick(sugg[active]); localStorage.setItem("nd_area", area); go({ q: q.trim(), area }); };
  const onKey = (e) => {
    if (!show || !sugg.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % sugg.length); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? sugg.length - 1 : a - 1)); }
    if (e.key === "Escape") setShow(false);
  };
  return (
    <form className={`pb-search ${variant || ""}`} onSubmit={submit} role="search">
      <div className="pb-search-q">
        <input aria-label="What are you looking for?" placeholder="Search for restaurants, doctors, salons…" value={q} onChange={(e) => { setQ(e.target.value); setShow(true); setActive(-1); }}
          onFocus={() => setShow(true)} onBlur={() => setTimeout(() => setShow(false), 150)} onKeyDown={onKey} autoComplete="off" role="combobox" aria-expanded={show && sugg.length > 0} aria-autocomplete="list" />
        {show && sugg.length > 0 && (
          <ul className="pb-sugg" role="listbox">
            {sugg.map((s, i) => (
              <li key={s.type + s.label + i} role="option" aria-selected={i === active} className={i === active ? "on" : ""} onMouseDown={(e) => { e.preventDefault(); pick(s); }}>
                <span className="pb-sugg-type">{s.type === "category" ? "Category" : s.type === "area" ? "Area" : "Business"}</span> {s.label}{s.sub && <small> · {s.sub}</small>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <select aria-label="Area" value={area} onChange={(e) => { setArea(e.target.value); localStorage.setItem("nd_area", e.target.value); }}>
        <option value="">All Nagpur</option>
        {areas.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      <button className="pb-btn">Search</button>
    </form>
  );
}
