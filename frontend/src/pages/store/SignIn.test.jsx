import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { api } from "@/lib/api";
import { SignInPage, SignUpPage } from "./SignIn";

let mockNavigate;
jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
  Navigate: ({ to }) => <div data-testid="navigate-route">{to}</div>,
  useNavigate: () => (...args) => mockNavigate(...args),
  useLocation: () => ({ state: null }),
}));

let mockCustomer;
jest.mock("@/lib/customerAuth", () => ({ useCustomer: () => mockCustomer }));
jest.mock("@/context/SiteContext", () => ({
  useSite: () => ({ content: { hero: { image_media_id: "hero" } }, settings: { brand_name: "Printora" } }),
}));
jest.mock("@/components/store/MediaImg", () => ({ MediaImg: ({ alt }) => <span>{alt}</span> }));

const mountAuth = async (element, entry = "/sign-in") => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(element));
  return { container, root };
};
const setInputValue = (input, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

describe("SignIn and SignUp pages", () => {
  beforeEach(() => { mockNavigate = jest.fn(); mockCustomer = { ready: true, signedIn: false, googleEnabled: true, refreshCustomer: jest.fn().mockResolvedValue(undefined) }; });
  afterEach(() => jest.restoreAllMocks());

  test("Sign-in shows Google and completes email login navigation", async () => {
    jest.spyOn(api, "post").mockResolvedValue({ data: {} });
    const mounted = await mountAuth(<SignInPage />);
    expect(mounted.container.querySelector('[data-testid="google-signin-modal-submit"]').getAttribute("href")).toContain("/auth/google/start");
    await act(async () => {
      setInputValue(mounted.container.querySelector('[data-testid="email-signin-input"]'), "ada@example.com");
      setInputValue(mounted.container.querySelector('[data-testid="email-password-input"]'), "Secret123");
    });
    await act(async () => mounted.container.querySelector('[data-testid="email-signin-form"]').dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(api.post).toHaveBeenCalledWith("/auth/email/login", { email: "ada@example.com", password: "Secret123" });
    expect(mockCustomer.refreshCustomer).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith("/shop", { replace: true });
    await act(async () => mounted.root.unmount());
  });

  test("Sign-up rejects mismatched passwords before API submission", async () => {
    const post = jest.spyOn(api, "post");
    const mounted = await mountAuth(<SignUpPage />, "/sign-up");
    await act(async () => {
      const fields = [
        ["email-signup-name", "Ada"],
        ["email-signup-email", "ada@example.com"],
        ["email-signup-password", "Secret123"],
        ["email-signup-confirm", "Different123"],
      ];
      fields.forEach(([testid, value]) => {
        setInputValue(mounted.container.querySelector(`[data-testid="${testid}"]`), value);
      });
    });
    await act(async () => mounted.container.querySelector('[data-testid="email-signup-form"]').dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(mounted.container.querySelector('[role="alert"]').textContent).toContain("Passwords do not match");
    expect(post).not.toHaveBeenCalled();
    await act(async () => mounted.root.unmount());
  });

  test("Sign-up handles API error and disables Google fallback messaging", async () => {
    jest.spyOn(api, "post").mockRejectedValue({ response: { data: { detail: "Email already exists" } } });
    mockCustomer.googleEnabled = false;
    const mounted = await mountAuth(<SignUpPage />, "/sign-up");
    expect(mounted.container.textContent).toContain("Google sign-in needs Google OAuth credentials");
    await act(async () => {
      [["email-signup-name", "Ada"], ["email-signup-email", "ada@example.com"], ["email-signup-password", "Secret123"], ["email-signup-confirm", "Secret123"]].forEach(([testid, value]) => {
        setInputValue(mounted.container.querySelector(`[data-testid="${testid}"]`), value);
      });
    });
    await act(async () => mounted.container.querySelector('[data-testid="email-signup-form"]').dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(mounted.container.querySelector('[role="alert"]').textContent).not.toBe("");
    await act(async () => mounted.root.unmount());
  });
});
