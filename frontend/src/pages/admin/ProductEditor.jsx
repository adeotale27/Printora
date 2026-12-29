import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { adminApi, errMsg, fmtDate, toMajor, toMinor } from "@/lib/api";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, Check, Field, Input, PageHeader, Pill, Textarea, fromLocalInput, toLocalInput } from "@/components/admin/ui";
import { ImageManager } from "@/components/admin/ImageManager";
import { ColourPicker } from "@/components/admin/ColourPicker";

const EMPTY = { name: "", slug: "", sku: "", category_id: "", short_description: "", description: "", base_price: "", base_currency: "INR",
  compare_at: "", discount: { type: "none", value: "", starts_at: "", ends_at: "", paused: false, variant_ids: [] }, campaign_eligible: true,
  regional_prices: [], variants: [], material: "", dimensions: "", weight_grams: "", colours: "", finish: "", specifications: [],
  stock: 0, low_stock_threshold: 3, tags: "", featured: false, new_arrival: false, bestseller: false, seo: { title: "", description: "" }, status: "draft" };

const fromDoc = (p) => ({ ...EMPTY, ...p, category_id: p.category_id || "", base_price: toMajor(p.base_price_minor), compare_at: toMajor(p.compare_at_minor),
  discount: { ...EMPTY.discount, ...p.discount, value: p.discount?.type === "percentage" ? p.discount.value : toMajor(p.discount?.value),
    starts_at: toLocalInput(p.discount?.starts_at), ends_at: toLocalInput(p.discount?.ends_at) },
  regional_prices: (p.regional_prices || []).map((r) => ({ currency: r.currency, price: toMajor(r.price_minor), sale: toMajor(r.sale_price_minor), compare: toMajor(r.compare_at_minor) })),
  variants: (p.variants || []).map((v) => ({ ...v, price: toMajor(v.price_minor) })), colours: (p.colours || []).join(", "), tags: (p.tags || []).join(", "),
  weight_grams: p.weight_grams ?? "" });

const toBody = (f) => ({
  name: f.name, slug: f.slug, sku: f.sku, category_id: f.category_id || null, short_description: f.short_description, description: f.description,
  base_price_minor: toMinor(f.base_price), base_currency: f.base_currency, compare_at_minor: toMinor(f.compare_at),
  discount: { type: f.discount.type, value: f.discount.type === "percentage" ? Number(f.discount.value || 0) : toMinor(f.discount.value) || 0,
    starts_at: fromLocalInput(f.discount.starts_at), ends_at: fromLocalInput(f.discount.ends_at), paused: f.discount.paused, variant_ids: f.discount.variant_ids || [] },
  campaign_eligible: f.campaign_eligible,
  regional_prices: f.regional_prices.filter((r) => r.price).map((r) => ({ currency: r.currency, price_minor: toMinor(r.price), sale_price_minor: toMinor(r.sale), compare_at_minor: toMinor(r.compare) })),
  variants: f.variants.map((v) => ({ id: v.id, name: v.name, sku: v.sku || "", colour: v.colour || "", price_minor: toMinor(v.price), stock: Number(v.stock || 0) })),
  material: f.material, dimensions: f.dimensions, weight_grams: f.weight_grams === "" ? null : Number(f.weight_grams),
  colours: f.colours.split(",").map((s) => s.trim()).filter(Boolean), finish: f.finish, specifications: f.specifications.filter((s) => s.label),
  stock: Number(f.stock || 0), low_stock_threshold: Number(f.low_stock_threshold || 0), tags: f.tags.split(",").map((s) => s.trim()).filter(Boolean),
  featured: f.featured, new_arrival: f.new_arrival, bestseller: f.bestseller, seo: f.seo, status: f.status });

const PricePreview = ({ form, id }) => {
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!form.base_price) return;
    const t = setTimeout(() => adminApi.post("/pricing/preview", toBody(form), { params: { product_id: id || "" } })
      .then((r) => { setRes(r.data); setErr(""); }).catch((e) => setErr(errMsg(e))), 500);
    return () => clearTimeout(t);
  }, [form, id]);
  return (
    <Card title="Price preview (server-calculated)" className="mt-4">
      {err ? <p className="text-sm text-red-700" data-testid="admin-price-preview-error">{err}</p> : !res ? <p className="text-sm text-charcoal/50">Enter a base price.</p> : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="admin-price-preview">
          {res.prices.map((p) => (
            <div key={p.requested_currency} className="rounded border border-line p-3 text-sm" data-testid={`admin-price-preview-${p.requested_currency.toLowerCase()}`}>
              <p className="text-xs text-charcoal/50">{p.requested_currency} · {p.pricing_kind}{p.fallback ? " (no rate — base shown)" : ""}</p>
              <p className="font-display text-lg font-semibold">{p.formatted} {p.original_formatted && <span className="text-sm font-normal text-charcoal/50 line-through">{p.original_formatted}</span>}</p>
              {p.is_discounted && <p className="text-xs text-olive">Save {p.savings_formatted} ({p.savings_percent}%) · {p.discount_source}</p>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};

export default function ProductEditor() {
  const { id } = useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [doc, setDoc] = useState(null);
  const [saving, setSaving] = useState(false);
  const cats = useQuery({ queryKey: ["admin", "categories"], queryFn: () => adminApi.get("/categories").then((r) => r.data) });
  const settings = useQuery({ queryKey: ["admin", "settings"], queryFn: () => adminApi.get("/settings").then((r) => r.data) });
  const hist = useQuery({ queryKey: ["admin", "history", id], enabled: !isNew, queryFn: () => adminApi.get(`/products/${id}/history`).then((r) => r.data) });
  useEffect(() => { if (!isNew) adminApi.get(`/products/${id}`).then((r) => { setDoc(r.data); setForm(fromDoc(r.data)); }).catch((e) => toast.error(errMsg(e))); }, [id, isNew]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setD = (k, v) => setForm((f) => ({ ...f, discount: { ...f.discount, [k]: v } }));
  const currencies = settings.data?.settings.supported_currencies || ["INR"];

  const save = async () => {
    setSaving(true);
    try {
      const r = isNew ? await adminApi.post("/products", toBody(form)) : await adminApi.put(`/products/${id}`, toBody(form));
      toast.success(isNew ? "Product created — you can now add images" : "Product saved");
      qc.invalidateQueries({ queryKey: ["admin"] });
      if (isNew) navigate(`/admin/products/${r.data.id}`, { replace: true }); else { setDoc(r.data); setForm(fromDoc(r.data)); }
    } catch (e) { toast.error(errMsg(e)); }
    setSaving(false);
  };
  const restore = async (v) => {
    try { const r = await adminApi.post(`/products/${id}/history/${v}/restore`); setDoc(r.data); setForm(fromDoc(r.data)); toast.success(`Restored version ${v}`); hist.refetch(); } catch (e) { toast.error(errMsg(e)); }
  };
  if (!isNew && !doc) return <div className="h-40 animate-pulse rounded-md bg-cream" />;
  const list = (k) => form[k];
  const upd = (k, i, field, v) => set(k, list(k).map((x, j) => (j === i ? { ...x, [field]: v } : x)));
  return (
    <div>
      <PageHeader title={isNew ? "Add product" : form.name} sub={!isNew && <span>Status: <Pill s={doc.status} /></span>}>
        <select aria-label="Status" value={form.status} onChange={(e) => set("status", e.target.value)} className="admin-input w-auto" data-testid="admin-product-status-select">
          <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select>
        <button onClick={save} disabled={saving} className="btn-dark py-2" data-testid="admin-product-save-button">{saving ? "Saving…" : "Save"}</button>
      </PageHeader>
      <Tabs defaultValue="basic">
        <TabsList className="mb-4 h-auto flex-wrap justify-start bg-cream">
          {[["basic", "Basic info"], ["images", "Images"], ["pricing", "Pricing & discount"], ["regional", "Regional prices"], ["specs", "Specifications"], ["inventory", "Inventory & variants"], ["seo", "SEO"], ["history", "History"]].map(([v, l]) => (
            <TabsTrigger key={v} value={v} disabled={isNew && (v === "images" || v === "history")} data-testid={`admin-product-tab-${v}`}>{l}</TabsTrigger>))}
        </TabsList>
        <TabsContent value="basic"><Card><div className="grid gap-4 md:grid-cols-2">
          <Field label="Product name *"><Input data-testid="admin-product-name-input" value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Slug" hint="Leave blank to generate from the name"><Input data-testid="admin-product-slug-input" value={form.slug} onChange={(e) => set("slug", e.target.value)} /></Field>
          <Field label="SKU *"><Input data-testid="admin-product-sku-input" value={form.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
          <Field label="Category"><select data-testid="admin-product-category-select" className="admin-input" value={form.category_id} onChange={(e) => set("category_id", e.target.value)}>
            <option value="">Uncategorised</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Short description" className="md:col-span-2"><Input data-testid="admin-product-short-desc-input" value={form.short_description} onChange={(e) => set("short_description", e.target.value)} /></Field>
          <Field label="Description" className="md:col-span-2"><Textarea rows={6} data-testid="admin-product-desc-input" value={form.description} onChange={(e) => set("description", e.target.value)} /></Field>
          <Field label="Tags" hint="Comma separated"><Input value={form.tags} onChange={(e) => set("tags", e.target.value)} /></Field>
          <div className="flex flex-wrap items-end gap-5 pb-2"><Check label="Featured" checked={form.featured} onChange={(v) => set("featured", v)} testid="admin-product-featured" />
            <Check label="New arrival" checked={form.new_arrival} onChange={(v) => set("new_arrival", v)} testid="admin-product-new-arrival" />
            <Check label="Bestseller (shown only with real sales)" checked={form.bestseller} onChange={(v) => set("bestseller", v)} /></div>
        </div></Card></TabsContent>
        <TabsContent value="images">{doc && <Card><ImageManager product={doc} onChange={setDoc} /></Card>}</TabsContent>
        <TabsContent value="pricing"><Card><div className="grid gap-4 md:grid-cols-3">
          <Field label="Base price *" hint="In major units, e.g. 2499.00"><Input type="number" min="0" step="0.01" data-testid="admin-product-price-input" value={form.base_price} onChange={(e) => set("base_price", e.target.value)} /></Field>
          <Field label="Base currency"><select className="admin-input" value={form.base_currency} onChange={(e) => set("base_currency", e.target.value)}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Original / compare-at price" hint="Must be above base price"><Input type="number" min="0" step="0.01" data-testid="admin-product-compare-input" value={form.compare_at} onChange={(e) => set("compare_at", e.target.value)} /></Field>
        </div>
          <h3 className="mb-3 mt-6 font-display font-semibold">Product discount</h3>
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Type"><select data-testid="admin-discount-type-select" className="admin-input" value={form.discount.type} onChange={(e) => setD("type", e.target.value)}>
              <option value="none">No discount</option><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option><option value="sale_price">Direct sale price</option></select></Field>
            <Field label={form.discount.type === "percentage" ? "Percent off" : form.discount.type === "sale_price" ? "Sale price" : "Amount off"}>
              <Input type="number" min="0" step="0.01" data-testid="admin-discount-value-input" disabled={form.discount.type === "none"} value={form.discount.value} onChange={(e) => setD("value", e.target.value)} /></Field>
            <Field label="Starts (optional)"><Input type="datetime-local" data-testid="admin-discount-start-input" value={form.discount.starts_at} onChange={(e) => setD("starts_at", e.target.value)} /></Field>
            <Field label="Ends (optional)"><Input type="datetime-local" data-testid="admin-discount-end-input" value={form.discount.ends_at} onChange={(e) => setD("ends_at", e.target.value)} /></Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-5">
            <Check label="Paused" checked={form.discount.paused} onChange={(v) => setD("paused", v)} testid="admin-discount-paused" />
            <Check label="Eligible for sale campaigns" checked={form.campaign_eligible} onChange={(v) => set("campaign_eligible", v)} />
            {form.discount.type !== "none" && <button type="button" className="text-sm text-red-700 underline" data-testid="admin-discount-remove" onClick={() => setForm((f) => ({ ...f, discount: { ...EMPTY.discount } }))}>Remove discount</button>}
          </div>
          {form.variants.length > 0 && form.discount.type !== "none" && (
            <div className="mt-4"><p className="mb-2 text-sm font-medium">Apply only to variants (none selected = all)</p><div className="flex flex-wrap gap-4">
              {form.variants.filter((v) => v.id).map((v) => <Check key={v.id} label={v.name} checked={form.discount.variant_ids.includes(v.id)}
                onChange={(c) => setD("variant_ids", c ? [...form.discount.variant_ids, v.id] : form.discount.variant_ids.filter((x) => x !== v.id))} />)}</div></div>
          )}
          <p className="mt-4 text-xs text-charcoal/50">Discounts never stack with campaigns unless enabled in Settings; the larger saving applies. Scheduled discounts start and stop automatically.</p>
        </Card><PricePreview form={form} id={isNew ? "" : id} /></TabsContent>
        <TabsContent value="regional"><Card title="Fixed regional prices" action={<button type="button" className="btn-line px-3 py-1.5 text-xs" data-testid="admin-regional-add" onClick={() => set("regional_prices", [...form.regional_prices, { currency: currencies.find((c) => c !== form.base_currency) || "USD", price: "", sale: "", compare: "" }])}><Plus className="h-3 w-3" /> Add</button>}>
          <p className="mb-4 text-xs text-charcoal/60">A regional price replaces automatic conversion for that currency. A regional sale price overrides product discounts for that region.</p>
          {form.regional_prices.map((r, i) => (
            <div key={i} className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid={`admin-regional-row-${i}`}>
              <select className="admin-input" value={r.currency} onChange={(e) => upd("regional_prices", i, "currency", e.target.value)}>{currencies.map((c) => <option key={c}>{c}</option>)}</select>
              <Input type="number" step="0.01" placeholder="Price" value={r.price} onChange={(e) => upd("regional_prices", i, "price", e.target.value)} data-testid={`admin-regional-price-${i}`} />
              <Input type="number" step="0.01" placeholder="Sale price" value={r.sale} onChange={(e) => upd("regional_prices", i, "sale", e.target.value)} />
              <Input type="number" step="0.01" placeholder="Compare-at" value={r.compare} onChange={(e) => upd("regional_prices", i, "compare", e.target.value)} />
              <button type="button" className="text-red-700" aria-label="Remove" onClick={() => set("regional_prices", form.regional_prices.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
            </div>))}
        </Card><PricePreview form={form} id={isNew ? "" : id} /></TabsContent>
        <TabsContent value="specs"><Card><div className="grid gap-4 md:grid-cols-2">
          <Field label="Material"><Input data-testid="admin-product-material-input" value={form.material} onChange={(e) => set("material", e.target.value)} /></Field>
          <Field label="Dimensions"><Input value={form.dimensions} onChange={(e) => set("dimensions", e.target.value)} /></Field>
          <Field label="Weight (grams)"><Input type="number" min="0" value={form.weight_grams} onChange={(e) => set("weight_grams", e.target.value)} /></Field>
          <Field label="Finish"><Input value={form.finish} onChange={(e) => set("finish", e.target.value)} /></Field>
          <div className="md:col-span-2"><p className="mb-1 text-sm font-medium text-charcoal/80">Colour options customers can pick</p><ColourPicker value={form.colours} onChange={(v) => set("colours", v)} /></div>
        </div>
          <div className="mt-6 flex items-center justify-between"><h3 className="font-display font-semibold">Additional specifications</h3>
            <button type="button" className="btn-line px-3 py-1.5 text-xs" onClick={() => set("specifications", [...form.specifications, { label: "", value: "" }])}><Plus className="h-3 w-3" /> Add</button></div>
          {form.specifications.map((s, i) => (
            <div key={i} className="mt-2 flex gap-2"><Input placeholder="Label" value={s.label} onChange={(e) => upd("specifications", i, "label", e.target.value)} />
              <Input placeholder="Value" value={s.value} onChange={(e) => upd("specifications", i, "value", e.target.value)} />
              <button type="button" className="text-red-700" aria-label="Remove" onClick={() => set("specifications", form.specifications.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button></div>))}
          <p className="mt-3 text-xs text-charcoal/50">Only add specifications you have verified.</p>
        </Card></TabsContent>
        <TabsContent value="inventory"><Card><div className="grid gap-4 md:grid-cols-2">
          <Field label="Stock"><Input type="number" min="0" data-testid="admin-product-stock-input" value={form.stock} onChange={(e) => set("stock", e.target.value)} /></Field>
          <Field label="Low-stock threshold"><Input type="number" min="0" value={form.low_stock_threshold} onChange={(e) => set("low_stock_threshold", e.target.value)} /></Field></div>
          <div className="mt-6 flex items-center justify-between"><h3 className="font-display font-semibold">Variants</h3>
            <button type="button" className="btn-line px-3 py-1.5 text-xs" data-testid="admin-variant-add" onClick={() => set("variants", [...form.variants, { name: "", sku: "", colour: "", price: "", stock: 0 }])}><Plus className="h-3 w-3" /> Add variant</button></div>
          {form.variants.map((v, i) => (
            <div key={i} className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-6" data-testid={`admin-variant-row-${i}`}>
              <Input placeholder="Name *" value={v.name} onChange={(e) => upd("variants", i, "name", e.target.value)} data-testid={`admin-variant-name-${i}`} />
              <Input placeholder="SKU" value={v.sku} onChange={(e) => upd("variants", i, "sku", e.target.value)} />
              <Input placeholder="Colour" value={v.colour} onChange={(e) => upd("variants", i, "colour", e.target.value)} />
              <Input type="number" step="0.01" placeholder="Price (blank = base)" value={v.price} onChange={(e) => upd("variants", i, "price", e.target.value)} />
              <Input type="number" min="0" placeholder="Stock" value={v.stock} onChange={(e) => upd("variants", i, "stock", e.target.value)} />
              <button type="button" className="text-red-700" aria-label="Remove" onClick={() => set("variants", form.variants.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button></div>))}
        </Card></TabsContent>
        <TabsContent value="seo"><Card><div className="grid gap-4">
          <Field label="SEO title"><Input value={form.seo.title} onChange={(e) => set("seo", { ...form.seo, title: e.target.value })} /></Field>
          <Field label="SEO description"><Textarea value={form.seo.description} onChange={(e) => set("seo", { ...form.seo, description: e.target.value })} /></Field></div></Card></TabsContent>
        <TabsContent value="history"><Card title="Change history" >
          <ul className="divide-y divide-line text-sm" data-testid="admin-product-history">{hist.data?.map((h) => (
            <li key={h.version} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>v{h.version} · {h.summary} · {h.changed_by} · {fmtDate(h.changed_at)}</span>
              <button className="text-xs underline" onClick={() => window.confirm(`Restore version ${h.version}? Images are not changed.`) && restore(h.version)} data-testid={`admin-history-restore-${h.version}`}>Restore</button></li>))}</ul>
        </Card></TabsContent>
      </Tabs>
    </div>
  );
}
