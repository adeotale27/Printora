import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { Releases } from "./Ops";

const response = {
  current: {
    version: "0.4.0", commit_sha: "1234567890abcdef", commit_date: "2026-12-30T12:00:00Z",
    commit_message: "Release updates", environment: "production",
  },
  commits: [["abcdef123456", "2026-12-29T12:00:00Z", "Prepare release"]],
  deployments: [{
    id: "d1", created_at: "2026-12-30T12:00:00Z", version: "0.3.0", commit_sha: "fedcba987654",
    status: "succeeded", notes: "Previous release",
  }],
  changelog: "# Changelog\n## [0.4.0] - 2026-12-30\n### Changed\n- Show deployed versions. **Why:** Operators can track releases.",
};

const mountReleases = async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Releases /></QueryClientProvider>));
  return { container, root, client };
};

const settleQuery = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

describe("Admin release page", () => {
  afterEach(() => jest.restoreAllMocks());

  test("shows running version, history, release notes, and records a confirmed rollback request", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: response });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    const { container, root, client } = await mountReleases();
    await settleQuery();
    expect(container.querySelector('[data-testid="admin-release-version"]').textContent).toBe("0.4.0");
    expect(container.textContent).toContain("Prepare release");
    expect(container.textContent).toContain("Operators can track releases.");
    await act(async () => container.querySelector("button").click());
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("fedcba98"));
    expect(post).toHaveBeenCalledWith("/deployments/rollback-request", { commit_sha: "fedcba987654", version: "0.3.0" });
    await act(async () => root.unmount());
    client.clear();
  });

  test("explains when script and Vercel deployment records are created", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { ...response, deployments: [] } });
    const { container, root, client } = await mountReleases();
    await settleQuery();

    expect(container.querySelector('[data-testid="admin-deployments-empty"]').textContent).toContain("Vercel production deployments");
    expect(container.querySelector('[data-testid="admin-deployments-empty"]').textContent).toContain("first-seen time");
    expect(container.querySelector('[data-testid="admin-deployments-empty"]').textContent).toContain("not backfilled");
    await act(async () => root.unmount());
    client.clear();
  });
});
