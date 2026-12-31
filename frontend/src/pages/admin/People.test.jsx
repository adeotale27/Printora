import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { Customers } from "./People";

jest.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, children }) => open ? <div>{children}</div> : null,
  SheetContent: ({ children }) => <div>{children}</div>,
  SheetTitle: ({ children }) => <h2>{children}</h2>,
}));

const customer = {
  id: "u-1", name: "Mira Shah", email: "mira@example.com", provider: "google",
  created_at: "2026-12-01T10:00:00Z", enquiry_count: 2, status: "active",
  enquiries: [{ id: "e-1", product_name: "Vase", quantity: 1, status: "new" }],
};

const mountCustomers = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Customers /></QueryClientProvider>));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return { container, root, client };
};

describe("Admin people", () => {
  afterEach(() => jest.restoreAllMocks());

  test("opens customer details and blocks the account after confirmation", async () => {
    jest.spyOn(adminApi, "get").mockImplementation((url) => Promise.resolve({
      data: url === "/customers" ? { items: [customer] } : customer,
    }));
    const patch = jest.spyOn(adminApi, "patch").mockResolvedValue({ data: {} });
    const { container, root, client } = await mountCustomers();

    await act(async () => container.querySelector("tbody tr").click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(container.textContent).toContain("mira@example.com");
    expect(container.textContent).toContain("Block customer");
    await act(async () => container.querySelector('[data-testid="admin-customer-toggle-status"]').click());

    expect(patch).toHaveBeenCalledWith("/customers/u-1", { status: "blocked" });
    await act(async () => root.unmount());
    client.clear();
  });

  test("shows a clear empty state when no customers are returned", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [] } });
    const { container, root, client } = await mountCustomers();

    expect(container.textContent).toContain("No customers yet.");
    await act(async () => root.unmount());
    client.clear();
  });
});
