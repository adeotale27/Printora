import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { useSite } from "@/context/SiteContext";
import { useCustomer } from "@/lib/customerAuth";
import { MediaImg } from "@/components/store/MediaImg";
import { ProductCard, ProductGrid, CardSkeleton } from "@/components/store/ProductCard";
import { Countdown } from "@/components/store/Countdown";

const Section = ({ eyebrow, title, link, children, testid }) => (
  <section className="container-x mt-20 sm:mt-28" data-testid={testid}>
    <div className="mb-8 flex items-end justify-between gap-4">
      <div><p className="eyebrow mb-2">{eyebrow}</p><h2 className="text-2xl font-medium sm:text-3xl">{title}</h2></div>
      {link && <Link to={link} className="inline-flex items-center gap-1 text-sm text-charcoal/70 hover:text-charcoal">View all <ArrowRight className="h-4 w-4" /></Link>}
    </div>
    {children}
  </section>
);

const Products = ({ items, flag }) => {
  const { signedIn, ready } = useCustomer();
  const priced = useQuery({ queryKey: ["catalog", "home", flag], enabled: ready && signedIn,
    queryFn: () => api.get("/catalog/products", { params: { [flag]: true, page_size: 8 } }).then((r) => r.data.items) });
  const list = signedIn && priced.data ? priced.data : items;
  return <ProductGrid>{list.map((p) => <ProductCard key={p.id} p={p} signedIn={signedIn && !!priced.data} />)}</ProductGrid>;
};

export default function Home() {
  const { content, settings } = useSite();
  const { data, isLoading, isError } = useQuery({ queryKey: ["home"], queryFn: () => api.get("/public/home").then((r) => r.data) });
  const hero = content.hero, show = content.home_sections || {};
  return (
    <div>
      <section className="relative overflow-hidden bg-cream grain" data-testid="home-hero">
        <div className="container-x grid min-h-[78vh] items-center gap-10 py-14 lg:grid-cols-12 lg:py-0">
          <div className="fade-up space-y-7 lg:col-span-5">
            <p className="eyebrow">{hero.eyebrow}</p>
            <h1 className="font-serif text-5xl font-medium leading-[1.02] sm:text-6xl lg:text-7xl">{hero.headline}</h1>
            <p className="max-w-md text-base leading-relaxed text-charcoal/70">{hero.subtext}</p>
            <div className="flex flex-wrap gap-3">
              <Link to="/shop" className="btn-dark" data-testid="hero-explore-collection-button">{hero.cta_label || "Explore Collection"} <ArrowRight className="h-4 w-4" /></Link>
              <Link to="/request-a-print" className="btn-line" data-testid="hero-custom-print-button">Request a print <ArrowRight className="h-4 w-4" /></Link>
              <Link to="/about" className="btn-line" data-testid="hero-our-story-button">Our Story</Link>
            </div>
          </div>
          <div className="relative lg:col-span-7 lg:h-[78vh]">
            <MediaImg id={hero.image_media_id} size="large" alt={`${settings.brand_name} objects`} eager className="aspect-[4/3] h-full w-full rounded-md lg:aspect-auto lg:rounded-none" />
          </div>
        </div>
      </section>

      {isError && <p className="container-x mt-10 text-sm text-red-700">Could not load the collection. Please refresh.</p>}

      {show.sale && data?.campaign && (
        <section className="container-x mt-14" data-testid="home-sale-banner">
          <div className="grid items-center gap-6 rounded-md bg-charcoal p-6 text-ivory sm:p-10 md:grid-cols-2">
            <div className="space-y-3"><p className="eyebrow text-sand">Sale</p><h2 className="text-2xl font-medium sm:text-3xl">{data.campaign.name}</h2>
              <p className="text-sm text-ivory/70">{data.campaign.description}</p>
              <Link to="/sale" className="inline-flex items-center gap-2 rounded-full bg-ivory px-5 py-2.5 text-sm font-medium text-charcoal">{data.campaign.cta_label || "Shop the sale"} <ArrowRight className="h-4 w-4" /></Link></div>
            <div className="md:justify-self-end">{data.campaign.ends_at && <Countdown endsAt={data.campaign.ends_at} dark />}</div>
          </div>
        </section>
      )}

      {show.categories && data?.categories?.length > 0 && (
        <Section eyebrow="Browse" title="Shop by category" link="/shop" testid="home-categories">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-6">
            {data.categories.map((c) => (
              <Link key={c.id} to={`/shop?category=${c.slug}`} data-testid={`category-tile-${c.slug}`} className="group">
                <div className="aspect-[4/5] overflow-hidden rounded-md bg-cream"><MediaImg id={c.image_media_id} alt={c.name} className="h-full w-full transition-transform duration-700 group-hover:scale-105" /></div>
                <p className="mt-3 text-sm font-medium">{c.name}</p>
              </Link>
            ))}
          </div>
        </Section>
      )}

      {show.featured && (isLoading || data?.featured?.length > 0) && (
        <Section eyebrow="Selected" title="Featured objects" link="/shop" testid="home-featured">
          {isLoading ? <ProductGrid>{[1, 2, 3, 4].map((i) => <CardSkeleton key={i} />)}</ProductGrid> : <Products items={data.featured} flag="featured" />}
        </Section>
      )}
      {show.new_arrivals && data?.new_arrivals?.length > 0 && (
        <Section eyebrow="Just printed" title="New arrivals" link="/shop?sort=newest" testid="home-new-arrivals"><Products items={data.new_arrivals} flag="new_arrival" /></Section>
      )}
      {show.bestsellers && data?.bestsellers?.length > 0 && (
        <Section eyebrow="Most ordered" title="Bestsellers" testid="home-bestsellers"><Products items={data.bestsellers} flag="featured" /></Section>
      )}
      {!isLoading && data && !data.featured.length && !data.new_arrivals.length && (
        <section className="container-x mt-20 rounded-md border border-dashed border-line p-10 text-center text-charcoal/60" data-testid="home-empty-collection">
          The collection is being prepared. New objects will appear here soon.
        </section>
      )}

      {show.quality && (
        <section className="container-x mt-24 grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 lg:grid-cols-4" data-testid="home-quality">
          {(content.quality_points || []).map((q, i) => (
            <div key={i} className="bg-ivory p-7"><p className="font-serif text-3xl italic text-olive">0{i + 1}</p><h3 className="mt-3 font-medium">{q.title}</h3><p className="mt-2 text-sm text-charcoal/60">{q.text}</p></div>
          ))}
        </section>
      )}

      {show.process && (
        <section className="container-x mt-24 grid items-center gap-10 lg:grid-cols-2" data-testid="home-process">
          <MediaImg id={content.process_image_media_id} size="large" alt="3D printing process" className="aspect-[4/3] w-full rounded-md" />
          <div><p className="eyebrow mb-2">Process</p><h2 className="text-2xl font-medium sm:text-3xl">How every object is made</h2>
            <ol className="mt-8 space-y-6">{(content.process_steps || []).map((s, i) => (
              <li key={i} className="flex gap-5 border-t border-line pt-5"><span className="font-serif text-2xl italic text-olive">{i + 1}</span><div><h3 className="font-medium">{s.title}</h3><p className="mt-1 text-sm text-charcoal/60">{s.text}</p></div></li>
            ))}</ol></div>
        </section>
      )}

      {show.story && (
        <section className="container-x mt-24" data-testid="home-story">
          <div className="rounded-md bg-cream p-8 sm:p-14"><p className="eyebrow mb-4">Our story</p>
            <p className="max-w-3xl font-serif text-2xl leading-snug sm:text-3xl">{content.about?.story}</p>
            <Link to="/about" className="btn-line mt-8">Read more</Link></div>
        </section>
      )}

      {show.journal && data?.articles?.length > 0 && (
        <Section eyebrow="Journal" title="From the studio" link="/journal" testid="home-journal">
          <div className="grid gap-6 sm:grid-cols-3">{data.articles.map((a) => (
            <Link key={a.id} to={`/journal/${a.slug}`} className="group"><MediaImg id={a.cover_media_id} alt={a.title} className="aspect-[4/3] w-full rounded-md" />
              <h3 className="mt-3 font-medium group-hover:underline">{a.title}</h3><p className="mt-1 text-sm text-charcoal/60">{a.excerpt}</p></Link>
          ))}</div>
        </Section>
      )}
    </div>
  );
}
