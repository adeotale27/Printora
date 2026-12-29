import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { adminApi, errMsg, fmtBase, fmtDate, toMajor, toMinor } from "@/lib/api";
import { Card, Check, Field, Input, MediaPicker, PageHeader, Pill, Table, Textarea, fromLocalInput, toLocalInput } from "@/components/admin/ui";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const useLists = () => ({
  products: useQuery({ queryKey: ["admin", "products-all"], queryFn: () => adminApi.get("/products", { params: { page_size: 100 } }).then((r) => r.data.items) }),
  cats: useQuery({ queryKey: ["admin", "categories"], queryFn: () => adminApi.get("/categories").then((r) => r.data) }),
});

const MultiPick = ({ items, value, onChange, label, testid }) => (
  <Field label={label}><div className="max-h-40 space-y-1 overflow-y-auto rounded border border-line bg-white p-2" data-testid={testid}>
    {items.map((i) => <Check key={i.id} label={i.name} checked={value.includes(i.id)} onChange={(c) => onChange(c ? [...value, i.id] : value.filter((x) => x !== i.id))} />)}
  </div></Field>
);

const NEW_CAMP = { name: "", description: "", banner_text: "", banner_media_id: null, cta_label: "Shop the sale", starts_at: "", ends_at: "", scope: "all",
  product_ids: [], category_ids: [], excluded_product_ids: [], discount_type: "percentage", discount_value: "", paused: false };

export function Campaigns() {
  const qc = useQueryClient();
  const { products, cats } = useLists();
  const { data } = useQuery({ queryKey: ["admin", "campaigns"], queryFn: () => adminApi.get("/campaigns").then((r) => r.data) });
  const [edit, setEdit] = useState(null);
  const [preview, setPreview] = useState(null);
  const body = (c) => ({ ...c, starts_at: fromLocalInput(c.starts_at), ends_at: fromLocalInput(c.ends_at),
    discount_value: c.discount_type === "percentage" ? Number(c.discount_value) : toMinor(c.discount_value) });
  const open = (c) => { setPreview(null); setEdit(c ? { ...c, starts_at: toLocalInput(c.starts_at), ends_at: toLocalInput(c.ends_at), discount_value: c.discount_type === "percentage" ? c.discount_value : toMajor(c.discount_value) } : NEW_CAMP); };
  const doPreview = async () => { try { setPreview((await adminApi.post("/campaigns/preview", body(edit))).data); } catch (e) { toast.error(errMsg(e)); } };
  const save = async () => {
    try { edit.id ? await adminApi.put(`/campaigns/${edit.id}`, body(edit)) : await adminApi.post("/campaigns", body(edit)); toast.success("Campaign saved"); setEdit(null); qc.invalidateQueries({ queryKey: ["admin"] }); } catch (e) { toast.error(errMsg(e)); }
  };
  const run = async (fn, ok) => { try { await fn(); toast.success(ok); qc.invalidateQueries({ queryKey: ["admin", "campaigns"] }); } catch (e) { toast.error(errMsg(e)); } };
  const togglePause = (c) => run(() => adminApi.put(`/campaigns/${c.id}`, { ...c, paused: !c.paused }), c.paused ? "Campaign resumed" : "Campaign paused");
  const del = (c) => window.confirm(`Delete ${c.name}?`) && run(() => adminApi.delete(`/campaigns/${c.id}`), "Campaign deleted");
  const set = (k, v) => setEdit((e) => ({ ...e, [k]: v }));
  return (
    <div>
      <PageHeader title="Sale campaigns" sub="Scheduled campaigns start and end automatically."><button className="btn-dark py-2" onClick={() => open(null)} data-testid="admin-campaign-create-button"><Plus className="h-4 w-4" /> New campaign</button></PageHeader>
      <Table head={["Name", "Discount", "Window", "Scope", "Status", ""]} testid="admin-campaigns-table">
        {data?.map((c) => <tr key={c.id} data-testid={`admin-campaign-row-${c.id}`}><td className="px-4 py-2 font-medium">{c.name}</td>
          <td className="px-4 py-2">{c.discount_type === "percentage" ? `${c.discount_value}%` : fmtBase(c.discount_value)}</td>
          <td className="px-4 py-2 text-xs">{fmtDate(c.starts_at)} → {fmtDate(c.ends_at)}</td><td className="px-4 py-2 capitalize">{c.scope}</td><td className="px-4 py-2"><Pill s={c.status} testid={`admin-campaign-status-${c.id}`} /></td>
          <td className="px-4 py-2 text-right text-xs"><button className="mr-3 underline" onClick={() => open(c)}>Edit</button><button className="mr-3 underline" onClick={() => togglePause(c)} data-testid={`admin-campaign-pause-${c.id}`}>{c.paused ? "Resume" : "Pause"}</button><button className="text-red-700 underline" onClick={() => del(c)}>Delete</button></td></tr>)}
      </Table>
      {data && !data.length && <p className="mt-4 text-sm text-charcoal/60">No campaigns yet.</p>}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto bg-ivory" data-testid="admin-campaign-dialog"><DialogTitle>{edit?.id ? "Edit campaign" : "New campaign"}</DialogTitle>
          {edit && <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2"><Input data-testid="admin-campaign-name-input" value={edit.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={edit.description} onChange={(e) => set("description", e.target.value)} /></Field>
            <Field label="Starts"><Input type="datetime-local" data-testid="admin-campaign-start-input" value={edit.starts_at} onChange={(e) => set("starts_at", e.target.value)} /></Field>
            <Field label="Ends"><Input type="datetime-local" data-testid="admin-campaign-end-input" value={edit.ends_at} onChange={(e) => set("ends_at", e.target.value)} /></Field>
            <Field label="Discount type"><select className="admin-input" value={edit.discount_type} onChange={(e) => set("discount_type", e.target.value)} data-testid="admin-campaign-type-select"><option value="percentage">Percentage</option><option value="fixed">Fixed amount (base currency)</option></select></Field>
            <Field label="Value"><Input type="number" step="0.01" data-testid="admin-campaign-value-input" value={edit.discount_value} onChange={(e) => set("discount_value", e.target.value)} /></Field>
            <Field label="Applies to"><select className="admin-input" value={edit.scope} onChange={(e) => set("scope", e.target.value)} data-testid="admin-campaign-scope-select"><option value="all">All eligible products</option><option value="products">Selected products</option><option value="categories">Selected categories</option></select></Field>
            <Field label="CTA label"><Input value={edit.cta_label} onChange={(e) => set("cta_label", e.target.value)} /></Field>
            {edit.scope === "products" && <MultiPick label="Products" items={products.data || []} value={edit.product_ids} onChange={(v) => set("product_ids", v)} testid="admin-campaign-products" />}
            {edit.scope === "categories" && <MultiPick label="Categories" items={cats.data || []} value={edit.category_ids} onChange={(v) => set("category_ids", v)} />}
            <MultiPick label="Excluded products" items={products.data || []} value={edit.excluded_product_ids} onChange={(v) => set("excluded_product_ids", v)} />
            <Field label="Banner image" className="sm:col-span-2"><MediaPicker purpose="campaign" value={edit.banner_media_id} onChange={(v) => set("banner_media_id", v)} testid="admin-campaign-banner" /></Field>
            <div className="flex gap-2 sm:col-span-2"><button className="btn-line flex-1 py-2" onClick={doPreview} data-testid="admin-campaign-preview-button">Preview affected products</button><button className="btn-dark flex-1 py-2" onClick={save} data-testid="admin-campaign-save-button">Save campaign</button></div>
            {preview && <div className="sm:col-span-2" data-testid="admin-campaign-preview">
              <p className="mb-2 text-sm font-medium">{preview.count} products affected</p>
              {preview.overlapping_campaigns.length > 0 && <p className="mb-2 text-xs text-[#82501F]">Overlaps with: {preview.overlapping_campaigns.map((c) => c.name).join(", ")}. Discounts don't stack — the larger saving applies.</p>}
              <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">{preview.products.map((p) => <li key={p.id} className="flex justify-between rounded bg-white p-2"><span>{p.name} {p.own_discount && <span className="text-[#82501F]">(own discount)</span>}</span><span>{p.price.formatted} {p.price.original_formatted && <s className="text-charcoal/40">{p.price.original_formatted}</s>}</span></li>)}</ul></div>}
          </div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const NEW_COUPON = { code: "", type: "percentage", value: "", starts_at: "", ends_at: "", min_order: "", usage_limit: 0, per_customer_limit: 0, product_ids: [], category_ids: [], active: true };

export function Coupons() {
  const qc = useQueryClient();
  const { products, cats } = useLists();
  const { data } = useQuery({ queryKey: ["admin", "coupons"], queryFn: () => adminApi.get("/coupons").then((r) => r.data) });
  const [edit, setEdit] = useState(null);
  const set = (k, v) => setEdit((e) => ({ ...e, [k]: v }));
  const save = async () => {
    const b = { ...edit, value: edit.type === "percentage" ? Number(edit.value) : toMinor(edit.value), min_order_minor: toMinor(edit.min_order) || 0,
      starts_at: fromLocalInput(edit.starts_at), ends_at: fromLocalInput(edit.ends_at), usage_limit: Number(edit.usage_limit || 0), per_customer_limit: Number(edit.per_customer_limit || 0) };
    try { edit.id ? await adminApi.put(`/coupons/${edit.id}`, b) : await adminApi.post("/coupons", b); toast.success("Coupon saved"); setEdit(null); qc.invalidateQueries({ queryKey: ["admin", "coupons"] }); } catch (e) { toast.error(errMsg(e)); }
  };
  const open = (c) => setEdit(c ? { ...c, value: c.type === "percentage" ? c.value : toMajor(c.value), min_order: toMajor(c.min_order_minor), starts_at: toLocalInput(c.starts_at), ends_at: toLocalInput(c.ends_at) } : NEW_COUPON);
  return (
    <div>
      <PageHeader title="Coupons" sub="Coupons are recorded as a requested discount on enquiries, confirmed by you."><button className="btn-dark py-2" onClick={() => open(null)} data-testid="admin-coupon-create-button"><Plus className="h-4 w-4" /> New coupon</button></PageHeader>
      <Table head={["Code", "Discount", "Used", "Validity", "Status", ""]} testid="admin-coupons-table">
        {data?.filter((c) => !c.archived).map((c) => <tr key={c.id}><td className="px-4 py-2 font-mono">{c.code}</td><td className="px-4 py-2">{c.type === "percentage" ? `${c.value}%` : fmtBase(c.value)}</td>
          <td className="px-4 py-2">{c.used_count}{c.usage_limit ? ` / ${c.usage_limit}` : ""}</td><td className="px-4 py-2 text-xs">{c.starts_at ? fmtDate(c.starts_at) : "Any time"} → {c.ends_at ? fmtDate(c.ends_at) : "No end"}</td>
          <td className="px-4 py-2"><Pill s={c.active ? "active" : "paused"} /></td><td className="px-4 py-2 text-right text-xs"><button className="mr-3 underline" onClick={() => open(c)}>Edit</button><button className="text-red-700 underline" data-testid={`admin-coupon-archive-${c.code}`} onClick={async () => { if (!window.confirm(`Archive coupon ${c.code}?`)) return; try { await adminApi.delete(`/coupons/${c.id}`); toast.success("Coupon archived"); qc.invalidateQueries({ queryKey: ["admin", "coupons"] }); } catch (e) { toast.error(errMsg(e)); } }}>Archive</button></td></tr>)}
      </Table>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto bg-ivory"><DialogTitle>{edit?.id ? "Edit coupon" : "New coupon"}</DialogTitle>
          {edit && <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Code"><Input data-testid="admin-coupon-code-input" value={edit.code} onChange={(e) => set("code", e.target.value.toUpperCase())} /></Field>
            <Field label="Type"><select className="admin-input" value={edit.type} onChange={(e) => set("type", e.target.value)}><option value="percentage">Percentage</option><option value="fixed">Fixed (base currency)</option></select></Field>
            <Field label="Value"><Input type="number" step="0.01" data-testid="admin-coupon-value-input" value={edit.value} onChange={(e) => set("value", e.target.value)} /></Field>
            <Field label="Minimum order"><Input type="number" step="0.01" value={edit.min_order} onChange={(e) => set("min_order", e.target.value)} /></Field>
            <Field label="Starts"><Input type="datetime-local" value={edit.starts_at} onChange={(e) => set("starts_at", e.target.value)} /></Field>
            <Field label="Ends"><Input type="datetime-local" value={edit.ends_at} onChange={(e) => set("ends_at", e.target.value)} /></Field>
            <Field label="Usage limit (0 = none)"><Input type="number" min="0" value={edit.usage_limit} onChange={(e) => set("usage_limit", e.target.value)} /></Field>
            <Field label="Per-customer limit (0 = none)"><Input type="number" min="0" value={edit.per_customer_limit} onChange={(e) => set("per_customer_limit", e.target.value)} /></Field>
            <MultiPick label="Eligible products (none = all)" items={products.data || []} value={edit.product_ids} onChange={(v) => set("product_ids", v)} />
            <MultiPick label="Eligible categories" items={cats.data || []} value={edit.category_ids} onChange={(v) => set("category_ids", v)} />
            <Check label="Active" checked={edit.active} onChange={(v) => set("active", v)} />
            <button className="btn-dark sm:col-span-2" onClick={save} data-testid="admin-coupon-save-button">Save coupon</button></div>}
        </DialogContent>
      </Dialog>
      <Card className="mt-6"><p className="text-xs text-charcoal/60">Phase 1 has no online checkout: a coupon never charges or discounts automatically. It's stored on the enquiry as a request for you to honour.</p></Card>
    </div>
  );
}
