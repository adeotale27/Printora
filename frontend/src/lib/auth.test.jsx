import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { adminApi, api } from "./api";
import { AdminGate, useAdmin } from "./adminAuth";
import { CustomerAuthRoot, useCustomer } from "./customerAuth";

jest.mock("react-router-dom", () => {
  const React = require("react");
  return {
    Navigate: ({ to, state }) => React.createElement("div", { "data-testid": "redirect", "data-to": to, "data-from": state.from }),
    useLocation: () => ({ pathname: "/admin/reports" }),
  };
});

const mount = async (node) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(node));
  return { container, root, unmount: () => act(async () => root.unmount()) };
};

describe("authentication providers", () => {
  afterEach(() => jest.restoreAllMocks());

  test("admin gate waits for identity, publishes the admin, and redirects signed-out users", async () => {
    let finish;
    jest.spyOn(adminApi, "get").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const AdminName = () => <span>{useAdmin().email}</span>;
    const view = await mount(<AdminGate><AdminName /></AdminGate>);
    expect(view.container.querySelector('[data-testid="admin-loading"]')).not.toBeNull();
    await act(async () => finish({ data: { admin: { email: "ops@example.test" }, csrf_token: "token" } }));
    expect(view.container.textContent).toContain("ops@example.test");
    await view.unmount();

    jest.spyOn(adminApi, "get").mockRejectedValue(new Error("unauthorized"));
    const denied = await mount(<AdminGate><AdminName /></AdminGate>);
    await act(async () => Promise.resolve());
    expect(denied.container.querySelector('[data-testid="redirect"]').getAttribute("data-to")).toBe("/admin/login");
    expect(denied.container.querySelector('[data-testid="redirect"]').getAttribute("data-from")).toBe("/admin/reports");
    await denied.unmount();
  });

  test("customer provider reports signed-in state and refreshes after a later identity failure", async () => {
    const user = { id: "c1", email: "customer@example.test" };
    const get = jest.spyOn(api, "get");
    get.mockImplementation((path) => path === "/auth/me"
      ? Promise.resolve({ data: user })
      : Promise.resolve({ data: { google_enabled: true } }));
    let state;
    const Consumer = () => {
      state = useCustomer();
      return <><span data-testid="customer-state">{state.ready ? `${state.signedIn}:${state.googleEnabled}` : "loading"}</span>
        <button onClick={() => state.refreshCustomer()}>Refresh</button></>;
    };
    const view = await mount(<CustomerAuthRoot><Consumer /></CustomerAuthRoot>);
    await act(async () => Promise.resolve());
    expect(view.container.querySelector('[data-testid="customer-state"]').textContent).toBe("true:true");
    get.mockRejectedValueOnce(new Error("session expired"));
    await act(async () => view.container.querySelector("button").click());
    expect(view.container.querySelector('[data-testid="customer-state"]').textContent).toBe("false:true");
    expect(state.user).toBeNull();
    await view.unmount();
  });

  test("customer provider tolerates unavailable auth configuration and identity", async () => {
    jest.spyOn(api, "get").mockRejectedValue(new Error("offline"));
    const Consumer = () => {
      const state = useCustomer();
      return <span data-testid="customer-state">{`${state.ready}:${state.signedIn}:${state.googleEnabled}`}</span>;
    };
    const view = await mount(<CustomerAuthRoot><Consumer /></CustomerAuthRoot>);
    await act(async () => Promise.resolve());
    expect(view.container.querySelector('[data-testid="customer-state"]').textContent).toBe("true:false:false");
    await view.unmount();
  });
});
