import { createContext, useContext, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { adminApi, setCsrf } from "@/lib/api";

const Ctx = createContext(null);
export const useAdmin = () => useContext(Ctx);

export function AdminGate({ children }) {
  const [state, setState] = useState({ loading: true, admin: null });
  const loc = useLocation();
  useEffect(() => {
    adminApi.get("/auth/me").then((r) => { setCsrf(r.data.csrf_token); setState({ loading: false, admin: r.data.admin }); })
      .catch(() => setState({ loading: false, admin: null }));
  }, []);
  if (state.loading) return <div className="min-h-screen bg-ivory" data-testid="admin-loading" />;
  if (!state.admin) return <Navigate to="/admin/login" replace state={{ from: loc.pathname }} />;
  return <Ctx.Provider value={state.admin}>{children}</Ctx.Provider>;
}
