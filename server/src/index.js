require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '..', '.env') });

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  console.error('JWT_SECRET and DATABASE_URL must be set in server/.env. Run "npm run setup" first.');
  process.exit(1);
}
const app = require('./app');

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => console.log(`CourseCompass running on http://localhost:${port}`));
