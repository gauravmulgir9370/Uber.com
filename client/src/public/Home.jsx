import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { getHome, errText } from "./api";
import { SearchBar, BusinessCard, catIcon, useTitle } from "./components";

export default function Home() {
  const { areas } = useOutletContext();
  const [d, setD] = useState(null), [err, setErr] = useState("");
  useTitle("");
  const load = () => { setErr(""); getHome().then(setD).catch((e) => setErr(errText(e))); };
  useEffect(load, []);

  return (
    <>
      <section className="pb-hero">
        <div className="pb-wrap">
          <h1>Find the best local businesses in <span>Nagpur</span></h1>
          <p>Restaurants, doctors, salons, classes, repairs and more. Real reviews, verified listings, one tap to call.</p>
          <SearchBar areas={areas} variant="hero" />
          <div className="pb-chips">
            <span>Popular:</span>
            {(d?.topCategories || []).slice(0, 6).map((c) => <Link key={c.slug} to={`/search?category=${c.slug}`}>{c.name}</Link>)}
          </div>
        </div>
      </section>

      <div className="pb-wrap">
        {err && <div className="pb-error">{err} <button onClick={load}>Try again</button></div>}
        {!d && !err && <p className="pb-muted pb-pad">Loading…</p>}

        {d && (
          <>
            <section className="pb-sec">
              <h2>Browse by category</h2>
              <div className="pb-cats-grid">
                {d.topCategories.map((c) => (
                  <Link key={c.slug} to={`/search?category=${c.slug}`} className="pb-cat"><span aria-hidden="true">{catIcon(c.name)}</span><b>{c.name}</b><small>{c.count} {c.count === 1 ? "business" : "businesses"}</small></Link>
                ))}
              </div>
            </section>

            {d.featured.length > 0 && (
              <section className="pb-sec">
                <h2>Featured businesses</h2>
                <div className="pb-list">{d.featured.slice(0, 4).map((b) => <BusinessCard key={b.id} b={b} />)}</div>
              </section>
            )}

            <section className="pb-sec">
              <h2>Browse by area</h2>
              <div className="pb-area-chips">{d.topAreas.map((a) => <Link key={a.name} to={`/search?area=${encodeURIComponent(a.name)}`}>{a.name} <small>{a.count}</small></Link>)}</div>
            </section>

            <section className="pb-stats">
              <div><b>{d.totals.businesses}</b><span>businesses listed</span></div>
              <div><b>{d.totals.reviews}</b><span>customer reviews</span></div>
              <div><b>{d.totals.categories}</b><span>categories</span></div>
              <div><b>100%</b><span>free to use</span></div>
            </section>

            <section className="pb-cta">
              <div><h2>Own a business in Nagpur?</h2><p>List it for free and get enquiries from customers searching right now.</p></div>
              <Link to="/list-your-business" className="pb-btn light">List your business free</Link>
            </section>
          </>
        )}
      </div>
    </>
  );
}
