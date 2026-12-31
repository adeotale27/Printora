import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, MessageCircle, ZoomIn, Heart } from "lucide-react";
import { api, mediaUrl } from "@/lib/api";
import { useSite } from "@/context/SiteContext";
import { useCustomer } from "@/lib/customerAuth";
import { MediaImg } from "@/components/store/MediaImg";
import { Price, PriceNote } from "@/components/store/Price";
import { ProductCard, ProductGrid } from "@/components/store/ProductCard";
import { EnquiryDialog } from "@/components/store/EnquiryDialog";
import { Swatch } from "@/lib/colours";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trackEvent } from "@/lib/analytics";

const Gallery = ({ images, name }) => {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  const cur = images[i];
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row" data-testid="product-gallery">
      {images.length > 1 && (
        <div className="flex gap-2 sm:flex-col">
          {images.map((im, idx) => (
            <button key={im.media_id} onClick={() => setI(idx)} data-testid={`gallery-thumb-${idx}`} aria-label={`Show image ${idx + 1}`}
              className={`h-16 w-16 overflow-hidden rounded border sm:h-20 sm:w-20 ${idx === i ? "border-charcoal" : "border-line"}`}>
              <MediaImg id={im.media_id} alt={im.alt} className="h-full w-full" />
            </button>
          ))}
        </div>
      )}
      <button className="group relative flex-1 overflow-hidden rounded-md bg-cream" onClick={() => cur && setZoom(true)} data-testid="gallery-main" aria-label="Zoom image">
        <MediaImg id={cur?.media_id} size="large" alt={cur?.alt || name} eager className="aspect-square w-full" />
        {cur && <ZoomIn className="absolute right-3 top-3 h-5 w-5 opacity-60" />}
      </button>
      <Dialog open={zoom} onOpenChange={setZoom}>
        <DialogContent className="max-w-4xl bg-ivory p-2" data-testid="gallery-lightbox">
          <DialogTitle className="sr-only">{name}</DialogTitle>
          <MediaImg id={cur?.media_id} size="large" alt={cur?.alt || name} className="max-h-[85vh] w-full object-contain" />
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default function ProductDetail() {
  const { slug } = useParams();
  const { currency, settings } = useSite();
  const { ready, signedIn } = useCustomer();
  const [qty, setQty] = useState(1);
  const [variantId, setVariantId] = useState(null);
  const [colour, setColour] = useState("");
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const savedQuery = useQuery({
    queryKey: ["catalog", "my-saved-products"],
    queryFn: () => api.get("/account/saved-products").then((r) => r.data),
    enabled: signedIn,
  });
  const toggleSaved = async () => {
    if (!signedIn) return;
    try {
      if (saved) await api.delete(`/account/saved-products/${p.id}`);
      else await api.post(`/account/saved-products/${p.id}`);
      setSaved(!saved);
    } catch (error) {
      // Keep the control unchanged if saving fails.
    }
  };
  const { data: p, isLoading, isError } = useQuery({ queryKey: ["catalog", "product", slug, currency.code], queryFn: () => api.get(`/catalog/products/${slug}`).then((r) => r.data) });
  const reviews = useQuery({
    queryKey: ["catalog", "product-reviews", p?.id],
    queryFn: () => api.get(`/catalog/products/${p.id}/reviews`).then((r) => r.data),
    enabled: !!p?.id,
  });
  useEffect(() => {
    if (p && Array.isArray(savedQuery.data)) setSaved(savedQuery.data.some((item) => item.id === p.id));
  }, [p, savedQuery.data]);
  useEffect(() => {
    if (!p) return;
    trackEvent("product.view", { product_id: p.id, slug: p.slug });
    document.title = p.seo?.title || `${p.name} | Printora`;
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "description";
      document.head.appendChild(meta);
    }
    meta.content = p.seo?.description || p.short_description || "";
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "printora-product-schema";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: p.name,
      description: p.short_description || p.description,
      sku: p.sku,
      image: (p.images || []).map((item) => mediaUrl(item.media_id, "large")),
      offers: { "@type": "Offer", priceCurrency: p.price?.currency || currency.code, price: (p.price?.amount_minor || 0) / 100, availability: p.availability === "out_of_stock" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock" },
    });
    document.head.appendChild(script);
    return () => {
      document.title = "Printora";
      script.remove();
    };
  }, [p, currency.code]);
  if (isLoading) return <div className="container-x grid gap-10 py-14 lg:grid-cols-2"><div className="aspect-square animate-pulse rounded-md bg-cream" /><div className="h-64 animate-pulse rounded-md bg-cream" /></div>;
  if (isError || !p) return <div className="container-x py-24 text-center" data-testid="product-not-found"><h1 className="text-2xl">Product not found</h1><Link to="/shop" className="btn-line mt-6">Back to shop</Link></div>;
  const variant = p.variants.find((v) => v.id === variantId);
  const price = variant?.price || p.price;
  const specs = [["SKU", variant?.sku || p.sku], ["Material", p.material], ["Dimensions", p.dimensions], ["Weight", p.weight_grams ? `${p.weight_grams} g` : null], ["Finish", p.finish], ...(p.specifications || []).map((s) => [s.label, s.value])].filter(([, v]) => v);
  const out = (variant?.availability || p.availability) === "out_of_stock";
  return (
    <div className="container-x py-8 sm:py-12" data-testid="product-detail-page">
      <nav className="mb-6 text-xs text-charcoal/50" aria-label="Breadcrumb"><Link to="/shop">Shop</Link> / {p.category_slug && <Link to={`/shop?category=${p.category_slug}`}>{p.category}</Link>} / <span>{p.name}</span></nav>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <Gallery images={p.images} name={p.name} />
        <div className="space-y-6">
          <div><p className="eyebrow mb-2">{p.category}</p><h1 data-testid="product-detail-name" className="text-3xl font-medium sm:text-4xl">{p.name}</h1>
            <p className="mt-3 text-charcoal/70">{p.short_description}</p></div>
          <div className="space-y-2"><Price price={price} size="lg" testid="product-detail-price" /><PriceNote price={price} tax={settings.tax_display} />
            {price.campaign && <p className="text-xs text-olive" data-testid="product-detail-campaign">Part of {price.campaign.name}</p>}</div>
          {p.variants.length > 0 && (
            <div><p className="mb-2 text-sm font-medium">Variant</p><div className="flex flex-wrap gap-2">
              {p.variants.map((v) => <button key={v.id} data-testid={`variant-option-${v.id}`} onClick={() => setVariantId(v.id === variantId ? null : v.id)} className={`rounded-full border px-4 py-2 text-sm ${v.id === variantId ? "border-charcoal bg-charcoal text-ivory" : "border-line bg-white"}`}>{v.name}</button>)}
            </div></div>
          )}
          {p.colours?.length > 0 && (
            <div><p className="mb-2 text-sm font-medium">Colour{colour ? `: ${colour}` : " — choose one"}</p><div className="flex flex-wrap gap-2">
              {p.colours.map((c) => <button key={c} data-testid={`colour-option-${c.toLowerCase()}`} onClick={() => setColour(c === colour ? "" : c)} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors ${c === colour ? "border-charcoal bg-charcoal text-ivory" : "border-line bg-white hover:border-charcoal/40"}`}><Swatch name={c} />{c}</button>)}
            </div></div>
          )}
          <p data-testid="product-detail-stock" className={`text-sm ${out ? "text-red-700" : "text-olive"}`}>{out ? "Out of stock" : p.availability === "low_stock" ? "Low stock" : "In stock"}</p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center rounded-full border border-line bg-white" data-testid="product-detail-qty-stepper">
              <button aria-label="Decrease quantity" className="p-3" onClick={() => setQty(Math.max(1, qty - 1))} data-testid="qty-decrease"><Minus className="h-4 w-4" /></button>
              <span className="w-8 text-center tabular-nums" data-testid="qty-value">{qty}</span>
              <button aria-label="Increase quantity" className="p-3" onClick={() => setQty(Math.min(p.max_quantity, qty + 1))} data-testid="qty-increase"><Plus className="h-4 w-4" /></button>
            </div>
            {ready && (signedIn
              ? <button className="btn-dark flex-1 sm:flex-none" disabled={out} onClick={() => setOpen(true)} data-testid="product-card-whatsapp-button"><MessageCircle className="h-4 w-4" /> Enquire on WhatsApp</button>
              : <Link to="/sign-in" state={{ from: `/product/${slug}` }} className="btn-dark flex-1 justify-center sm:flex-none">Sign in to enquire</Link>)}
             {signedIn && <button type="button" onClick={toggleSaved} aria-pressed={saved} className={`inline-flex h-11 w-11 items-center justify-center rounded-full border ${saved ? "border-charcoal bg-charcoal text-ivory" : "border-line bg-white"}`} aria-label={saved ? "Remove from saved products" : "Save product"} data-testid="product-save-button"><Heart className="h-4 w-4" fill={saved ? "currentColor" : "none"} /></button>}
          </div>
          <p className="text-xs text-charcoal/50">Sending an enquiry does not place an order. The studio confirms availability, final price and delivery with you on WhatsApp.</p>
          <Tabs defaultValue="desc" className="pt-4">
            <TabsList className="bg-cream"><TabsTrigger value="desc" data-testid="tab-description">Description</TabsTrigger><TabsTrigger value="specs" data-testid="tab-specifications">Specifications</TabsTrigger></TabsList>
            <TabsContent value="desc" className="whitespace-pre-line pt-4 text-sm leading-relaxed text-charcoal/80">{p.description}</TabsContent>
            <TabsContent value="specs" className="pt-4"><dl className="divide-y divide-line text-sm">{specs.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-charcoal/60">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl></TabsContent>
          </Tabs>
        </div>
      </div>
      <section className="mt-16 border-t border-line pt-10" data-testid="product-reviews">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div><p className="eyebrow mb-2">Verified feedback</p><h2 className="text-2xl font-medium">Customer reviews</h2></div>
          {reviews.data?.average && <p className="text-sm"><strong>{reviews.data.average}</strong> / 5 · {reviews.data.count} review{reviews.data.count === 1 ? "" : "s"}</p>}
        </div>
        {!reviews.data?.items?.length && <p className="text-sm text-charcoal/60">No published reviews yet.</p>}
        <div className="grid gap-3 sm:grid-cols-2">{reviews.data?.items?.map((review) => (
          <article key={review.id} className="card-flat p-5"><p className="text-sm font-medium">{review.title}</p><p className="mt-1 text-xs text-olive">{review.rating} / 5 · Verified customer</p><p className="mt-3 text-sm leading-relaxed text-charcoal/70">{review.body}</p></article>
        ))}</div>
      </section>
      {p.related?.length > 0 && (
        <section className="mt-24"><h2 className="mb-6 text-2xl font-medium">Related objects</h2><ProductGrid>{p.related.map((r) => <ProductCard key={r.id} p={r} />)}</ProductGrid></section>
      )}
      {signedIn && <EnquiryDialog open={open} onOpenChange={setOpen} product={p} variant={variant} qty={qty} colour={colour} price={price} />}
    </div>
  );
}
