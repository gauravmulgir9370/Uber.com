import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

// Only a logged-in ADMIN may see the pages inside. (The server checks again on every request; this is for a friendly screen.)
export default function ProtectedRoute({ children }) {
  const { user, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) return <div className="guard-state">Checking your session…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role !== "admin") {
    return (
      <div className="guard-state">
        <h1>Access denied</h1>
        <p>This account is not an administrator.</p>
        <button onClick={logout}>Log out</button>
      </div>
    );
  }
  return children;
}
