// Saves the list of teacher pages on CUI Rank (https://www.cuirank.me), a student-run review site
// for COMSATS Islamabad, to prisma/timetable/cuirank-professors.json. CourseCompass uses it to
// link each teacher to their own review page. Run again to refresh: node scripts/fetch-cuirank.js
const fs = require('fs');
const path = require('path');

const SITE = 'https://www.cuirank.me';
const OUT = path.join(__dirname, '..', 'prisma', 'timetable', 'cuirank-professors.json');

async function main() {
  const home = await (await fetch(`${SITE}/departments`)).text();
  const departments = [...new Set([...home.matchAll(/\/departments\/([a-z0-9-]+)/g)].map((m) => m[1]))];
  const professors = {};
  for (const dept of departments) {
    const html = await (await fetch(`${SITE}/departments/${dept}`)).text();
    for (const m of html.matchAll(/\/professors\/([a-z0-9-]+)/g)) professors[m[1]] = dept;
  }
  fs.writeFileSync(OUT, `${JSON.stringify({ source: SITE, fetched: new Date().toISOString().slice(0, 10), professors }, null, 1)}\n`);
  console.log(`${Object.keys(professors).length} teacher pages from ${departments.length} departments saved to ${path.relative(process.cwd(), OUT)}`);
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
