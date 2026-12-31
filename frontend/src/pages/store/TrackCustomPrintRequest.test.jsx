import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { api } from "@/lib/api";
import TrackCustomPrintRequest from "./TrackCustomPrintRequest";

const response = {
  reference: "CP-12345678",
  object_name: "Desk organiser",
  quantity: 2,
  status: "printing",
  timeline: [
    { status: "submitted", at: "2026-12-30T09:00:00Z" },
    { status: "reviewing", at: "2026-12-30T10:00:00Z" },
    { status: "quoted", at: "2026-12-30T11:00:00Z" },
    { status: "approved", at: "2026-12-30T12:00:00Z" },
    { status: "printing", at: "2026-12-31T09:00:00Z" },
  ],
};

const mountTracker = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<MemoryRouter><TrackCustomPrintRequest /></MemoryRouter>));
  return { container, root };
};

const fillInput = (container, testid, value) => {
  const input = container.querySelector(`[data-testid="${testid}"]`);
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
};

describe("Track custom print request page", () => {
  afterEach(() => jest.restoreAllMocks());

  test("shows the customer timeline after reference and email verification", async () => {
    jest.spyOn(api, "post").mockResolvedValue({ data: response });
    const { container, root } = await mountTracker();

    await act(async () => {
      fillInput(container, "track-request-reference", response.reference);
      fillInput(container, "track-request-email", "customer@example.com");
    });
    await act(async () => container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    expect(api.post).toHaveBeenCalledWith("/public/custom-print-requests/track", {
      reference: response.reference,
      email: "customer@example.com",
    });
    const timeline = container.querySelector('[data-testid="custom-print-status-timeline"]');
    expect(timeline.textContent).toContain("Desk organiser");
    expect(timeline.querySelector('[aria-current="step"]').textContent).toContain("Printing");
    expect(timeline.textContent).toContain("Shipped");
    await act(async () => root.unmount());
  });

  test("shows a recoverable error for invalid tracking details", async () => {
    jest.spyOn(api, "post").mockRejectedValue({ response: { data: { detail: "Request not found. Check the reference and email and try again." } } });
    const { container, root } = await mountTracker();
    await act(async () => container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    expect(container.querySelector('[data-testid="track-request-error"]').textContent).toContain("Request not found");
    await act(async () => root.unmount());
  });
});
