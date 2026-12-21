const { buildRules, evaluateCourse } = require('../engine/eligibility');
const { countUnlocks } = require('../engine/graph');
const { isPass } = require('../engine/grades');

// Loads everything needed to judge eligibility for one student.
async function loadStudentContext(db, studentId) {
  const [rows, completedRows, courses] = await Promise.all([
    db.prerequisite.findMany(),
    db.completedCourse.findMany({ where: { studentId } }),
    db.course.findMany({ include: { group: true } }),
  ]);
  const completed = new Map(completedRows.map((c) => [c.courseId, c.grade]));
  const byId = new Map(courses.map((c) => [c.id, c]));

  // How many courses of each "any N" group the student still needs (null = all are mandatory).
  const passedInGroup = new Map();
  for (const [courseId, grade] of completed) {
    if (isPass(grade)) {
      const { groupId } = byId.get(courseId);
      passedInGroup.set(groupId, (passedInGroup.get(groupId) || 0) + 1);
    }
  }
  const groupLimits = new Map();
  for (const { group } of courses) {
    groupLimits.set(group.id, group.requiredCount == null ? null : Math.max(0, group.requiredCount - (passedInGroup.get(group.id) || 0)));
  }
  return {
    rules: buildRules(rows),
    unlocks: countUnlocks(rows.map((r) => [r.courseId, r.prereqCourseId])),
    completed,
    courses: byId,
    groupLimits,
  };
}

// "CSC262 or DSC306 (B or better)"
function describeGroup(alternatives, courses) {
  return alternatives
    .map((a) => courses.get(a.prereqCourseId).code + (a.minGrade === 'D' ? '' : ` (${a.minGrade} or better)`))
    .join(' or ');
}

const describeMissing = (groups, courses) => groups.map((g) => describeGroup(g.alternatives, courses));

// One status per course, used by the eligibility list and the generator.
function courseStatus(courseId, ctx) {
  if (ctx.completed.has(courseId) && isPass(ctx.completed.get(courseId))) return { status: 'PASSED', needs: [] };
  const result = evaluateCourse(courseId, ctx.rules, ctx.completed);
  if (result.missing.length) return { status: 'BLOCKED', needs: describeMissing([...result.missing, ...result.needsInPlan], ctx.courses) };
  if (result.needsInPlan.length) {
    return {
      status: 'ELIGIBLE_WITH',
      needs: describeMissing(result.needsInPlan, ctx.courses),
      coreqs: result.needsInPlan.map((g) => g.concurrent.map((a) => a.prereqCourseId)),
    };
  }
  return { status: 'ELIGIBLE', needs: [] };
}

module.exports = { loadStudentContext, describeMissing, courseStatus };
