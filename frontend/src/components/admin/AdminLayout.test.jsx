import React, { act } from "react";
import { createRoot } from "react-dom/client";
import AdminLayout from "./AdminLayout";
import { adminApi } from "@/lib/api";

const mockNavigate = jest.fn();

jest.mock("react-router-dom", () => ({
  NavLink: ({ children, className, end, onClick, to, ...props }) => (
    <a href={to} className={typeof className === "function" ? className({ isActive: false }) : className}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }} {...props}>{children}</a>
  ),
  Outlet: () => <p>Products workspace</p>,
  useNavigate: () => mockNavigate,
}));

jest.mock("@/lib/adminAuth", () => ({
  useAdmin: () => ({ email: "admin@example.com" }),
}));

jest.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children, open }) => open ? <div role="dialog">{children}</div> : null,
  SheetContent: ({ children }) => <div>{children}</div>,
  SheetTitle: ({ children }) => <h2>{children}</h2>,
}));

const render = async (node) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(node));
  return {
    container,
    unmount: () => act(async () => {
      root.unmount();
      container.remove();
    }),
  };
};

describe("admin navigation layout", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockNavigate.mockReset();
  });

  test("renders the signed-in navigation and closes the mobile drawer after navigation", async () => {
    const { container, unmount } = await render(<AdminLayout />);

    expect(container.querySelector('[data-testid="admin-current-email"]').textContent).toBe("admin@example.com");
    expect(container.textContent).toContain("Products workspace");
    expect(container.querySelectorAll('[data-testid^="admin-nav-"]')).toHaveLength(14);
    expect(container.querySelector('a[href="#admin-main"]').textContent).toContain("Skip to admin content");
    expect(container.querySelector("#admin-main").getAttribute("tabindex")).toBe("-1");

    await act(async () => container.querySelector('[aria-label="Open admin menu"]').click());
    const productLinks = [...document.querySelectorAll('[data-testid="admin-nav-products"]')];
    expect(productLinks).toHaveLength(2);
    await act(async () => productLinks[1].click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await unmount();
  });

  test("logs out through the admin API and routes to sign-in", async () => {
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    const { container, unmount } = await render(<AdminLayout />);

    await act(async () => container.querySelector('[data-testid="admin-logout-button"]').click());

    expect(post).toHaveBeenCalledWith("/auth/logout");
    expect(mockNavigate).toHaveBeenCalledWith("/admin/login");
    await unmount();
  });
});
