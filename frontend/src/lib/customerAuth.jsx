import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";

const Ctx = createContext({
  ready: false,
  signedIn: false,
  user: null,
  googleEnabled: false,
  refreshCustomer: async () => null,
});
export const useCustomer = () => useContext(Ctx);

function CustomerAuthBridge({ children }) {
  const [state, setState] = useState({ ready: false, signedIn: false, user: null });
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const refreshCustomer = useCallback(async () => {
    try {
      const response = await api.get("/auth/me");
      setState({ ready: true, signedIn: true, user: response.data });
      return response.data;
    } catch {
      setState({ ready: true, signedIn: false, user: null });
      return null;
    }
  }, []);

  useEffect(() => {
    refreshCustomer();
    api.get("/auth/config").then((response) => setGoogleEnabled(!!response.data.google_enabled))
      .catch(() => setGoogleEnabled(false));
  }, [refreshCustomer]);

  const value = useMemo(() => ({
    ...state,
    googleEnabled,
    refreshCustomer,
    signOut: async () => {
      await api.post("/auth/logout", {});
      window.location.assign("/");
    },
  }), [state, googleEnabled, refreshCustomer]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function CustomerAuthRoot({ children }) {
  return <CustomerAuthBridge>{children}</CustomerAuthBridge>;
}
