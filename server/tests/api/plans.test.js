const { makeUser, resetWorld, submitPlan, prisma, DAY } = require('./helpers');

let w;
beforeEach(async () => { w = await resetWorld(); });
afterAll(() => prisma.$disconnect());

const issueTypes = (res) => res.body.details.issues.map((i) => i.type);
const approve = (plan) => w.advisor.api.post(`/plans/${plan.id}/decision`, { decision: 'APPROVED' });
const enrolled = async (s) => (await prisma.section.findUnique({ where: { id: s.id } })).enrolledCount;

test('eligibility follows the transcript', async () => {
  const status = async (code) => (await w.student.api.get(`/eligibility?termId=${w.term.id}`)).body.data.find((c) => c.code === code);
  const grade = (g) => w.student.api.put('/transcript', { courseId: w.course.CSC100.id, grade: g, term: 'Fall 2025' });
  expect(await status('CSC200')).toMatchObject({ status: 'BLOCKED', needs: ['CSC100'] });
  await grade('F');
  expect((await status('CSC200')).status).toBe('BLOCKED');
  expect((await status('CSC100')).status).toBe('ELIGIBLE'); // failed, so it may be retaken
  await grade('D');
  expect((await status('CSC200')).status).toBe('ELIGIBLE');
  expect((await status('CSC100')).status).toBe('PASSED');
  expect((await w.student.api.get('/transcript')).body.data).toHaveLength(1);
});

test('submission blocks missing prerequisites, clashes and credit limits, with reasons', async () => {
  const a = await w.section('CSC200', 1, 510);
  const b = await w.section('MTH100', 1, 570);
  const { res, plan } = await submitPlan(w, w.student, [a, b]);
  expect(res.status).toBe(422);
  expect(issueTypes(res).sort()).toEqual(['CLASH', 'PREREQUISITE']);
  const messages = res.body.details.issues.map((i) => i.message).join(' ');
  expect(messages).toMatch(/CSC200 needs CSC100 first/);
  expect(messages).toMatch(/CSC200 A and MTH100 A overlap on Monday, 09:30 to 10:00/);
  expect((await prisma.plan.findUnique({ where: { id: plan.id } })).status).toBe('DRAFT');

  const c = await w.section('HUM100', 2, 510);
  expect(issueTypes((await submitPlan(w, w.student, [c])).res)).toEqual(['CREDITS_LOW']);
  const more = [await w.section('PHY100', 3, 510), await w.section('CSC100', 4, 510), await w.section('CSC300', 5, 510)];
  expect(issueTypes((await submitPlan(w, w.student, [c, ...more])).res)).toEqual(['CREDITS_HIGH']);
  expect(issueTypes((await submitPlan(w, w.student, [])).res)).toEqual(['EMPTY']);
  const second = await w.section('HUM100', 3, 700, 30, 'B');
  expect(issueTypes((await submitPlan(w, w.student, [c, second])).res)).toEqual(['DUPLICATE_COURSE']);
});

test('the full workflow keeps statuses, remarks, history and seats in step', async () => {
  const a = await w.section('CSC100', 1, 510);
  const b = await w.section('MTH100', 2, 510);
  const { plan, res } = await submitPlan(w, w.student, [a, b]);
  expect(res.status).toBe(200);
  expect((await w.student.api.put(`/plans/${plan.id}`, { name: 'Edited', sectionIds: [] })).status).toBe(409);
  expect((await submitPlan(w, w.student, [a, b])).res.status).toBe(409); // one active plan per term

  const decide = (body) => w.advisor.api.post(`/plans/${plan.id}/decision`, body);
  expect((await decide({ decision: 'REJECTED' })).status).toBe(400); // remarks required
  expect((await decide({ decision: 'REJECTED', remarks: 'Swap one course' })).status).toBe(200);
  expect(await enrolled(a)).toBe(0);
  expect((await w.student.api.post(`/plans/${plan.id}/submit`, { advisorId: w.advisor.id })).status).toBe(409);
  expect((await w.student.api.put(`/plans/${plan.id}`, { name: 'Plan 2', sectionIds: [a.id, b.id] })).status).toBe(200);
  await w.student.api.post(`/plans/${plan.id}/submit`, { advisorId: w.advisor.id });
  expect((await approve(plan)).status).toBe(200);
  expect((await approve(plan)).status).toBe(409);
  expect([await enrolled(a), await enrolled(b)]).toEqual([1, 1]);

  expect((await w.advisor.api.post(`/plans/${plan.id}/revoke`, { remarks: 'Student asked' })).status).toBe(200);
  expect([await enrolled(a), await enrolled(b)]).toEqual([0, 0]);
  const full = (await w.student.api.get(`/plans/${plan.id}`)).body.data;
  expect(full.history.map((h) => h.toStatus)).toEqual(['DRAFT', 'SUBMITTED', 'REJECTED', 'DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']);
  expect(full.approvals.map((x) => x.decision)).toEqual(['REVOKED', 'APPROVED', 'REJECTED']);
  expect((await w.student.api.del(`/plans/${plan.id}`)).status).toBe(409);
});

test('plans are private to their student and the advisor they were sent to', async () => {
  const sections = [await w.section('CSC100', 1, 510), await w.section('MTH100', 2, 510)];
  const { plan } = await submitPlan(w, w.student, sections);
  const otherStudent = await makeUser('STUDENT', 'Nosy Student', 'FA24-BCS-777');
  const otherAdvisor = await makeUser('ADVISOR', 'Other Advisor');
  for (const u of [otherStudent, otherAdvisor]) expect((await u.api.get(`/plans/${plan.id}`)).status).toBe(404);
  expect((await otherStudent.api.post(`/plans/${plan.id}/withdraw`, {})).status).toBe(404);
  expect((await otherAdvisor.api.post(`/plans/${plan.id}/decision`, { decision: 'APPROVED' })).status).toBe(404);
  expect((await w.advisor.api.get(`/plans/${plan.id}`)).body.data.transcript).toEqual([]);
  expect((await w.student.api.post(`/plans/${plan.id}/withdraw`, {})).status).toBe(200);
  expect((await w.advisor.api.get(`/plans/${plan.id}`)).status).toBe(404); // back to a private draft
});

test('ten simultaneous approvals for three seats reserve exactly three', async () => {
  const scarce = await w.section('CSC100', 1, 510, 3);
  const roomy = await w.section('MTH100', 2, 510, 30);
  const plans = [];
  for (let i = 0; i < 10; i++) {
    const s = await makeUser('STUDENT', `Racer ${i}`, `FA24-BCS-10${i}`);
    plans.push((await submitPlan(w, s, i % 2 ? [scarce, roomy] : [roomy, scarce])).plan);
  }
  const results = await Promise.all(plans.map(approve));
  expect(results.filter((r) => r.status === 200)).toHaveLength(3);
  const refused = results.filter((r) => r.status === 409);
  expect(refused).toHaveLength(7);
  expect(issueTypes(refused[0])).toContain('FULL');
  expect([await enrolled(scarce), await enrolled(roomy)]).toEqual([3, 3]); // a refused plan takes no seat anywhere
  expect(await prisma.plan.count({ where: { status: 'APPROVED' } })).toBe(3);
});

test('the same plan approved twice at once takes one seat; two plans submitted at once leave one active', async () => {
  const a = await w.section('CSC100', 1, 510);
  const b = await w.section('MTH100', 2, 510);
  const ids = [];
  for (let i = 0; i < 2; i++) ids.push((await w.student.api.post('/plans', { termId: w.term.id, name: `Plan ${i}`, sectionIds: [a.id, b.id] })).body.data.id);
  const submits = await Promise.all(ids.map((id) => w.student.api.post(`/plans/${id}/submit`, { advisorId: w.advisor.id })));
  expect(submits.map((r) => r.status).sort()).toEqual([200, 409]);
  const active = await prisma.plan.findFirst({ where: { status: 'SUBMITTED' } });
  expect((await Promise.all([approve(active), approve(active)])).map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await enrolled(a)).toBe(1);
});

test('the database itself refuses to over-enrol', async () => {
  const a = await w.section('CSC100', 1, 510, 1);
  await expect(prisma.section.update({ where: { id: a.id }, data: { enrolledCount: 2 } })).rejects.toThrow();
});

test('a rule or timetable change after submission blocks approval (modules stay in step)', async () => {
  const a = await w.section('CSC100', 1, 510);
  const b = await w.section('MTH100', 2, 510);
  const { plan } = await submitPlan(w, w.student, [a, b]);
  await w.admin.api.put(`/courses/${w.course.MTH100.id}/prerequisites`, { groups: [[{ courseId: w.course.HUM100.id }]] });
  await w.admin.api.put(`/sections/${b.id}`, { name: 'A', instructor: 'Some Teacher', room: 'R1', capacity: 30, slots: [{ day: 1, startTime: 510, endTime: 600 }] });
  const res = await approve(plan);
  expect(res.status).toBe(409);
  expect(issueTypes(res).sort()).toEqual(['CLASH', 'PREREQUISITE']);
  expect((await w.advisor.api.get(`/plans/${plan.id}`)).body.data.check.valid).toBe(false);
});

test('submission respects the registration window', async () => {
  const sections = [await w.section('CSC100', 1, 510), await w.section('MTH100', 2, 510)];
  await prisma.term.update({ where: { id: w.term.id }, data: { registrationOpen: new Date(Date.now() - 3 * DAY), registrationClose: new Date(Date.now() - DAY) } });
  expect((await submitPlan(w, w.student, sections)).res.body.error).toMatch(/closed/);
});

test('generated plans are valid, skip full sections and explain impossible requests', async () => {
  await w.section('CSC100', 1, 510);
  await w.section('CSC200', 3, 510);
  const full = await w.section('PHY100', 4, 510, 1);
  await prisma.section.update({ where: { id: full.id }, data: { enrolledCount: 1 } });
  await w.section('MTH100', 1, 540); // clashes with CSC100
  await w.section('HUM100', 2, 510);
  const generate = (over) => w.student.api.post('/plans/generate', { termId: w.term.id, ...over });
  const { data } = (await generate()).body;
  expect(data.complete).toBe(true);
  expect(data.plans.map((p) => p.sections.map((s) => s.course.code).sort().join()).sort()).toEqual(['CSC100,HUM100', 'HUM100,MTH100']);
  for (const p of data.plans) {
    const check = await w.student.api.post('/plans/validate', { termId: w.term.id, sectionIds: p.sections.map((s) => s.id) });
    expect(check.body.data.valid).toBe(true);
  }
  expect((await generate({ mustInclude: [w.course.CSC200.id] })).body.error).toMatch(/needs CSC100/);
  expect((await generate({ mustInclude: [w.course.PHY100.id] })).body.error).toMatch(/full/);
  expect((await generate({ mustInclude: [w.course.CSC100.id, w.course.MTH100.id] })).body.data).toMatchObject({ plans: [], complete: true });
});

test('demand report adds waiting plans to approved seats and finds shortages', async () => {
  const a = await w.section('CSC100', 1, 510, 1);
  const b = await w.section('MTH100', 2, 510);
  const other = await makeUser('STUDENT', 'Second Student', 'FA24-BCS-002');
  const { plan } = await submitPlan(w, w.student, [a, b]);
  await submitPlan(w, other, [a, b]);
  await approve(plan);
  const { data } = (await w.admin.api.get(`/reports/demand?termId=${w.term.id}`)).body;
  expect(data.courses.find((c) => c.code === 'CSC100')).toMatchObject({ capacity: 1, approved: 1, waiting: 1, demand: 2, shortage: 1 });
  expect(data.courses.find((c) => c.code === 'MTH100').shortage).toBe(0);
  expect(data.statusCounts).toEqual({ DRAFT: 0, SUBMITTED: 1, APPROVED: 1, REJECTED: 0 });
});
