const { resetWorld, submitPlan, prisma, DAY } = require('./helpers');

let w;
beforeEach(async () => { w = await resetWorld(); });
afterAll(() => prisma.$disconnect());

const setRule = (code, ...groups) =>
  w.admin.api.put(`/courses/${w.course[code].id}/prerequisites`, { groups: groups.map((g) => g.map((c) => ({ courseId: w.course[c].id }))) });

test('a direct or indirect cycle is refused, explained, and leaves the old rule in place', async () => {
  expect((await setRule('CSC300', ['CSC200'])).status).toBe(200);
  const res = await setRule('CSC100', ['MTH100', 'CSC300']); // hidden inside an OR group
  expect(res.status).toBe(409);
  expect(res.body.error).toMatch(/circular/);
  expect(new Set(res.body.details.cycle)).toEqual(new Set(['CSC100', 'CSC200', 'CSC300']));
  expect(await prisma.prerequisite.count({ where: { courseId: w.course.CSC100.id } })).toBe(0);
  expect((await setRule('CSC100', ['CSC100'])).status).toBe(409);
});

test('two admins cannot create a cycle by saving at the same moment', async () => {
  const results = await Promise.all([setRule('MTH100', ['HUM100']), setRule('HUM100', ['MTH100'])]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
});

test('course search, filter and paging', async () => {
  const res = await w.student.api.get('/courses?search=csc&page=2&limit=2');
  expect(res.body.meta).toEqual({ total: 3, page: 2, limit: 2, pages: 2 });
  expect(res.body.data.map((c) => c.code)).toEqual(['CSC300']);
  expect((await w.student.api.get('/courses?page=0')).status).toBe(400);
});

test('courses in use are protected, unused ones can be deleted', async () => {
  expect((await w.admin.api.del(`/courses/${w.course.CSC100.id}`)).body.error).toMatch(/prerequisite of CSC200/);
  await w.section('MTH100', 1, 510);
  expect((await w.admin.api.del(`/courses/${w.course.MTH100.id}`)).status).toBe(409);
  expect((await w.admin.api.del(`/courses/${w.course.PHY100.id}`)).status).toBe(200);
  const copy = await w.admin.api.post('/courses', { code: 'csc100', title: 'Copy', creditHours: 3, type: 'THEORY', groupId: w.group.id });
  expect(copy.status).toBe(409);
  expect(copy.body.details.fields.code).toMatch(/already exists/);
});

test('section and term input is validated', async () => {
  const base = { courseId: w.course.CSC100.id, termId: w.term.id, name: 'A', instructor: 'Some Teacher', room: 'R1', capacity: 10 };
  const post = (over) => w.admin.api.post('/sections', { ...base, slots: [{ day: 1, startTime: 510, endTime: 600 }], ...over });
  expect((await post({ capacity: 0 })).status).toBe(400);
  expect((await post({ slots: [] })).status).toBe(400);
  expect((await post({ slots: [{ day: 1, startTime: 600, endTime: 510 }] })).status).toBe(400);
  expect((await post({ slots: [{ day: 1, startTime: 510, endTime: 600 }, { day: 1, startTime: 570, endTime: 660 }] })).body.error).toMatch(/overlap/);
  expect((await post({})).status).toBe(201);
  expect((await post({})).status).toBe(409);
  const term = { name: 'T2', registrationOpen: new Date(), registrationClose: new Date(Date.now() - DAY), minCredits: 12, maxCredits: 6 };
  expect((await w.admin.api.post('/terms', term)).status).toBe(400);
  expect((await w.admin.api.del(`/terms/${w.term.id}`)).status).toBe(409);
});

test('the conflict map follows every timing change', async () => {
  const a = await w.section('CSC100', 1, 510);
  const b = await w.section('MTH100', 1, 600); // touches, does not overlap
  expect(await prisma.sectionConflict.count()).toBe(0);
  const move = (startTime) => w.admin.api.put(`/sections/${b.id}`, {
    name: 'A', instructor: 'Some Teacher', room: 'R1', capacity: 30, slots: [{ day: 1, startTime, endTime: startTime + 90 }],
  });
  await move(570);
  expect(await prisma.sectionConflict.findMany()).toEqual([{ sectionAId: a.id, sectionBId: b.id }]);
  await move(700);
  expect(await prisma.sectionConflict.count()).toBe(0);
});

test('reserved seats protect capacity and timings', async () => {
  const a = await w.section('CSC100', 1, 510);
  const b = await w.section('MTH100', 2, 510);
  const { plan } = await submitPlan(w, w.student, [a, b]);
  expect((await w.advisor.api.post(`/plans/${plan.id}/decision`, { decision: 'APPROVED' })).status).toBe(200);
  const put = (over) => w.admin.api.put(`/sections/${a.id}`, {
    name: 'A', instructor: 'Other Teacher', room: 'R9', capacity: 1, slots: [{ day: 1, startTime: 510, endTime: 600 }], ...over,
  });
  expect((await put({ slots: [{ day: 3, startTime: 510, endTime: 600 }] })).status).toBe(409);
  expect((await put({})).status).toBe(200);
  expect((await w.admin.api.del(`/sections/${a.id}`)).status).toBe(409);
});
