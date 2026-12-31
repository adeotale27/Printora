import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { Settings } from "./Site";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const settings = {
  brand_name: "Printora", tagline: "Objects for everyday rituals", whatsapp_number: "+91 98765 43210",
  email: "hello@example.com", social: { instagram: "", facebook: "", pinterest: "", youtube: "" },
  logo_media_id: null, base_currency: "INR", supported_currencies: ["INR", "USD"],
  geolocation_enabled: true, rounding: { mode: "none", step: 1 },
  tax_display: { mode: "inclusive", note: "Tax included" }, timezone: "Asia/Kolkata",
  fx_refresh_hours: 12, allow_discount_stacking: false, fx_provider: "manual",
  manual_rates: {}, maintenance_mode: false, seo: { title: "Printora", description: "3D printed objects" },
};

const mountSettings = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(
    <QueryClientProvider client={client}><Settings /></QueryClientProvider>,
  ));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      client.clear();
    },
  };
};

const setValue = async (element, value) => act(async () => {
  const prototype = element.tagName === "SELECT" ? window.HTMLSelectElement.prototype
    : element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("admin settings", () => {
  afterEach(() => jest.restoreAllMocks());

  test("saves settings, refreshes exchange rates, and updates password", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: {
      settings,
      currencies: ["INR", "USD", "EUR"],
      rates: { USD: 0.012, EUR: 0.011 },
      rates_at: "2026-12-01T10:00:00Z",
    } });
    const put = jest.spyOn(adminApi, "put").mockResolvedValue({ data: {} });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    const { container, unmount } = await mountSettings();

    await setValue(container.querySelector('[data-testid="admin-settings-brand-name"]'), "Printora Studio");
    await setValue(container.querySelector('[data-testid="admin-settings-rounding"]'), "custom");
    expect(container.textContent).toContain("Step (units)");
    await setValue(container.querySelector('[data-testid="admin-settings-manual-rate-usd"]'), "0.013");
    await act(async () => container.querySelector('[data-testid="admin-settings-currency-eur"]').click());
    await act(async () => container.querySelector('[data-testid="admin-settings-save-button"]').click());
    expect(put).toHaveBeenCalledWith("/settings", expect.objectContaining({
      brand_name: "Printora Studio",
      rounding: expect.objectContaining({ mode: "custom" }),
      supported_currencies: ["INR", "USD", "EUR"],
      manual_rates: { USD: 0.013 },
    }));

    await act(async () => container.querySelector('[data-testid="admin-settings-fx-refresh"]').click());
    expect(post).toHaveBeenCalledWith("/fx/refresh");

    const passwords = container.querySelectorAll('input[type="password"]');
    await setValue(passwords[0], "CurrentPass123");
    await setValue(passwords[1], "NewSecurePass123");
    await act(async () => [...container.querySelectorAll("button")].find((button) => button.textContent.includes("Change password")).click());
    expect(post).toHaveBeenCalledWith("/auth/password", {
      current_password: "CurrentPass123",
      new_password: "NewSecurePass123",
    });
    await unmount();
  });
});
