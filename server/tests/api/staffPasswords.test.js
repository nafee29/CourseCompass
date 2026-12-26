const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');
const prisma = require('../../src/lib/prisma');
const { setStaffPasswords } = require('../../scripts/staff-passwords');

const [OLD, NEW] = [`Aa1!${randomUUID()}`, `Aa1!${randomUUID()}`];
const emails = { admin: 'admin@coursecompass.test', other: 'someone@coursecompass.test' };
const matches = async (email, value) => bcrypt.compare(value, (await prisma.user.findUnique({ where: { email } })).passwordHash);

beforeEach(async () => {
  await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
  const passwordHash = await bcrypt.hash(OLD, 4);
  for (const email of Object.values(emails)) await prisma.user.create({ data: { name: 'Staff', email, role: 'ADMIN', passwordHash } });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
  await prisma.$disconnect();
});

test.each([[undefined], ['weak']])('changes nothing when the setting is unusable (%s)', async (value) => {
  expect(await setStaffPasswords(prisma, value)).toMatchObject({ problem: expect.any(String), changed: 0 });
  expect(await matches(emails.admin, OLD)).toBe(true);
});

test('names the missing rules without repeating the value', async () => {
  const { problem } = await setStaffPasswords(prisma, 'lowercase&only');
  expect(problem).toBe('STAFF_PASSWORD still needs: a capital letter, a number, one of ! @ # $ %.');
});

test('sets the private password once and leaves other accounts alone', async () => {
  expect((await setStaffPasswords(prisma, `${NEW} \n`)).changed).toBe(1);
  expect(await matches(emails.admin, NEW)).toBe(true);
  expect((await setStaffPasswords(prisma, NEW)).changed).toBe(0);
  expect(await matches(emails.other, OLD)).toBe(true);
});

test('the seed holds no password', () => {
  const source = require('fs').readFileSync(require.resolve('../../prisma/seed'), 'utf8');
  expect(source).not.toMatch(/password\w*\s*=\s*['"]/i);
});
