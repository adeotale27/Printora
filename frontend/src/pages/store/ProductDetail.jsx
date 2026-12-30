import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, MessageCircle, ZoomIn } from "lucide-react";
import { api } from "@/lib/api";
import { useSite } from "@/context/SiteContext";
import { useCustomer } from "@/lib/customerAuth";
import { MediaImg } from "@/components/store/MediaImg";
import { Price, PriceNote } from "@/components/store/Price";
import { ProductCard, ProductGrid } from "@/components/store/ProductCard";
import { EnquiryDialog } from "@/components/store/EnquiryDialog";
import { Swatch } from "@/lib/colours";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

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
  const { data: p, isLoading, isError } = useQuery({ queryKey: ["catalog", "product", slug, currency.code], queryFn: () => api.get(`/catalog/products/${slug}`).then((r) => r.data) });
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
          </div>
          <p className="text-xs text-charcoal/50">Sending an enquiry does not place an order. The studio confirms availability, final price and delivery with you on WhatsApp.</p>
          <Tabs defaultValue="desc" className="pt-4">
            <TabsList className="bg-cream"><TabsTrigger value="desc" data-testid="tab-description">Description</TabsTrigger><TabsTrigger value="specs" data-testid="tab-specifications">Specifications</TabsTrigger></TabsList>
            <TabsContent value="desc" className="whitespace-pre-line pt-4 text-sm leading-relaxed text-charcoal/80">{p.description}</TabsContent>
            <TabsContent value="specs" className="pt-4"><dl className="divide-y divide-line text-sm">{specs.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-charcoal/60">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl></TabsContent>
          </Tabs>
        </div>
      </div>
      {p.related?.length > 0 && (
        <section className="mt-24"><h2 className="mb-6 text-2xl font-medium">Related objects</h2><ProductGrid>{p.related.map((r) => <ProductCard key={r.id} p={r} />)}</ProductGrid></section>
      )}
      {signedIn && <EnquiryDialog open={open} onOpenChange={setOpen} product={p} variant={variant} qty={qty} colour={colour} price={price} />}
    </div>
  );
}
