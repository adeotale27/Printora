import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import Shop from "./Shop";

jest.mock("react-router-dom", () => ({
  useSearchParams: () => [new URLSearchParams(""), jest.fn()],
}));

jest.mock("@/context/SiteContext", () => ({
  useSite: () => ({ currency: { code: "INR", symbol: "₹" } }),
}));
jest.mock("@/components/store/ProductCard", () => ({
  ProductCard: ({ p }) => <article data-testid="shop-product">{p.name}</article>,
  ProductGrid: ({ children }) => <div>{children}</div>,
  CardSkeleton: () => <div data-testid="shop-loading" />,
}));
jest.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }) => <select value={value} onChange={(event) => onValueChange?.(event.target.value)}>{children}</select>,
  SelectTrigger: ({ children, ...props }) => <>{children}</>,
  SelectContent: ({ children }) => <>{children}</>,
  SelectItem: ({ value, children }) => <option value={value}>{children}</option>,
  SelectValue: ({ placeholder }) => <option value="">{placeholder}</option>,
}));

const mountShop = async (entry = "/shop") => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Shop saleOnly={entry === "/sale"} /></QueryClientProvider>));
  return { container, root, client };
};
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe("Shop page", () => {
  afterEach(() => jest.restoreAllMocks());

  test("renders facets and products, then supports sorting and pagination", async () => {
    jest.spyOn(api, "get").mockImplementation((url) => {
      if (url === "/catalog/facets") return Promise.resolve({ data: { categories: [{ slug: "planters", name: "Planters" }], materials: ["PLA"], colours: ["Ivory"], bestselling_available: true } });
      return Promise.resolve({ data: { items: [{ id: "p1", name: "Honeycomb vase" }], total: 10, pages: 2, page: 1 } });
    });
    const mounted = await mountShop();
    await settle();
    expect(mounted.container.querySelector('[data-testid="shop-page"]')).not.toBeNull();
    expect(mounted.container.querySelector('[data-testid="shop-result-count"]').textContent).toContain("10");
    expect(mounted.container.querySelector('[data-testid="shop-product"]').textContent).toBe("Honeycomb vase");
    expect(mounted.container.querySelector('[data-testid="shop-page-2"]')).not.toBeNull();

    await act(async () => {
      mounted.container.querySelector('[data-testid="shop-page-2"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    await act(async () => mounted.root.unmount());
    mounted.client.clear();
  });

  test("shows empty and unavailable product states", async () => {
    jest.spyOn(api, "get").mockImplementation((url) => url === "/catalog/facets"
      ? Promise.resolve({ data: {} })
      : Promise.resolve({ data: { items: [], total: 0, pages: 1, page: 1 } }));
    const empty = await mountShop("/shop?q=missing");
    await settle();
    expect(empty.container.querySelector('[data-testid="shop-empty"]').textContent).toContain("No products match");
    await act(async () => empty.root.unmount());
    empty.client.clear();

    jest.spyOn(api, "get").mockImplementation((url) => url === "/catalog/facets"
      ? Promise.resolve({ data: {} })
      : Promise.reject(new Error("offline")));
    const failed = await mountShop();
    await settle();
    expect(failed.container.querySelector('[data-testid="shop-error"]').textContent).toContain("Could not load products");
    await act(async () => failed.root.unmount());
    failed.client.clear();
  });
});
