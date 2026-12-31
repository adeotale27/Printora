import React, { act } from "react";
import { createRoot } from "react-dom/client";

const mockSite = {
  ready: true,
  signedIn: false,
  settings: {
    brand_name: "Printora",
    logo_media_id: null,
    maintenance_mode: false,
    social: { instagram: "https://instagram.test/printora" },
    email: "hello@printora.test",
    whatsapp_number: "+1 555 0100",
  },
  content: { footer: { text: "Art for considered homes.", copyright: "Printora Studio" } },
  currency: {
    code: "USD",
    options: [
      { code: "USD", symbol: "$" },
      { code: "INR", symbol: "₹" },
    ],
  },
  setCurrency: jest.fn(),
};

const mockCustomer = { ready: true, signedIn: false, user: null };

jest.mock("react-router-dom", () => {
  const React = require("react");
  return {
    Link: ({ to, children, ...props }) => React.createElement("a", { href: to, ...props }, children),
    NavLink: ({ to, children, end, className, ...props }) =>
      React.createElement("a", {
        href: to,
        ...props,
        className: typeof className === "function" ? className({ isActive: false }) : className,
      }, typeof children === "function" ? children({ isActive: false }) : children),
    Navigate: ({ to }) => React.createElement("div", { "data-testid": "navigate", "data-to": to }),
    Outlet: () => React.createElement("div", { "data-testid": "outlet" }, "Store page"),
    useLocation: () => ({ pathname: "/account" }),
  };
});

jest.mock("@/context/SiteContext", () => ({
  useSite: () => mockSite,
}));

jest.mock("@/lib/customerAuth", () => ({
  useCustomer: () => mockCustomer,
}));

jest.mock("./components/store/MediaImg", () => ({
  MediaImg: ({ alt, id, ...props }) => {
    const React = require("react");
    return React.createElement("img", { src: id ? `/api/media/${id}/thumb` : undefined, alt, ...props });
  },
}));

jest.mock("@/components/ui/select", () => {
  const React = require("react");
  return {
    Select: ({ value, onValueChange, children }) =>
      React.createElement("div", { "data-value": value, "data-testid": "select-root", "data-change": onValueChange ? "interactive" : "none" }, children),
    SelectTrigger: ({ children, ...props }) => React.createElement("button", props, children),
    SelectValue: () => React.createElement("span", null, "Current currency"),
    SelectContent: ({ children }) => React.createElement("div", null, children),
    SelectItem: ({ children, value, ...props }) =>
      React.createElement("button", { type: "button", "data-value": value, ...props }, children),
  };
});

jest.mock("@radix-ui/react-dialog", () => {
  const React = require("react");
  const passthrough = (tag = "div") => React.forwardRef(({ children, ...props }, ref) =>
    React.createElement(tag, { ...props, ref }, children));
  return {
    Root: passthrough("section"),
    Trigger: passthrough("button"),
    Portal: passthrough(),
    Overlay: passthrough(),
    Close: passthrough("button"),
    Content: passthrough(),
    Title: passthrough("h2"),
    Description: passthrough("p"),
  };
});

jest.mock("@radix-ui/react-dropdown-menu", () => {
  const React = require("react");
  const passthrough = (tag = "div") => React.forwardRef(({ children, ...props }, ref) =>
    React.createElement(tag, { ...props, ref }, children));
  const Content = React.forwardRef(({ children, sideOffset, ...props }, ref) =>
    React.createElement("div", { ...props, ref, "data-side-offset": sideOffset }, children));
  return {
    Root: passthrough("section"),
    Trigger: passthrough("button"),
    Portal: passthrough(),
    Content,
    Item: passthrough("button"),
    CheckboxItem: passthrough("button"),
    RadioItem: passthrough("button"),
    RadioGroup: passthrough(),
    Label: passthrough("label"),
    Separator: passthrough("hr"),
    Group: passthrough(),
    Sub: passthrough(),
    SubTrigger: passthrough("button"),
    SubContent: passthrough(),
    ItemIndicator: passthrough(),
  };
});

jest.mock("@radix-ui/react-toast", () => {
  const React = require("react");
  const passthrough = (tag = "div") => React.forwardRef(({ children, ...props }, ref) =>
    React.createElement(tag, { ...props, ref }, children));
  const Root = React.forwardRef(({ open, onOpenChange, children, ...props }, ref) =>
    React.createElement("div", { ...props, ref, "data-state": open ? "open" : "closed" }, children));
  return {
    Provider: passthrough(),
    Viewport: passthrough("section"),
    Root,
    Action: passthrough("button"),
    Close: passthrough("button"),
    Title: passthrough("strong"),
    Description: passthrough("p"),
  };
});

const render = async (node) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(node));
  return {
    container,
    update: (next) => act(async () => root.render(next)),
    unmount: () => act(async () => root.unmount()),
  };
};

import { Header, Logo, CurrencySelector, MobileNavigation } from "./components/store/Header";
import { StoreLayout, RequireCustomer } from "./components/store/StoreLayout";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "./components/ui/dialog";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator,
} from "./components/ui/dropdown-menu";
import { Toast, ToastAction, ToastClose, ToastDescription, ToastTitle } from "./components/ui/toast";
import { Toaster } from "./components/ui/toaster";
import { useToast, toast } from "./hooks/use-toast";

describe("store shell and shared wrappers", () => {
  afterEach(() => {
    mockSite.settings.maintenance_mode = false;
    mockSite.settings.logo_media_id = null;
    mockCustomer.ready = true;
    mockCustomer.signedIn = false;
    mockCustomer.user = null;
  });

  test("header renders brand, currency choices, signed-out actions, and mobile menu state", async () => {
    const { container, unmount } = await render(
      <>
        <Header />
        <MobileNavigation />
      </>,
    );
    expect(container.querySelector('[data-testid="navbar-container"]').textContent).toContain("Printora");
    expect(container.querySelector('[data-testid="navbar-google-signin-button"]').getAttribute("href")).toBe("/sign-in");
    expect(container.querySelector('[data-testid="select-root"]').getAttribute("data-value")).toBe("USD");
    expect(container.querySelector('[data-testid="currency-selector-option-usd"]').textContent).toContain("$ USD");
    expect(container.querySelector('[aria-label="Open menu"]').getAttribute("aria-expanded")).toBe("false");
    await act(async () => container.querySelector('[data-testid="nav-mobile-toggle"]').click());
    expect(container.querySelector('[aria-label="Close menu"]').getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[data-testid="nav-mobile-menu"]').textContent).toContain("Custom print");
    await act(async () => container.querySelector('[data-testid="nav-mobile-toggle"]').click());
    expect(container.querySelector('[data-testid="nav-mobile-menu"]')).toBeNull();
    await unmount();
  });

  test("header hides currency and switches to authenticated account state", async () => {
    mockCustomer.signedIn = true;
    mockCustomer.user = { name: "Asha Prints", email: "asha@test.local", avatar: "https://img.test/avatar.jpg" };
    mockSite.currency.options = [{ code: "USD", symbol: "$" }];
    const { container, unmount } = await render(<Header />);
    expect(container.querySelector('[data-testid="navbar-currency-selector"]')).toBeNull();
    expect(container.querySelector('[data-testid="navbar-user-avatar"]').textContent).toContain("Asha Prints");
    expect(container.querySelector('[data-testid="navbar-user-avatar"] img').getAttribute("src")).toContain("avatar.jpg");
    mockSite.currency.options = [{ code: "USD", symbol: "$" }, { code: "INR", symbol: "₹" }];
    await unmount();
  });

  test("store layout renders maintenance or normal shell, footer, and customer guards", async () => {
    mockSite.settings.maintenance_mode = true;
    const maintenance = await render(<StoreLayout />);
    expect(maintenance.container.querySelector('[data-testid="maintenance-page"]').textContent).toContain("We'll be back shortly.");
    await maintenance.unmount();

    mockSite.settings.maintenance_mode = false;
    const shell = await render(<StoreLayout />);
    expect(shell.container.querySelector('[href="#main"]')).not.toBeNull();
    expect(shell.container.querySelector('[data-testid="outlet"]').textContent).toBe("Store page");
    expect(shell.container.querySelector('[data-testid="site-footer"]').textContent).toContain("Printora Studio");
    expect(shell.container.querySelector('[aria-label="Mobile navigation"]')).not.toBeNull();
    await shell.unmount();

    const guardLoading = await render(<RequireCustomer><span>Private</span></RequireCustomer>);
    mockCustomer.ready = false;
    await guardLoading.update(<RequireCustomer><span>Private</span></RequireCustomer>);
    expect(guardLoading.container.querySelector('[data-testid="auth-loading"]')).not.toBeNull();
    mockCustomer.ready = true;
    mockCustomer.signedIn = false;
    await guardLoading.update(<RequireCustomer><span>Private</span></RequireCustomer>);
    expect(guardLoading.container.querySelector('[data-testid="navigate"]').getAttribute("data-to")).toBe("/sign-in");
    mockCustomer.signedIn = true;
    await guardLoading.update(<RequireCustomer><span>Private</span></RequireCustomer>);
    expect(guardLoading.container.textContent).toContain("Private");
    await guardLoading.unmount();
  });

  test("dialog and dropdown wrappers compose classes and expose accessible primitives", async () => {
    const { container, unmount } = await render(
      <>
        <Dialog open>
          <DialogContent className="test-dialog">
            <DialogHeader><DialogTitle>Confirm removal</DialogTitle><DialogDescription>Choose carefully.</DialogDescription></DialogHeader>
            <DialogFooter><button>Cancel</button><button>Remove</button></DialogFooter>
          </DialogContent>
        </Dialog>
        <DropdownMenu>
          <DropdownMenuContent className="test-menu" sideOffset={8}>
            <DropdownMenuLabel inset>Actions</DropdownMenuLabel>
            <DropdownMenuItem inset onClick={() => {}}>Edit</DropdownMenuItem>
            <DropdownMenuCheckboxItem checked>Featured</DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
          </DropdownMenuContent>
        </DropdownMenu>
      </>,
    );
    expect(container.querySelector(".test-dialog").textContent).toContain("Confirm removal");
    expect(container.querySelector(".test-dialog").textContent).toContain("Choose carefully.");
    expect(container.querySelector(".test-menu").className).toContain("min-w-[8rem]");
    expect(container.textContent).toContain("Actions");
    expect(container.textContent).toContain("Featured");
    await unmount();
  });

  test("toast hook adds, updates, and dismisses one live toast", async () => {
    function ToastHarness() {
      const { toasts, dismiss } = useToast();
      return (
        <div>
          <button data-testid="add" onClick={() => toast({ title: "Saved", description: "Changes stored." })}>Add</button>
          <button data-testid="update" onClick={() => toast({ title: "Initial" }).update({ title: "Updated", description: "Done." })}>Update</button>
          <button data-testid="dismiss" onClick={() => dismiss(toasts[0]?.id)}>Dismiss</button>
          <Toaster />
        </div>
      );
    }
    const { container, unmount } = await render(<ToastHarness />);
    await act(async () => container.querySelector('[data-testid="add"]').click());
    expect(container.textContent).toContain("Saved");
    expect(container.textContent).toContain("Changes stored.");
    await act(async () => container.querySelector('[data-testid="update"]').click());
    expect(container.textContent).toContain("Updated");
    expect(container.textContent).not.toContain("Saved");
    await act(async () => container.querySelector('[data-testid="dismiss"]').click());
    expect(container.querySelector('[data-state="closed"]')).not.toBeNull();
    await unmount();
  });
});
