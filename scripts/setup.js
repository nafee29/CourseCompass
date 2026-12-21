// First-time setup: installs packages, creates .env, then creates and fills the database.
// Safe to run again: existing data is kept. Use "npm run seed" to go back to the sample data.
const { execSync, execFileSync } = require('child_process');
const path = require('path');

const server = path.join(__dirname, '..', 'server');
const client = path.join(__dirname, '..', 'client');
const step = (text) => console.log(`\n== ${text}`);
const node = (...args) => execFileSync(process.execPath, args, { cwd: server, stdio: 'inherit' });
const prisma = path.join(server, 'node_modules', 'prisma', 'build', 'index.js');

async function main() {
  step('Installing server packages');
  execSync('npm install --no-audit --no-fund', { cwd: server, stdio: 'inherit' });
  step('Installing client packages');
  execSync('npm install --no-audit --no-fund', { cwd: client, stdio: 'inherit' });

  step('Preparing the database');
  node('scripts/env.js');
  const { startDatabase } = require('../server/scripts/db');
  const database = await startDatabase();
  try {
    node(prisma, 'migrate', 'deploy');
    node(prisma, 'generate');
    const db = require('../server/src/lib/prisma');
    const users = await db.user.count();
    await db.$disconnect();
    if (users) console.log(`Kept the existing data (${users} accounts).`);
    else node('prisma/seed.js');
  } finally {
    if (database) await database.stop();
  }
  console.log('\nReady. Run "npm run dev" and open http://localhost:5173');
}

main().then(() => process.exit(0), (err) => { console.error(`\nSetup failed: ${err.message}`); process.exit(1); });
