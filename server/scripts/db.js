// Starts the bundled PostgreSQL (npm package "embedded-postgres") on the port in DATABASE_URL.
// Exits quietly if a database is already listening there.
const fs = require('fs');
const net = require('net');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '..', '.env') });

const url = new URL(process.env.DATABASE_URL);
const port = Number(url.port || 5432);
const dataDir = path.join(__dirname, '..', '.pgdata');

const isListening = () =>
  new Promise((resolve) => {
    const socket = net.connect(port, url.hostname);
    socket.on('connect', () => { socket.end(); resolve(true); });
    socket.on('error', () => resolve(false));
  });

// On Windows the package stops PostgreSQL by killing it, which skips the normal shutdown and can
// make the next start fail. pg_ctl asks the server to finish properly and waits for it.
async function stopDatabase(pg) {
  if (process.platform !== 'win32') return pg.stop();
  const { pg_ctl: pgCtl } = await import('@embedded-postgres/windows-x64');
  await promisify(execFile)(pgCtl, ['stop', '-D', dataDir, '-m', 'fast', '-w']).catch(() => {}); // already stopped by Ctrl+C
  pg.process = undefined; // tells the package that there is nothing left to kill
}

// Looks before creating: the package's own createDatabase() leaves its connection open when the name is taken.
async function createMissingDatabases(pg) {
  const client = pg.getPgClient();
  await client.connect();
  try {
    const existing = (await client.query('SELECT datname FROM pg_database')).rows.map((row) => row.datname);
    for (const value of [process.env.DATABASE_URL, process.env.TEST_DATABASE_URL]) {
      const name = value && new URL(value).pathname.slice(1);
      if (name && !existing.includes(name)) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
    }
  } finally {
    await client.end();
  }
}

async function startDatabase() {
  if (await isListening()) return null;
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  let log = '';
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: url.username,
    password: url.password,
    port,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: (message) => { log += message; },
    onError: (e) => { if (e && !/^\d{4}-|^\s*$/.test(String(e))) console.error(String(e)); },
  });
  const firstRun = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));
  if (firstRun) await pg.initialise();
  try {
    await pg.start();
  } catch {
    // A previous run that was closed abruptly may still be releasing its files: wait, then try once more.
    await new Promise((resolve) => setTimeout(resolve, 3000));
    log = '';
    try { await pg.start(); } catch { throw new Error(`PostgreSQL did not start.\n${log}`); }
  }
  await createMissingDatabases(pg);
  return { stop: () => stopDatabase(pg) };
}

module.exports = { startDatabase };

if (require.main === module) {
  startDatabase()
    .then((pg) => {
      if (!pg) { console.log(`Database already running on port ${port}`); return; }
      console.log(`PostgreSQL ready on port ${port}`);
      const stop = async () => { await pg.stop(); process.exit(0); };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
    })
    .catch((err) => { console.error('Could not start PostgreSQL:', err); process.exit(1); });
}
