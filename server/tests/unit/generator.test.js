const { generatePlans, idleHours, sectionPenalty, WEIGHTS } = require('../../src/engine/generator');
const { findClashes, conflictKey } = require('../../src/engine/clash');

let nextId = 1;
const slot = (day, startTime, endTime = startTime + 90) => ({ day, startTime, endTime });
const course = (courseId, credits, value, sections, extra = {}) =>
  ({ courseId, credits, value, groupId: 1, required: false, needs: [], sections: sections.map((slots) => ({ id: nextId++, slots })), ...extra });
const conflictsOf = (courses) => new Set(findClashes(courses.flatMap((c) => c.sections)).map((c) => conflictKey(c.sectionA, c.sectionB)));
const run = (courses, options = {}) => generatePlans(courses, { minCredits: 6, maxCredits: 9, conflicts: conflictsOf(courses), ...options });
const coursesIn = (plan, courses) => courses.filter((c) => c.sections.some((s) => plan.sectionIds.includes(s.id))).map((c) => c.courseId);

// Tries every combination. Slow but obviously correct, so it can judge the real search.
function bruteForceBest(courses, { minCredits, maxCredits, conflicts, prefs = {} }) {
  let best = null;
  const clashes = (chosen) => chosen.some((x, i) => chosen.some((y, j) => j > i && conflicts.has(conflictKey(x.s.id, y.s.id))));
  const walk = (i, chosen) => {
    if (i < courses.length) {
      walk(i + 1, chosen);
      for (const s of courses[i].sections) walk(i + 1, [...chosen, { c: courses[i], s }]);
      return;
    }
    const credits = chosen.reduce((sum, x) => sum + x.c.credits, 0);
    if (!chosen.length || credits < minCredits || credits > maxCredits || clashes(chosen)) return;
    let score = chosen.reduce((sum, x) => sum + x.c.value + WEIGHTS.credit * x.c.credits - sectionPenalty(x.s, prefs), 0);
    if (prefs.compact) score -= WEIGHTS.gapPenalty * idleHours(chosen.map((x) => x.s));
    if (best === null || score > best) best = score;
  };
  walk(0, []);
  return best;
}

test('backtracks to the only valid plan that a greedy choice would miss', () => {
  // Course 1 looks best but its only section clashes with both others; 2 + 3 is the only valid plan.
  const courses = [course(1, 3, 99, [[slot(1, 510), slot(2, 510)]]), course(2, 3, 1, [[slot(1, 510)]]), course(3, 3, 1, [[slot(2, 510)]])];
  const { plans, complete } = run(courses);
  expect(complete).toBe(true);
  expect(plans).toHaveLength(1);
  expect(coursesIn(plans[0], courses)).toEqual([2, 3]);
});

test('proves when no valid plan exists', () => {
  expect(run([course(1, 3, 1, [[slot(1, 510)]]), course(2, 3, 1, [[slot(1, 510)]])])).toMatchObject({ plans: [], complete: true });
  expect(run([])).toMatchObject({ plans: [], complete: true });
});

test('respects required courses, group limits and co-requisites', () => {
  const courses = [
    course(1, 3, 50, [[slot(1, 510)]], { groupId: 7 }),
    course(2, 3, 40, [[slot(2, 510)]], { groupId: 7 }),
    course(3, 3, 1, [[slot(3, 510)]], { required: true }),
    course(4, 1, 90, [[slot(4, 510)]], { needs: [[5]] }),
  ];
  const { plans } = run(courses, { groupLimits: new Map([[7, 1], [1, null]]) });
  expect(plans.length).toBeGreaterThan(0);
  for (const plan of plans) {
    const ids = coursesIn(plan, courses);
    expect(ids).toContain(3);
    expect(ids).not.toContain(4);
    expect(ids.includes(1) && ids.includes(2)).toBe(false);
  }
});

test('preferences change the winner', () => {
  const courses = [course(1, 3, 5, [[slot(1, 510)], [slot(2, 690)]]), course(2, 3, 5, [[slot(3, 690)]])];
  const pick = (prefs) => run(courses, { prefs }).plans[0].sectionIds;
  expect(pick({ earliestStart: 600 })).toContain(courses[0].sections[1].id);
  expect(pick({ freeDay: 2 })).toContain(courses[0].sections[0].id);
});

test('matches brute force on 150 random problems', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (let round = 0; round < 150; round++) {
    const courses = Array.from({ length: 4 + random(4) }, (_, i) =>
      course(i + 1, 1 + random(4), random(20), Array.from({ length: 1 + random(3) }, () =>
        Array.from({ length: 1 + random(2) }, (__, k) => slot(1 + k * 2 + random(2), 510 + 60 * random(6))))));
    const prefs = [{}, { earliestStart: 600 }, { freeDay: 2, compact: true }, { latestEnd: 780, compact: true }][round % 4];
    const options = { minCredits: 5, maxCredits: 10, conflicts: conflictsOf(courses), prefs };
    const result = generatePlans(courses, { ...options, timeLimitMs: 20000 });
    const expected = bruteForceBest(courses, options);
    expect(result.complete).toBe(true);
    if (expected === null) expect(result.plans).toEqual([]);
    else expect(result.plans[0].score).toBeCloseTo(expected, 6);
  }
});

test('stops at the time limit and still returns plans', () => {
  // 40 similar courses on colliding slots: far too many combinations to finish.
  const courses = Array.from({ length: 40 }, (_, i) =>
    course(i + 1, 3, 10 + (i % 7), [0, 1, 2].map((k) => [slot(1 + ((i + k) % 5), 510 + 45 * ((i * 3 + k) % 9))])));
  const started = Date.now();
  const result = run(courses, { minCredits: 12, maxCredits: 18, timeLimitMs: 200, prefs: { earliestStart: 700, freeDay: 3, compact: true } });
  expect(Date.now() - started).toBeLessThan(1500);
  expect(result.plans.length).toBeGreaterThan(0);
});
