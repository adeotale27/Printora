import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminApi, errMsg, setCsrf } from "@/lib/api";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await adminApi.post("/auth/login", { email, password });
      setCsrf(r.data.csrf_token);
      navigate("/admin");
    } catch (err) { setError(errMsg(err)); }
    setBusy(false);
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-md bg-ivory p-8" data-testid="admin-login-form">
        <div><p className="eyebrow">Printora</p><h1 className="mt-1 text-2xl font-semibold">Administrator sign-in</h1>
          <p className="mt-1 text-xs text-charcoal/60">Separate from customer Google sign-in.</p></div>
        <label className="block text-sm">Email<input required type="email" autoComplete="username" data-testid="admin-login-email-input" className="admin-input mt-1" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block text-sm">Password<input required type="password" autoComplete="current-password" data-testid="admin-login-password-input" className="admin-input mt-1" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-red-700" data-testid="admin-login-error">{error}</p>}
        <button disabled={busy} className="btn-dark w-full" data-testid="admin-login-submit-button">{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}
