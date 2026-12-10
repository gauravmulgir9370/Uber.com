import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { errText } from "./api";
import { useTitle } from "./components";

const homeFor = (u) => (u.role === "admin" ? "/admin/dashboard" : u.role === "business" ? "/owner" : "/");

export function Login() {
  const { user, login, logout } = useAuth();
  const nav = useNavigate(), loc = useLocation();
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useTitle("Log in");
  const from = loc.state?.from;
  if (user) return <Navigate to={from && !(from.startsWith("/admin") && user.role !== "admin") ? from : homeFor(user)} replace />;
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { const u = await login(email, password); nav(from && !(from.startsWith("/admin") && u.role !== "admin") ? from : homeFor(u), { replace: true }); }
    catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <div className="pb-auth">
      <form className="pb-auth-card" onSubmit={submit}>
        <h1>Welcome back</h1><p className="pb-muted">Log in to save businesses, write reviews and manage your listing.</p>
        <label>Email<input type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <p className="pb-err" role="alert">{err}</p>}
        <button className="pb-btn" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
        <p className="pb-muted">New here? <Link to="/register" state={loc.state}>Create an account</Link></p>
      </form>
    </div>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const nav = useNavigate(), loc = useLocation();
  const [params] = useSearchParams();
  const [role, setRole] = useState(params.get("as") === "business" ? "business" : "customer");
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" }), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  useTitle("Sign up");
  if (user) return <Navigate to={homeFor(user)} replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { const u = await register({ ...f, role }); nav(loc.state?.from || (u.role === "business" ? "/list-your-business" : "/"), { replace: true }); }
    catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <div className="pb-auth">
      <form className="pb-auth-card" onSubmit={submit}>
        <h1>Create your account</h1>
        <div className="pb-roles" role="radiogroup" aria-label="Account type">
          <label className={role === "customer" ? "on" : ""}><input type="radio" name="role" checked={role === "customer"} onChange={() => setRole("customer")} /><b>I am a customer</b><small>Find businesses, save and review them</small></label>
          <label className={role === "business" ? "on" : ""}><input type="radio" name="role" checked={role === "business"} onChange={() => setRole("business")} /><b>I own a business</b><small>List it free and get leads</small></label>
        </div>
        <label>Full name<input required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set("name")} /></label>
        <label>Email<input type="email" required autoComplete="email" value={f.email} onChange={set("email")} /></label>
        <label>Mobile number<input required inputMode="numeric" maxLength={14} autoComplete="tel" value={f.phone} onChange={set("phone")} placeholder="10-digit mobile number" /></label>
        <label>Password<input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={f.password} onChange={set("password")} /><small>At least 8 characters with a letter and a number.</small></label>
        {err && <p className="pb-err" role="alert">{err}</p>}
        <button className="pb-btn" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
        <p className="pb-muted">Already registered? <Link to="/login" state={loc.state}>Log in</Link></p>
      </form>
    </div>
  );
}
