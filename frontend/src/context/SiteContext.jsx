import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const Ctx = createContext(null);
export const useSite = () => useContext(Ctx);

export function SiteProvider({ children }) {
  const [site, setSite] = useState(null);
  const [error, setError] = useState(false);
  const qc = useQueryClient();
  const load = useCallback(() => api.get("/public/site").then((r) => setSite(r.data)).catch(() => setError(true)), []);
  useEffect(() => { load(); }, [load]);

  const setCurrency = async (code) => {
    await api.post("/public/currency", { currency: code });
    setSite((s) => ({ ...s, currency: { ...s.currency, code, source: "manual", symbol: s.currency.options.find((o) => o.code === code)?.symbol } }));
    qc.invalidateQueries({ queryKey: ["catalog"] });
  };

  if (error) return <div className="p-10 text-center">The store is temporarily unavailable. Please refresh in a moment.</div>;
  if (!site) return <div className="min-h-screen bg-ivory" />;
  return <Ctx.Provider value={{ ...site, setCurrency, reload: load }}>{children}</Ctx.Provider>;
}
