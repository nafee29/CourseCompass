// Creates server/.env from .env.example on first run, with a random JWT secret.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const file = path.join(__dirname, '..', '.env');
if (!fs.existsSync(file)) {
  const example = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
  fs.writeFileSync(file, example.replace('JWT_SECRET=', `JWT_SECRET=${crypto.randomBytes(48).toString('hex')}`));
  console.log('Created server/.env');
}
