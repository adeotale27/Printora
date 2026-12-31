import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { Journal, Content, Settings } from "./Site";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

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
  const prototype = element.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value").set;
  setter.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
});

const content = {
  hero: { eyebrow: "Made with care", headline: "A considered home", subtext: "Thoughtful objects", cta_label: "Explore", image_media_id: null },
  about: { story: "", philosophy: "", manufacturing: "", materials: "", quality: "", image_media_id: null },
  process_steps: [], quality_points: [],
  home_sections: { featured: true, new_arrivals: true, bestsellers: true, categories: true, sale: true, process: true, story: true, quality: true, journal: true },
  process_image_media_id: null, footer: { text: "", copyright: "" }, seo: { title: "", description: "" },
  policies: { privacy: "", terms: "" },
};

describe("Admin site pages", () => {
  afterEach(() => jest.restoreAllMocks());

  test("creates a journal draft and closes the editor after a successful save", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: [] });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: { id: "article-1" } });
    const { container, root, client } = await mount(Journal);

    expect(container.textContent).toContain("No articles yet.");
    await act(async () => container.querySelector('[data-testid="admin-article-create-button"]').click());
    await change(container.querySelector('[data-testid="admin-article-title-input"]'), "A quiet morning");
    await change(container.querySelector('[data-testid="admin-article-excerpt-input"]'), "Notes from the studio");
    await change(container.querySelector('[data-testid="admin-article-body-input"]'), "The making process");
    await act(async () => container.querySelector('[data-testid="admin-article-save-button"]').click());

    expect(post).toHaveBeenCalledWith("/articles", expect.objectContaining({
      title: "A quiet morning", excerpt: "Notes from the studio", body: "The making process", published: false,
    }));
    expect(container.querySelector('[data-testid="admin-article-dialog"]')).toBeNull();
    await act(async () => root.unmount());
    client.clear();
  });

  test("saves updated home-page content and preserves the rest of the document", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: content });
    const put = jest.spyOn(adminApi, "put").mockResolvedValue({ data: content });
    const { container, root, client } = await mount(Content);

    await change(container.querySelector('[data-testid="admin-content-hero-headline"]'), "Objects for everyday rituals");
    await act(async () => container.querySelector('[data-testid="admin-content-save-button"]').click());

    expect(put).toHaveBeenCalledWith("/content", expect.objectContaining({
      hero: expect.objectContaining({ headline: "Objects for everyday rituals" }),
      policies: { privacy: "", terms: "" },
      home_sections: expect.objectContaining({ journal: true }),
    }));
    await act(async () => root.unmount());
    client.clear();
  });

  test("shows store timezones as a dropdown", async () => {
    const settings = {
      brand_name: "Printora", tagline: "", description: "", logo_media_id: null, whatsapp_number: "", email: "",
      social: {}, base_currency: "INR", supported_currencies: ["INR", "USD"], geolocation_enabled: true,
      fx_provider: "open.er-api.com", fx_refresh_hours: 12, manual_rates: {},
      rounding: { mode: "whole", step: 1 }, tax_display: { mode: "none", note: "" },
      timezone: "Asia/Kolkata", allow_discount_stacking: false, maintenance_mode: false, media_storage: "emergent",
      seo: { title: "", description: "" },
    };
    jest.spyOn(adminApi, "get").mockResolvedValue({
      data: { settings, rates: {}, rates_at: "2026-12-31T00:00:00Z", currencies: ["INR", "USD"], timezones: ["UTC", "Asia/Kolkata", "America/New_York"] },
    });
    const { container, root, client } = await mount(Settings);

    const timezone = container.querySelector('[data-testid="admin-settings-timezone"]');
    expect(timezone.tagName).toBe("SELECT");
    expect(Array.from(timezone.options).map((option) => option.value)).toEqual(["UTC", "Asia/Kolkata", "America/New_York"]);
    await act(async () => root.unmount());
    client.clear();
  });
});
