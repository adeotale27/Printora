import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Copy, Trash2, Pencil } from "lucide-react";
import { adminApi, errMsg, fmtBase } from "@/lib/api";
import { MediaImg } from "@/components/store/MediaImg";
import { PageHeader, Pill, Table } from "@/components/admin/ui";

const QuickNum = ({ value, onSave, prefix = "", step, testid }) => {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label className="inline-flex items-center gap-1 rounded border border-transparent px-1 hover:border-line focus-within:border-olive" title="Click to edit, Enter to save">
      {prefix && <span className="text-charcoal/50">{prefix}</span>}
      <input type="number" min="0" step={step} value={v} data-testid={testid} aria-label="Quick edit"
        onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={async () => { if (v === "" || Number(v) === Number(value)) return setV(value); if ((await onSave(Number(v))) === false) setV(value); }} className="w-20 bg-transparent py-1 outline-none" />
    </label>
  );
};

export default function Products() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ["admin", "products", q, status, page], queryFn: () => adminApi.get("/products", { params: { q, status, page } }).then((r) => r.data) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "products"] });
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); refresh(); } catch (e) { toast.error(errMsg(e)); return false; } };
  return (
    <div>
      <PageHeader title="Products" sub="Create, publish and manage your catalogue. Tip: click a price or stock number to edit it right here.">
        <Link to="/admin/products/new" className="btn-dark py-2" data-testid="admin-product-create-button"><Plus className="h-4 w-4" /> Add product</Link>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <input data-testid="admin-products-search" placeholder="Search name or SKU" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="admin-input max-w-xs" />
        <select data-testid="admin-products-status-filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="admin-input w-auto">
          <option value="">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="archived">Archived</option>
        </select>
      </div>
      <Table head={["", "Name", "SKU", "Price", "Stock", "Status", "Actions"]} testid="admin-products-table">
        {data?.items.map((p) => (
          <tr key={p.id} data-testid={`admin-product-row-${p.slug}`}>
            <td className="px-4 py-2"><MediaImg id={p.images?.[0]?.media_id} alt="" className="h-10 w-10 rounded" /></td>
            <td className="px-4 py-2 font-medium"><Link to={`/admin/products/${p.id}`} className="hover:underline">{p.name}</Link></td>
            <td className="px-4 py-2 text-charcoal/60">{p.sku}</td>
            <td className="px-4 py-2"><QuickNum testid={`admin-quick-price-${p.slug}`} value={p.base_price_minor / 100} prefix={p.base_currency === "INR" ? "₹" : p.base_currency + " "} step="1"
              onSave={(v) => act(() => adminApi.patch(`/products/${p.id}/quick`, { base_price_minor: Math.round(v * 100), stock: p.stock }), "Price updated")} /></td>
            <td className="px-4 py-2"><QuickNum testid={`admin-quick-stock-${p.slug}`} value={p.stock} step="1"
              onSave={(v) => act(() => adminApi.patch(`/products/${p.id}/quick`, { base_price_minor: p.base_price_minor, stock: Math.round(v) }), "Stock updated")} /></td>
            <td className="px-4 py-2"><Pill s={p.status} /></td>
            <td className="px-4 py-2"><div className="flex items-center gap-1">
              {p.status !== "published" ? <button className="rounded px-2 py-1 text-xs hover:bg-cream" data-testid={`admin-product-publish-${p.slug}`} onClick={() => act(() => adminApi.post(`/products/${p.id}/status`, { status: "published" }), "Published")}>Publish</button>
                : <button className="rounded px-2 py-1 text-xs hover:bg-cream" data-testid={`admin-product-unpublish-${p.slug}`} onClick={() => act(() => adminApi.post(`/products/${p.id}/status`, { status: "draft" }), "Unpublished")}>Unpublish</button>}
              {p.status !== "archived" && <button className="rounded px-2 py-1 text-xs hover:bg-cream" onClick={() => act(() => adminApi.post(`/products/${p.id}/status`, { status: "archived" }), "Archived")}>Archive</button>}
              <button aria-label="Edit" className="rounded p-1.5 hover:bg-cream" onClick={() => navigate(`/admin/products/${p.id}`)}><Pencil className="h-4 w-4" /></button>
              <button aria-label="Duplicate" className="rounded p-1.5 hover:bg-cream" data-testid={`admin-product-duplicate-${p.slug}`} onClick={() => act(() => adminApi.post(`/products/${p.id}/duplicate`), "Duplicated as draft")}><Copy className="h-4 w-4" /></button>
              <button aria-label="Delete" className="rounded p-1.5 text-red-700 hover:bg-red-50" data-testid={`admin-product-delete-${p.slug}`} onClick={() => window.confirm(`Delete ${p.name}? This cannot be undone. Past enquiries keep their own copy of the product details.`) && act(() => adminApi.delete(`/products/${p.id}`), "Deleted")}><Trash2 className="h-4 w-4" /></button>
            </div></td>
          </tr>
        ))}
      </Table>
      {data && !data.items.length && <p className="mt-4 text-sm text-charcoal/60">No products found.</p>}
      {data?.pages > 1 && <div className="mt-4 flex gap-2">{Array.from({ length: data.pages }).map((_, i) => <button key={i} onClick={() => setPage(i + 1)} className={`h-8 w-8 rounded text-sm ${page === i + 1 ? "bg-charcoal text-ivory" : "border border-line"}`}>{i + 1}</button>)}</div>}
    </div>
  );
}
