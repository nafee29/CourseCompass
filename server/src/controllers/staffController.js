const prisma = require('../lib/prisma');
const { ok } = require('../lib/httpError');
const plans = require('../services/planService');

// --- Advisor ---------------------------------------------------------------

exports.listReviews = async (req, res) =>
  ok(res, await prisma.plan.findMany({
    where: { advisorId: req.user.id, status: { not: 'DRAFT' } },
    include: plans.planInclude,
    orderBy: { updatedAt: 'asc' }, // longest wait first
  }));
exports.decide = async (req, res) => ok(res, await plans.decidePlan(req.user.id, req.params.id, req.body));
exports.revoke = async (req, res) => ok(res, await plans.revokeApproval(req.user.id, req.params.id, req.body.remarks));

// --- Reports (administrator) -----------------------------------------------

// Demand = approved seats + plans waiting for a decision. Shortage = demand above capacity.
// Shortage is judged per section, because a free seat in section B does not help a plan built around A.
exports.demandReport = async (req, res) => {
  const { termId } = req.query;
  await plans.getTerm(prisma, termId);
  const [sections, pending, statuses] = await Promise.all([
    prisma.section.findMany({ where: { termId }, include: { course: true }, orderBy: [{ course: { code: 'asc' } }, { name: 'asc' }] }),
    prisma.planItem.groupBy({ by: ['sectionId'], where: { plan: { termId, status: 'SUBMITTED' } }, _count: true }),
    prisma.plan.groupBy({ by: ['status'], where: { termId }, _count: true }),
  ]);
  const pendingBySection = new Map(pending.map((p) => [p.sectionId, p._count]));
  const courses = new Map();
  const sectionRows = sections.map((s) => {
    const waiting = pendingBySection.get(s.id) || 0;
    const demand = s.enrolledCount + waiting;
    const row = {
      id: s.id, code: s.course.code, title: s.course.title, name: s.name, instructor: s.instructor,
      capacity: s.capacity, approved: s.enrolledCount, waiting, demand, shortage: Math.max(0, demand - s.capacity),
    };
    const course = courses.get(s.courseId) || { id: s.courseId, code: row.code, title: row.title, sections: 0, capacity: 0, approved: 0, waiting: 0, demand: 0, shortage: 0 };
    course.sections += 1;
    for (const key of ['capacity', 'approved', 'waiting', 'demand', 'shortage']) course[key] += row[key];
    courses.set(s.courseId, course);
    return row;
  });
  const statusCounts = { DRAFT: 0, SUBMITTED: 0, APPROVED: 0, REJECTED: 0 };
  for (const s of statuses) statusCounts[s.status] = s._count;
  ok(res, { courses: [...courses.values()].sort((a, b) => b.demand - a.demand || a.code.localeCompare(b.code)), sections: sectionRows, statusCounts });
};
