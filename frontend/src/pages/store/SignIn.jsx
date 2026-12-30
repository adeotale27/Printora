import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useCustomer } from "@/lib/customerAuth";
import { useSite } from "@/context/SiteContext";
import { MediaImg } from "@/components/store/MediaImg";
import { API, api, errMsg } from "@/lib/api";

const Shell = ({ children, title, description }) => {
  const { content, settings } = useSite();
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2" data-testid="signin-page">
      <div className="relative hidden bg-cream lg:block"><MediaImg id={content.hero?.image_media_id} size="large" alt="" className="absolute inset-0 h-full w-full" /></div>
      <div className="flex flex-col items-center justify-center gap-8 px-4 py-12">
        <div className="max-w-sm text-center"><p className="eyebrow mb-3">{settings.brand_name}</p>
          <h1 className="font-serif text-4xl italic">{title}</h1>
          <p className="mt-3 text-sm text-charcoal/60">{description}</p></div>
        {children}
      </div>
    </div>
  );
};

const GoogleOption = ({ enabled }) => {
  if (enabled) return <a href={`${API}/auth/google/start`} className="btn-dark w-full justify-center" data-testid="google-signin-modal-submit">Continue with Google</a>;
  return <p className="rounded-md border border-line bg-cream px-4 py-3 text-center text-sm text-charcoal/60">Google sign-in needs Google OAuth credentials in the backend environment. Email sign-in is ready.</p>;
};

function EmailLoginForm({ refreshCustomer, redirectTo }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.post("/auth/email/login", { email, password });
      await refreshCustomer();
      navigate(redirectTo, { replace: true });
    } catch (issue) {
      setError(errMsg(issue));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="w-full space-y-3" data-testid="email-signin-form">
      <label className="block text-sm">Email
        <input required type="email" autoComplete="email" maxLength={254} className="admin-input mt-1" value={email} onChange={(event) => setEmail(event.target.value)} data-testid="email-signin-input" />
      </label>
      <label className="block text-sm">Password
        <input required type="password" autoComplete="current-password" maxLength={200} className="admin-input mt-1" value={password} onChange={(event) => setPassword(event.target.value)} data-testid="email-password-input" />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="btn-dark w-full justify-center disabled:opacity-60" data-testid="email-signin-submit">{busy ? "Signing in…" : "Sign in with email"}</button>
    </form>
  );
}

function EmailRegisterForm({ refreshCustomer, redirectTo }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (form.password !== form.confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/auth/email/register", { name: form.name, email: form.email, password: form.password });
      await refreshCustomer();
      navigate(redirectTo, { replace: true });
    } catch (issue) {
      setError(errMsg(issue));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="w-full space-y-3" data-testid="email-signup-form">
      <label className="block text-sm">Name
        <input required maxLength={120} autoComplete="name" className="admin-input mt-1" value={form.name} onChange={update("name")} data-testid="email-signup-name" />
      </label>
      <label className="block text-sm">Email
        <input required type="email" maxLength={254} autoComplete="email" className="admin-input mt-1" value={form.email} onChange={update("email")} data-testid="email-signup-email" />
      </label>
      <label className="block text-sm">Create password
        <input required type="password" minLength={12} maxLength={200} autoComplete="new-password" className="admin-input mt-1" value={form.password} onChange={update("password")} data-testid="email-signup-password" />
      </label>
      <p className="text-xs leading-relaxed text-charcoal/55">Use at least 12 characters with uppercase and lowercase letters and a number. Your password is securely hashed before it is saved.</p>
      <label className="block text-sm">Confirm password
        <input required type="password" minLength={12} maxLength={200} autoComplete="new-password" className="admin-input mt-1" value={form.confirm} onChange={update("confirm")} data-testid="email-signup-confirm" />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="btn-dark w-full justify-center disabled:opacity-60" data-testid="email-signup-submit">{busy ? "Creating account…" : "Create account with email"}</button>
    </form>
  );
}

export function SignInPage() {
  const { googleEnabled, signedIn, ready, refreshCustomer } = useCustomer();
  const location = useLocation();
  if (ready && signedIn) return <Navigate to="/shop" replace />;
  const redirectTo = location.state?.from || "/shop";
  return (
    <Shell title="Welcome to a world of thoughtful design." description="Sign in with Google or your Printora email account to explore the full collection and prices.">
      <div className="w-full max-w-sm space-y-6">
        <section>
          <p className="mb-3 text-center text-sm font-medium">Continue with Google</p>
          <GoogleOption enabled={googleEnabled} />
        </section>
        <div className="flex items-center gap-3 text-xs text-charcoal/45"><span className="h-px flex-1 bg-line" />OR USE EMAIL<span className="h-px flex-1 bg-line" /></div>
        <EmailLoginForm refreshCustomer={refreshCustomer} redirectTo={redirectTo} />
        <p className="text-center text-sm text-charcoal/60">New to Printora? <Link to="/sign-up" className="font-medium text-charcoal underline">Create an account</Link></p>
      </div>
    </Shell>
  );
}

export function SignUpPage() {
  const { googleEnabled, signedIn, ready, refreshCustomer } = useCustomer();
  const location = useLocation();
  if (ready && signedIn) return <Navigate to="/shop" replace />;
  const redirectTo = location.state?.from || "/shop";
  return (
    <Shell title="Create your Printora account." description="Choose Google or set up an email and password stored securely with your Printora account.">
      <div className="w-full max-w-sm space-y-6">
        <section>
          <p className="mb-3 text-center text-sm font-medium">Continue with Google</p>
          <GoogleOption enabled={googleEnabled} />
        </section>
        <div className="flex items-center gap-3 text-xs text-charcoal/45"><span className="h-px flex-1 bg-line" />OR CREATE WITH EMAIL<span className="h-px flex-1 bg-line" /></div>
        <EmailRegisterForm refreshCustomer={refreshCustomer} redirectTo={redirectTo} />
        <p className="text-center text-sm text-charcoal/60">Already have an account? <Link to="/sign-in" className="font-medium text-charcoal underline">Sign in</Link></p>
      </div>
    </Shell>
  );
}
