import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth, useUser } from "@clerk/react";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import { api, setTokenGetter } from "@/lib/api";

// Provider-agnostic customer auth. CUSTOMER_AUTH_PROVIDER on the backend picks Clerk (managed Google) or own Google OAuth.
const Ctx = createContext({ ready: false, signedIn: false, user: null, provider: null });
export const useCustomer = () => useContext(Ctx);

function ClerkBridge({ children }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useAuth();
  const { user } = useUser();
  useEffect(() => { setTokenGetter(isSignedIn ? () => getToken() : null); }, [isSignedIn, getToken]);
  const value = useMemo(() => ({
    provider: "clerk", ready: isLoaded, signedIn: !!isSignedIn,
    user: user ? { name: user.fullName, email: user.primaryEmailAddress?.emailAddress, avatar: user.imageUrl } : null,
    signOut: () => signOut({ redirectUrl: "/" }),
  }), [isLoaded, isSignedIn, user, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function CookieBridge({ children }) {
  const [state, setState] = useState({ ready: false, signedIn: false, user: null });
  useEffect(() => {
    api.get("/auth/me").then((r) => setState({ ready: true, signedIn: true, user: r.data }))
      .catch(() => setState({ ready: true, signedIn: false, user: null }));
  }, []);
  const value = useMemo(() => ({
    provider: "google", ...state,
    signOut: async () => { await api.post("/auth/logout", {}); window.location.assign("/"); },
  }), [state]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function CustomerAuthRoot({ children }) {
  const [provider, setProvider] = useState(null);
  useEffect(() => {
    api.get("/auth/config").then((r) => setProvider(r.data.provider)).catch(() => setProvider("clerk"));
  }, []);
  if (!provider) return null;
  if (provider === "google") return <CookieBridge>{children}</CookieBridge>;
  return <ClerkAuthProvider><ClerkBridge>{children}</ClerkBridge></ClerkAuthProvider>;
}
