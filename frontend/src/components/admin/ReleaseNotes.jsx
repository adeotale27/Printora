import { parseAdminReleaseNotes } from "../../lib/releaseNotes";

export const ReleaseNotes = ({ changelog = "" }) => {
  const notes = parseAdminReleaseNotes(changelog);
  return (
    <>
      <section className="card-flat mt-6 p-4 sm:p-6">
        <h2 className="mb-4 font-display font-semibold">Recent change notes</h2>
        {notes.length ? (
          <ul className="divide-y divide-line" data-testid="admin-changelog">
            {notes.map((note, index) => (
              <li key={`${note.version}-${note.date}-${index}`} className="py-3 first:pt-0 last:pb-0">
                <p className="mb-1 text-xs text-charcoal/50">{note.version} · {note.date}</p>
                <p className="text-sm"><span className="font-medium">{note.category}:</span> {note.changed}</p>
                {note.why && <p className="mt-1 text-xs text-charcoal/60"><span className="font-medium">Why:</span> {note.why}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-charcoal/60" data-testid="admin-changelog-empty">No brief change notes have been added yet.</p>}
      </section>
      <details className="card-flat mt-4 p-4 sm:p-6">
        <summary className="cursor-pointer font-display text-sm font-semibold">Full changelog</summary>
        <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap text-xs" data-testid="admin-full-changelog">{changelog || "CHANGELOG.md is not included in this deployed release."}</pre>
      </details>
    </>
  );
};
