import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ReleaseNotes } from "../../components/admin/ReleaseNotes";

const renderNotes = async (changelog) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  await act(async () => {
    root.render(<ReleaseNotes changelog={changelog} />);
  });
  return { container, unmount: () => act(async () => root.unmount()) };
};

test("renders concise dated change and reason notes while keeping full history collapsed", async () => {
  const { container, unmount } = await renderNotes([
    "# Changelog",
    "## [0.3.0] - 2026-12-31",
    "### Added",
    "- Added a dated admin summary. **Why:** Admins can scan updates quickly.",
  ].join("\n"));

  expect(container.querySelector('[data-testid="admin-changelog"]').textContent).toContain("Admins can scan updates quickly.");
  expect(container.querySelector('[data-testid="admin-changelog"]').textContent).toContain("Added:");
  expect(container.querySelector('[data-testid="admin-full-changelog"]').closest("details").open).toBe(false);
  expect(container.textContent).toContain("2026-12-31");
  await unmount();
});

test("shows an empty state and fallback text when no changelog is available", async () => {
  const { container, unmount } = await renderNotes("");

  expect(container.querySelector('[data-testid="admin-changelog-empty"]').textContent).toContain("No brief change notes");
  expect(container.querySelector('[data-testid="admin-full-changelog"]').textContent).toBe("CHANGELOG.md is not included in this deployed release.");
  await unmount();
});
