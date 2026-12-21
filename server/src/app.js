const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();
// On Vercel requests arrive through its proxy; trusting it lets the sign-in rate limit see each visitor's address.
if (process.env.VERCEL) app.set('trust proxy', 1);
// The app is served over plain HTTP in the lab, so browsers must not be told to switch to HTTPS.
app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } }, strictTransportSecurity: false }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '100kb' }));
app.use('/api/v1', routes);
app.use('/api', notFound);

// After "npm run build" the same server also serves the React app.
const dist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use(notFound);
app.use(errorHandler);

module.exports = app;
