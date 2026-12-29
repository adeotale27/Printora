import { Link } from "react-router-dom";
import { MediaImg } from "./MediaImg";
import { Price } from "./Price";
import { Lock, Images } from "lucide-react";
import { Swatch } from "@/lib/colours";

const availabilityLabel = { in_stock: "In stock", low_stock: "Low stock", out_of_stock: "Out of stock" };

export const ProductCard = ({ p, signedIn = true }) => {
  const price = p.price;
  return (
    <Link to={`/product/${p.slug}`} data-testid="product-card-container"
      className="group flex flex-col overflow-hidden rounded-md border border-line bg-white transition-[border-color,transform] duration-300 hover:-translate-y-0.5 hover:border-charcoal/30">
      <div className="relative aspect-square overflow-hidden bg-cream">
        <MediaImg id={p.cover?.media_id} alt={p.cover?.alt || p.name} className="h-full w-full transition-[transform,opacity] duration-700 group-hover:scale-[1.03]" />
        {p.hover && <MediaImg id={p.hover.media_id} alt="" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-500 group-hover:opacity-100" />}
        {p.image_count > 1 && <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] text-charcoal" data-testid="product-card-image-count"><Images className="h-3 w-3" />{p.image_count}</span>}
        <div className="absolute left-2 top-2 flex flex-col gap-1">
          {price?.is_discounted && (
            <span data-testid="product-card-sale-badge" className="rounded-full bg-olive px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
              −{price.savings_percent}%
            </span>
          )}
          {p.new_arrival && <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-charcoal">New</span>}
          {p.bestseller && <span className="rounded-full bg-charcoal px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ivory">Bestseller</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-4">
        <p className="text-[11px] uppercase tracking-[0.16em] text-charcoal/50">{p.category}</p>
        <h3 data-testid="product-card-title" className="font-display text-sm font-medium sm:text-base">{p.name}</h3>
        {p.colours?.length > 0 && <div className="flex items-center gap-1" data-testid="product-card-colours">{p.colours.slice(0, 5).map((c) => <Swatch key={c} name={c} size="h-3 w-3" />)}{p.colours.length > 5 && <span className="text-[10px] text-charcoal/50">+{p.colours.length - 5}</span>}</div>}
        <div className="mt-auto pt-1">
          {signedIn && price ? <Price price={price} /> : (
            <span className="inline-flex items-center gap-1 text-xs text-charcoal/60"><Lock className="h-3 w-3" /> Sign in to see price</span>
          )}
          {p.availability && signedIn && (
            <p className={`mt-1 text-xs ${p.availability === "out_of_stock" ? "text-red-700" : "text-olive"}`}>{availabilityLabel[p.availability]}</p>
          )}
        </div>
      </div>
    </Link>
  );
};

export const CardSkeleton = () => (
  <div className="overflow-hidden rounded-md border border-line bg-white">
    <div className="aspect-square animate-pulse bg-cream" />
    <div className="space-y-2 p-4"><div className="h-3 w-1/3 animate-pulse bg-cream" /><div className="h-4 w-2/3 animate-pulse bg-cream" /></div>
  </div>
);

export const ProductGrid = ({ children }) => (
  <div className="grid grid-cols-2 gap-3 sm:gap-6 md:grid-cols-3 lg:grid-cols-4 lg:gap-8">{children}</div>
);
