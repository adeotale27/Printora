import { parseAdminReleaseNotes } from "./releaseNotes";

describe("parseAdminReleaseNotes", () => {
  test("extracts categorized notes from the latest dated release only", () => {
    const notes = parseAdminReleaseNotes([
      "# Changelog",
      "## [0.3.0] - 2026-12-31",
      "### Added",
      "- Added concise admin release summaries. **Why:** Admins can scan updates quickly.",
      "### Fixed",
      "- Missing release metadata now uses Vercel's commit details.",
      "## [0.2.0] - 2026-12-29",
      "### Changed",
      "- Older release summary. **Why:** Keep old history available.",
    ].join("\n"));

    expect(notes).toEqual([
      { version: "0.3.0", date: "2026-12-31", category: "Added", changed: "Added concise admin release summaries.", why: "Admins can scan updates quickly." },
      { version: "0.3.0", date: "2026-12-31", category: "Fixed", changed: "Missing release metadata now uses Vercel's commit details.", why: "" },
    ]);
  });

  test("ignores notes without a dated release or a change category", () => {
    const notes = parseAdminReleaseNotes([
      "- Added note outside a release.",
      "## [0.3.0]",
      "### Added",
      "- Missing release date.",
      "## [0.2.0] - 2026-12-29",
      "- Missing category.",
    ].join("\n"));

    expect(notes).toEqual([]);
  });

  test("returns an empty list for missing changelog content", () => {
    expect(parseAdminReleaseNotes()).toEqual([]);
  });
});
