import { useEffect, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { searchBusinesses, errText } from "./api";
import { BusinessCard, Pagination, useTitle, catIcon } from "./components";

export default function SearchPage() {
  const { areas, cats } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null), [err, setErr] = useState(""), [loading, setLoading] = useState(true), [filtersOpen, setFiltersOpen] = useState(false);
  const p = Object.fromEntries(params.entries());
  const key = params.toString();

  useEffect(() => {
    let stale = false;
    setLoading(true); setErr("");
    searchBusinesses(p).then((d) => { if (!stale) setData(d); }).catch((e) => { if (!stale) { setData(null); setErr(errText(e)); } }).finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const set = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); n.delete("page"); setParams(n); };
  const clear = () => setParams(new URLSearchParams());
  const catName = data?.category?.name;
  const heading = [p.q ? `“${p.q}”` : catName || "All businesses", p.area ? `in ${p.area}` : "in Nagpur"].join(" ");
  useTitle(heading);
  const anyFilter = p.q || p.area || p.category || p.minRating || p.verified || p.openNow;

  const filters = (
    <aside className={`pb-filters ${filtersOpen ? "open" : ""}`} aria-label="Filters">
      <div className="pb-f-head"><h2>Filters</h2>{anyFilter && <button onClick={clear}>Clear all</button>}</div>
      <label>Sort by<select value={p.sort || "relevance"} onChange={(e) => set("sort", e.target.value === "relevance" ? "" : e.target.value)}><option value="relevance">Relevance</option><option value="rating">Top rated</option><option value="newest">Newest</option></select></label>
      <label>Area<select value={p.area || ""} onChange={(e) => set("area", e.target.value)}><option value="">All Nagpur</option>{areas.map((a) => <option key={a}>{a}</option>)}</select></label>
      <label>Category<select value={p.category || ""} onChange={(e) => set("category", e.target.value)}><option value="">All categories</option>
        {cats.map((c) => <optgroup key={c.slug} label={c.name}><option value={c.slug}>All {c.name}</option>{c.children.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</optgroup>)}
      </select></label>
      <label>Minimum rating<select value={p.minRating || ""} onChange={(e) => set("minRating", e.target.value)}><option value="">Any</option><option value="3">3★ & above</option><option value="4">4★ & above</option><option value="4.5">4.5★ & above</option></select></label>
      <label className="pb-check"><input type="checkbox" checked={p.verified === "true"} onChange={(e) => set("verified", e.target.checked ? "true" : "")} /> Verified only</label>
      <label className="pb-check"><input type="checkbox" checked={p.openNow === "true"} onChange={(e) => set("openNow", e.target.checked ? "true" : "")} /> Open now</label>
    </aside>
  );

  return (
    <div className="pb-wrap pb-results">
      <nav className="pb-crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link> › <span>{catName || "Search"}</span></nav>
      <div className="pb-res-head">
        <h1>{catName && <span aria-hidden="true">{catIcon(catName)} </span>}{heading}</h1>
        <button className="pb-filter-toggle" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}>Filters</button>
      </div>
      <div className="pb-res-grid">
        {filters}
        <section aria-live="polite">
          {loading && <p className="pb-muted pb-pad">Searching…</p>}
          {err && <div className="pb-error">{err} <button onClick={() => setParams(new URLSearchParams(params))}>Try again</button></div>}
          {!loading && data && <p className="pb-count">{data.total} {data.total === 1 ? "business" : "businesses"} found</p>}
          {!loading && data && data.results.length === 0 && (
            <div className="pb-empty"><h2>No businesses found</h2><p>Try a different word, remove some filters, or look in all of Nagpur.</p>{anyFilter && <button className="pb-btn" onClick={clear}>Clear filters</button>}</div>
          )}
          {!loading && data && <div className="pb-list">{data.results.map((b) => <BusinessCard key={b.id} b={b} />)}</div>}
          {data && <Pagination page={data.page} pages={data.pages} onPage={(n) => { const x = new URLSearchParams(params); x.set("page", n); setParams(x); window.scrollTo(0, 0); }} />}
        </section>
      </div>
    </div>
  );
}
