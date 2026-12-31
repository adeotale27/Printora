import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import ProductDetail from "./ProductDetail";

jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
  useParams: () => ({ slug: "wave-vase" }),
}));

let mockSignedIn = true;
jest.mock("@/context/SiteContext", () => ({
  useSite: () => ({ currency: { code: "INR" }, settings: { tax_display: "incl." } }),
}));
jest.mock("@/lib/customerAuth", () => ({
  useCustomer: () => ({ ready: true, signedIn: mockSignedIn }),
}));
jest.mock("@/components/store/MediaImg", () => ({ MediaImg: ({ alt }) => <span>{alt}</span> }));
jest.mock("@/components/store/Price", () => ({
  Price: ({ testid }) => <span data-testid={testid}>₹1,500</span>,
  PriceNote: () => <span>Tax note</span>,
}));
jest.mock("@/components/store/ProductCard", () => ({
  ProductCard: ({ p }) => <article>{p.name}</article>,
  ProductGrid: ({ children }) => <div>{children}</div>,
}));
jest.mock("@/components/store/EnquiryDialog", () => ({
  EnquiryDialog: ({ open, qty, colour }) => open ? <div data-testid="enquiry-dialog">{qty}-{colour}</div> : null,
}));
jest.mock("@/lib/colours", () => ({ Swatch: () => <span /> }));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }) => open ? <div>{children}</div> : null,
  DialogContent: ({ children }) => <div>{children}</div>,
  DialogTitle: ({ children }) => <h2>{children}</h2>,
}));
jest.mock("@/components/ui/tabs", () => ({
  Tabs: ({ children }) => <div>{children}</div>,
  TabsList: ({ children }) => <div>{children}</div>,
  TabsTrigger: ({ children }) => <button>{children}</button>,
  TabsContent: ({ children }) => <div>{children}</div>,
}));

const mountProduct = async (slug = "wave-vase") => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><ProductDetail /></QueryClientProvider>));
  return { container, root, client };
};
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
const product = {
  id: "p1", name: "Wave vase", sku: "WV-1", category: "Vases", category_slug: "vases",
  short_description: "A sculpted vessel", description: "Detailed vase description",
  material: "PLA", dimensions: "20 cm", weight_grams: 800, finish: "Matte",
  availability: "in_stock", max_quantity: 5, price: { amount: 1500, formatted: "₹1,500" },
  images: [{ media_id: "i1", alt: "Front" }, { media_id: "i2", alt: "Side" }],
  variants: [{ id: "v1", name: "Small", price: { amount: 1500 }, sku: "WV-S", availability: "in_stock" }],
  colours: ["Ivory", "Charcoal"], related: [],
};

describe("ProductDetail page", () => {
  afterEach(() => { jest.restoreAllMocks(); mockSignedIn = true; });

  test("switches gallery, variant, colour and quantity and opens enquiry", async () => {
    jest.spyOn(api, "get").mockResolvedValue({ data: product });
    const mounted = await mountProduct();
    await settle();
    expect(mounted.container.querySelector('[data-testid="product-detail-name"]').textContent).toBe("Wave vase");

    await act(async () => mounted.container.querySelector('[data-testid="gallery-thumb-1"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await act(async () => mounted.container.querySelector('[data-testid="variant-option-v1"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await act(async () => mounted.container.querySelector('[data-testid="colour-option-ivory"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await act(async () => mounted.container.querySelector('[data-testid="qty-increase"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(mounted.container.querySelector('[data-testid="qty-value"]').textContent).toBe("2");

    await act(async () => mounted.container.querySelector('[data-testid="product-card-whatsapp-button"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(mounted.container.querySelector('[data-testid="enquiry-dialog"]').textContent).toContain("2-Ivory");
    await act(async () => mounted.root.unmount());
    mounted.client.clear();
  });

  test("renders not-found for missing or failed products", async () => {
    jest.spyOn(api, "get").mockResolvedValue({ data: null });
    const missing = await mountProduct("missing");
    await settle();
    expect(missing.container.querySelector('[data-testid="product-not-found"]').textContent).toContain("Product not found");
    await act(async () => missing.root.unmount());
    missing.client.clear();
  });
});
