// COMSATS grading, following the formulas used by COMSATS Plus (comsatsplus.com/calculator).

export const GRADE_POINTS = { A: 4, 'A-': 3.66, 'B+': 3.33, B: 3, 'B-': 2.66, 'C+': 2.33, C: 2, 'C-': 1.66, 'D+': 1.33, D: 1, F: 0 };
export const LETTERS = Object.keys(GRADE_POINTS);

// Lowest percentage for each letter.
const BANDS = [[85, 'A'], [80, 'A-'], [75, 'B+'], [71, 'B'], [68, 'B-'], [64, 'C+'], [61, 'C'], [58, 'C-'], [54, 'D+'], [50, 'D']];
export const letterFor = (percent) => BANDS.find(([min]) => percent >= min)?.[1] ?? 'F';
export const bandOf = (letter) => {
  const i = BANDS.findIndex(([, l]) => l === letter);
  if (i < 0) return 'below 50';
  return i === 0 ? '85 and above' : `${BANDS[i][0]} to ${BANDS[i - 1][0] - 1}`;
};

// rows: [{ obtained, total }] -> percentage of the summed totals; 0 when nothing is entered.
const num = (v) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : 0);
export function percentOf(rows) {
  const total = rows.reduce((s, r) => s + num(r.total), 0);
  return total > 0 ? (rows.reduce((s, r) => s + num(r.obtained), 0) / total) * 100 : 0;
}

// Theory: assignments 10%, quizzes 15%, midterm 25%, final 50%.
export const theoryPercent = ({ assignments, quizzes, mid, final }) =>
  0.1 * percentOf(assignments) + 0.15 * percentOf(quizzes) + 0.25 * percentOf([mid]) + 0.5 * percentOf([final]);

// Lab: assignments 25%, midterm 25%, final 50%.
export const labPercent = ({ assignments, mid, final }) =>
  0.25 * percentOf(assignments) + 0.25 * percentOf([mid]) + 0.5 * percentOf([final]);

// A course with a lab: 4 credits = 75% theory + 25% lab, 3 credits = 67% + 33%, otherwise half each.
export const labShare = (credits) => (credits === 4 ? 0.25 : credits === 3 ? 0.33 : 0.5);
export const coursePercent = (credits, theory, lab) => (lab == null ? theory : (1 - labShare(credits)) * theory + labShare(credits) * lab);

// [{ credits, points }] -> credit-weighted average; courses with 0 credits do not count.
export function gpaOf(courses) {
  const counted = courses.filter((c) => c.credits > 0 && c.points != null);
  const credits = counted.reduce((s, c) => s + c.credits, 0);
  return { credits, gpa: credits ? counted.reduce((s, c) => s + c.credits * c.points, 0) / credits : null };
}

// New CGPA = (previous credits x CGPA + semester credits x GPA) / all credits.
export function cgpaAfter(previousCredits, previousCgpa, semesterCredits, semesterGpa) {
  const credits = previousCredits + semesterCredits;
  return credits ? (previousCredits * previousCgpa + semesterCredits * semesterGpa) / credits : null;
}

// CGPA from the recorded transcript. Pass (P) courses carry no credit and do not count.
export const transcriptCgpa = (entries) => gpaOf(entries
  .filter((e) => e.grade in GRADE_POINTS)
  .map((e) => ({ credits: e.course.creditHours, points: GRADE_POINTS[e.grade] })));

export const fixed = (value) => (value == null ? '–' : value.toFixed(2));
