// Vercel runs the Express API as one serverless function; vercel.json sends every /api request here.
// The React app is served by Vercel as static files from client/dist.
module.exports = require('../server/src/app');
