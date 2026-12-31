import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import Home from "./Home";

jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}));

jest.mock("@/context/SiteContext", () => ({
  useSite: () => ({
    content: {
      hero: { eyebrow: "New collection", headline: "Objects for living", subtext: "Designed in the studio", cta_label: "Browse now", image_media_id: "hero" },
      home_sections: { sale: true, categories: true, featured: true, new_arrivals: true, quality: true, process: true, story: true, journal: true },
      quality_points: [{ title: "Made locally", text: "Small-batch production" }],
      process_steps: [{ title: "Shape", text: "We refine the form" }],
      process_image_media_id: "process",
      about: { story: "Printora began with a sketch." },
    },
    settings: { brand_name: "Printora" },
  }),
}));
jest.mock("@/components/store/MediaImg", () => ({ MediaImg: ({ alt }) => <span>{alt}</span> }));
jest.mock("@/components/store/ProductCard", () => ({
  ProductCard: ({ p }) => <article data-testid="home-product">{p.name}</article>,
  ProductGrid: ({ children }) => <div>{children}</div>,
  CardSkeleton: () => <div data-testid="home-loading" />,
}));
jest.mock("@/components/store/Countdown", () => ({ Countdown: () => <span data-testid="home-countdown" /> }));

const mountHome = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Home /></QueryClientProvider>));
  return { container, root, client };
};
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe("Home page", () => {
  afterEach(() => jest.restoreAllMocks());

  test("renders the hero and successful featured collection sections", async () => {
    jest.spyOn(api, "get").mockResolvedValue({ data: {
      campaign: { name: "Studio sale", description: "Selected objects", ends_at: "2027-01-01T00:00:00Z" },
      categories: [{ id: "c1", name: "Planters", slug: "planters", image_media_id: "cat" }],
      featured: [{ id: "p1", name: "Wave vase" }],
      new_arrivals: [{ id: "p2", name: "Pebble tray" }],
      bestsellers: [],
      articles: [{ id: "a1", title: "About PLA", slug: "about-pla", excerpt: "A material note", cover_media_id: "cover" }],
    } });
    const mounted = await mountHome();
    await settle();
    expect(mounted.container.querySelector('[data-testid="home-hero"]').textContent).toContain("Objects for living");
    expect(mounted.container.querySelector('[data-testid="home-sale-banner"]').textContent).toContain("Studio sale");
    expect(mounted.container.querySelector('[data-testid="category-tile-planters"]').textContent).toContain("Planters");
    expect(mounted.container.querySelector('[data-testid="home-featured"]').textContent).toContain("Wave vase");
    expect(mounted.container.querySelector('[data-testid="home-new-arrivals"]').textContent).toContain("Pebble tray");
    expect(mounted.container.querySelector('[data-testid="home-journal"]').textContent).toContain("About PLA");
    await act(async () => mounted.root.unmount());
    mounted.client.clear();
  });

  test("shows an unavailable collection and an empty collection state", async () => {
    jest.spyOn(api, "get").mockRejectedValue(new Error("offline"));
    const failed = await mountHome();
    await settle();
    expect(failed.container.textContent).toContain("Could not load the collection");
    await act(async () => failed.root.unmount());
    failed.client.clear();

    jest.spyOn(api, "get").mockResolvedValue({ data: { featured: [], new_arrivals: [], bestsellers: [], categories: [], articles: [] } });
    const empty = await mountHome();
    await settle();
    expect(empty.container.querySelector('[data-testid="home-empty-collection"]').textContent).toContain("collection is being prepared");
    await act(async () => empty.root.unmount());
    empty.client.clear();
  });
});
