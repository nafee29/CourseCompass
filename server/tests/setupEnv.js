require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '..', '.env') });
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; // never the development data
