// Gives the three seeded staff accounts the password in the private setting STAFF_PASSWORD
// (server/.env on a computer, Environment Variables on Vercel). Runs after seeding and on every Vercel
// build. No password is in the source code: without a usable setting the accounts keep the one they
// have, which for new accounts is random and known to nobody.
const bcrypt = require('bcryptjs');
const { password } = require('../src/validators');

const STAFF = ['admin', 'advisor', 'advisor2'].map((handle) => `${handle}@coursecompass.test`);

// Names the missing parts, never the value, because this ends up in the build log.
function passwordProblem(value) {
  if (!value) return 'STAFF_PASSWORD is not set.';
  if (password.safeParse(value).success) return undefined;
  const missing = [
    [value.length >= 10, '10 or more characters'], [value.length <= 72, 'at most 72 characters'],
    [/[A-Z]/.test(value), 'a capital letter'], [/[a-z]/.test(value), 'a small letter'], [/\d/.test(value), 'a number'],
    [/[!@#$%]/.test(value), 'one of ! @ # $ %'], [!/\s/.test(value), 'no spaces inside it'],
  ].filter(([ok]) => !ok).map(([, rule]) => rule);
  return `STAFF_PASSWORD still needs: ${missing.join(', ')}.`;
}

async function setStaffPasswords(prisma, setting) {
  const wanted = setting?.trim(); // a pasted value often ends with a space or a new line
  const problem = passwordProblem(wanted);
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
