import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Search } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import CustomPrintTimeline from "@/components/store/CustomPrintTimeline";

export default function TrackCustomPrintRequest() {
  const location = useLocation();
  const [reference, setReference] = useState(location.state?.reference || "");
  const [email, setEmail] = useState(location.state?.email || "");
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const lookup = useCallback(async (requestReference, requestEmail) => {
    setLoading(true);
    setError("");
    setRequest(null);
    try {
      const { data } = await api.post("/public/custom-print-requests/track", {
        reference: requestReference,
        email: requestEmail,
      });
      setRequest(data);
    } catch (issue) {
      setError(errMsg(issue));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const savedReference = location.state?.reference;
    const savedEmail = location.state?.email;
    if (!savedReference || !savedEmail) return;
    setReference(savedReference);
    setEmail(savedEmail);
    lookup(savedReference, savedEmail);
  }, [location.state?.reference, location.state?.email, lookup]);

  const submit = (event) => {
    event.preventDefault();
    lookup(reference.trim(), email.trim());
  };

  return (
    <div className="container-x max-w-3xl py-10 sm:py-16" data-testid="track-custom-print-page">
      <Link to="/request-a-print" className="mb-8 inline-flex items-center gap-2 text-sm text-charcoal/65 hover:text-charcoal">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to custom printing
      </Link>
      <p className="eyebrow mb-3">Custom print request</p>
      <h1 className="font-serif text-4xl sm:text-5xl">Track your request.</h1>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-charcoal/65">Enter the reference from your confirmation and the email address used for the request. Your progress is private to you.</p>

      <form onSubmit={submit} className="mt-8 grid gap-4 rounded-md border border-line bg-white p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-6">
        <label className="block text-sm font-medium">Request reference
          <input required minLength={5} maxLength={40} autoComplete="off" className="admin-input mt-1.5" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="CP-XXXXXXXXXXXXXXXX" data-testid="track-request-reference" />
        </label>
        <label className="block text-sm font-medium">Email used for the request
          <input required type="email" maxLength={254} autoComplete="email" className="admin-input mt-1.5" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" data-testid="track-request-email" />
        </label>
        <button type="submit" className="btn-dark justify-center gap-2 disabled:opacity-60" disabled={loading} data-testid="track-request-submit">
          <Search className="h-4 w-4" aria-hidden="true" />{loading ? "Checking…" : "View progress"}
        </button>
      </form>

      {error && <p role="alert" className="mt-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" data-testid="track-request-error">{error}</p>}
      {loading && <div className="mt-6 h-48 animate-pulse rounded-md bg-cream" aria-label="Loading request progress" />}
      {request && <div className="mt-6"><CustomPrintTimeline request={request} /></div>}
    </div>
  );
}
