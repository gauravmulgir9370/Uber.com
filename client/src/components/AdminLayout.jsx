import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { fetchInsights } from "../services/adminApi";
import "./AdminLayout.css";

const ICONS = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></>,
  reports: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>,
  businesses: <><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6"/></>,
  listings: <><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></>,
  categories: <><path d="M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></>,
  users: <><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6"/></>,
  reviews: <><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/></>,
  enquiries: <><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></>,
  ads: <><path d="m3 11 18-6v14L3 13z"/><path d="M11 15v4a2 2 0 0 1-4 0v-3"/></>,
  subscriptions: <><rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20"/></>,
};
const Icon = ({ name }) => (
  <svg className="al-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);

const NAV = [
  { group: "Overview", items: [["dashboard", "Dashboard"]] },
  { group: "Directory", items: [["businesses", "Businesses"], ["listings", "Listing approval"], ["categories", "Categories"]] },
  { group: "People and feedback", items: [["users", "Users"], ["reviews", "Reviews"], ["enquiries", "Enquiries"]] },
  { group: "Money", items: [["ads", "Advertisements"], ["subscriptions", "Subscriptions"]] },
  { group: "Insights", items: [["reports", "Reports"]] },     // Reports always sits at the end
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false); // sidebar on small screens
  const location = useLocation();

  // live counters next to the sidebar links (pending listings, reviews to moderate, new enquiries, plans expiring)
  const [badges, setBadges] = useState({});
  useEffect(() => {
    let alive = true;
    const load = () => fetchInsights("badges").then((b) => alive && setBadges(b)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [location.pathname]);

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="al-shell">
      <header className="al-top">
        <button className="al-burger" aria-label="Open menu" aria-expanded={open} aria-controls="al-side" onClick={() => setOpen((o) => !o)}>
          <span /><span /><span />
        </button>
        <span className="al-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#f58b27" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6" fill="#2ecc8f" stroke="none"/></svg>
        </span>
        <span className="al-brand">
          <span className="al-brand-name">Nagpur<b>Dial</b><small>.com</small><em>Admin</em></span>
          <span className="al-tag">Discover · Connect · Trust</span>
        </span>
        <div className="al-user">
          <span className="al-avatar" aria-hidden="true">{(user?.name || "A").trim().charAt(0).toUpperCase()}</span>
          <span className="al-name">{user?.name}</span>
          <button onClick={logout}>Log out</button>
        </div>
      </header>

      {open && <div className="al-scrim" onClick={() => setOpen(false)} />}

      <nav id="al-side" className={`al-side ${open ? "open" : ""}`} aria-label="Admin sections">
        {NAV.map((g) => (
          <div key={g.group} className="al-group">
            <p>{g.group}</p>
            {g.items.map(([to, label]) => (
              <NavLink key={to} to={`/admin/${to}`} className={({ isActive }) => (isActive ? "active" : "")}><Icon name={to} />{label}{badges[to] > 0 && <span className="al-badge">{badges[to] > 99 ? "99+" : badges[to]}</span>}</NavLink>
            ))}
          </div>
        ))}
      </nav>

      <main className="al-main">
        <Suspense fallback={<p className="al-loading">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
