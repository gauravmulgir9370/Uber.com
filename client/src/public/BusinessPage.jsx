import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getBusiness, trackView, getReviews, getSimilar, postReview, errText } from "./api";
import { Stars, RatingPill, SaveButton, ContactButtons, EnquiryForm, BusinessCard, Modal, Pagination, useTitle, useToast, catIcon, fmtDate, fmtTime, DAYS } from "./components";

function ReviewForm({ slug, onDone }) {
  const [rating, setRating] = useState(0), [comment, setComment] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return setErr("Please choose a star rating.");
    setBusy(true); setErr("");
    try { const r = await postReview(slug, { rating, comment }); onDone(r.message); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <form className="pb-form pb-review-form" onSubmit={submit}>
      <fieldset><legend>Your rating</legend>
        <div className="pb-starpick">{[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= rating ? "on" : ""}><input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} /><span aria-hidden="true">★</span><span className="pb-sr">{n} star{n > 1 ? "s" : ""}</span></label>
        ))}</div>
      </fieldset>
      <label>Your review<textarea required minLength={10} maxLength={1000} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Share your experience (at least 10 characters)" /></label>
      {err && <p className="pb-err" role="alert">{err}</p>}
      <button className="pb-btn" disabled={busy}>{busy ? "Posting…" : "Post review"}</button>
    </form>
  );
}

export default function BusinessPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const nav = useNavigate(), loc = useLocation();
  const [b, setB] = useState(null), [err, setErr] = useState(0);
  const [reviews, setReviews] = useState(null), [rpage, setRpage] = useState(1), [similar, setSimilar] = useState([]);
  const [photo, setPhoto] = useState(0), [enq, setEnq] = useState(false), [toast, flash] = useToast();
  const viewed = useRef("");
  useTitle(b?.name ? `${b.name}, ${b.area}` : "");

  useEffect(() => {
    setB(null); setErr(0); setPhoto(0); setRpage(1);
    getBusiness(slug).then((d) => { setB(d); if (viewed.current !== slug) { viewed.current = slug; trackView(slug); } }).catch((e) => setErr(e.response?.status || 500));
    getSimilar(slug).then((d) => setSimilar(d.results)).catch(() => {});
  }, [slug]);
  useEffect(() => { getReviews(slug, rpage).then(setReviews).catch(() => {}); }, [slug, rpage]);

  if (err === 404) return <div className="pb-wrap pb-empty"><h1>Business not found</h1><p>It may have been removed, or it is waiting for approval.</p><Link className="pb-btn" to="/">Back to home</Link></div>;
  if (err) return <div className="pb-wrap pb-error">Could not load this business. <button onClick={() => window.location.reload()}>Try again</button></div>;
  if (!b) return <div className="pb-wrap pb-muted pb-pad">Loading…</div>;

  const todayHours = b.hours.find((h) => h.day === b.today);
  const total = Object.values(b.ratingBreakdown).reduce((a, c) => a + c, 0);
  const share = async () => { try { await navigator.clipboard.writeText(window.location.href); flash("Link copied"); } catch { flash("Copy the link from the address bar"); } };

  return (
    <div className="pb-wrap pb-detail">
      <nav className="pb-crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> › <Link to={`/search?q=${encodeURIComponent(b.category)}`}>{b.category}</Link> › <span>{b.name}</span></nav>

      <div className="pb-d-grid">
        <div className="pb-d-main">
          <section className="pb-d-head">
            <div className="pb-gallery">
              {b.photos.length ? (
                <>
                  <img className="pb-g-main" src={b.photos[photo]} alt={`${b.name} photo ${photo + 1}`} />
                  {b.photos.length > 1 && <div className="pb-g-thumbs">{b.photos.map((p, i) => <button key={p} onClick={() => setPhoto(i)} aria-label={`Show photo ${i + 1}`} className={i === photo ? "on" : ""}><img src={p} alt="" /></button>)}</div>}
                </>
              ) : <div className="pb-g-none">{catIcon(b.category)}</div>}
            </div>
            <div className="pb-d-info">
              <div className="pb-d-title"><h1>{b.name}</h1><SaveButton business={b} /></div>
              <div className="pb-badges">{b.verified && <span className="pb-badge ver">✔ Verified</span>}{b.featured && <span className="pb-badge spon">Featured</span>}</div>
              <div className="pb-meta"><RatingPill rating={b.rating} count={b.reviewCount} />
                {b.openNow === true && <span className="pb-open">Open now{todayHours && !todayHours.closed ? ` · until ${fmtTime(todayHours.close)}` : ""}</span>}{b.openNow === false && <span className="pb-closed">Closed now</span>}</div>
              <p className="pb-addr">📍 {b.address}, {b.area}, Nagpur</p>
              <p className="pb-cats"><span>{catIcon(b.category)} {b.category}</span>{b.subcategory && <span>{b.subcategory}</span>}</p>
              <ContactButtons business={b} onEnquire={() => setEnq(true)} />
              <div className="pb-d-links">
                {b.website && <a href={b.website} target="_blank" rel="noopener noreferrer nofollow">Website ↗</a>}
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name} ${b.address} ${b.area} Nagpur`)}`} target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
                <button onClick={share}>Share</button>
              </div>
            </div>
          </section>

          <section className="pb-box"><h2>About</h2><p className="pb-about">{b.description}</p>{b.tags?.length > 0 && <p className="pb-tags">{b.tags.map((t) => <span key={t}>{t}</span>)}</p>}</section>

          {b.services.length > 0 && (
            <section className="pb-box"><h2>Products &amp; services</h2>
              <ul className="pb-services">{b.services.map((s, i) => <li key={i}><span><b>{s.name}</b>{s.description && <small>{s.description}</small>}</span><em>{s.price != null ? `₹${Number(s.price).toLocaleString("en-IN")}` : "Ask for price"}</em></li>)}</ul>
            </section>
          )}

          {b.hours.length > 0 && (
            <section className="pb-box"><h2>Opening hours</h2>
              <table className="pb-hours"><tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => { const h = b.hours.find((x) => x.day === d); return h && (
                <tr key={d} className={d === b.today ? "today" : ""}><th scope="row">{DAYS[d]}</th><td>{h.closed ? "Closed" : `${fmtTime(h.open)} – ${fmtTime(h.close)}`}</td></tr>); })}</tbody></table>
              {b.holidays.length > 0 && <p className="pb-muted">Holidays: {b.holidays.map(fmtDate).join(", ")}</p>}
            </section>
          )}

          <section className="pb-box" id="reviews"><h2>Ratings &amp; reviews</h2>
            <div className="pb-rev-sum">
              <div className="pb-big">{b.reviewCount ? Number(b.rating).toFixed(1) : "–"}<Stars value={b.rating} size="1.2rem" /><small>{b.reviewCount} {b.reviewCount === 1 ? "review" : "reviews"}</small></div>
              <div className="pb-bars">{[5, 4, 3, 2, 1].map((n) => <div key={n}><span>{n}★</span><i><b style={{ width: total ? `${(b.ratingBreakdown[n] / total) * 100}%` : 0 }} /></i><span>{b.ratingBreakdown[n]}</span></div>)}</div>
            </div>
            {user && user.role !== "admin" ? <details className="pb-write"><summary className="pb-btn ghost">Write a review</summary><ReviewForm slug={slug} onDone={(m) => { flash(m); }} /></details>
              : !user ? <p><Link className="pb-btn ghost" to="/login" state={{ from: loc.pathname }}>Log in to write a review</Link></p> : null}
            {reviews && reviews.reviews.length === 0 && <p className="pb-muted">No reviews yet. Be the first to review {b.name}.</p>}
            <ul className="pb-reviews">{(reviews?.reviews || []).map((r) => (
              <li key={r.id}><div><b>{r.name}</b><Stars value={r.rating} /><small>{fmtDate(r.date)}</small></div><p>{r.comment}</p>{r.reply && <div className="pb-reply"><b>Reply from {b.name}</b><p>{r.reply.text}</p></div>}</li>
            ))}</ul>
            {reviews && <Pagination page={reviews.page} pages={reviews.pages} onPage={setRpage} />}
          </section>

          {similar.length > 0 && <section className="pb-box"><h2>Similar businesses</h2><div className="pb-list">{similar.map((s) => <BusinessCard key={s.id} b={s} />)}</div></section>}
        </div>

        <aside className="pb-d-side"><div className="pb-box sticky"><h2>Send an enquiry</h2><p className="pb-muted">Get a quick reply from {b.name}.</p><EnquiryForm business={b} /></div></aside>
      </div>
      {enq && <Modal title={`Enquiry to ${b.name}`} onClose={() => setEnq(false)}><EnquiryForm business={b} /></Modal>}
      {toast}
    </div>
  );
}
