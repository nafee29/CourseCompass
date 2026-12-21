// Matches a course written elsewhere (the timetable PDF, a CU Online result card) to the catalogue.
// The code decides when the titles agree; when they do not, the title decides, because printed
// codes sometimes carry typos ("CSC334 - Technical and Business Writing" is HUM121).
const norm = (t) => t.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').replace(/\b1\b/g, 'i').trim();
const words = (t) => new Set(norm(t).split(' ').filter((w) => w.length > 2));

function similar(a, b) {
  const A = words(a);
  const B = words(b);
  let shared = 0;
  for (const w of A) if (B.has(w) || [...B].some((x) => x.length > 5 && w.length > 5 && (x.startsWith(w) || w.startsWith(x)))) shared++;
  return shared / Math.max(1, Math.min(A.size, B.size));
}
const isProject = (t) => /project/i.test(t);

// catalogue: [{ id, code, title, ... }]. Returns ({ code, title }) => course or null.
function courseMatcher(catalogue) {
  const byTitle = new Map(catalogue.map((c) => [norm(c.title), c]));
  const byCode = new Map(catalogue.map((c) => [c.code, c]));
  return ({ code, title }) => {
    const sameCode = byCode.get(code);
    if (sameCode && (!title || similar(title, sameCode.title) >= 0.5 || (isProject(title) && isProject(sameCode.title)))) return sameCode;
    const sameTitle = title && byTitle.get(norm(title));
    // Final year projects share a title across programmes; only the code tells them apart.
    if (sameTitle && !isProject(title)) return sameTitle;
    return null;
  };
}

module.exports = { courseMatcher, norm };
