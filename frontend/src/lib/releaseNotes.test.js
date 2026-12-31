import { parseAdminReleaseNotes } from "./releaseNotes";

describe("parseAdminReleaseNotes", () => {
  test("extracts dated change and reason entries from version sections", () => {
    const notes = parseAdminReleaseNotes([
      "# Changelog",
      "## [Unreleased] - 2026-12-31",
      "- **Changed:** Added a concise admin release summary. **Why:** Admins can scan updates quickly.",
      "## [0.2.0] - 2026-12-29",
      "- **Changed:** Older release summary. **Why:** Keep old history available.",
    ].join("\n"));

    expect(notes).toEqual([
      { version: "Unreleased", date: "2026-12-31", changed: "Added a concise admin release summary.", why: "Admins can scan updates quickly." },
      { version: "0.2.0", date: "2026-12-29", changed: "Older release summary.", why: "Keep old history available." },
    ]);
  });

  test("ignores notes without a dated version heading or both required fields", () => {
    const notes = parseAdminReleaseNotes([
      "- **Changed:** Not inside a dated release. **Why:** Ignore it.",
      "## [Unreleased]",
      "- **Changed:** No date. **Why:** Ignore it.",
      "## [0.2.0] - 2026-12-29",
      "- **Changed:** Missing reason.",
    ].join("\n"));

    expect(notes).toEqual([]);
  });

  test("returns an empty list for missing changelog content", () => {
    expect(parseAdminReleaseNotes()).toEqual([]);
  });
});
