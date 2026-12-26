const request = require('supertest');
const bcrypt = require('bcryptjs');
const app = require('../../src/app');
const prisma = require('../../src/lib/prisma');

const PASSWORD = `Aa1!${require('crypto').randomUUID()}`; // new for every run
const DAY = 86400000;
const hash = bcrypt.hashSync(PASSWORD, 4);

const api = (token) => {
  const call = (method) => (url, body) => {
    const req = request(app)[method](`/api/v1${url}`);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return body === undefined ? req : req.send(body);
  };
  return { get: call('get'), post: call('post'), put: call('put'), patch: call('patch'), del: call('delete') };
};

async function makeUser(role, name, regNo) {
  const email = `${name.toLowerCase().replace(/\W/g, '')}@example.test`;
  const user = await prisma.user.create({ data: { name, email, role, regNo, passwordHash: hash } });
  const res = await api().post('/auth/login', { email, password: PASSWORD });
  return { ...user, api: api(res.body.data.token) };
}

// A tiny catalogue: CSC200 needs CSC100; the rest are independent 3-credit courses; limits of 6 to 9 credits.
async function resetWorld() {
  await prisma.$executeRawUnsafe('TRUNCATE users, course_groups, courses, terms, sections, plans RESTART IDENTITY CASCADE');
  const admin = await makeUser('ADMIN', 'Admin');
  const advisor = await makeUser('ADVISOR', 'Advisor');
  const student = await makeUser('STUDENT', 'Student One', 'FA24-BCS-001');
  const group = await prisma.courseGroup.create({ data: { name: 'Core', requiredCount: null } });
  const course = {};
  for (const code of ['CSC100', 'CSC200', 'CSC300', 'MTH100', 'HUM100', 'PHY100']) {
    course[code] = await prisma.course.create({ data: { code, title: `${code} title`, creditHours: 3, type: 'THEORY', groupId: group.id } });
  }
  await prisma.prerequisite.create({ data: { courseId: course.CSC200.id, prereqCourseId: course.CSC100.id, groupNo: 1 } });
  const term = await prisma.term.create({
    data: { name: 'Test Term', registrationOpen: new Date(Date.now() - DAY), registrationClose: new Date(Date.now() + DAY), minCredits: 6, maxCredits: 9 },
  });
  const section = async (code, day, startTime, capacity = 30, name = 'A') => {
    const res = await admin.api.post('/sections', {
      courseId: course[code].id, termId: term.id, name, instructor: 'Some Teacher', room: 'R1', capacity,
      slots: [{ day, startTime, endTime: startTime + 90 }],
    });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body.data;
  };
  return { admin, advisor, student, course, group, term, section };
}

const submitPlan = async (world, student, sections) => {
  const plan = (await student.api.post('/plans', { termId: world.term.id, name: 'Plan', sectionIds: sections.map((s) => s.id) })).body.data;
  return { plan, res: await student.api.post(`/plans/${plan.id}/submit`, { advisorId: world.advisor.id }) };
};

module.exports = { api, makeUser, resetWorld, submitPlan, prisma, PASSWORD, DAY };
