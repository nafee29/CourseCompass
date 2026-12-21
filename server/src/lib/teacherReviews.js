// Links a teacher's name to their review page on CUI Rank (https://www.cuirank.me/professors/<slug>).
// The timetable and CUI Rank spell some names differently ("Mr. Muzafar Iqbal" / mr-muzaffar-iqbal,
// "Ms. Gulmina Rextin" / ms-gulmina-rextina), so titles are ignored and small spelling differences
// are allowed. A name with no single clear match gets no link rather than a wrong one.
const { professors, source } = require('../../prisma/timetable/cuirank-professors.json');

const TITLES = new Set(['mr', 'ms', 'mrs', 'dr', 'prof', 'ch', 'ar', 'select', 'vf']);
const PREFERRED = ['computer-science', 'mathematics', 'humanities', 'electrical-engineering', 'computer-engineering'];

const wordsOfName = (name) => name.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z]+/).filter((w) => w && !TITLES.has(w));
const wordsOfSlug = (slug) => slug.replace(/-\d+$/, '').split('-').filter((w) => w && !TITLES.has(w));

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = old;
    }
  }
  return row[b.length];
}

// How far apart two names are, word by word; Infinity when they cannot be the same person.
// Each word must be equal, an initial of the other ("M." / Muhammad), or a near spelling that
// starts with the same letter (Muzafar / Muzaffar, Zahra / Zehra).
function nameDistance(a, b) {
  if (a.length !== b.length) return Infinity;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    const [x, y] = [a[i], b[i]];
    if (x === y) continue;
    if ((x.length === 1 && y.startsWith(x)) || (y.length === 1 && x.startsWith(y))) { total += 1; continue; }
    const d = distance(x, y);
    const allowed = Math.min(x.length, y.length) >= 5 ? 2 : 1;
    if (d > allowed || (d > 1 && x[0] !== y[0])) return Infinity;
    total += d;
  }
  return total;
}

const entries = Object.entries(professors).map(([slug, dept]) => ({ slug, dept, words: wordsOfSlug(slug) }));
const rank = (e) => { const i = PREFERRED.indexOf(e.dept); return i < 0 ? PREFERRED.length : i; };
const cache = new Map();

function reviewUrl(name) {
  if (!name || /^(to be announced|tba|ta|hybrid)$/i.test(name.trim())) return null;
  if (cache.has(name)) return cache.get(name);
  const words = wordsOfName(name);
  let found = null;
  if (words.join('').length >= 4) {
    let best = Infinity;
    let picks = [];
    for (const e of entries) {
      const d = nameDistance(words, e.words);
      if (d < best) { best = d; picks = [e]; } else if (d === best && d < Infinity) picks.push(e);
    }
    if (best < Infinity) {
      picks.sort((a, b) => rank(a) - rank(b));
      // Two people equally close in equally likely departments: no guess.
      if (picks.length === 1 || rank(picks[0]) < rank(picks[1])) found = `${source}/professors/${picks[0].slug}`;
    }
  }
  cache.set(name, found);
  return found;
}

module.exports = { reviewUrl, REVIEW_SITE: source };
