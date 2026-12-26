// Creates server/.env from .env.example on first run and fills in random secrets that stay on this computer.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const file = path.join(__dirname, '..', '.env');
const isNew = !fs.existsSync(file);
let text = fs.readFileSync(isNew ? path.join(__dirname, '..', '.env.example') : file, 'utf8');
const before = text;
const fill = (name, value) => {
  if (new RegExp(`^${name}=.`, 'm').test(text)) return;
  text = new RegExp(`^${name}=`, 'm').test(text) ? text.replace(new RegExp(`^${name}=`, 'm'), `${name}=${value}`) : `${text.trimEnd()}\n${name}=${value}\n`;
};
fill('JWT_SECRET', crypto.randomBytes(48).toString('hex'));
fill('STAFF_PASSWORD', `Cc1!${crypto.randomBytes(9).toString('hex')}`); // the prefix meets the password rules
if (isNew || text !== before) fs.writeFileSync(file, text);
if (isNew) console.log('Created server/.env');
