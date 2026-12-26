// Gives the three seeded staff accounts the password in the private setting STAFF_PASSWORD
// (server/.env on a computer, Environment Variables on Vercel). Runs after seeding and on every Vercel
// build. No password is in the source code: without a usable setting the accounts keep the one they
// have, which for new accounts is random and known to nobody.
const bcrypt = require('bcryptjs');
const { password } = require('../src/validators');

const STAFF = ['admin', 'advisor', 'advisor2'].map((handle) => `${handle}@coursecompass.test`);

async function setStaffPasswords(prisma, wanted) {
  const problem = wanted ? password.safeParse(wanted).error?.issues[0].message : 'STAFF_PASSWORD is not set.';
  let changed = 0;
  if (!problem) {
    for (const user of await prisma.user.findMany({ where: { email: { in: STAFF } } })) {
      if (await bcrypt.compare(wanted, user.passwordHash)) continue;
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(wanted, 10) } });
      changed++;
    }
  }
  return { problem, changed };
}

function report({ problem, changed }) {
  if (problem) console.warn(`Staff passwords not changed. ${problem} Put STAFF_PASSWORD in server/.env ("npm run setup" adds one) or in Vercel's Environment Variables.`);
  else console.log(`Staff accounts use STAFF_PASSWORD (${changed} updated).`);
}

module.exports = { setStaffPasswords, report };

if (require.main === module) {
  const prisma = require('../src/lib/prisma');
  setStaffPasswords(prisma, process.env.STAFF_PASSWORD)
    .then(report)
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
