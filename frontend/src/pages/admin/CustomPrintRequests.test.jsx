import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { adminApi } from "@/lib/api";
import { toast } from "sonner";
import CustomPrintRequests from "./CustomPrintRequests";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

jest.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, children }) => open ? <div>{children}</div> : null,
  SheetContent: ({ children }) => <div>{children}</div>,
  SheetTitle: ({ children }) => <h2>{children}</h2>,
}));

const request = {
  id: "r-1", reference: "CPR-204", created_at: "2026-12-20T09:00:00Z", customer_name: "Asha",
  customer_email: "asha@example.com", object_name: "Desk organizer", quantity: 4, status: "new",
  description: "A modular organizer", material: "Wood", finish: "Matte", timeline: "Next month",
  budget: "Under ₹5,000", dimensions_mm: { flexible: true }, colors: [], notes: [],
};

const mountRequests = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<MemoryRouter><QueryClientProvider client={client}><CustomPrintRequests /></QueryClientProvider></MemoryRouter>));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return { container, root, client };
};

const change = async (element, value) => act(async () => {
  const prototype = element.tagName === "SELECT" ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("Admin custom print requests", () => {
  afterEach(() => jest.restoreAllMocks());

  test("reviews a request and saves its new status and internal note", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [request], pages: 1, counts: { reviewing: 1 } } });
    const patch = jest.spyOn(adminApi, "patch").mockResolvedValue({ data: { ...request, status: "reviewing" } });
    const { container, root, client } = await mountRequests();

    await act(async () => container.querySelector('[data-testid="admin-custom-print-row-CPR-204"]').click());
    expect(container.textContent).toContain("Desk organizer");
    const statusSelect = Array.from(container.querySelectorAll("select")).find((select) =>
      Array.from(select.options).some((option) => option.value === "approved"));
    expect(Array.from(statusSelect.options).map((option) => option.value)).toEqual([
      "new", "reviewing", "quoted", "approved", "printing", "shipped", "closed",
    ]);
    await change(statusSelect, "reviewing");
    const textareas = container.querySelectorAll("textarea");
    const note = textareas[textareas.length - 1];
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
      setter.call(note, "Asked for a finish sample");
      note.dispatchEvent(new Event("input", { bubbles: true }));
      note.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => container.querySelector('[data-testid="admin-custom-print-save"]').click());

    expect(patch).toHaveBeenCalledWith("/custom-print-requests/r-1", expect.objectContaining({ status: "reviewing", note: "Asked for a finish sample" }));
    expect(toast.success).toHaveBeenCalledWith("Custom print request updated");
    await act(async () => root.unmount());
    client.clear();
  });

  test("reports a failed status update", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [request], pages: 1, counts: {} } });
    jest.spyOn(adminApi, "patch").mockRejectedValue(new Error("Update unavailable"));
    const { container, root, client } = await mountRequests();

    await act(async () => container.querySelector('[data-testid="admin-custom-print-row-CPR-204"]').click());
    const statusSelect = Array.from(container.querySelectorAll("select")).find((select) =>
      Array.from(select.options).some((option) => option.value === "approved"));
    await change(statusSelect, "reviewing");
    await act(async () => container.querySelector('[data-testid="admin-custom-print-save"]').click());
    expect(toast.error).toHaveBeenCalledWith("Update unavailable");
    await act(async () => root.unmount());
    client.clear();
  });

  test("renders an empty state", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [], pages: 1, counts: {} } });
    const { container, root, client } = await mountRequests();

    expect(container.textContent).toContain("No custom print requests found.");
    await act(async () => root.unmount());
    client.clear();
  });
});
