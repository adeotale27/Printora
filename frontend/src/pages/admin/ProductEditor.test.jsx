import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { toast } from "sonner";
import ProductEditor from "./ProductEditor";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockNavigate = jest.fn();
const mockParams = { id: "new" };
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useParams: () => mockParams,
}));

jest.mock("@/components/ui/tabs", () => {
  const React = require("react");
  const Context = React.createContext(null);
  return {
    Tabs: ({ defaultValue, children }) => {
      const [value, setValue] = React.useState(defaultValue);
      return <Context.Provider value={{ value, setValue }}>{children}</Context.Provider>;
    },
    TabsList: ({ children }) => <div>{children}</div>,
    TabsTrigger: ({ value, children, ...props }) => {
      const context = React.useContext(Context);
      return <button type="button" onClick={() => context.setValue(value)} {...props}>{children}</button>;
    },
    TabsContent: ({ value, children }) => {
      const context = React.useContext(Context);
      return context.value === value ? <div>{children}</div> : null;
    },
  };
});

jest.mock("@/components/admin/ImageManager", () => ({ ImageManager: () => null }));
jest.mock("@/components/admin/ColourPicker", () => ({ ColourPicker: () => null }));

const mountEditor = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><ProductEditor /></QueryClientProvider>));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return { container, root, client };
};

const change = async (element, value) => act(async () => {
  const prototype = element.tagName === "SELECT" ? window.HTMLSelectElement.prototype
    : element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

const click = async (element) => act(async () => element.click());

describe("Admin product editor", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockNavigate.mockReset();
    mockParams.id = "new";
  });

  test("creates a product with normalized pricing, stock, tags, and status", async () => {
    jest.spyOn(adminApi, "get").mockImplementation((url) => {
      if (url === "/categories") return Promise.resolve({ data: [{ id: "cat-1", name: "Ceramics" }] });
      if (url === "/settings") return Promise.resolve({ data: { settings: { supported_currencies: ["INR", "USD"] } } });
      return Promise.resolve({ data: {} });
    });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: { id: "p-9" } });
    const { container, root, client } = await mountEditor();

    await change(container.querySelector('[data-testid="admin-product-name-input"]'), "Speckled vase");
    await change(container.querySelector('[data-testid="admin-product-sku-input"]'), "VASE-9");
    await change(container.querySelector('[data-testid="admin-product-category-select"]'), "cat-1");
    await click(container.querySelector('[data-testid="admin-product-tab-pricing"]'));
    await change(container.querySelector('[data-testid="admin-product-price-input"]'), "24.99");
    await change(container.querySelector('[data-testid="admin-product-status-select"]'), "published");
    await click(container.querySelector('[data-testid="admin-product-tab-inventory"]'));
    await change(container.querySelector('[data-testid="admin-product-stock-input"]'), "7");
    await click(container.querySelector('[data-testid="admin-product-tab-basic"]'));
    const tagsInput = Array.from(container.querySelectorAll("label")).find((label) => label.textContent.includes("Tags")).querySelector("input");
    await change(tagsInput, " handmade, decor ");
    await click(container.querySelector('[data-testid="admin-product-save-button"]'));

    expect(post).toHaveBeenCalledWith("/products", expect.objectContaining({
      name: "Speckled vase", sku: "VASE-9", category_id: "cat-1", base_price_minor: 2499,
      stock: 7, status: "published", tags: ["handmade", "decor"],
    }));
    expect(mockNavigate).toHaveBeenCalledWith("/admin/products/p-9", { replace: true });
    expect(toast.success).toHaveBeenCalledWith("Product created — you can now add images");

    await act(async () => root.unmount());
    client.clear();
  });

  test("keeps the editor open and reports a save failure", async () => {
    jest.spyOn(adminApi, "get").mockImplementation((url) => Promise.resolve({ data: url === "/categories" ? [] : { settings: { supported_currencies: ["INR"] } } }));
    jest.spyOn(adminApi, "post").mockRejectedValue(new Error("Save failed"));
    const { container, root, client } = await mountEditor();

    await click(container.querySelector('[data-testid="admin-product-save-button"]'));
    expect(toast.error).toHaveBeenCalledWith("Save failed");
    expect(container.querySelector('[data-testid="admin-product-save-button"]')).not.toBeNull();

    await act(async () => root.unmount());
    client.clear();
  });

  test("edits regional pricing, discounts, variants and specifications, then restores a saved version", async () => {
    mockParams.id = "p-1";
    const product = {
      id: "p-1", name: "Desk vase", slug: "desk-vase", sku: "VASE-1", category_id: "cat-1",
      short_description: "Small vase", description: "A hand-finished vase.", base_price_minor: 249900,
      base_currency: "INR", compare_at_minor: 299900,
      discount: { type: "percentage", value: 10, paused: false, variant_ids: ["v-1"] },
      campaign_eligible: true, regional_prices: [{ currency: "USD", price_minor: 3500, sale_price_minor: 3200, compare_at_minor: 4000 }],
      variants: [{ id: "v-1", name: "Large", sku: "VASE-1-L", colour: "Ivory", price_minor: 299900, stock: 3 }],
      material: "PLA", dimensions: "10 cm", weight_grams: 100, colours: ["Ivory"], finish: "Matte",
      specifications: [{ label: "Care", value: "Wipe clean" }], stock: 5, low_stock_threshold: 2,
      tags: ["decor"], featured: false, new_arrival: true, bestseller: false,
      seo: { title: "Desk vase", description: "A small vase" }, status: "published",
    };
    const history = [{ version: 3, summary: "Previous dimensions", changed_by: "admin@example.com", changed_at: "2026-12-01T10:00:00Z" }];
    jest.spyOn(adminApi, "get").mockImplementation((url) => {
      if (url === "/categories") return Promise.resolve({ data: [{ id: "cat-1", name: "Ceramics" }] });
      if (url === "/settings") return Promise.resolve({ data: { settings: { supported_currencies: ["INR", "USD", "EUR"] } } });
      if (url === "/products/p-1/history") return Promise.resolve({ data: history });
      if (url === "/products/p-1") return Promise.resolve({ data: product });
      return Promise.resolve({ data: {} });
    });
    const put = jest.spyOn(adminApi, "put").mockResolvedValue({ data: product });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: product });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    const { container, root, client } = await mountEditor();

    await click(container.querySelector('[data-testid="admin-product-tab-pricing"]'));
    await change(container.querySelector('[data-testid="admin-discount-value-input"]'), "20");
    await change(container.querySelector('[data-testid="admin-product-compare-input"]'), "3100");
    await click(container.querySelector('[data-testid="admin-discount-paused"]'));

    await click(container.querySelector('[data-testid="admin-product-tab-regional"]'));
    await click(container.querySelector('[data-testid="admin-regional-add"]'));
    await change(container.querySelector('[data-testid="admin-regional-row-1"] select'), "EUR");
    await change(container.querySelector('[data-testid="admin-regional-price-1"]'), "40");

    await click(container.querySelector('[data-testid="admin-product-tab-specs"]'));
    await change(container.querySelector('[data-testid="admin-product-material-input"]'), "Resin");
    await click([...container.querySelectorAll("button")].find((button) => button.textContent.includes("Add")));
    await change(container.querySelector('input[placeholder="Label"]'), "Care");
    await change(container.querySelector('input[placeholder="Value"]'), "Keep dry");

    await click(container.querySelector('[data-testid="admin-product-tab-inventory"]'));
    await click(container.querySelector('[data-testid="admin-variant-add"]'));
    await change(container.querySelector('[data-testid="admin-variant-name-1"]'), "Mini");
    await change(container.querySelector('[data-testid="admin-product-stock-input"]'), "8");
    await click(container.querySelector('[data-testid="admin-product-tab-seo"]'));
    await change([...container.querySelectorAll("label")].find((label) => label.textContent.includes("SEO title")).querySelector("input"), "Desk vase | Printora");
    await click(container.querySelector('[data-testid="admin-product-save-button"]'));

    expect(put).toHaveBeenCalledWith("/products/p-1", expect.objectContaining({
      name: "Desk vase",
      base_price_minor: 249900,
      compare_at_minor: 310000,
      discount: expect.objectContaining({ type: "percentage", value: 20, paused: true }),
      regional_prices: expect.arrayContaining([expect.objectContaining({ currency: "EUR", price_minor: 4000 })]),
      variants: expect.arrayContaining([expect.objectContaining({ id: "v-1", name: "Large" }), expect.objectContaining({ name: "Mini" })]),
      material: "Resin",
      specifications: expect.arrayContaining([expect.objectContaining({ label: "Care", value: "Keep dry" })]),
      stock: 8,
      seo: expect.objectContaining({ title: "Desk vase | Printora" }),
    }));

    await click(container.querySelector('[data-testid="admin-product-tab-history"]'));
    await click(container.querySelector('[data-testid="admin-history-restore-3"]'));
    expect(post).toHaveBeenCalledWith("/products/p-1/history/3/restore");

    await act(async () => root.unmount());
    client.clear();
  });
});
