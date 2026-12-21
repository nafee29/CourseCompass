// The result card reader, on text laid out like a CU Online result card (invented student).
const { parseResultCard } = require('../../src/lib/resultCard');

const block = (term, rows, cgpa = '3.10') => [
  term, 'Reg. No: CIIT/FA24-BCS-001/ISB Name: TEST STUDENT', `Semester: ${term} Father Name: TEST PARENT`,
  'Program:BCS (Bachelor of Science in Computer Science)', 'Course No Course Title Credit Marks L.G. G.P.',
  ...rows, `CGPA : ${cgpa}`, 'Scholastic Status: GAS',
];
const card = [
  'Student Result Card',
  ...block('Fall 2024', ['CSC101 Applications of Information and Communication', 'Technologies 3 80 A- 3.66', 'HUM112 Islamic Studies 2 86 A 4']),
  '12/21/26, 9:09 AM CUOnline Student Portal', 'https://sis.comsats.edu.pk/ResultCard/Index 1/2',
  ...block('Spring 2025', ['HUM141 Seerah of Holy Prophet S.A.W. 0 - Pass NC', 'CSC211 Data Structures 4 45 F 0', 'EEE240 Fundamentals of Digital Logic Design 3 76 B+ 3.33']),
  ...block('Fall 2025', ['CSC211 Data Structures 4 71 B 3', 'CSC336 Web Technologies 3 0.0 - 0'], '0.00'),
];

test('reads the student, every semester and every row, including wrapped titles', () => {
  const r = parseResultCard(card);
  expect(r).toMatchObject({ regNo: 'FA24-BCS-001', name: 'TEST STUDENT', program: 'BCS (Bachelor of Science in Computer Science)' });
  expect(r.semesters.map((s) => [s.term, s.courses.length])).toEqual([['Fall 2024', 2], ['Spring 2025', 3], ['Fall 2025', 2]]);
  expect(r.semesters[0].courses[0]).toEqual({ code: 'CSC101', title: 'Applications of Information and Communication Technologies', credits: 3, grade: 'A-', shown: 'A-' });
});

test('turns Pass into P, keeps F, and leaves ungraded courses without a grade', () => {
  const [, spring, fall] = parseResultCard(card).semesters;
  expect(spring.courses.map((c) => c.grade)).toEqual(['P', 'F', 'B+']);
  expect(fall.courses[1]).toMatchObject({ code: 'CSC336', grade: null, shown: '-' });
});

test('anything that is not a result card is refused', () => {
  expect(parseResultCard(['Department of Computer Science', 'Time Table Fall 2026'])).toBeNull();
  expect(parseResultCard(['Student Result Card']).semesters).toEqual([]);
});
