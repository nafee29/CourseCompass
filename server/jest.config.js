module.exports = {
  testEnvironment: 'node',
  setupFiles: ['./tests/setupEnv.js'],
  globalSetup: './tests/globalSetup.js',
  globalTeardown: './tests/globalTeardown.js',
  testTimeout: 30000,
  // One worker, so the API tests take turns with the database. The tiny memory limit makes Jest
  // replace that worker after every file: Prisma's native engine now and then crashed the whole
  // run on Windows when a second test file loaded it again in the same process.
  maxWorkers: 1,
  workerIdleMemoryLimit: '1MB',
};
