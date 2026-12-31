import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { Campaigns, Coupons } from "./Promotions";

jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }) => open ? <div>{children}</div> : null,
  DialogContent: ({ children, ...props }) => <div {...props}>{children}</div>,
  DialogTitle: ({ children }) => <h2>{children}</h2>,
}));

const mount = async (Component) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Component /></QueryClientProvider>));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return { container, root, client };
};

const change = async (element, value) => act(async () => {
  const prototype = element.tagName === "SELECT" ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("Admin promotions", () => {
  afterEach(() => jest.restoreAllMocks());

  test("previews and saves a percentage campaign with the entered scheduling data", async () => {
    jest.spyOn(adminApi, "get").mockImplementation((url) => Promise.resolve({
      data: url === "/products" ? { items: [] } : [],
    }));
    const post = jest.spyOn(adminApi, "post").mockImplementation((url) => Promise.resolve({
      data: url === "/campaigns/preview"
        ? { count: 1, products: [{ id: "p-1", name: "Vase", price: { formatted: "₹80" } }], overlapping_campaigns: [] }
        : {},
    }));
    const { container, root, client } = await mount(Campaigns);
    await act(async () => container.querySelector('[data-testid="admin-campaign-create-button"]').click());
    await change(container.querySelector('[data-testid="admin-campaign-name-input"]'), "Summer edit");
    await change(container.querySelector('[data-testid="admin-campaign-value-input"]'), "20");
    await act(async () => container.querySelector('[data-testid="admin-campaign-preview-button"]').click());

    expect(container.querySelector('[data-testid="admin-campaign-preview"]').textContent).toContain("1 products affected");
    await act(async () => container.querySelector('[data-testid="admin-campaign-save-button"]').click());
    expect(post).toHaveBeenCalledWith("/campaigns", expect.objectContaining({
      name: "Summer edit", discount_type: "percentage", discount_value: 20,
      scope: "all", product_ids: [], category_ids: [],
    }));

    await act(async () => root.unmount());
    client.clear();
  });

  test("uppercases coupon codes and converts fixed amounts to minor units on save", async () => {
    jest.spyOn(adminApi, "get").mockImplementation((url) => Promise.resolve({
      data: url === "/products" ? { items: [] } : [],
    }));
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    const { container, root, client } = await mount(Coupons);

    await act(async () => container.querySelector('[data-testid="admin-coupon-create-button"]').click());
    await change(container.querySelector('[data-testid="admin-coupon-code-input"]'), "spring10");
    await change(container.querySelector("select"), "fixed");
    await change(container.querySelector('[data-testid="admin-coupon-value-input"]'), "12.50");
    expect(container.querySelector('[data-testid="admin-coupon-code-input"]').value).toBe("SPRING10");
    await act(async () => container.querySelector('[data-testid="admin-coupon-save-button"]').click());

    expect(post).toHaveBeenCalledWith("/coupons", expect.objectContaining({
      code: "SPRING10", type: "fixed", value: 1250, min_order_minor: 0,
    }));
    await act(async () => root.unmount());
    client.clear();
  });
});
