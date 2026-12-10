import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { loginRequest, fetchMe } from "../services/adminApi";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem("token"))); // only wait if there is a saved token

  // On page refresh: ask the server whether the saved token is still good.
  useEffect(() => {
    if (!localStorage.getItem("token")) return;
    let stale = false;
    fetchMe()
      .then((u) => { if (!stale) setUser(u); })
      .catch(() => { if (!stale) { localStorage.removeItem("token"); setUser(null); } })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await loginRequest(email, password);
    localStorage.setItem("token", data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}
