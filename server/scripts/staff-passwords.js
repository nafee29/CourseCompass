// Protects the seeded staff accounts of a public deployment. Runs on every Vercel build.
// DEMO_PASSWORD is in the source code, so anyone could sign in with it. Here the accounts get the
// password from the private setting STAFF_PASSWORD instead. Without a usable setting, an account that
// still has the published password is locked with a random one, so the site is never left open.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../src/lib/prisma');
const { password } = require('../src/validators');
const { DEMO_PASSWORD } = require('../prisma/seed');

const STAFF = ['admin', 'advisor', 'advisor2'].map((handle) => `${handle}@coursecompass.test`);

async function protectStaff(wanted) {
  const problem = !wanted ? 'STAFF_PASSWORD is not set.'
    : wanted === DEMO_PASSWORD ? 'STAFF_PASSWORD is the published demo password.'
      : password.safeParse(wanted).error?.issues[0].message;
  const result = { problem, changed: 0, locked: 0 };
  for (const user of await prisma.user.findMany({ where: { email: { in: STAFF } } })) {
    const has = (value) => bcrypt.compare(value, user.passwordHash);
    if (problem ? !(await has(DEMO_PASSWORD)) : await has(wanted)) continue;
    const next = problem ? crypto.randomBytes(32).toString('base64url') : wanted;
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
    result[problem ? 'locked' : 'changed']++;
  }
  return result;
}

module.exports = { protectStaff };

if (require.main === module) {
  protectStaff(process.env.STAFF_PASSWORD)
    .then(async ({ problem, changed, locked }) => {
      if (problem) console.warn(`${problem} Set it in Vercel (Settings > Environment Variables) and redeploy. Accounts locked now: ${locked}.`);
      else console.log(`Staff accounts use STAFF_PASSWORD (${changed} updated).`);
      // More staff than the three seeded accounts is normal only if an administrator added them.
      console.log(`Other active staff accounts: ${await prisma.user.count({ where: { role: { not: 'STUDENT' }, active: true, email: { notIn: STAFF } } })}`);
    })
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
