import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { EnquiryDialog } from "./EnquiryDialog";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), message: jest.fn() } }));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }) => open ? <div>{children}</div> : null,
  DialogContent: ({ children, ...props }) => <section {...props}>{children}</section>,
  DialogDescription: ({ children }) => <p>{children}</p>,
  DialogTitle: ({ children }) => <h2>{children}</h2>,
}));

const mount = async (props) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<EnquiryDialog {...props} />));
  return {
    container,
    unmount: () => act(async () => root.unmount()),
  };
};

const change = async (element, value) => act(async () => {
  const prototype = element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

const props = {
  open: true,
  onOpenChange: jest.fn(),
  product: { id: "p-1", name: "Twist Vase" },
  variant: { id: "v-1", name: "Large" },
  qty: 2,
  colour: "Ivory",
  price: { formatted: "₹2,499" },
};

describe("product enquiry dialog", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { randomUUID: () => "enquiry-test-id" },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    props.onOpenChange.mockReset();
    toast.error.mockReset();
    toast.message.mockReset();
    delete globalThis.crypto;
  });

  test("checks a coupon and submits an idempotent enquiry to WhatsApp", async () => {
    const post = jest.spyOn(api, "post").mockImplementation((url) => Promise.resolve({
      data: url === "/coupons/validate"
        ? { requested_discount_formatted: "₹250" }
        : { reference: "ENQ-123", whatsapp_url: "https://wa.me/919876543210" },
    }));
    const popup = { location: {}, close: jest.fn() };
    jest.spyOn(window, "open").mockReturnValue(popup);
    const { container, unmount } = await mount(props);

    await change(container.querySelector('[data-testid="enquiry-phone-input"]'), "+91 abc 98765");
    expect(container.querySelector('[data-testid="enquiry-phone-input"]').value).toBe("+91  98765");
    await change(container.querySelector('[data-testid="enquiry-message-input"]'), "Please pack safely.");
    await change(container.querySelector('[data-testid="enquiry-coupon-input"]'), "save10");
    await act(async () => container.querySelector('[data-testid="enquiry-coupon-check"]').click());
    expect(container.querySelector('[data-testid="enquiry-coupon-result"]').textContent).toContain("₹250");

    await act(async () => container.querySelector('[data-testid="product-detail-whatsapp-enquiry-submit"]').click());

    expect(post).toHaveBeenNthCalledWith(1, "/coupons/validate", { code: "SAVE10", product_id: "p-1", quantity: 2 });
    expect(post).toHaveBeenNthCalledWith(2, "/enquiries", {
      product_id: "p-1",
      variant_id: "v-1",
      quantity: 2,
      options: { colour: "Ivory" },
      message: "Please pack safely.",
      phone: "+91  98765",
      coupon_code: "SAVE10",
    }, { headers: { "Idempotency-Key": expect.any(String) } });
    expect(popup.location.href).toBe("https://wa.me/919876543210");
    expect(container.textContent).toContain("ENQ-123");
    await unmount();
  });

  test("reports coupon and submission failures without losing the open form", async () => {
    jest.spyOn(api, "post").mockRejectedValue({ response: { data: { detail: "Coupon is invalid" } } });
    const popup = { location: {}, close: jest.fn() };
    jest.spyOn(window, "open").mockReturnValue(popup);
    const { container, unmount } = await mount({ ...props, variant: null, colour: null });

    await change(container.querySelector('[data-testid="enquiry-coupon-input"]'), "bad-code");
    await act(async () => container.querySelector('[data-testid="enquiry-coupon-check"]').click());
    expect(toast.error).toHaveBeenCalledWith("Coupon is invalid");

    await act(async () => container.querySelector('[data-testid="product-detail-whatsapp-enquiry-submit"]').click());
    expect(toast.error).toHaveBeenCalledTimes(2);
    expect(popup.close).toHaveBeenCalled();
    expect(container.querySelector('[data-testid="product-detail-whatsapp-enquiry-submit"]')).not.toBeNull();
    await unmount();
  });
});
