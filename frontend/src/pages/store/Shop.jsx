import { useSearchParams } from "react-router-dom";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { api } from "@/lib/api";
import { useSite } from "@/context/SiteContext";
import { ProductCard, ProductGrid, CardSkeleton } from "@/components/store/ProductCard";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trackEvent } from "@/lib/analytics";

const ALL = "__all";
const Filter = ({ label, value, onChange, options, testid }) => (
  <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
    <SelectTrigger data-testid={testid} aria-label={label} className="h-10 w-full rounded-full border-line bg-white text-xs sm:w-auto sm:min-w-[150px]"><SelectValue placeholder={label} /></SelectTrigger>
    <SelectContent>
      <SelectItem value={ALL}>{label}: All</SelectItem>
      {options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
    </SelectContent>
  </Select>
);

export default function Shop({ saleOnly = false }) {
  const [sp, setSp] = useSearchParams();
  const { currency } = useSite();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const get = (k) => sp.get(k) || "";
  const set = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); if (k !== "page") n.delete("page"); setSp(n); };
  const [q, setQ] = useState(get("q"));
  const activeFilterCount = ["category", "material", "colour", "availability", "min", "max", "sale"].filter((key) => get(key)).length;
  useEffect(() => {
    const t = setTimeout(() => {
      if (q !== get("q")) {
        set("q", q);
        if (q.trim()) trackEvent("store.search", { query: q.trim(), sale_only: saleOnly });
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line
  const facets = useQuery({ queryKey: ["catalog", "facets"], queryFn: () => api.get("/catalog/facets").then((r) => r.data) });
  const params = { q: get("q"), category: get("category"), material: get("material"), colour: get("colour"), availability: get("availability"),
    sort: get("sort") || "featured", page: get("page") || 1, min_price: get("min") || undefined, max_price: get("max") || undefined, sale_only: saleOnly || get("sale") === "1" };
  const list = useQuery({ queryKey: ["catalog", "list", params, currency.code], placeholderData: keepPreviousData,
    queryFn: () => api.get("/catalog/products", { params }).then((r) => r.data) });
  const f = facets.data;
  const sorts = [["featured", "Featured"], ["newest", "Newest"], ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"],
    ...(f?.bestselling_available ? [["bestselling", "Bestselling"]] : [])];
  return (
    <div className="container-x py-10 sm:py-14" data-testid="shop-page">
      <p className="eyebrow mb-2">{saleOnly ? "Sale" : "Collection"}</p>
      <h1 className="text-3xl font-medium sm:text-4xl">{saleOnly ? "On sale now" : "Explore the collection"}</h1>
      <div className="mt-8 space-y-3">
        <label className="relative block max-w-xl">
          <span className="sr-only">Search products</span>
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal/40" />
          <input data-testid="shop-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products…" className="h-11 w-full rounded-full border border-line bg-white pl-10 pr-4 text-sm focus:border-olive focus:outline-none" />
        </label>
        <button type="button" aria-expanded={filtersOpen} aria-controls="shop-filters" onClick={() => setFiltersOpen((open) => !open)}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-line bg-white text-sm sm:hidden" data-testid="shop-filters-toggle">
          <SlidersHorizontal className="h-4 w-4" /> Filters & sort{activeFilterCount > 0 && <span className="rounded-full bg-cream px-2 py-0.5 text-xs">{activeFilterCount}</span>}
        </button>
        <div id="shop-filters" className={`${filtersOpen ? "grid" : "hidden"} grid-cols-2 gap-2 sm:flex sm:flex-wrap`}>
          <Filter testid="filter-category" label="Category" value={get("category")} onChange={(v) => set("category", v)} options={(f?.categories || []).map((c) => [c.slug, c.name])} />
          <Filter testid="filter-material" label="Material" value={get("material")} onChange={(v) => set("material", v)} options={(f?.materials || []).map((m) => [m, m])} />
          <Filter testid="filter-colour" label="Colour" value={get("colour")} onChange={(v) => set("colour", v)} options={(f?.colours || []).map((m) => [m, m])} />
          <Filter testid="filter-availability" label="Availability" value={get("availability")} onChange={(v) => set("availability", v)} options={[["in_stock", "In stock"], ["out_of_stock", "Out of stock"]]} />
          <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
            <input data-testid="filter-min-price" type="number" min="0" inputMode="decimal" aria-label={`Min price ${currency.code}`} placeholder={`Min ${currency.symbol.trim()}`} defaultValue={get("min")} onBlur={(e) => set("min", e.target.value)} className="h-10 w-full rounded-full border border-line bg-white px-4 text-xs sm:w-24" />
            <input data-testid="filter-max-price" type="number" min="0" inputMode="decimal" aria-label={`Max price ${currency.code}`} placeholder={`Max ${currency.symbol.trim()}`} defaultValue={get("max")} onBlur={(e) => set("max", e.target.value)} className="h-10 w-full rounded-full border border-line bg-white px-4 text-xs sm:w-24" />
          </div>
          {!saleOnly && (
            <button data-testid="filter-sale-only" onClick={() => set("sale", get("sale") === "1" ? "" : "1")} className={`h-10 rounded-full border px-4 text-xs ${get("sale") === "1" ? "border-charcoal bg-charcoal text-ivory" : "border-line bg-white"}`}>On sale</button>
          )}
          <Select value={params.sort} onValueChange={(v) => set("sort", v)}>
            <SelectTrigger data-testid="shop-sort-select" aria-label="Sort" className="h-10 rounded-full border-line bg-white text-xs sm:ml-auto sm:min-w-[170px]"><SelectValue /></SelectTrigger>
            <SelectContent>{sorts.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="mt-8">
        {list.isError && <p className="text-sm text-red-700" data-testid="shop-error">Could not load products. Please try again.</p>}
        {list.isLoading && <ProductGrid>{Array.from({ length: 8 }).map((_, i) => <CardSkeleton key={i} />)}</ProductGrid>}
        {list.data && (list.data.items.length === 0 ? (
          <div className="rounded-md border border-dashed border-line p-12 text-center text-charcoal/60" data-testid="shop-empty">No products match these filters.</div>
        ) : (
          <>
            <p className="mb-4 text-xs text-charcoal/50" data-testid="shop-result-count">{list.data.total} products</p>
            <ProductGrid>{list.data.items.map((p) => <ProductCard key={p.id} p={p} />)}</ProductGrid>
            {list.data.pages > 1 && (
              <nav className="mt-10 flex justify-center gap-2" aria-label="Pagination">
                {Array.from({ length: list.data.pages }).map((_, i) => (
                  <button key={i} data-testid={`shop-page-${i + 1}`} onClick={() => set("page", String(i + 1))} aria-current={list.data.page === i + 1}
                    className={`h-9 w-9 rounded-full text-sm ${list.data.page === i + 1 ? "bg-charcoal text-ivory" : "border border-line bg-white"}`}>{i + 1}</button>
                ))}
              </nav>
            )}
          </>
        ))}
      </div>
    </div>
  );
}
