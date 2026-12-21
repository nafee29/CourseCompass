const { findCycle, countUnlocks } = require('../../src/engine/graph');
const { buildRules, evaluateCourse } = require('../../src/engine/eligibility');
const { findClashes, overlaps } = require('../../src/engine/clash');
const { meetsGrade, isPass } = require('../../src/engine/grades');

const rule = (courseId, prereqCourseId, groupNo, extra = {}) => ({ courseId, prereqCourseId, groupNo, minGrade: 'D', concurrent: false, ...extra });

describe('prerequisite graph', () => {
  test('accepts an acyclic graph, including a diamond', () => {
    expect(findCycle([[4, 2], [4, 3], [2, 1], [3, 1]])).toBeNull();
    expect(findCycle([])).toBeNull();
  });
  test('reports the path of a cycle', () => {
    expect(findCycle([[1, 2], [2, 1]])).toEqual([1, 2, 1]);
    expect(findCycle([[9, 1], [1, 2], [2, 3], [3, 1]])).toEqual([1, 2, 3, 1]);
    expect(findCycle([[5, 5]])).toEqual([5, 5]);
  });
  test('counts direct and indirect dependants once', () => {
    const counts = countUnlocks([[4, 2], [4, 3], [2, 1], [3, 1]]);
    expect(counts.get(1)).toBe(3);
    expect(counts.get(2)).toBe(1);
    expect(counts.get(4)).toBeUndefined();
  });
});

describe('eligibility', () => {
  // Course 10 needs (1 OR 2) AND 3 with at least C.
  const rules = buildRules([rule(10, 1, 1), rule(10, 2, 1), rule(10, 3, 2, { minGrade: 'C' })]);
  test('needs every group, and any course within a group', () => {
    expect(evaluateCourse(10, rules, new Map([[2, 'B'], [3, 'C']])).eligible).toBe(true);
    expect(evaluateCourse(10, rules, new Map([[1, 'B']])).missing).toHaveLength(1);
    expect(evaluateCourse(10, rules, new Map()).missing).toHaveLength(2);
  });
  test('applies the minimum grade and never accepts F', () => {
    expect(evaluateCourse(10, rules, new Map([[1, 'D'], [3, 'C-']])).eligible).toBe(false);
    expect(evaluateCourse(10, rules, new Map([[1, 'F'], [3, 'A']])).eligible).toBe(false);
  });
  test('a course without rules is open to everyone', () => {
    expect(evaluateCourse(99, rules, new Map()).eligible).toBe(true);
  });
  test('a co-requisite counts when it is in the same plan', () => {
    const coreq = buildRules([rule(20, 5, 1, { concurrent: true })]);
    expect(evaluateCourse(20, coreq, new Map()).needsInPlan).toHaveLength(1);
    expect(evaluateCourse(20, coreq, new Map(), new Set([5])).eligible).toBe(true);
    expect(evaluateCourse(10, rules, new Map([[3, 'A']]), new Set([1])).eligible).toBe(false); // ordinary rules do not
  });
  test('grades', () => {
    expect(meetsGrade('B+', 'B')).toBe(true);
    expect(meetsGrade('B-', 'B')).toBe(false);
    expect(meetsGrade('X', 'D')).toBe(false);
    expect(isPass('F')).toBe(false);
  });
});

describe('clash detection', () => {
  const slot = (day, startTime, endTime) => ({ day, startTime, endTime });
  test('touching classes do not clash; partial, nested and identical ones do', () => {
    expect(overlaps(slot(1, 510, 600), slot(1, 600, 690))).toBe(false);
    expect(overlaps(slot(1, 510, 600), slot(2, 510, 600))).toBe(false);
    expect(overlaps(slot(1, 510, 601), slot(1, 600, 690))).toBe(true);
    expect(overlaps(slot(1, 510, 690), slot(1, 540, 570))).toBe(true);
    expect(overlaps(slot(1, 510, 600), slot(1, 510, 600))).toBe(true);
  });
  test('finds a clash in any slot of a multi-slot lab section and reports the shared time', () => {
    const sections = [
      { id: 1, slots: [slot(1, 510, 600), slot(4, 810, 990)] },
      { id: 2, slots: [slot(2, 510, 600), slot(4, 900, 960)] },
      { id: 3, slots: [slot(5, 510, 600)] },
    ];
    expect(findClashes(sections)).toEqual([{ sectionA: 1, sectionB: 2, day: 4, startTime: 900, endTime: 960 }]);
  });
});
