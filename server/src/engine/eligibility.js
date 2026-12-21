const { meetsGrade } = require('./grades');

// Turns prerequisite rows into Map(courseId -> [[alternative, ...], ...]).
// Inner arrays are OR, the outer array is AND.
function buildRules(rows) {
  const rules = new Map();
  for (const row of [...rows].sort((a, b) => a.groupNo - b.groupNo)) {
    if (!rules.has(row.courseId)) rules.set(row.courseId, new Map());
    const groups = rules.get(row.courseId);
    if (!groups.has(row.groupNo)) groups.set(row.groupNo, []);
    groups.get(row.groupNo).push(row);
  }
  return new Map([...rules].map(([courseId, groups]) => [courseId, [...groups.values()]]));
}

// completed: Map(courseId -> grade).  planned: Set of course ids in the same plan.
// Returns the groups that are not satisfied:
//   missing      - nothing in the group can be satisfied by planning; the course is blocked
//   needsInPlan  - would be satisfied by adding a co-requisite to the same plan
function evaluateCourse(courseId, rules, completed, planned = new Set()) {
  const missing = [];
  const needsInPlan = [];
  for (const group of rules.get(courseId) || []) {
    const satisfied = group.some(
      (alt) =>
        (completed.has(alt.prereqCourseId) && meetsGrade(completed.get(alt.prereqCourseId), alt.minGrade)) ||
        (alt.concurrent && planned.has(alt.prereqCourseId))
    );
    if (satisfied) continue;
    const concurrent = group.filter((alt) => alt.concurrent);
    if (concurrent.length) needsInPlan.push({ alternatives: group, concurrent });
    else missing.push({ alternatives: group });
  }
  return { eligible: missing.length === 0 && needsInPlan.length === 0, missing, needsInPlan };
}

module.exports = { buildRules, evaluateCourse };
