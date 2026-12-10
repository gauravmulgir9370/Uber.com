import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getConfig, getCategories } from "./api";
import { SearchBar } from "./components";
import "./public.css";

export default function PublicLayout() {
  const { user, logout } = useAuth();
  const loc = useLocation();
  const [params] = useSearchParams();
  const [areas, setAreas] = useState([]), [cats, setCats] = useState([]);
  const [menu, setMenu] = useState(false);
  const ref = useRef();

  useEffect(() => { getConfig().then((d) => setAreas(d.areas)).catch(() => {}); getCategories().then((d) => setCats(d.categories)).catch(() => {}); }, []);
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    const close = (e) => { if (e.key === "Escape" || (e.type === "click" && ref.current && !ref.current.contains(e.target))) setMenu(false); };
    window.addEventListener("keydown", close); window.addEventListener("click", close);
    return () => { window.removeEventListener("keydown", close); window.removeEventListener("click", close); };
  }, []);

  const home = loc.pathname === "/";
  return (
    <div className="pb">
      <a className="pb-skip" href="#main">Skip to content</a>
      <header className="pb-head">
        <div className="pb-wrap pb-head-row">
          <Link to="/" className="pb-logo" aria-label="NagpurDial home">Nagpur<b>Dial</b></Link>
          {!home && <div className="pb-head-search"><SearchBar areas={areas} initial={{ q: params.get("q") || "", area: params.get("area") || undefined }} /></div>}
          <nav className="pb-nav" aria-label="Main">
            <Link to="/list-your-business" className="pb-free">Free Listing</Link>
            {user ? (
              <div className="pb-user" ref={ref}>
                <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">Hi, {user.name.split(" ")[0]} ▾</button>
                {menu && (
                  <div className="pb-menu" role="menu">
                    {user.role === "admin" && <Link to="/admin/dashboard" role="menuitem">Admin panel</Link>}
                    {user.role === "business" && <Link to="/owner" role="menuitem">Business dashboard</Link>}
                    {user.role !== "admin" && <Link to="/account" role="menuitem">My account</Link>}
                    <button onClick={logout} role="menuitem">Log out</button>
                  </div>
                )}
              </div>
            ) : (
              <><Link to="/login" state={{ from: loc.pathname + loc.search }}>Log in</Link><Link to="/register" className="pb-signup">Sign up</Link></>
            )}
          </nav>
        </div>
      </header>

      <main id="main"><Outlet context={{ areas, cats }} /></main>

      <footer className="pb-foot">
        <div className="pb-wrap pb-foot-grid">
          <div><Link to="/" className="pb-logo light">Nagpur<b>Dial</b></Link><p>Find trusted shops, doctors, services and more across Nagpur. Free for customers, free to list.</p></div>
          <div><h4>Popular categories</h4>{cats.slice(0, 7).map((c) => <Link key={c.slug} to={`/search?category=${c.slug}`}>{c.name}</Link>)}</div>
          <div><h4>Popular areas</h4>{areas.slice(0, 7).map((a) => <Link key={a} to={`/search?area=${encodeURIComponent(a)}`}>{a}</Link>)}</div>
          <div><h4>NagpurDial</h4><Link to="/list-your-business">List your business</Link><Link to="/about">About us</Link><Link to="/contact">Contact us</Link><Link to="/privacy">Privacy policy</Link><Link to="/terms">Terms of use</Link></div>
        </div>
        <div className="pb-wrap pb-copy">© {new Date().getFullYear()} NagpurDial.com · Made for the Orange City</div>
      </footer>
    </div>
  );
}
