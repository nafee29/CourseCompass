// Starts the database together with whatever needs it:
//   dev    API with restart on change (port 4000) and the Vite dev server (port 5173)
//   start  API that also serves the built client (port 4000)
//   seed   replaces all data with the sample data, then stops
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const mode = process.argv[2];
const server = path.join(__dirname, '..', 'server');
const client = path.join(__dirname, '..', 'client');
if (!fs.existsSync(path.join(server, '.env'))) {
  console.error('Run "npm run setup" first.');
  process.exit(1);
}

// In development two servers run, so a PORT inherited from the shell must not move the API:
// the Vite proxy expects it on the port from server/.env.
if (mode === 'dev') delete process.env.PORT;

const COMMANDS = {
  dev: [[server, '--watch-path=src', 'src/index.js'], [client, 'node_modules/vite/bin/vite.js']],
  start: [[server, 'src/index.js']],
  seed: [[server, 'prisma/seed.js']],
};

const stopDatabase = (database) => (database ? database.stop().catch(() => {}) : undefined);

async function main() {
  const { startDatabase } = require('../server/scripts/db');
  const database = await startDatabase();
  console.log(database ? 'Database started' : 'Using the database that is already running');
  // Bring the database and its client up to date, so a pulled update (a new table) needs no extra step.
  const prisma = (...args) => spawnSync(process.execPath, ['node_modules/prisma/build/index.js', ...args], { cwd: server, encoding: 'utf8' });
  const migrated = prisma('migrate', 'deploy');
  if (migrated.status !== 0) { console.error(migrated.stdout + migrated.stderr); await stopDatabase(database); process.exit(1); }
  if (/Applying migration/.test(migrated.stdout)) console.log('Database updated');
  prisma('generate'); // nothing has the client open yet, so this cannot hit a locked file
  const children = COMMANDS[mode].map(([cwd, ...args]) => spawn(process.execPath, args, { cwd, stdio: 'inherit' }));

  let stopping = false;
  const stop = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    children.forEach((c) => c.kill());
    await stopDatabase(database);
    process.exit(code);
  };
  // If one part stops (or fails to start), stop the rest instead of leaving them behind.
  children.forEach((c) => c.on('exit', (code) => stop(code || 0)));
  process.on('SIGINT', () => stop());
  process.on('SIGTERM', () => stop());
}

main().catch((err) => { console.error(err.message); process.exit(1); });
