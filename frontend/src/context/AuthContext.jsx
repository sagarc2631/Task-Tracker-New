import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, formatApiError } from "@/lib/api";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    try {
      const { data } = await api.get("/auth/me");
      setUser(data.user);
      setPermissions(data.permissions || []);
    } catch (e) {
      setUser(null);
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchMe(); }, [fetchMe]);

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    if (data.token) localStorage.setItem("tt_token", data.token);
    await fetchMe();
    return data.user;
  };

  const logout = async () => {
    try { await api.post("/auth/logout"); } catch {}
    localStorage.removeItem("tt_token");
    setUser(null);
    setPermissions([]);
  };

  const hasPerm = (perm) => {
    if (!permissions) return false;
    if (permissions.includes("*")) return true;
    if (permissions.includes(perm)) return true;
    const wildcard = perm.split(".")[0] + ".*";
    return permissions.includes(wildcard);
  };

  return (
    <AuthContext.Provider value={{ user, permissions, loading, login, logout, hasPerm, refresh: fetchMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export { formatApiError };
