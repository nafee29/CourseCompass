const { evaluateCourse } = require('../engine/eligibility');
const { isPass } = require('../engine/grades');
const { findClashes, DAYS, formatTime } = require('../engine/clash');
const { loadStudentContext, describeMissing } = require('./rules');

const sectionInclude = { course: { include: { group: true } }, slots: { orderBy: [{ day: 'asc' }, { startTime: 'asc' }] } };

// The single source of truth for "is this plan valid?". Used by the live preview,
// by submission, and again inside the approval transaction.
// Every issue names its cause so the interface can show it as is.
async function checkPlan(db, { studentId, term, sectionIds }) {
  const [ctx, sections] = await Promise.all([
    loadStudentContext(db, studentId),
    db.section.findMany({ where: { id: { in: sectionIds } }, include: sectionInclude, orderBy: { id: 'asc' } }),
  ]);
  const issues = [];
  const add = (type, message, ids = []) => issues.push({ type, message, sectionIds: ids });
  const label = (s) => `${s.course.code} ${s.name}`;

  if (sections.length !== sectionIds.length) add('UNKNOWN_SECTION', 'A section in this plan no longer exists.');
  if (!sections.length) add('EMPTY', 'Add at least one section.');

  const planned = new Set(sections.map((s) => s.courseId));
  const seen = new Map();
  for (const s of sections) {
    if (s.termId !== term.id) add('WRONG_TERM', `${label(s)} is not offered in ${term.name}.`, [s.id]);
    if (!s.course.active) add('INACTIVE', `${s.course.code} is no longer offered.`, [s.id]);
    if (seen.has(s.courseId)) add('DUPLICATE_COURSE', `${s.course.code} is in the plan twice. Keep one section.`, [seen.get(s.courseId), s.id]);
    seen.set(s.courseId, s.id);

    if (isPass(ctx.completed.get(s.courseId))) add('ALREADY_PASSED', `${s.course.code} is already passed.`, [s.id]);
    const result = evaluateCourse(s.courseId, ctx.rules, ctx.completed, planned);
    for (const need of describeMissing(result.missing, ctx.courses)) add('PREREQUISITE', `${s.course.code} needs ${need} first.`, [s.id]);
    for (const need of describeMissing(result.needsInPlan, ctx.courses)) add('COREQUISITE', `${s.course.code} needs ${need} passed or in the same plan.`, [s.id]);
    if (s.enrolledCount >= s.capacity) add('FULL', `${label(s)} is full (${s.enrolledCount} of ${s.capacity} seats taken).`, [s.id]);
  }

  const byId = new Map(sections.map((s) => [s.id, s]));
  const clashes = findClashes(sections);
  for (const c of clashes) {
    add('CLASH', `${label(byId.get(c.sectionA))} and ${label(byId.get(c.sectionB))} overlap on ${DAYS[c.day]}, ${formatTime(c.startTime)} to ${formatTime(c.endTime)}.`, [c.sectionA, c.sectionB]);
  }

  const credits = sections.reduce((sum, s) => sum + s.course.creditHours, 0);
  if (sections.length && credits < term.minCredits) add('CREDITS_LOW', `The plan has ${credits} credit hours. ${term.name} needs at least ${term.minCredits}.`);
  if (credits > term.maxCredits) add('CREDITS_HIGH', `The plan has ${credits} credit hours. ${term.name} allows at most ${term.maxCredits}.`);

  return { valid: issues.length === 0, credits, issues, clashes, sections };
}

module.exports = { checkPlan, sectionInclude };
