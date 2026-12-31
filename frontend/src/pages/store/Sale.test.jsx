import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import Sale from "./Sale";

jest.mock("@/context/SiteContext", () => ({ useSite: () => ({ currency: { code: "INR" } }) }));
jest.mock("@/components/store/MediaImg", () => ({
  MediaImg: ({ alt }) => <span data-testid="sale-banner-image">{alt}</span>,
}));
jest.mock("@/components/store/ProductCard", () => ({
  ProductCard: ({ p }) => <article data-testid="sale-product">{p.name}</article>,
  ProductGrid: ({ children }) => <div>{children}</div>,
  CardSkeleton: () => <div data-testid="sale-product-loading" />,
}));
jest.mock("@/components/store/Countdown", () => ({
  Countdown: () => <span data-testid="sale-campaign-countdown" />,
}));

const mountSale = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Sale /></QueryClientProvider>));
  return { container, root, client };
};

const settleQuery = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe("Sale page", () => {
  afterEach(() => jest.restoreAllMocks());

  test("shows campaign details and matching sale products from the catalog response", async () => {
    jest.spyOn(api, "get").mockResolvedValue({ data: {
      campaigns: [{ id: "c1", name: "Spring studio sale", description: "Limited collection", ends_at: "2027-01-02T00:00:00Z", banner_media_id: "banner" }],
      items: [{ id: "p1", name: "Printed vase" }],
    } });
    const { container, root, client } = await mountSale();
    await settleQuery();
    expect(container.querySelector('[data-testid="sale-page"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sale-campaign-banner"]').textContent).toContain("Spring studio sale");
    expect(container.querySelector('[data-testid="sale-banner-image"]').textContent).toBe("Spring studio sale");
    expect(container.querySelector('[data-testid="sale-campaign-countdown"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sale-product"]').textContent).toBe("Printed vase");
    await act(async () => root.unmount());
    client.clear();
  });

  test("distinguishes an empty sale from an unavailable sale response", async () => {
    jest.spyOn(api, "get").mockResolvedValue({ data: { campaigns: [], items: [] } });
    const empty = await mountSale();
    await settleQuery();
    expect(empty.container.querySelector('[data-testid="sale-empty"]').textContent).toContain("no active sale");
    await act(async () => empty.root.unmount());
    empty.client.clear();

    jest.spyOn(api, "get").mockRejectedValue(new Error("offline"));
    const failed = await mountSale();
    await settleQuery();
    expect(failed.container.textContent).toContain("Could not load the sale");
    await act(async () => failed.root.unmount());
    failed.client.clear();
  });
});
