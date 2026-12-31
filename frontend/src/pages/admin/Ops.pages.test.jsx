import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { adminApi } from "@/lib/api";
import { Audit, Releases, System } from "./Ops";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mount = async (Component) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.render(<QueryClientProvider client={client}><Component /></QueryClientProvider>));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      client.clear();
    },
  };
};

const auditEntry = {
  id: "audit-1",
  created_at: "2026-12-01T10:00:00Z",
  admin_email: "admin@example.com",
  action: "updated",
  entity_type: "site_content",
  request_id: "request-1234567890",
  restorable: true,
  before: { headline: "Old" },
  after: { headline: "New" },
};

describe("admin operations pages", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("filters audit records, expands before and after details, and restores a change", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: { items: [auditEntry], pages: 2 } });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    const { container, unmount } = await mount(Audit);

    await act(async () => container.querySelector("tbody tr button").click());
    expect(container.textContent).toContain('"headline": "Old"');
    expect(container.textContent).toContain('"headline": "New"');

    await act(async () => container.querySelector('[data-testid="admin-audit-restore-audit-1"]').click());
    expect(post).toHaveBeenCalledWith("/audit/audit-1/restore");

    const filter = container.querySelector('[data-testid="admin-audit-filter"]');
    await act(async () => {
      filter.value = "product";
      filter.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(adminApi.get).toHaveBeenLastCalledWith("/audit", { params: { entity_type: "product", page: 1 } });
    await unmount();
  });

  test("renders system health metrics, service jobs, errors, and slow-query detail", async () => {
    jest.spyOn(adminApi, "get").mockImplementation((url) => Promise.resolve({
      data: url === "/system/health" ? {
        status: "healthy",
        database: {
          connected: true, ping_ms: 2, latency_ms: { p50: 1, p95: 2, p99: 3 },
          pool: { in_use: 1, max_size: 10, utilisation_pct: 10, open_connections: 2 },
          commands: 12, failed_writes: 0, slow_queries: [{ at: "today", command: "find", ms: 200 }],
        },
        http: {
          uptime_s: 120, requests: 9, latency_ms: { p50: 1, p95: 2, p99: 3 },
          status: { "2xx": 9 }, events: { job_failure: 1 }, routes: [{ route: "/api/shop", count: 9, p95: 2 }],
        },
        process: { memory_mb: 30, cpu_percent: 5, system_memory_percent: 40 },
        exchange_rates_at: "2026-12-01T10:00:00Z",
        storage_configured: true,
        jobs: [{ name: "fx_refresh", last_status: "ok", last_run_at: "2026-12-01T10:00:00Z" }],
      } : {
        persisted: [{ at: "today", status: 500, method: "GET", path: "/api/shop", error: "RuntimeError", request_id: "req-1" }],
        recent_in_memory: [],
      },
    }));
    const { container, unmount } = await mount(System);

    expect(container.querySelector('[data-testid="admin-health-status"]').textContent).toContain("ok");
    expect(container.querySelector('[data-testid="admin-health-requests"]').textContent).toBe("9");
    expect(container.textContent).toContain("Job: fx_refresh");
    expect(container.textContent).toContain("find · 200 ms");
    expect(container.textContent).toContain("RuntimeError");
    await unmount();
  });

  test("shows release details and records a confirmed rollback request", async () => {
    jest.spyOn(adminApi, "get").mockResolvedValue({ data: {
      current: { version: "1.2.3", commit_sha: "abcdef1234567890", commit_date: "2026-12-01", commit_message: "Release", environment: "test" },
      commits: [["abcdef12", "2026-12-01", "Release"]],
      deployments: [{ id: "dep-1", created_at: "2026-12-01", version: "1.2.3", commit_sha: "abcdef1234567890", status: "succeeded", notes: "Stable" }],
      changelog: "## [1.2.3] - 2026-12-01\n- **Changed:** Updated the release. **Why:** Keep a short record.",
    } });
    const post = jest.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    const { container, unmount } = await mount(Releases);

    expect(container.querySelector('[data-testid="admin-release-version"]').textContent).toBe("1.2.3");
    expect(container.textContent).toContain("Keep a short record.");
    await act(async () => container.querySelector("button").click());
    expect(post).toHaveBeenCalledWith("/deployments/rollback-request", { commit_sha: "abcdef1234567890", version: "1.2.3" });
    await unmount();
  });
});
