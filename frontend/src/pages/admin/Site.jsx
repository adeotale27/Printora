import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { adminApi, errMsg, fmtDate } from "@/lib/api";
import { Card, Check, Field, Input, MediaPicker, PageHeader, Pill, Textarea } from "@/components/admin/ui";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export function Journal() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "articles"], queryFn: () => adminApi.get("/articles").then((r) => r.data) });
  const [edit, setEdit] = useState(null);
  const set = (k, v) => setEdit((e) => ({ ...e, [k]: v }));
  const save = async () => {
    try { edit.id ? await adminApi.put(`/articles/${edit.id}`, edit) : await adminApi.post("/articles", edit); toast.success("Article saved"); setEdit(null); qc.invalidateQueries({ queryKey: ["admin", "articles"] }); } catch (e) { toast.error(errMsg(e)); }
  };
  const del = async (a) => { if (!window.confirm(`Delete "${a.title}"?`)) return; try { await adminApi.delete(`/articles/${a.id}`); toast.success("Article deleted"); qc.invalidateQueries({ queryKey: ["admin", "articles"] }); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div>
      <PageHeader title="Journal" sub="Articles shown on the public Journal page."><button className="btn-dark py-2" data-testid="admin-article-create-button" onClick={() => setEdit({ title: "", slug: "", excerpt: "", body: "", cover_media_id: null, published: false })}><Plus className="h-4 w-4" /> New article</button></PageHeader>
      <div className="space-y-2" data-testid="admin-articles-list">{data?.map((a) => (
        <Card key={a.id}><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{a.title}</p><p className="text-xs text-charcoal/50">{a.published ? `Published ${fmtDate(a.published_at)}` : "Draft"}</p></div>
          <div className="flex items-center gap-3 text-xs"><Pill s={a.published ? "published" : "draft"} /><button className="underline" onClick={() => setEdit(a)} data-testid={`admin-article-edit-${a.slug}`}>Edit</button><button className="text-red-700 underline" onClick={() => del(a)}>Delete</button></div></div></Card>))}
        {data && !data.length && <p className="text-sm text-charcoal/60">No articles yet.</p>}</div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto bg-ivory" data-testid="admin-article-dialog"><DialogTitle>{edit?.id ? "Edit article" : "New article"}</DialogTitle>
          {edit && <div className="space-y-3">
            <Field label="Title"><Input data-testid="admin-article-title-input" value={edit.title} onChange={(e) => set("title", e.target.value)} /></Field>
            <Field label="Slug"><Input value={edit.slug} onChange={(e) => set("slug", e.target.value)} /></Field>
            <Field label="Excerpt"><Textarea rows={2} data-testid="admin-article-excerpt-input" value={edit.excerpt} onChange={(e) => set("excerpt", e.target.value)} /></Field>
            <Field label="Body" hint="Plain text; blank line starts a new paragraph."><Textarea rows={10} data-testid="admin-article-body-input" value={edit.body} onChange={(e) => set("body", e.target.value)} /></Field>
            <Field label="Cover image"><MediaPicker purpose="article" value={edit.cover_media_id} onChange={(v) => set("cover_media_id", v)} testid="admin-article-cover" /></Field>
            <Check label="Published" checked={edit.published} onChange={(v) => set("published", v)} testid="admin-article-published" />
            <button className="btn-dark w-full" onClick={save} data-testid="admin-article-save-button">Save article</button></div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const SECTIONS = ["featured", "new_arrivals", "bestsellers", "categories", "sale", "process", "story", "quality", "journal"];

export function Content() {
  const { data, refetch } = useQuery({ queryKey: ["admin", "content"], queryFn: () => adminApi.get("/content").then((r) => r.data) });
  const [c, setC] = useState(null);
  useEffect(() => { if (data) setC(data); }, [data]);
  if (!c) return <div className="h-40 animate-pulse rounded-md bg-cream" />;
  const setIn = (sec, k, v) => setC({ ...c, [sec]: { ...c[sec], [k]: v } });
  const setList = (sec, i, k, v) => setC({ ...c, [sec]: c[sec].map((x, j) => (j === i ? { ...x, [k]: v } : x)) });
  const save = async () => { try { await adminApi.put("/content", c); toast.success("Content published"); refetch(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div>
      <PageHeader title="Pages & content" sub="Everything here is live on the website once saved."><button className="btn-dark py-2" onClick={save} data-testid="admin-content-save-button">Save content</button></PageHeader>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Hero"><div className="space-y-3">
          <Field label="Eyebrow"><Input value={c.hero.eyebrow} onChange={(e) => setIn("hero", "eyebrow", e.target.value)} /></Field>
          <Field label="Headline"><Input data-testid="admin-content-hero-headline" value={c.hero.headline} onChange={(e) => setIn("hero", "headline", e.target.value)} /></Field>
          <Field label="Intro"><Textarea rows={3} value={c.hero.subtext} onChange={(e) => setIn("hero", "subtext", e.target.value)} /></Field>
          <Field label="Button label"><Input value={c.hero.cta_label} onChange={(e) => setIn("hero", "cta_label", e.target.value)} /></Field>
          <Field label="Hero image"><MediaPicker value={c.hero.image_media_id} onChange={(v) => setIn("hero", "image_media_id", v)} testid="admin-content-hero-image" /></Field></div></Card>
        <Card title="About & brand story"><div className="space-y-3">
          {[["story", "Brand story"], ["philosophy", "Design philosophy"], ["manufacturing", "Manufacturing process"], ["materials", "Materials"], ["quality", "Quality standards"]].map(([k, l]) => (
            <Field key={k} label={l}><Textarea rows={3} data-testid={`admin-content-about-${k}`} value={c.about[k]} onChange={(e) => setIn("about", k, e.target.value)} /></Field>))}
          <Field label="About image"><MediaPicker value={c.about.image_media_id} onChange={(v) => setIn("about", "image_media_id", v)} testid="admin-content-about-image" /></Field></div></Card>
        <Card title="Process steps"><div className="space-y-3">{c.process_steps.map((s, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-3"><Input value={s.title} onChange={(e) => setList("process_steps", i, "title", e.target.value)} /><Input className="sm:col-span-2" value={s.text} onChange={(e) => setList("process_steps", i, "text", e.target.value)} /></div>))}
          <Field label="Process image"><MediaPicker value={c.process_image_media_id} onChange={(v) => setC({ ...c, process_image_media_id: v })} testid="admin-content-process-image" /></Field></div></Card>
        <Card title="Quality points"><div className="space-y-3">{c.quality_points.map((s, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-3"><Input value={s.title} onChange={(e) => setList("quality_points", i, "title", e.target.value)} /><Input className="sm:col-span-2" value={s.text} onChange={(e) => setList("quality_points", i, "text", e.target.value)} /></div>))}</div></Card>
        <Card title="Home page sections"><div className="grid grid-cols-2 gap-3">{SECTIONS.map((k) => <Check key={k} label={k.replace("_", " ")} checked={c.home_sections[k]} onChange={(v) => setIn("home_sections", k, v)} testid={`admin-content-section-${k}`} />)}</div></Card>
        <Card title="Footer & SEO defaults"><div className="space-y-3">
          <Field label="Footer text"><Input value={c.footer.text} onChange={(e) => setIn("footer", "text", e.target.value)} /></Field>
          <Field label="Copyright name"><Input value={c.footer.copyright} onChange={(e) => setIn("footer", "copyright", e.target.value)} /></Field>
          <Field label="Default page title"><Input value={c.seo.title} onChange={(e) => setIn("seo", "title", e.target.value)} /></Field>
          <Field label="Default meta description"><Textarea rows={2} value={c.seo.description} onChange={(e) => setIn("seo", "description", e.target.value)} /></Field></div></Card>
        <Card title="Policies" className="xl:col-span-2"><div className="grid gap-3 md:grid-cols-2">
          <Field label="Privacy Policy" hint="Write your own policy; nothing is generated for you."><Textarea rows={8} data-testid="admin-content-privacy" value={c.policies.privacy} onChange={(e) => setIn("policies", "privacy", e.target.value)} /></Field>
          <Field label="Terms & Conditions"><Textarea rows={8} data-testid="admin-content-terms" value={c.policies.terms} onChange={(e) => setIn("policies", "terms", e.target.value)} /></Field></div></Card>
      </div>
    </div>
  );
}

export function Settings() {
  const { data, refetch } = useQuery({ queryKey: ["admin", "settings"], queryFn: () => adminApi.get("/settings").then((r) => r.data) });
  const [s, setS] = useState(null);
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  useEffect(() => { if (data) setS(data.settings); }, [data]);
  if (!s) return <div className="h-40 animate-pulse rounded-md bg-cream" />;
  const set = (k, v) => setS({ ...s, [k]: v });
  const save = async () => { try { await adminApi.put("/settings", s); toast.success("Settings saved"); refetch(); } catch (e) { toast.error(errMsg(e)); } };
  const refreshFx = async () => { try { await adminApi.post("/fx/refresh"); toast.success("Rates refreshed"); refetch(); } catch (e) { toast.error(errMsg(e)); } };
  const changePw = async () => { try { await adminApi.post("/auth/password", pw); toast.success("Password changed; other sessions signed out"); setPw({ current_password: "", new_password: "" }); } catch (e) { toast.error(errMsg(e)); } };
  const logoutAll = async () => { if (window.confirm("Sign out of every device, including this one?")) { await adminApi.post("/auth/logout-all"); window.location.assign("/admin/login"); } };
  const toggleCur = (c) => set("supported_currencies", s.supported_currencies.includes(c) ? s.supported_currencies.filter((x) => x !== c) : [...s.supported_currencies, c]);
  return (
    <div>
      <PageHeader title="Settings"><button className="btn-dark py-2" onClick={save} data-testid="admin-settings-save-button">Save settings</button></PageHeader>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Brand & contact"><div className="grid gap-3 sm:grid-cols-2">
          <Field label="Brand name"><Input data-testid="admin-settings-brand-name" value={s.brand_name} onChange={(e) => set("brand_name", e.target.value)} /></Field>
          <Field label="Tagline"><Input value={s.tagline} onChange={(e) => set("tagline", e.target.value)} /></Field>
          <Field label="WhatsApp business number" hint="With country code, e.g. +91 98765 43210"><Input data-testid="admin-settings-whatsapp" value={s.whatsapp_number} onChange={(e) => set("whatsapp_number", e.target.value)} /></Field>
          <Field label="Email"><Input type="email" value={s.email} onChange={(e) => set("email", e.target.value)} /></Field>
          {["instagram", "facebook", "pinterest", "youtube"].map((k) => <Field key={k} label={k[0].toUpperCase() + k.slice(1)}><Input placeholder="https://" value={s.social?.[k] || ""} onChange={(e) => set("social", { ...s.social, [k]: e.target.value })} /></Field>)}
          <Field label="Logo" className="sm:col-span-2"><MediaPicker purpose="brand" value={s.logo_media_id} onChange={(v) => set("logo_media_id", v)} testid="admin-settings-logo" /></Field></div></Card>
        <Card title="Currency & pricing"><div className="space-y-4">
          <Field label="Base currency"><select className="admin-input" data-testid="admin-settings-base-currency" value={s.base_currency} onChange={(e) => set("base_currency", e.target.value)}>{data.currencies.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <div><p className="mb-2 text-sm font-medium">Supported currencies</p><div className="flex flex-wrap gap-3">{data.currencies.map((c) => <Check key={c} label={c} checked={s.supported_currencies.includes(c)} onChange={() => toggleCur(c)} testid={`admin-settings-currency-${c.toLowerCase()}`} />)}</div></div>
          <Check label="Detect visitor country (approximate, server-side IP)" checked={s.geolocation_enabled} onChange={(v) => set("geolocation_enabled", v)} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Rounding"><select className="admin-input" data-testid="admin-settings-rounding" value={s.rounding.mode} onChange={(e) => set("rounding", { ...s.rounding, mode: e.target.value })}>
              <option value="none">No rounding</option><option value="whole">Nearest whole unit</option><option value="ninety_nine">.99 ending</option><option value="custom">Custom step</option></select></Field>
            {s.rounding.mode === "custom" && <Field label="Step (units)"><Input type="number" min="0.01" step="0.01" value={s.rounding.step} onChange={(e) => set("rounding", { ...s.rounding, step: Number(e.target.value) })} /></Field>}
            <Field label="Tax display"><select className="admin-input" value={s.tax_display.mode} onChange={(e) => set("tax_display", { ...s.tax_display, mode: e.target.value })}><option value="none">Don't mention tax</option><option value="inclusive">Prices include tax</option><option value="exclusive">Prices exclude tax</option></select></Field>
            <Field label="Tax note (optional)"><Input value={s.tax_display.note} onChange={(e) => set("tax_display", { ...s.tax_display, note: e.target.value })} /></Field>
            <Field label="Store timezone" hint="Used for campaigns, schedules and date display.">
              <select data-testid="admin-settings-timezone" className="admin-input" value={s.timezone} onChange={(e) => set("timezone", e.target.value)}>
                {(data.timezones || [s.timezone]).map((zone) => <option key={zone} value={zone}>{zone.replace("_", " ")}</option>)}
              </select>
            </Field>
            <Field label="FX refresh (hours)"><Input type="number" min="1" value={s.fx_refresh_hours} onChange={(e) => set("fx_refresh_hours", Number(e.target.value))} /></Field></div>
          <Check label="Allow product discounts and campaigns to stack" checked={s.allow_discount_stacking} onChange={(v) => set("allow_discount_stacking", v)} /></div></Card>
        <Card title="Exchange rates" action={<button className="btn-line px-3 py-1.5 text-xs" onClick={refreshFx} data-testid="admin-settings-fx-refresh">Refresh now</button>}>
          <p className="mb-3 text-xs text-charcoal/60">Provider: {s.fx_provider} · last fetched {fmtDate(data.rates_at)}. Value of 1 {s.base_currency} in each currency. A manual rate overrides the provider.</p>
          <div className="grid gap-2 sm:grid-cols-2">{s.supported_currencies.filter((c) => c !== s.base_currency).map((c) => (
            <Field key={c} label={`${c} (provider: ${data.rates[c] ? data.rates[c].toFixed(5) : "none"})`}><Input type="number" step="0.000001" min="0" placeholder="Manual override" data-testid={`admin-settings-manual-rate-${c.toLowerCase()}`} value={s.manual_rates?.[c] ?? ""}
              onChange={(e) => { const m = { ...s.manual_rates }; if (e.target.value) m[c] = Number(e.target.value); else delete m[c]; set("manual_rates", m); }} /></Field>))}</div></Card>
        <Card title="Store & media"><div className="space-y-3">
          <Check label="Maintenance mode (storefront shows a maintenance page)" checked={s.maintenance_mode} onChange={(v) => set("maintenance_mode", v)} testid="admin-settings-maintenance" />
          <p className="text-sm">Media storage: <b>Emergent Object Storage</b> (configured on the server).</p>
          <Field label="SEO title"><Input value={s.seo?.title || ""} onChange={(e) => set("seo", { ...s.seo, title: e.target.value })} /></Field>
          <Field label="SEO description"><Textarea rows={2} value={s.seo?.description || ""} onChange={(e) => set("seo", { ...s.seo, description: e.target.value })} /></Field></div></Card>
        <Card title="Security"><div className="space-y-3">
          <Field label="Current password"><Input type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
          <Field label="New password" hint="At least 8 characters, with upper and lower case letters and a digit"><Input type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-2"><button className="btn-dark py-2" onClick={changePw} disabled={!pw.current_password || !pw.new_password}>Change password</button>
            <button className="btn-line py-2" onClick={logoutAll} data-testid="admin-logout-all-button">Log out of all devices</button></div></div></Card>
      </div>
    </div>
  );
}
