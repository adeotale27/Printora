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
  if (!site) return (
    <div role="status" aria-label="Loading Printora" aria-busy="true" className="min-h-screen bg-ivory">
      <header className="flex h-16 items-center border-b border-line">
        <div className="container-x flex w-full items-center justify-between">
          <span className="font-display text-lg font-semibold">Printora</span>
          <span className="h-8 w-24 animate-pulse rounded-full bg-cream" />
        </div>
      </header>
      <main className="container-x py-10 sm:py-14">
        <div className="h-64 animate-pulse rounded-md bg-cream sm:h-80" />
        <div className="mt-10 h-7 w-48 animate-pulse rounded bg-cream" />
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-6">
          {[0, 1, 2, 3].map((item) => <div key={item} className="aspect-square animate-pulse rounded-md bg-cream" />)}
        </div>
      </main>
    </div>
  );
  return <Ctx.Provider value={{ ...site, setCurrency, reload: load }}>{children}</Ctx.Provider>;
}
