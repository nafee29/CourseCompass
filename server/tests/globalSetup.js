const { execSync } = require('child_process');
const path = require('path');

module.exports = async () => {
  require('./setupEnv');
  const { startDatabase } = require('../scripts/db');
  global.__PG__ = await startDatabase();
  execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '..'), env: process.env, stdio: 'pipe' });
};
