// Reads a CU Online "Student Result Card" saved as PDF (Result Card page > Print > Save as PDF).
// Each semester block has a header (reg. no, name, semester, program) and one row per course:
//   CSC211 Data Structures 4 71 B 3
//   HUM141 Seerah of Holy Prophet S.A.W. 0 - Pass NC      (non-credit course)
//   CSC336 Web Technologies 3 0.0 - 0                        (current semester, no grade yet)
// A title may wrap onto the next line, so rows are read from the text of the whole block.

const MAX_PAGES = 20;

// Text of the PDF, one string per printed line.
async function pdfLines(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0,
  }).promise;
  try {
    if (doc.numPages > MAX_PAGES) throw Object.assign(new Error('too many pages'), { tooLong: true });
    const lines = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      let line = '';
      for (const item of items) {
        line += item.str;
        if (item.hasEOL) { lines.push(line.trim()); line = ''; }
      }
      lines.push(line.trim());
    }
    return lines.filter(Boolean);
  } finally {
    await doc.destroy();
  }
}

const SEMESTER = /Semester:\s*((?:Fall|Spring|Summer)\s+\d{4})/i;
const REG_NO = /Reg\.?\s*No\.?:\s*\S*?((?:FA|SP)\d{2}-[A-Z]{3}-\d{3})/i;
const NAME = /Name:\s*(.+?)\s*(?:Semester:|Father Name:|$)/;
const PROGRAM = /Program:\s*(.+?)\s*(?:Course No|$)/;
const ROW = /\b([A-Z]{3}\d{3})\s+(.+?)\s+(\d{1,2})\s+(\d{1,3}(?:\.\d+)?|-)\s+(A-?|B[+-]?|C[+-]?|D\+?|F|Pass|Fail|I|W|-)\s+(\d(?:\.\d+)?|NC|-)(?=\s|$)/g;

const LETTERS = new Set(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F']);
function gradeOf(letter) {
  if (LETTERS.has(letter)) return letter;
  if (letter === 'Pass') return 'P';
  if (letter === 'Fail') return 'F';
  return null; // "-" (not graded yet), I (incomplete), W (withdrawn)
}

// lines -> { regNo, name, program, semesters: [{ term, courses: [{ code, title, credits, grade, shown }] }] }
function parseResultCard(lines) {
  const text = lines.join('\n');
  if (!/Result Card/i.test(text)) return null;
  const header = text.split(/Course No/i)[0];
  const card = {
    regNo: header.match(REG_NO)?.[1]?.toUpperCase() || null,
    name: header.match(NAME)?.[1] || null,
    program: header.match(PROGRAM)?.[1] || null,
    semesters: [],
  };
  // Split at each "Semester: Fall 2024"; the table follows its header.
  const parts = text.split(/(?=Semester:\s*(?:Fall|Spring|Summer)\s+\d{4})/i).slice(1);
  for (const part of parts) {
    const term = part.match(SEMESTER)[1].replace(/\s+/, ' ');
    const table = part.split(/G\.P\./)[1] || '';
    const body = table.split(/CGPA\s*:/)[0].replace(/\s+/g, ' ');
    const courses = [];
    for (const m of body.matchAll(ROW)) {
      courses.push({ code: m[1], title: m[2].trim(), credits: Number(m[3]), grade: gradeOf(m[5]), shown: m[5] });
    }
    const existing = card.semesters.find((s) => s.term === term);
    if (existing) existing.courses.push(...courses);
    else card.semesters.push({ term, courses });
  }
  return card;
}

module.exports = { pdfLines, parseResultCard };
