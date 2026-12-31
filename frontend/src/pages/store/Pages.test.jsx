import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { About, Contact, Account, Journal, Article } from "./Pages";

jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
  useParams: () => ({ slug: "missing" }),
}));

let mockCustomer;
jest.mock("@/context/SiteContext", () => ({
  useSite: () => ({
    content: {
      about: { image_media_id: "about", story: "Our story", philosophy: "Useful beauty", manufacturing: "Additive production", materials: "Recycled ideas", quality: "Tested objects" },
      policies: { privacy: "Privacy text", terms: "Terms text" },
    },
    settings: { whatsapp_number: "+234 800 000 0000", email: "studio@example.com", social: { instagram: "https://instagram.com/printora" } },
  }),
}));
jest.mock("@/lib/customerAuth", () => ({ useCustomer: () => mockCustomer }));
jest.mock("@/components/store/MediaImg", () => ({ MediaImg: ({ alt }) => <span>{alt}</span> }));
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));

const mountPages = async (element, entry = "/") => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>));
  return { container, root, client };
};
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
const setInputValue = (input, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("store pages", () => {
  beforeEach(() => { mockCustomer = { user: { name: "Ada Lovelace", email: "ada@example.com" }, signOut: jest.fn() }; });
  afterEach(() => jest.restoreAllMocks());

  test("About renders contextual content", async () => {
    const mounted = await mountPages(<About />);
    expect(mounted.container.querySelector('[data-testid="about-page"]').textContent).toContain("Our story");
    expect(mounted.container.textContent).toContain("Manufacturing");
    await act(async () => mounted.root.unmount());
    mounted.client.clear();
  });

  test("Contact submits successfully and replaces the form", async () => {
    jest.spyOn(api, "post").mockResolvedValue({ data: {} });
    const mounted = await mountPages(<Contact />);
    await act(async () => {
      setInputValue(mounted.container.querySelector('[data-testid="contact-name-input"]'), "Ada");
      setInputValue(mounted.container.querySelector('[data-testid="contact-email-input"]'), "ada@example.com");
      const message = mounted.container.querySelector('[data-testid="contact-message-input"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(message, "Please help with a custom vase");
      message.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => mounted.container.querySelector('form').dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(api.post).toHaveBeenCalledWith("/public/contact", expect.objectContaining({ name: "Ada" }));
    expect(mounted.container.querySelector('[data-testid="contact-success"]')).not.toBeNull();
    await act(async () => mounted.root.unmount());
    mounted.client.clear();
  });

  test("Account shows profile and enquiry history or sign-out action", async () => {
    jest.spyOn(api, "get").mockImplementation((url) => Promise.resolve({ data: url === "/account/enquiries"
      ? [{ id: "e1", product_name: "Wave vase", quantity: 2, reference: "REQ-1", created_at: "2026-01-01", displayed_price: { formatted: "₹1,500" }, status: "confirmed" }]
      : { name: "Ada Lovelace", email: "ada@example.com", created_at: "2025-01-01" } }));
    const mounted = await mountPages(<Account />);
    await settle();
    expect(mounted.container.querySelector('[data-testid="account-email"]').textContent).toContain("ada@example.com");
    expect(mounted.container.querySelector('[data-testid="account-enquiry-list"]').textContent).toContain("Wave vase");
    await act(async () => mounted.container.querySelector('[data-testid="account-signout-button"]').dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(mockCustomer.signOut).toHaveBeenCalled();
    await act(async () => mounted.root.unmount());
    mounted.client.clear();
  });

  test("Journal and Article handle empty and missing article states", async () => {
    jest.spyOn(api, "get").mockResolvedValue({ data: [] });
    const journal = await mountPages(<Journal />);
    await settle();
    expect(journal.container.textContent).toContain("No articles published yet");
    await act(async () => journal.root.unmount());
    journal.client.clear();

    jest.spyOn(api, "get").mockRejectedValue(new Error("missing"));
    const article = await mountPages(<Article />, "/journal/missing");
    await settle();
    expect(article.container.textContent).toContain("Article not found");
    await act(async () => article.root.unmount());
    article.client.clear();
  });
});
