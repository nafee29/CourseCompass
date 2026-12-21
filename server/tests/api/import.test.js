// Importing a result card: preview, then save. The PDF step is replaced by text lines here,
// because the PDF library cannot load inside Jest; tests/unit/resultCard.test.js covers reading.
jest.mock('../../src/lib/resultCard', () => {
  const actual = jest.requireActual('../../src/lib/resultCard');
  return { ...actual, pdfLines: jest.fn() };
});
const { pdfLines } = require('../../src/lib/resultCard');
const request = require('supertest');
const app = require('../../src/app');
const { makeUser, resetWorld, prisma } = require('./helpers');

const PDF = Buffer.from('%PDF-1.4 invented');
const cardFor = (regNo, rows) => [
  'Student Result Card', 'Fall 2024', `Reg. No: CIIT/${regNo}/ISB Name: STUDENT ONE`, 'Semester: Fall 2024 Father Name: X',
  'Program:BCS', 'Course No Course Title Credit Marks L.G. G.P.', ...rows, 'CGPA : 3.00',
  'Spring 2025', `Reg. No: CIIT/${regNo}/ISB Name: STUDENT ONE`, 'Semester: Spring 2025 Father Name: X',
  'Program:BCS', 'Course No Course Title Credit Marks L.G. G.P.', 'CSC300 CSC300 title 3 0.0 - 0', 'CGPA : 0.00',
];
const upload = (user, body = PDF) => request(app).post('/api/v1/transcript/import')
  .set('Authorization', `Bearer ${user.token}`).set('Content-Type', 'application/pdf').send(body);

let w;
beforeAll(async () => {
  w = await resetWorld();
  // helpers' users carry an api wrapper; the raw upload needs the token itself
  for (const u of [w.student]) {
    const res = await request(app).post('/api/v1/auth/login').send({ email: u.email, password: require('./helpers').PASSWORD });
    u.token = res.body.data.token;
  }
});
afterAll(() => prisma.$disconnect());

test('preview says what would change and saves nothing', async () => {
  await w.student.api.put('/transcript', { courseId: w.course.MTH100.id, grade: 'C', term: 'Fall 2024' });
  pdfLines.mockResolvedValueOnce(cardFor('FA24-BCS-001', [
    'CSC100 CSC100 title 3 80 A- 3.66', 'MTH100 MTH100 title 3 70 B 3', 'XYZ999 Not In Catalogue 3 70 B 3',
  ]));
  const res = await upload(w.student);
  expect(res.status).toBe(200);
  const [fall, spring] = res.body.data.semesters;
  expect(fall.courses.map((c) => [c.code, c.status])).toEqual([['CSC100', 'NEW'], ['MTH100', 'CHANGED'], ['XYZ999', 'UNKNOWN']]);
  expect(fall.courses[1].was).toEqual({ grade: 'C', term: 'Fall 2024' });
  expect(spring.courses[0].status).toBe('IN_PROGRESS');
  expect(await prisma.completedCourse.count({ where: { studentId: w.student.id } })).toBe(1);
});

test("someone else's result card, a non-PDF and an empty card are refused", async () => {
  pdfLines.mockResolvedValueOnce(cardFor('FA24-BCS-999', ['CSC100 CSC100 title 3 80 A- 3.66']));
  const other = await upload(w.student);
  expect(other.status).toBe(409);
  expect(other.body.error).toMatch(/FA24-BCS-999/);

  expect((await upload(w.student, Buffer.from('hello'))).status).toBe(400);
  pdfLines.mockResolvedValueOnce(['Some other document']);
  expect((await upload(w.student)).status).toBe(400);
  expect((await w.advisor.api.post('/transcript/import/save', { entries: [] })).status).toBe(403);
});

test('saving records the confirmed courses in one step, replacing older grades', async () => {
  const entries = [
    { courseId: w.course.CSC100.id, grade: 'A-', term: 'Fall 2024' },
    { courseId: w.course.MTH100.id, grade: 'B', term: 'Fall 2024' },
    { courseId: w.course.HUM100.id, grade: 'P', term: 'Fall 2024' },
  ];
  const res = await w.student.api.post('/transcript/import/save', { entries });
  expect(res.status).toBe(200);
  expect(res.body.data.map((e) => [e.course.code, e.grade]).sort()).toEqual([['CSC100', 'A-'], ['HUM100', 'P'], ['MTH100', 'B']]);
  // CSC200 needs CSC100, which now counts as passed
  const elig = await w.student.api.get(`/eligibility?termId=${w.term.id}`);
  expect(elig.body.data.find((c) => c.code === 'CSC200').status).toMatch(/ELIGIBLE/);

  const bad = await w.student.api.post('/transcript/import/save', { entries: [entries[0], entries[0]] });
  expect(bad.status).toBe(400);
});

test('the current semester is kept as "studying now", replaced on the next import and dropped once graded', async () => {
  const save = (body) => w.student.api.post('/transcript/import/save', body);
  expect((await save({ entries: [], studying: [{ courseId: w.course.CSC200.id, term: 'Test Term' }, { courseId: w.course.CSC300.id, term: 'Test Term' }] })).status).toBe(200);
  let list = (await w.student.api.get('/studying')).body.data;
  expect(list.map((s) => [s.course.code, s.term])).toEqual([['CSC200', 'Test Term'], ['CSC300', 'Test Term']]);

  await save({ entries: [], studying: [{ courseId: w.course.PHY100.id, term: 'Test Term' }] });
  list = (await w.student.api.get('/studying')).body.data;
  expect(list.map((s) => s.course.code)).toEqual(['PHY100']);

  await save({ entries: [{ courseId: w.course.PHY100.id, grade: 'B', term: 'Test Term' }] });
  expect((await w.student.api.get('/studying')).body.data).toEqual([]);
  expect((await save({ entries: [] })).status).toBe(400);
  expect((await w.advisor.api.get('/studying')).status).toBe(403);
});
