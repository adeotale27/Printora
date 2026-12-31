import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import Dashboard from "./Dashboard";

jest.mock("react-router-dom", () => {
  const React = require("react");
  return { Link: ({ to, ...props }) => React.createElement("a", { href: to, ...props }) };
});

const mountDashboard = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Dashboard /></QueryClientProvider>));
  return { container, root, client };
};

const settleQuery = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe("Admin dashboard", () => {
  afterEach(() => jest.restoreAllMocks());

  test("summarizes live counts and recent activity from the admin response", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: {
      products: { total: 14, published: 10, draft: 3, out_of_stock: 1, on_sale: 4 },
      enquiries: { total: 8, new: 2 },
      customers: 6,
      confirmed_revenue: [{ currency: "INR", amount_minor: 125000, orders: 2 }],
      analytics: { "product.view": 40, "store.search": 12, "custom_print.request_submitted": 5, "custom_print.request_abandoned": 2 },
      operations: { urgent_requests: 3, unassigned_requests: 4, overdue_requests: 2, conversion_rate: 25, abandonment_rate: 28.6 },
      work_queue: [{ id: "r1", reference: "CP-TEST", object_name: "Desk organiser", customer_name: "Asha", status: "reviewing", priority: "urgent", created_at: "2026-12-29T12:00:00Z" }],
      recent_products: [{ id: "p1", name: "Stoneware vase", status: "published", base_price_minor: 25000, base_currency: "INR", images: [] }],
      recent_enquiries: [{ id: "e1", customer_name: "", product_name: "Stoneware vase", created_at: "2026-12-30T12:00:00Z", status: "new" }],
      recent_activity: [{ id: "a1", action: "Updated inventory", created_at: "2026-12-30T12:00:00Z" }],
    } });
    const { container, root, client } = await mountDashboard();
    await settleQuery();
    expect(container.querySelector('[data-testid="stat-total-products"]').textContent).toContain("14");
    expect(container.querySelector('[data-testid="stat-new-enquiries"]').textContent).toContain("2");
    expect(container.querySelector('[data-testid="confirmed-revenue"]').textContent).toContain("2 confirmed");
    expect(container.textContent).toContain("Stoneware vase");
    expect(container.textContent).toContain("Customer");
    expect(container.textContent).toContain("Updated inventory");
    expect(container.querySelector('[data-testid="stat-urgent-requests"]').textContent).toContain("3");
    expect(container.querySelector('[data-testid="stat-conversion-rate"]').textContent).toContain("25%");
    expect(container.querySelector('[data-testid="admin-daily-work-queue"]').textContent).toContain("Desk organiser");
    await act(async () => root.unmount());
    client.clear();
  });

  test("shows the initial loading state and handles unavailable dashboard data", async () => {
    let rejectLoad;
    jest.spyOn(adminApi, "get").mockImplementation(() => new Promise((resolve, reject) => { rejectLoad = reject; }));
    const { container, root, client } = await mountDashboard();
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    await act(async () => rejectLoad(new Error("offline")));
    await settleQuery();
    expect(container.textContent).toContain("Could not load dashboard.");
    await act(async () => root.unmount());
    client.clear();
  });
});
