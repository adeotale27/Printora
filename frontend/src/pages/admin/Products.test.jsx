import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { toast } from "sonner";
import Products from "./Products";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

jest.mock("react-router-dom", () => ({
  Link: ({ to, ...props }) => <a href={to} {...props} />,
  useNavigate: () => jest.fn(),
}));

jest.mock("@/components/store/MediaImg", () => ({ MediaImg: () => <span aria-hidden="true" /> }));

const product = {
  id: "p-1", slug: "clay-vase", name: "Clay vase", sku: "VASE-1", base_price_minor: 12500,
  base_currency: "INR", stock: 8, status: "draft", images: [],
};

const mountProducts = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Products /></QueryClientProvider>));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return { container, root, client };
};

const change = async (element, value) => act(async () => {
  const prototype = element.tagName === "SELECT" ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("Admin products", () => {
  afterEach(() => jest.restoreAllMocks());

  test("filters the catalogue and publishes a draft product", async () => {
    const get = jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [product], pages: 1 } });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    const { container, root, client } = await mountProducts();

    expect(container.querySelector('[data-testid="admin-product-row-clay-vase"]')).not.toBeNull();
    await change(container.querySelector('[data-testid="admin-products-search"]'), "stone");
    await change(container.querySelector('[data-testid="admin-products-status-filter"]'), "draft");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(get).toHaveBeenLastCalledWith("/products", { params: { q: "stone", status: "draft", page: 1 } });
    await act(async () => container.querySelector('[data-testid="admin-product-publish-clay-vase"]').click());
    expect(post).toHaveBeenCalledWith("/products/p-1/status", { status: "published" });
    expect(toast.success).toHaveBeenCalledWith("Published");

    await act(async () => root.unmount());
    client.clear();
  });

  test("reports a failed duplicate action", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [product], pages: 1 } });
    jest.spyOn(adminApi, "post").mockRejectedValue(new Error("Duplicate failed"));
    const { container, root, client } = await mountProducts();

    await act(async () => container.querySelector('[data-testid="admin-product-duplicate-clay-vase"]').click());
    expect(toast.error).toHaveBeenCalledWith("Duplicate failed");
    await act(async () => root.unmount());
    client.clear();
  });

  test("renders the empty result state", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [], pages: 1 } });
    const { container, root, client } = await mountProducts();

    expect(container.textContent).toContain("No products found.");
    await act(async () => root.unmount());
    client.clear();
  });
});
