import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import "./Login.css";

export default function Login() {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user?.role === "admin") return <Navigate to={location.state?.from || "/admin/dashboard"} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const u = await login(email, password);
      if (u.role !== "admin") setError("This account is not an administrator.");
      else navigate(location.state?.from || "/admin/dashboard", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Could not reach the server. Check that it is running.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="lg-wrap">
      <form className="lg-card" onSubmit={submit}>
        <h1>Nagpur<span style={{color:"#14375d"}}>Dial</span> <b>Admin</b></h1>
        <p className="lg-sub">Log in to manage the directory.</p>

        <label>Email
          <input type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>Password
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>

        {error && <p className="lg-error" role="alert">{error}</p>}
        {user && user.role !== "admin" && <button type="button" className="lg-link" onClick={logout}>Log out of this account</button>}

        <button type="submit" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
    </main>
  );
}
