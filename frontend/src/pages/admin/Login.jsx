import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminApi, errMsg, setCsrf } from "@/lib/api";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adminId, setAdminId] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    adminApi.get("/auth/recovery-status")
      .then((r) => { if (active) setRecoveryAvailable(!!r.data.enabled); })
      .catch(() => { if (active) setRecoveryAvailable(false); });
    return () => { active = false; };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    if (recovering && newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      setBusy(false);
      return;
    }
    try {
      const r = recovering
        ? await adminApi.post("/auth/recover", {
          admin_id: adminId,
          email,
          recovery_code: recoveryCode,
          new_password: newPassword,
        })
        : await adminApi.post("/auth/login", { email, password });
      setCsrf(r.data.csrf_token);
      navigate("/admin");
    } catch (err) { setError(errMsg(err)); }
    setBusy(false);
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-md bg-ivory p-8" data-testid="admin-login-form">
        <div><p className="eyebrow">Printora</p><h1 className="mt-1 text-2xl font-semibold">{recovering ? "One-time password reset" : "Administrator sign-in"}</h1>
          <p className="mt-1 text-xs text-charcoal/60">{recovering ? "This reset can be used once for the matched admin account." : "Separate from customer sign-in."}</p></div>
        <label className="block text-sm">Email<input required type="email" autoComplete="username" data-testid="admin-login-email-input" className="admin-input mt-1" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {recovering ? <>
          <label className="block text-sm">Admin ID<input required autoComplete="off" className="admin-input mt-1" value={adminId} onChange={(e) => setAdminId(e.target.value)} /></label>
          <label className="block text-sm">One-time recovery code<input required type="password" autoComplete="off" minLength={32} className="admin-input mt-1" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} /></label>
          <label className="block text-sm">New password<input required type="password" autoComplete="new-password" minLength={12} className="admin-input mt-1" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></label>
          <label className="block text-sm">Confirm new password<input required type="password" autoComplete="new-password" minLength={12} className="admin-input mt-1" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></label>
        </> : <label className="block text-sm">Password<input required type="password" autoComplete="current-password" data-testid="admin-login-password-input" className="admin-input mt-1" value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
        {error && <p role="alert" className="text-sm text-red-700" data-testid="admin-login-error">{error}</p>}
        <button disabled={busy} className="btn-dark w-full" data-testid="admin-login-submit-button">
          {busy ? "Please wait…" : recovering ? "Reset password and sign in" : "Sign in"}
        </button>
        {recoveryAvailable && <button
          type="button"
          className="w-full text-sm text-charcoal/70 underline underline-offset-4 hover:text-charcoal"
          onClick={() => { setRecovering(!recovering); setError(""); }}
        >
          {recovering ? "Back to sign in" : "Use one-time password reset"}
        </button>}
      </form>
    </div>
  );
}
