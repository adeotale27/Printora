import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useSite } from "@/context/SiteContext";
import { MediaImg } from "@/components/store/MediaImg";
import { ProductCard, ProductGrid, CardSkeleton } from "@/components/store/ProductCard";
import { Countdown } from "@/components/store/Countdown";

export default function Sale() {
  const { currency } = useSite();
  const { data, isLoading, isError } = useQuery({ queryKey: ["catalog", "sale", currency.code], queryFn: () => api.get("/catalog/sale").then((r) => r.data) });
  return (
    <div className="container-x py-10 sm:py-14" data-testid="sale-page">
      <p className="eyebrow mb-2">Sale</p><h1 className="text-3xl font-medium sm:text-4xl">On sale now</h1>
      {data?.campaigns?.map((c) => (
        <div key={c.id} className="mt-8 grid items-center gap-6 overflow-hidden rounded-md bg-charcoal text-ivory md:grid-cols-2" data-testid="sale-campaign-banner">
          <div className="space-y-3 p-6 sm:p-10"><h2 className="text-2xl font-medium">{c.name}</h2><p className="text-sm text-ivory/70">{c.description}</p>{c.ends_at && <Countdown endsAt={c.ends_at} dark />}</div>
          {c.banner_media_id && <MediaImg id={c.banner_media_id} size="large" alt={c.name} className="h-full max-h-72 w-full" />}
        </div>
      ))}
      <div className="mt-10">
        {isError && <p className="text-sm text-red-700">Could not load the sale.</p>}
        {isLoading && <ProductGrid>{[1, 2, 3, 4].map((i) => <CardSkeleton key={i} />)}</ProductGrid>}
        {data && (data.items.length ? <ProductGrid>{data.items.map((p) => <ProductCard key={p.id} p={p} />)}</ProductGrid>
          : <div className="rounded-md border border-dashed border-line p-12 text-center text-charcoal/60" data-testid="sale-empty">There is no active sale right now.</div>)}
      </div>
    </div>
  );
}
