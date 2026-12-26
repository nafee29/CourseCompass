// Settings that differ between a lab computer and the Vercel deployment.
const crypto = require('crypto');

// On Vercel the Neon integration adds POSTGRES_PRISMA_URL (pooled, tuned for Prisma); locally only DATABASE_URL exists.
const databaseUrl = process.env.POSTGRES_PRISMA_URL || process.env.DATABASE_URL;

// Locally JWT_SECRET comes from server/.env. On Vercel, if none was set, a secret is derived from the
// private database address, which only the deployment knows, so no secret has to be typed in.
// STAFF_PASSWORD is part of it, so changing that password also signs everyone out.
const jwtSecret = process.env.JWT_SECRET
  || (process.env.VERCEL && databaseUrl ? crypto.createHmac('sha256', databaseUrl).update(`coursecompass-jwt-2:${process.env.STAFF_PASSWORD || ''}`).digest('hex') : undefined);

module.exports = { databaseUrl, jwtSecret };
