import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { api } from "@/lib/api";
import CustomPrintRequest from "./CustomPrintRequest";

jest.mock("@/context/SiteContext", () => ({
  useSite: () => ({ currency: { code: "INR", symbol: "₹" } }),
}));

const mountRequest = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<MemoryRouter><CustomPrintRequest /></MemoryRouter>));
  return { container, root };
};
const setInput = (container, testid, value) => {
  const input = container.querySelector(`[data-testid="${testid}"]`);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("CustomPrintRequest page", () => {
  afterEach(() => jest.restoreAllMocks());

  test("validates exact dimensions when the flexible option is unchecked", async () => {
    const mounted = await mountRequest();
    await act(async () => mounted.container.querySelector("#dimensions-flexible").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await act(async () => mounted.container.querySelector('[data-testid="custom-print-form"]').dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(mounted.container.querySelector('[data-testid="custom-print-error"]').textContent).toContain("Enter width");
    await act(async () => mounted.root.unmount());
  });

  test("submits a complete brief and shows the returned reference", async () => {
    jest.spyOn(api, "post").mockResolvedValue({ data: { reference: "CPR-123" } });
    const mounted = await mountRequest();
    await act(async () => {
      setInput(mounted.container, "custom-print-object-name", "Desk organiser");
      setInput(mounted.container, "custom-print-description", "A compact organiser with three compartments.");
      const name = mounted.container.querySelector('input[autocomplete="name"]');
      name.value = "Ada";
      name.dispatchEvent(new Event("input", { bubbles: true }));
      const email = mounted.container.querySelector('input[autocomplete="email"]');
      email.value = "ada@example.com";
      email.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => mounted.container.querySelector('[data-testid="custom-print-form"]').dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(api.post).toHaveBeenCalledWith("/public/custom-print-requests", expect.any(FormData));
    expect(mounted.container.querySelector('[data-testid="custom-print-success"]').textContent).toContain("CPR-123");
    expect(mounted.container.querySelector('a[href="/track-request"]').textContent).toContain("Track request progress");
    await act(async () => mounted.root.unmount());
  });

  test("shows a recoverable API error", async () => {
    jest.spyOn(api, "post").mockRejectedValue({ response: { data: { detail: "Request could not be saved" } } });
    const mounted = await mountRequest();
    await act(async () => {
      setInput(mounted.container, "custom-print-object-name", "Desk organiser");
      setInput(mounted.container, "custom-print-description", "A compact organiser with three compartments.");
      const name = mounted.container.querySelector('input[autocomplete="name"]');
      name.value = "Ada"; name.dispatchEvent(new Event("input", { bubbles: true }));
      const email = mounted.container.querySelector('input[autocomplete="email"]');
      email.value = "ada@example.com"; email.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => mounted.container.querySelector('[data-testid="custom-print-form"]').dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(mounted.container.querySelector('[data-testid="custom-print-error"]')).not.toBeNull();
    await act(async () => mounted.root.unmount());
  });
});
