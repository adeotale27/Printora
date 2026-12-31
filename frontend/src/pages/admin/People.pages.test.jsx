import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { Categories, Enquiries } from "./People";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }) => open ? <div>{children}</div> : null,
  DialogContent: ({ children, ...props }) => <div {...props}>{children}</div>,
  DialogTitle: ({ children }) => <h2>{children}</h2>,
}));
jest.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, children }) => open ? <div>{children}</div> : null,
  SheetContent: ({ children }) => <div>{children}</div>,
  SheetTitle: ({ children }) => <h2>{children}</h2>,
}));
jest.mock("@/components/admin/ui", () => ({
  ...jest.requireActual("@/components/admin/ui"),
  MediaPicker: () => null,
}));

const mount = async (Component) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Component /></QueryClientProvider>));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      client.clear();
    },
  };
};

const change = async (element, value) => act(async () => {
  const prototype = element.tagName === "SELECT" ? window.HTMLSelectElement.prototype
    : element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("admin categories and enquiries", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("edits a category, saves it, and deletes it only after confirmation", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: [{
      id: "cat-1", name: "Vases", slug: "vases", description: "Decor", image_media_id: null,
      active: true, product_count: 3, sort_order: 0,
    }] });
    const put = jest.spyOn(adminApi, "put").mockResolvedValue({ data: {} });
    const remove = jest.spyOn(adminApi, "delete").mockResolvedValue({ data: {} });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    const { container, unmount } = await mount(Categories);

    await act(async () => container.querySelector('[data-testid="admin-category-edit-vases"]').click());
    await change(container.querySelector('[data-testid="admin-category-name-input"]'), "Ceramic vases");
    await act(async () => container.querySelector('[data-testid="admin-category-save-button"]').click());
    expect(put).toHaveBeenCalledWith("/categories/cat-1", expect.objectContaining({ name: "Ceramic vases" }));

    await act(async () => container.querySelector("tbody tr button.text-red-700").click());
    expect(remove).toHaveBeenCalledWith("/categories/cat-1");
    await unmount();
  });

  test("reviews an enquiry, records a confirmed amount, and presents its WhatsApp reply", async () => {
    const enquiry = {
      id: "enq-1", reference: "ENQ-123", created_at: "2026-12-01T10:00:00Z", status: "new",
      customer_name: "Mira", customer_email: "mira@example.com", customer_phone: "9876543210",
      product_name: "Twist Vase", sku: "TV-1", quantity: 2, variant: { name: "Large" },
      options: { colour: "Ivory" }, displayed_price: { formatted: "₹2,500" }, display_currency: "INR",
      canonical_price: { amount_minor: 250000, currency: "INR" },
      applied_discount: { percent: 10, source: "campaign" }, campaign: { name: "Studio sale" },
      coupon: { code: "SAVE", requested_discount_minor: 5000 }, message: "Please wrap carefully.",
      notes: [{ id: "note-1", text: "Call first", by: "Admin", at: "2026-12-01T10:00:00Z" }],
      confirmed_sale: null, restorable: false,
    };
    jest.spyOn(adminApi, "get").mockImplementation((url) => Promise.resolve({
      data: url === "/enquiries" ? { items: [enquiry], pages: 1, counts: { new: 1 } } : [],
    }));
    const patch = jest.spyOn(adminApi, "patch").mockResolvedValue({ data: {} });
    const { container, unmount } = await mount(Enquiries);

    await act(async () => container.querySelector('[data-testid="admin-enquiry-row-ENQ-123"]').click());
    expect(container.textContent).toContain("Studio sale");
    expect(container.textContent).toContain("Call first");
    expect(container.querySelector('[data-testid="admin-whatsapp-reply-button"]').getAttribute("href")).toContain("wa.me/919876543210");

    await change(container.querySelector('[data-testid="admin-enquiry-status-select"]'), "confirmed");
    await change(container.querySelector('[data-testid="admin-enquiry-confirmed-amount"]'), "25");
    await change(container.querySelector('[data-testid="admin-enquiry-note-input"]'), "Confirmed by phone");
    await act(async () => container.querySelector('[data-testid="admin-enquiry-save-button"]').click());

    expect(patch).toHaveBeenCalledWith("/enquiries/enq-1", {
      status: "confirmed",
      note: "Confirmed by phone",
      confirmed_amount_minor: 2500,
      confirmed_currency: "INR",
    });
    await unmount();
  });

  test("marks a contact message as replied from its separate inbox tab", async () => {
    jest.spyOn(adminApi, "get").mockImplementation((url) => Promise.resolve({
      data: url === "/enquiries" ? { items: [], pages: 1, counts: {} } : [{
        id: "msg-1", name: "Asha", email: "asha@example.com", status: "new",
        message: "Can you make a custom lamp?", created_at: "2026-12-01T10:00:00Z",
      }],
    }));
    const patch = jest.spyOn(adminApi, "patch").mockResolvedValue({ data: {} });
    const { container, unmount } = await mount(Enquiries);

    await act(async () => container.querySelector('[data-testid="admin-contact-tab"]').click());
    expect(container.textContent).toContain("Can you make a custom lamp?");
    await act(async () => container.querySelector('[data-testid="admin-contact-mark-replied-msg-1"]').click());
    expect(patch).toHaveBeenCalledWith("/contact-messages/msg-1", { status: "replied" });
    await unmount();
  });
});
