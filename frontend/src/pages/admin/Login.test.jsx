import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { adminApi } from "@/lib/api";
import AdminLogin from "./Login";

const mockNavigate = jest.fn();

jest.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));

const mountLogin = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<AdminLogin />));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return { container, root };
};

const change = async (input, value) => act(async () => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});

const submit = async (container) => act(async () => {
  container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
});

describe("Admin login", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockNavigate.mockReset();
  });

  test("submits credentials, stores the CSRF token, and navigates to the admin area", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { enabled: false } });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: { csrf_token: "csrf-123" } });
    const csrf = jest.spyOn(require("@/lib/api"), "setCsrf");
    const { container, root } = await mountLogin();

    await change(container.querySelector('[data-testid="admin-login-email-input"]'), "admin@example.com");
    await change(container.querySelector('[data-testid="admin-login-password-input"]'), "correct-horse");
    await submit(container);

    expect(post).toHaveBeenCalledWith("/auth/login", { email: "admin@example.com", password: "correct-horse" });
    expect(csrf).toHaveBeenCalledWith("csrf-123");
    expect(mockNavigate).toHaveBeenCalledWith("/admin");
    await act(async () => root.unmount());
  });

  test("shows the login error when credentials are rejected", async () => {
    jest.spyOn(adminApi, "get").mockRejectedValue(new Error("offline"));
    jest.spyOn(adminApi, "post").mockRejectedValue(new Error("Invalid credentials"));
    const { container, root } = await mountLogin();

    await change(container.querySelector('[data-testid="admin-login-email-input"]'), "admin@example.com");
    await change(container.querySelector('[data-testid="admin-login-password-input"]'), "wrong-password");
    await submit(container);

    expect(container.querySelector('[data-testid="admin-login-error"]').textContent).toContain("Invalid credentials");
    expect(mockNavigate).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  test("blocks password recovery when the confirmation does not match", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { enabled: true } });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: { csrf_token: "unused" } });
    const { container, root } = await mountLogin();
    const recoveryToggle = Array.from(container.querySelectorAll("button")).find((button) => button.textContent.includes("one-time password reset"));

    await act(async () => recoveryToggle.click());
    const inputs = container.querySelectorAll('input[autocomplete="off"], input[autocomplete="new-password"]');
    await change(container.querySelector('[data-testid="admin-login-email-input"]'), "admin@example.com");
    await change(inputs[0], "admin-42");
    await change(inputs[1], "r".repeat(32));
    await change(inputs[2], "LongPassword123");
    await change(inputs[3], "DifferentPassword123");
    await submit(container);

    expect(container.querySelector('[data-testid="admin-login-error"]').textContent).toBe("The new passwords do not match.");
    expect(post).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});
