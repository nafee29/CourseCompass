const { PrismaClient } = require('@prisma/client');
const { databaseUrl } = require('./config');

module.exports = new PrismaClient(databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined);
