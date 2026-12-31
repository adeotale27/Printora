export const parseAdminReleaseNotes = (markdown = "") => {
  const notes = [];
  let release = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(/^## \[([^\]]+)\]\s*-\s*(\d{4}-\d{2}-\d{2})\s*$/);
    if (heading) {
      release = { version: heading[1], date: heading[2] };
      continue;
    }
    if (!release) continue;
    const entry = line.match(/^- \*\*Changed:\*\* (.+?) \*\*Why:\*\* (.+)$/);
    if (entry) notes.push({ ...release, changed: entry[1], why: entry[2] });
  }
  return notes;
};
