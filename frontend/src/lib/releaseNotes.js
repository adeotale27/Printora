export const parseAdminReleaseNotes = (markdown = "") => {
  const notes = [];
  let release = null;
  let category = "";
  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(/^## \[([^\]]+)\]\s*-\s*(\d{4}-\d{2}-\d{2})\s*$/);
    if (heading) {
      if (release) break;
      release = { version: heading[1], date: heading[2] };
      continue;
    }
    if (!release) continue;
    const section = line.match(/^### (Added|Changed|Deprecated|Removed|Fixed|Security)\s*$/);
    if (section) {
      category = section[1];
      continue;
    }
    const item = line.match(/^- (.+)$/);
    if (!item) continue;
    let text = item[1];
    let itemCategory = category;
    const legacy = text.match(/^\*\*(Added|Changed|Deprecated|Removed|Fixed|Security):\*\*\s*(.+)$/);
    if (legacy) {
      itemCategory = legacy[1];
      text = legacy[2];
    }
    if (!itemCategory) continue;
    const rationale = text.match(/^(.*?)\s+\*\*Why:\*\*\s+(.+)$/);
    notes.push({
      ...release,
      category: itemCategory,
      changed: rationale ? rationale[1] : text,
      why: rationale ? rationale[2] : "",
    });
  }
  return notes;
};
