// Teacher names from the timetable are linked to their CUI Rank page only when the match is clear.
const { reviewUrl } = require('../../src/lib/teacherReviews');

const page = (slug) => `https://www.cuirank.me/professors/${slug}`;

test('titles are ignored and small spelling differences are allowed', () => {
  expect(reviewUrl('Mr. Saif Ullah Ijaz')).toBe(page('mr-saif-ullah-ijaz'));
  expect(reviewUrl('Mr. Muzafar Iqbal')).toBe(page('mr-muzaffar-iqbal'));
  expect(reviewUrl('Ms. Anum Zahra')).toBe(page('ms-anum-zehra'));
  expect(reviewUrl('Prof. Dr. M. Manzoor Illahi Tamimy')).toBe(page('dr-muhammad-manzoor-ilahi-tamimy'));
});

test('a different person with a similar name, a placeholder or nobody gets no link', () => {
  expect(reviewUrl('Naima Javed')).toBeNull(); // not Lailma Javed
  expect(reviewUrl('To be announced')).toBeNull();
  expect(reviewUrl('TA')).toBeNull();
  expect(reviewUrl(null)).toBeNull();
  expect(reviewUrl('Mr. Ali Naqi (VF)')).toBeNull();
});
