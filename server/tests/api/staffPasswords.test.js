const bcrypt = require('bcryptjs');
const prisma = require('../../src/lib/prisma');
const { protectStaff } = require('../../scripts/staff-passwords');
const { DEMO_PASSWORD } = require('../../prisma/seed');

const PRIVATE = 'Only-4-this-test!';
const emails = { admin: 'admin@coursecompass.test', other: 'someone@coursecompass.test' };
const matches = async (email, value) => bcrypt.compare(value, (await prisma.user.findUnique({ where: { email } })).passwordHash);

beforeEach(async () => {
  await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 4);
  for (const email of Object.values(emails)) await prisma.user.create({ data: { name: 'Staff', email, role: 'ADMIN', passwordHash } });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
  await prisma.$disconnect();
});

test.each([[undefined], ['weak'], [DEMO_PASSWORD]])('locks the published password when the setting is unusable', async (value) => {
  expect((await protectStaff(value)).problem).toBeTruthy();
  expect(await matches(emails.admin, DEMO_PASSWORD)).toBe(false);
});

test('uses the private password, keeps it on later builds and leaves other accounts alone', async () => {
  await protectStaff(PRIVATE);
  expect(await matches(emails.admin, PRIVATE)).toBe(true);
  expect((await protectStaff(PRIVATE)).changed).toBe(0);
  await protectStaff(undefined);
  expect(await matches(emails.admin, PRIVATE)).toBe(true);
  expect(await matches(emails.other, DEMO_PASSWORD)).toBe(true);
});
