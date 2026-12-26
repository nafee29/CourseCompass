// Build on Vercel: install, prepare the database, then build the React app.
// The database (Neon, linked in Vercel's Storage tab) is migrated on every deploy and filled with the
// courses, the Fall 2026 timetable and the staff accounts only when it has no accounts yet.
const { execSync, spawnSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const server = path.join(root, 'server');
const client = path.join(root, 'client');
const run = (cmd, cwd, env = {}) => execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });

if (!process.env.DATABASE_URL && !process.env.POSTGRES_PRISMA_URL) {
  console.error('No database is linked. In Vercel open Storage, create a Neon Postgres database, connect it to this project, then redeploy.');
  process.exit(1);
}
// Migrations need a direct connection, not the pooled one.
const direct = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;

console.log('== Server packages');
// Optional packages are needed: the PDF reader (pdfjs) uses @napi-rs/canvas for DOMMatrix even to read text.
run('npm ci --no-audit --no-fund', server);
console.log('== Database client and tables');
run('node node_modules/prisma/build/index.js generate', server);
run('node node_modules/prisma/build/index.js migrate deploy', server, { DATABASE_URL: direct });
console.log('== Data');
// Filling starts by emptying every table, so it only runs when the count clearly says there are no accounts.
const dbEnv = { ...process.env, DATABASE_URL: direct, POSTGRES_PRISMA_URL: '' };
const count = spawnSync(process.execPath, ['-e', "require('./src/lib/prisma').user.count().then((n) => { console.log(n); process.exit(0); }, (e) => { console.error(e.message); process.exit(1); })"], { cwd: server, env: dbEnv, encoding: 'utf8' });
if (count.status !== 0) { console.error(count.stderr); process.exit(1); }
const accounts = Number(count.stdout.trim().split('\n').pop());
if (accounts === 0) run('node prisma/seed.js', server, { DATABASE_URL: direct, POSTGRES_PRISMA_URL: '' });
else console.log(`Kept the existing data (${accounts} accounts).`);
console.log('== Staff passwords');
run('node scripts/staff-passwords.js', server, { DATABASE_URL: direct, POSTGRES_PRISMA_URL: '' });
console.log('== Client');
run('npm ci --no-audit --no-fund', client);
run('npm run build', client);
