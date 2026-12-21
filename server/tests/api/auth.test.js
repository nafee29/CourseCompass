const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../../src/app');
const { api, resetWorld, prisma, PASSWORD } = require('./helpers');

let w;
beforeAll(async () => { w = await resetWorld(); });
afterAll(() => prisma.$disconnect());

const valid = { name: 'New Student', email: 'New@Example.test', regNo: 'fa25-bcs-123', password: PASSWORD };

test('registration creates a student, hashes the password and cannot grant a role', async () => {
  const res = await api().post('/auth/register', { ...valid, role: 'ADMIN' });
  expect(res.status).toBe(201);
  expect(res.body.data.user).toMatchObject({ role: 'STUDENT', email: 'new@example.test', regNo: 'FA25-BCS-123' });
  expect(JSON.stringify(res.body)).not.toMatch(/hash/i);
  const row = await prisma.user.findUnique({ where: { email: 'new@example.test' } });
  expect(row.passwordHash).toMatch(/^\$2[aby]\$/);
  expect((await api().post('/auth/register', valid)).status).toBe(409);
});

test('invalid registration names each field', async () => {
  const res = await api().post('/auth/register', { name: '', email: 'nope', regNo: '12', password: 'short' });
  expect(res.status).toBe(400);
  expect(Object.keys(res.body.details.fields).sort()).toEqual(['email', 'name', 'password', 'regNo']);
});

test('login failures look the same for a wrong password and an unknown email', async () => {
  const a = await api().post('/auth/login', { email: w.student.email, password: 'wrong' });
  const b = await api().post('/auth/login', { email: 'nobody@example.test', password: 'wrong' });
  expect([a.status, b.status]).toEqual([401, 401]);
  expect(a.body).toEqual(b.body);
});

test('missing, forged and expired tokens are refused', async () => {
  expect((await api().get('/plans')).status).toBe(401);
  expect((await api(jwt.sign({ id: w.admin.id, role: 'ADMIN' }, 'guess')).get('/users')).status).toBe(401);
  expect((await api(jwt.sign({ id: w.admin.id }, process.env.JWT_SECRET, { expiresIn: -10 })).get('/users')).status).toBe(401);
});

test('each role only reaches its own routes', async () => {
  for (const [who, method, url] of [
    ['student', 'get', '/users'], ['student', 'post', '/courses'], ['student', 'get', '/reviews'],
    ['student', 'get', `/reports/demand?termId=${w.term.id}`], ['student', 'put', `/courses/${w.course.CSC100.id}/prerequisites`],
    ['advisor', 'post', '/terms'], ['advisor', 'get', '/transcript'], ['admin', 'post', '/plans'], ['admin', 'get', '/reviews'],
  ]) {
    const res = await w[who].api[method](url, method === 'get' ? undefined : {});
    expect([url, res.status]).toEqual([url, 403]);
  }
});

test('deactivating an account ends its access at once', async () => {
  const created = await w.admin.api.post('/users', { name: 'Temp Advisor', email: 'temp@example.test', password: PASSWORD, role: 'ADVISOR' });
  expect(created.status).toBe(201);
  const token = (await api().post('/auth/login', { email: 'temp@example.test', password: PASSWORD })).body.data.token;
  expect((await api(token).get('/reviews')).status).toBe(200);
  await w.admin.api.patch(`/users/${created.body.data.id}`, { active: false });
  expect((await api(token).get('/reviews')).status).toBe(401);
  expect((await w.admin.api.patch(`/users/${w.admin.id}`, { active: false })).status).toBe(409);
});

test('unknown routes and malformed JSON get the standard envelope', async () => {
  expect((await request(app).get('/api/nonexistent')).body).toEqual({ success: false, error: 'Route not found' });
  const bad = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{oops');
  expect([bad.status, bad.body.success]).toEqual([400, false]);
});
