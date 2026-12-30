import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Box, Eye, EyeOff } from "lucide-react";
import { adminApi, errMsg, setCsrf } from "@/lib/api";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adminId, setAdminId] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <main className="grid min-h-screen bg-ivory lg:grid-cols-[1.02fr_0.98fr]">
      <section className="grain relative hidden min-h-screen flex-col justify-between overflow-hidden bg-cream p-10 sm:p-14 lg:flex xl:p-16">
        <a href="/" className="relative z-10 inline-flex w-fit items-center gap-2.5 text-charcoal" aria-label="Printora home">
          <Box className="h-7 w-7 stroke-[1.5]" />
          <span className="font-display text-xl font-semibold tracking-tight">Printora</span>
        </a>

        <div className="relative z-10 max-w-xl pb-16">
          <p className="eyebrow mb-5">Studio administration</p>
          <h2 className="max-w-lg font-serif text-5xl font-medium italic leading-[1.06] xl:text-6xl">
            Thoughtfully made. Carefully managed.
          </h2>
          <p className="mt-6 max-w-md text-sm leading-7 text-charcoal/65">
            A considered space for the collections, stories, and details that make Printora.
          </p>
        </div>

        <div aria-hidden="true" className="pointer-events-none absolute bottom-28 right-10 text-olive/20 xl:right-16">
          <Box className="h-52 w-52 stroke-[0.55]" />
          <div className="absolute -left-7 -top-7 h-52 w-52 rotate-12 rounded-[2rem] border border-olive/20" />
          <div className="absolute -left-14 -top-14 h-52 w-52 -rotate-12 rounded-[2rem] border border-olive/15" />
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-charcoal/10 pt-5 text-xs text-charcoal/55">
          <span>Printora studio · Private access</span>
          <span>01 / 01</span>
        </div>
      </section>

      <section className="flex min-h-screen flex-col justify-center px-5 py-8 sm:px-10 lg:px-14 xl:px-20">
        <a href="/" className="mb-10 inline-flex w-fit items-center gap-2 text-charcoal lg:hidden" aria-label="Printora home">
          <Box className="h-6 w-6 stroke-[1.5]" />
          <span className="font-display text-lg font-semibold">Printora</span>
        </a>

        <div className="mx-auto w-full max-w-md">
          <div className="mb-9">
            <p className="eyebrow mb-3">{recovering ? "Account recovery" : "Welcome back"}</p>
            <h1 className="font-serif text-4xl font-medium italic leading-tight sm:text-5xl">
              {recovering ? "Reset your password." : "Studio access."}
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-6 text-charcoal/60">
              {recovering
                ? "Verify your administrator details to set a new password."
                : "Sign in to manage your Printora store."}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-5" data-testid="admin-login-form">
            <label className="block text-sm font-medium">
              Email
              <input required type="email" autoComplete="username" data-testid="admin-login-email-input" className="admin-input mt-2 h-12" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            {recovering ? <>
              <label className="block text-sm font-medium">
                Admin ID
                <input required autoComplete="off" className="admin-input mt-2 h-12" value={adminId} onChange={(e) => setAdminId(e.target.value)} />
              </label>
              <label className="block text-sm font-medium">
                One-time recovery code
                <input required type="password" autoComplete="off" minLength={32} className="admin-input mt-2 h-12" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} />
              </label>
              <label className="block text-sm font-medium">
                New password
                <input required type="password" autoComplete="new-password" minLength={12} className="admin-input mt-2 h-12" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </label>
              <label className="block text-sm font-medium">
                Confirm new password
                <input required type="password" autoComplete="new-password" minLength={12} className="admin-input mt-2 h-12" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </label>
            </> : <label className="block text-sm font-medium">
              Password
              <div className="relative mt-2">
                <input
                  required
                  id="admin-login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  data-testid="admin-login-password-input"
                  className="admin-input h-12 pr-12"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  aria-controls="admin-login-password"
                  className="absolute inset-y-0 right-0 inline-flex items-center px-3 text-charcoal/55 transition-colors hover:text-charcoal"
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword
                    ? <EyeOff className="h-4 w-4" aria-hidden="true" />
                    : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </label>}
            {error && <p role="alert" className="text-sm text-red-700" data-testid="admin-login-error">{error}</p>}
            <button disabled={busy} className="btn-dark mt-2 h-12 w-full" data-testid="admin-login-submit-button">
              {busy ? "Please wait…" : recovering ? "Reset password and sign in" : "Sign in to admin"}
              {!busy && <ArrowUpRight className="h-4 w-4" />}
            </button>
            {recoveryAvailable && <button
              type="button"
              className="w-full py-1 text-sm text-charcoal/65 transition-colors hover:text-charcoal"
              onClick={() => { setRecovering(!recovering); setError(""); }}
            >
              {recovering ? "Back to sign in" : "Use one-time password reset"}
            </button>}
          </form>

          <a href="/" className="mt-10 inline-flex items-center gap-1 text-sm text-charcoal/55 transition-colors hover:text-charcoal">
            Return to the storefront <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>
    </main>
  );
}
