import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg, fmtDate } from "@/lib/api";
import { useSite } from "@/context/SiteContext";
import { useCustomer } from "@/lib/customerAuth";
import { MediaImg } from "@/components/store/MediaImg";

const Page = ({ eyebrow, title, children, testid }) => (
  <div className="container-x max-w-4xl py-12 sm:py-20" data-testid={testid}>
    <p className="eyebrow mb-3">{eyebrow}</p><h1 className="font-serif text-4xl italic sm:text-5xl">{title}</h1>
    <div className="mt-10 space-y-8">{children}</div>
  </div>
);

export function About() {
  const { content } = useSite();
  const a = content.about;
  return (
    <Page eyebrow="About" title="Thoughtful objects, made layer by layer." testid="about-page">
      <MediaImg id={a.image_media_id} size="large" alt="Printora studio objects" className="aspect-[16/9] w-full rounded-md" />
      {[["Our story", a.story], ["Design philosophy", a.philosophy], ["Manufacturing", a.manufacturing], ["Materials", a.materials], ["Quality standards", a.quality]].map(([t, v]) => v && (
        <section key={t} className="grid gap-3 border-t border-line pt-6 sm:grid-cols-3"><h2 className="font-medium">{t}</h2><p className="whitespace-pre-line text-charcoal/75 sm:col-span-2">{v}</p></section>
      ))}
    </Page>
  );
}

export function Contact() {
  const { settings } = useSite();
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [sent, setSent] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/public/contact", form); setSent(true); } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <Page eyebrow="Contact" title="Talk to the studio." testid="contact-page">
      <div className="grid gap-10 md:grid-cols-2">
        <div className="space-y-4 text-sm">
          {settings.whatsapp_number && <a className="btn-dark" href={`https://wa.me/${settings.whatsapp_number.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" data-testid="contact-whatsapp-link">Message on WhatsApp</a>}
          {settings.email && <p>Email: <a className="underline" href={`mailto:${settings.email}`}>{settings.email}</a></p>}
          {Object.entries(settings.social || {}).filter(([, v]) => v).map(([k, v]) => <p key={k} className="capitalize"><a className="underline" href={v} target="_blank" rel="noopener noreferrer">{k}</a></p>)}
          {!settings.whatsapp_number && !settings.email && <p className="text-charcoal/60">Contact details will be published soon. Use the form to reach us.</p>}
        </div>
        {sent ? <p className="rounded-md bg-cream p-6" data-testid="contact-success">Thank you — your message has been received.</p> : (
          <form onSubmit={submit} className="space-y-3">
            <label className="block text-sm">Name<input required data-testid="contact-name-input" className="admin-input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="block text-sm">Email<input required type="email" data-testid="contact-email-input" className="admin-input mt-1" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            <label className="block text-sm">Message<textarea required minLength={5} rows={5} data-testid="contact-message-input" className="admin-input mt-1" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></label>
            <button className="btn-dark" data-testid="contact-submit-button">Send message</button>
          </form>
        )}
      </div>
    </Page>
  );
}

export function Policy({ kind }) {
  const { content } = useSite();
  return <Page eyebrow="Legal" title={kind === "privacy" ? "Privacy Policy" : "Terms & Conditions"} testid={`policy-${kind}`}><p className="whitespace-pre-line text-charcoal/75">{content.policies?.[kind]}</p></Page>;
}

const STATUS = { new: "New", contacted: "Contacted", in_discussion: "In discussion", confirmed: "Confirmed", closed: "Closed" };
export function Account() {
  const { user, signOut } = useCustomer();
  const { data, isLoading } = useQuery({ queryKey: ["catalog", "my-enquiries"], queryFn: () => api.get("/account/enquiries").then((r) => r.data) });
  const me = useQuery({ queryKey: ["catalog", "me"], queryFn: () => api.get("/account/me").then((r) => r.data) });
  return (
    <Page eyebrow="Account" title={`Hello${user?.name ? `, ${user.name.split(" ")[0]}` : ""}.`} testid="account-page">
      <section className="card-flat flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-4">{user?.avatar && <img src={user.avatar} alt="" className="h-12 w-12 rounded-full" />}
          <div><p className="font-medium" data-testid="account-name">{user?.name || me.data?.name}</p><p className="text-sm text-charcoal/60" data-testid="account-email">{user?.email || me.data?.email}</p>
            {me.data?.created_at && <p className="text-xs text-charcoal/50">Member since {fmtDate(me.data.created_at)}</p>}</div></div>
        <button onClick={signOut} className="btn-line" data-testid="account-signout-button">Sign out</button>
      </section>
      <section><h2 className="mb-4 text-xl font-medium">Enquiry history</h2>
        {isLoading ? <div className="h-24 animate-pulse rounded-md bg-cream" /> : !data?.length ? <p className="text-charcoal/60" data-testid="account-no-enquiries">No enquiries yet. <Link to="/shop" className="underline">Browse the collection</Link>.</p> : (
          <ul className="divide-y divide-line rounded-md border border-line bg-white" data-testid="account-enquiry-list">
            {data.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                <div><p className="font-medium">{e.product_name} × {e.quantity}</p><p className="text-xs text-charcoal/50">{e.reference} · {fmtDate(e.created_at)} · {e.displayed_price?.formatted} each</p></div>
                <span className="rounded-full bg-cream px-3 py-1 text-xs">{STATUS[e.status]}</span>
              </li>
            ))}
          </ul>
        )}</section>
    </Page>
  );
}

export function Journal() {
  const { data, isLoading } = useQuery({ queryKey: ["articles"], queryFn: () => api.get("/public/articles").then((r) => r.data) });
  return (
    <Page eyebrow="Journal" title="Notes from the studio." testid="journal-page">
      {isLoading ? <div className="h-40 animate-pulse rounded-md bg-cream" /> : !data?.length ? <p className="text-charcoal/60">No articles published yet.</p> : (
        <div className="grid gap-8 sm:grid-cols-2">{data.map((a) => (
          <Link key={a.id} to={`/journal/${a.slug}`} className="group" data-testid={`journal-card-${a.slug}`}><MediaImg id={a.cover_media_id} alt={a.title} className="aspect-[4/3] w-full rounded-md" />
            <p className="mt-3 text-xs text-charcoal/50">{fmtDate(a.published_at)}</p><h2 className="mt-1 text-lg font-medium group-hover:underline">{a.title}</h2><p className="mt-1 text-sm text-charcoal/60">{a.excerpt}</p></Link>
        ))}</div>
      )}
    </Page>
  );
}

export function Article() {
  const { slug } = useParams();
  const { data, isError } = useQuery({ queryKey: ["article", slug], queryFn: () => api.get(`/public/articles/${slug}`).then((r) => r.data) });
  if (isError) return <Page eyebrow="Journal" title="Article not found" testid="article-not-found" />;
  if (!data) return <div className="container-x py-24" />;
  return (
    <Page eyebrow={fmtDate(data.published_at)} title={data.title} testid="article-page">
      <MediaImg id={data.cover_media_id} size="large" alt={data.title} className="aspect-[16/9] w-full rounded-md" />
      <div className="space-y-5 text-lg leading-relaxed text-charcoal/80">{data.body.split(/\n{2,}/).map((para, i) => <p key={i} className="whitespace-pre-line">{para}</p>)}</div>
    </Page>
  );
}
