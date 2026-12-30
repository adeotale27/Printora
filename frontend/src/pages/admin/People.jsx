import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Download } from "lucide-react";
import { API, adminApi, errMsg, fmtBase, fmtDate, toMajor, toMinor } from "@/lib/api";
import { MediaImg } from "@/components/store/MediaImg";
import { Card, Check, Field, Input, MediaPicker, PageHeader, Pill, Table, Textarea } from "@/components/admin/ui";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const useAdminQ = (key, url, params) => useQuery({ queryKey: ["admin", key, params], queryFn: () => adminApi.get(url, { params }).then((r) => r.data) });

export function Categories() {
  const qc = useQueryClient();
  const { data } = useAdminQ("categories", "/categories");
  const [edit, setEdit] = useState(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "categories"] });
  const save = async () => {
    try { edit.id ? await adminApi.put(`/categories/${edit.id}`, edit) : await adminApi.post("/categories", edit); toast.success("Category saved"); setEdit(null); refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const move = async (i, d) => { const ids = data.map((c) => c.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; await adminApi.post("/categories/reorder", { ids }); refresh(); };
  const del = async (c) => { if (!window.confirm(`Delete ${c.name}?`)) return; try { await adminApi.delete(`/categories/${c.id}`); refresh(); toast.success("Deleted"); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div>
      <PageHeader title="Categories"><button className="btn-dark py-2" data-testid="admin-category-create-button" onClick={() => setEdit({ name: "", slug: "", description: "", image_media_id: null, active: true, sort_order: data?.length || 0 })}><Plus className="h-4 w-4" /> Add category</button></PageHeader>
      <Table head={["Order", "", "Name", "Products", "Status", ""]} testid="admin-categories-table">
        {data?.map((c, i) => (
          <tr key={c.id} data-testid={`admin-category-row-${c.slug}`}>
            <td className="px-4 py-2"><button aria-label="Up" disabled={!i} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button><button aria-label="Down" disabled={i === data.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button></td>
            <td className="px-4 py-2"><MediaImg id={c.image_media_id} alt="" className="h-10 w-10 rounded" /></td>
            <td className="px-4 py-2 font-medium">{c.name}<p className="text-xs font-normal text-charcoal/50">{c.description}</p></td>
            <td className="px-4 py-2">{c.product_count}</td><td className="px-4 py-2"><Pill s={c.active ? "active" : "paused"} /></td>
            <td className="px-4 py-2 text-right"><button className="mr-3 text-xs underline" onClick={() => setEdit(c)} data-testid={`admin-category-edit-${c.slug}`}>Edit</button><button className="text-xs text-red-700 underline" onClick={() => del(c)}>Delete</button></td>
          </tr>))}
      </Table>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="bg-ivory" data-testid="admin-category-dialog"><DialogTitle>{edit?.id ? "Edit category" : "New category"}</DialogTitle>
          {edit && <div className="space-y-3">
            <Field label="Name"><Input data-testid="admin-category-name-input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Slug"><Input value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value })} /></Field>
            <Field label="Description"><Textarea value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="Image"><MediaPicker purpose="category" value={edit.image_media_id} onChange={(v) => setEdit({ ...edit, image_media_id: v })} testid="admin-category-image" /></Field>
            <Check label="Active" checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} />
            <button className="btn-dark w-full" onClick={save} data-testid="admin-category-save-button">Save</button></div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const STATUSES = [["new", "New"], ["contacted", "Contacted"], ["in_discussion", "In Discussion"], ["confirmed", "Confirmed"], ["closed", "Closed"]];

const EnquiryPanel = ({ e, onDone }) => {
  const [status, setStatus] = useState(e.status);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const save = async () => {
    try {
      await adminApi.patch(`/enquiries/${e.id}`, { status, note: note || null, confirmed_amount_minor: status === "confirmed" && amount ? toMinor(amount) : null, confirmed_currency: e.canonical_price.currency });
      toast.success("Enquiry updated"); setNote(""); onDone();
    } catch (err) { toast.error(errMsg(err)); }
  };
  const raw = (e.customer_phone || "").replace(/\D/g, "");
  const digits = raw.length === 10 ? `91${raw}` : raw;
  const wa = digits && `https://wa.me/${digits}?text=${encodeURIComponent(`Hi ${e.customer_name || ""}, regarding your Printora enquiry ${e.reference}`)}`;
  return (
    <div className="space-y-4 text-sm" data-testid="admin-enquiry-panel">
      <div className="rounded border border-line bg-white p-3"><p className="font-medium">{e.product_name} × {e.quantity}</p><p className="text-charcoal/60">SKU {e.sku}{e.variant ? ` · ${e.variant.name}` : ""}{Object.entries(e.options || {}).map(([k, v]) => ` · ${k}: ${v}`)}</p>
        <p>Displayed: {e.displayed_price?.formatted} ({e.display_currency}) · Canonical {fmtBase(e.canonical_price.amount_minor, e.canonical_price.currency)}</p>
        {e.applied_discount && <p className="text-olive">Discount: {e.applied_discount.percent}% ({e.applied_discount.source}){e.campaign ? ` · ${e.campaign.name}` : ""}</p>}
        {e.coupon && <p className="text-olive">Coupon requested: {e.coupon.code} (−{fmtBase(e.coupon.requested_discount_minor, e.canonical_price.currency)}, pending your confirmation)</p>}
        {e.message && <p className="mt-2 italic">“{e.message}”</p>}</div>
      <div className="rounded border border-line bg-white p-3"><p className="font-medium">{e.customer_name}</p><p className="text-charcoal/60">{e.customer_email}</p>{e.customer_phone && <p data-testid="admin-enquiry-phone">WhatsApp: {e.customer_phone}</p>}</div>
      <Field label="Status"><select data-testid="admin-enquiry-status-select" className="admin-input" value={status} onChange={(ev) => setStatus(ev.target.value)}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      {status === "confirmed" && !e.confirmed_sale && <Field label={`Confirmed total (${e.canonical_price.currency})`} hint="Recorded as a confirmed sale for revenue reporting. Leave blank if not agreed yet."><Input type="number" step="0.01" data-testid="admin-enquiry-confirmed-amount" value={amount} onChange={(ev) => setAmount(ev.target.value)} /></Field>}
      {e.confirmed_sale && <p className="text-olive">Confirmed sale: {fmtBase(e.confirmed_sale.amount_minor, e.confirmed_sale.currency)}</p>}
      <Field label="Internal note"><Textarea rows={3} data-testid="admin-enquiry-note-input" value={note} onChange={(ev) => setNote(ev.target.value)} /></Field>
      <div className="flex gap-2"><button className="btn-dark flex-1 py-2" onClick={save} data-testid="admin-enquiry-save-button">Save</button>
        {wa && <a className="btn-line py-2" href={wa} target="_blank" rel="noopener noreferrer" data-testid="admin-whatsapp-reply-button">Reply</a>}</div>
      <ul className="space-y-2">{(e.notes || []).map((n) => <li key={n.id} className="rounded bg-cream p-2 text-xs"><p>{n.text}</p><p className="text-charcoal/50">{n.by} · {fmtDate(n.at)}</p></li>)}</ul>
    </div>
  );
};

export function Enquiries() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(1);
  const [sel, setSel] = useState(null); const [tab, setTab] = useState("enquiries");
  const qc = useQueryClient();
  const { data, refetch } = useAdminQ("enquiries", "/enquiries", { q, status, page });
  const msgs = useAdminQ("contact", "/contact-messages");
  const exportCsv = async () => {
    const r = await adminApi.get("/enquiries/export.csv", { params: { q, status }, responseType: "blob" });
    const url = URL.createObjectURL(r.data); const a = document.createElement("a"); a.href = url; a.download = "printora-enquiries.csv"; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div>
      <PageHeader title="Enquiries" sub="WhatsApp enquiries are not orders until you confirm them.">
        <button className="btn-line py-2" onClick={exportCsv} data-testid="admin-enquiries-export"><Download className="h-4 w-4" /> Export CSV</button></PageHeader>
      <div className="mb-4 flex gap-2"><button onClick={() => setTab("enquiries")} className={`rounded-full px-4 py-1.5 text-sm ${tab === "enquiries" ? "bg-charcoal text-ivory" : "border border-line"}`}>Enquiries</button>
        <button onClick={() => setTab("contact")} className={`rounded-full px-4 py-1.5 text-sm ${tab === "contact" ? "bg-charcoal text-ivory" : "border border-line"}`} data-testid="admin-contact-tab">Contact messages</button></div>
      {tab === "contact" ? <div className="space-y-2">{msgs.data?.map((m) => <Card key={m.id}><div className="flex flex-wrap items-start justify-between gap-2"><p className="font-medium">{m.name} · <a className="text-charcoal/60 underline" href={`mailto:${m.email}`}>{m.email}</a></p><Pill s={m.status === "replied" ? "contacted" : m.status} /></div><p className="mt-1 whitespace-pre-line text-sm">{m.message}</p>
        <div className="mt-2 flex items-center gap-3 text-xs"><span className="text-charcoal/50">{fmtDate(m.created_at)}</span>{["replied", "closed", "new"].filter((s) => s !== m.status).map((s) => <button key={s} className="underline" data-testid={`admin-contact-mark-${s}-${m.id}`} onClick={async () => { try { await adminApi.patch(`/contact-messages/${m.id}`, { status: s }); toast.success(`Marked ${s}`); msgs.refetch(); } catch (err) { toast.error(errMsg(err)); } }}>Mark {s}</button>)}</div></Card>)}{!msgs.data?.length && <p className="text-sm text-charcoal/60">No messages.</p>}</div> : <>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="admin-input max-w-xs" placeholder="Search ref, product, customer" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} data-testid="admin-enquiries-search" />
        {[["", "All"], ...STATUSES].map(([v, l]) => <button key={v} onClick={() => { setStatus(v); setPage(1); }} data-testid={`admin-enquiries-filter-${v || "all"}`} className={`rounded-full px-3 py-1.5 text-xs ${status === v ? "bg-charcoal text-ivory" : "border border-line bg-white"}`}>{l}{v && data ? ` (${data.counts[v]})` : ""}</button>)}
      </div>
      <Table head={["Ref", "Date", "Customer", "Product", "Price", "Status"]} testid="admin-enquiries-table">
        {data?.items.map((e) => (
          <tr key={e.id} className="cursor-pointer hover:bg-cream/40" onClick={() => setSel(e)} data-testid={`admin-enquiry-row-${e.reference}`}>
            <td className="px-4 py-2 font-mono text-xs">{e.reference}</td><td className="px-4 py-2 text-xs">{fmtDate(e.created_at)}</td>
            <td className="px-4 py-2">{e.customer_name}<p className="text-xs text-charcoal/50">{e.customer_email}</p></td>
            <td className="px-4 py-2">{e.product_name} × {e.quantity}</td><td className="px-4 py-2">{e.displayed_price?.formatted}</td><td className="px-4 py-2"><Pill s={e.status} /></td></tr>))}
      </Table>
      {data && !data.items.length && <p className="mt-4 text-sm text-charcoal/60" data-testid="admin-enquiries-empty">No enquiries.</p>}
      {data?.pages > 1 && <div className="mt-4 flex gap-2">{Array.from({ length: data.pages }).map((_, i) => <button key={i} onClick={() => setPage(i + 1)} className={`h-8 w-8 rounded text-sm ${page === i + 1 ? "bg-charcoal text-ivory" : "border border-line"}`}>{i + 1}</button>)}</div>}
      </>}
      <Sheet open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <SheetContent className="w-full overflow-y-auto bg-ivory sm:max-w-md"><SheetTitle>Enquiry {sel?.reference}</SheetTitle>
          {sel && <EnquiryPanel key={sel.id} e={sel} onDone={async () => { const r = await refetch(); setSel(r.data.items.find((x) => x.id === sel.id) || null); qc.invalidateQueries({ queryKey: ["admin", "dashboard"] }); }} />}</SheetContent>
      </Sheet>
    </div>
  );
}

export function Customers() {
  const [q, setQ] = useState(""); const [sel, setSel] = useState(null);
  const { data, refetch } = useAdminQ("customers", "/customers", { q });
  const detail = useQuery({ queryKey: ["admin", "customer", sel], enabled: !!sel, queryFn: () => adminApi.get(`/customers/${sel}`).then((r) => r.data) });
  const toggle = async (u) => { await adminApi.patch(`/customers/${u.id}`, { status: u.status === "blocked" ? "active" : "blocked" }); refetch(); detail.refetch(); };
  return (
    <div>
      <PageHeader title="Customers" sub="Customers who signed in with Google." />
      <input className="admin-input mb-4 max-w-xs" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-customers-search" />
      <Table head={["Name", "Email", "Sign-in", "Registered", "Enquiries", "Status"]} testid="admin-customers-table">
        {data?.items.map((u) => <tr key={u.id} className="cursor-pointer hover:bg-cream/40" onClick={() => setSel(u.id)}><td className="px-4 py-2 font-medium">{u.name || "—"}</td><td className="px-4 py-2">{u.email}</td><td className="px-4 py-2 text-xs">{u.provider === "google" ? "Google" : u.provider === "email" ? "Email" : "Legacy"}</td><td className="px-4 py-2 text-xs">{fmtDate(u.created_at)}</td><td className="px-4 py-2">{u.enquiry_count}</td><td className="px-4 py-2"><Pill s={u.status} /></td></tr>)}
      </Table>
      {data && !data.items.length && <p className="mt-4 text-sm text-charcoal/60">No customers yet.</p>}
      <Sheet open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <SheetContent className="w-full overflow-y-auto bg-ivory sm:max-w-md"><SheetTitle>{detail.data?.name || "Customer"}</SheetTitle>
          {detail.data && <div className="mt-4 space-y-4 text-sm"><p>{detail.data.email}</p><p className="text-xs text-charcoal/50">Since {fmtDate(detail.data.created_at)}</p>
            <button className="btn-line py-2" onClick={() => toggle(detail.data)} data-testid="admin-customer-toggle-status">{detail.data.status === "blocked" ? "Unblock" : "Block"} customer</button>
            <h3 className="font-medium">Enquiries</h3>{detail.data.enquiries.map((e) => <div key={e.id} className="flex justify-between rounded bg-white p-2"><span>{e.product_name} × {e.quantity}</span><Pill s={e.status} /></div>)}</div>}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export { toMajor, API };
