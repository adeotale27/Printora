import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SiteProvider, useSite } from "./SiteContext";

const renderSite = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(queryClient, "invalidateQueries");
  const Consumer = () => {
    const site = useSite();
    return <><span data-testid="currency">{site.currency?.code}</span>
      <button onClick={() => site.setCurrency("USD")}>Change currency</button></>;
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(
    <QueryClientProvider client={queryClient}><SiteProvider><Consumer /></SiteProvider></QueryClientProvider>,
  ));
  return { container, root, invalidate, queryClient };
};

describe("SiteProvider", () => {
  afterEach(() => jest.restoreAllMocks());

  test("loads site settings, changes currency, and refreshes the catalog query", async () => {
    const settings = { currency: { code: "INR", options: [{ code: "USD", symbol: "$" }] } };
    jest.spyOn(api, "get").mockResolvedValue({ data: settings });
    const post = jest.spyOn(api, "post").mockResolvedValue({ data: {} });
    const { container, root, invalidate, queryClient } = await renderSite();
    await act(async () => Promise.resolve());
    expect(container.querySelector('[data-testid="currency"]').textContent).toBe("INR");
    await act(async () => container.querySelector("button").click());
    expect(post).toHaveBeenCalledWith("/public/currency", { currency: "USD" });
    expect(container.querySelector('[data-testid="currency"]').textContent).toBe("USD");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["catalog"] });
    await act(async () => root.unmount());
    queryClient.clear();
  });

  test("shows the loading skeleton then a recovery message when site settings fail", async () => {
    let rejectLoad;
    jest.spyOn(api, "get").mockImplementation(() => new Promise((resolve, reject) => { rejectLoad = reject; }));
    const { container, root, queryClient } = await renderSite();
    expect(container.querySelector('[aria-label="Loading Printora"]')).not.toBeNull();
    await act(async () => rejectLoad(new Error("offline")));
    expect(container.textContent).toContain("The store is temporarily unavailable");
    await act(async () => root.unmount());
    queryClient.clear();
  });
});
