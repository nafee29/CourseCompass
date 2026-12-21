const prisma = require('../lib/prisma');
const { HttpError } = require('../lib/httpError');
const { generatePlans, courseValue } = require('../engine/generator');
const { conflictKey } = require('../engine/clash');
const { loadStudentContext, courseStatus } = require('./rules');
const { checkPlan, sectionInclude } = require('./planRules');

const TX = { maxWait: 10000, timeout: 20000 };

const planInclude = {
  term: true,
  student: { select: { id: true, name: true, email: true, regNo: true } },
  advisor: { select: { id: true, name: true } },
  items: { include: { section: { include: sectionInclude } } },
  approvals: { include: { advisor: { select: { name: true } } }, orderBy: { decidedAt: 'desc' } },
  history: { include: { changedBy: { select: { name: true, role: true } } }, orderBy: { id: 'asc' } },
};

async function getTerm(db, termId) {
  const term = await db.term.findUnique({ where: { id: termId } });
  if (!term) throw new HttpError(404, 'That term does not exist.');
  return term;
}

const sectionIdsOf = (plan) => plan.items.map((i) => i.sectionId);

// Locks the plan row so two requests cannot change its status at the same time.
async function lockPlan(tx, planId) {
  await tx.$queryRaw`SELECT id FROM plans WHERE id = ${planId} FOR UPDATE`;
  const plan = await tx.plan.findUnique({ where: { id: planId }, include: { items: true, term: true } });
  if (!plan) throw new HttpError(404, 'That plan does not exist.');
  return plan;
}

async function lockOwnPlan(tx, planId, studentId) {
  const plan = await lockPlan(tx, planId);
  if (plan.studentId !== studentId) throw new HttpError(404, 'That plan does not exist.');
  return plan;
}

// Sections are always locked in id order, so two approvals can never deadlock.
const lockSections = (tx, planId) => tx.$queryRaw`
  SELECT id FROM sections WHERE id IN (SELECT section_id FROM plan_items WHERE plan_id = ${planId}) ORDER BY id FOR UPDATE`;

const logStatus = (tx, planId, fromStatus, toStatus, changedById, note = '') =>
  tx.planStatusHistory.create({ data: { planId, fromStatus, toStatus, changedById, note } });

async function sumCredits(db, termId, sectionIds) {
  const sections = await db.section.findMany({ where: { id: { in: sectionIds }, termId }, include: { course: true } });
  if (sections.length !== sectionIds.length) throw new HttpError(400, 'One of the chosen sections is not offered in this term.');
  return sections.reduce((sum, s) => sum + s.course.creditHours, 0);
}

async function createPlan(studentId, { termId, name, sectionIds }) {
  return prisma.$transaction(async (tx) => {
    await getTerm(tx, termId);
    const totalCredits = await sumCredits(tx, termId, sectionIds);
    const plan = await tx.plan.create({
      data: { studentId, termId, name, totalCredits, items: { create: sectionIds.map((sectionId) => ({ sectionId })) } },
    });
    await logStatus(tx, plan.id, null, 'DRAFT', studentId, 'Plan created');
    return plan;
  }, TX);
}

// Drafts may be saved with problems in them; submission is where rules are enforced.
async function updatePlan(studentId, planId, { name, sectionIds }) {
  return prisma.$transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, planId, studentId);
    if (!['DRAFT', 'REJECTED'].includes(plan.status)) {
      throw new HttpError(409, plan.status === 'SUBMITTED' ? 'This plan is with your advisor. Withdraw it before changing it.' : 'An approved plan cannot be changed.');
    }
    const totalCredits = await sumCredits(tx, plan.termId, sectionIds);
    await tx.planItem.deleteMany({ where: { planId } });
    if (plan.status === 'REJECTED') await logStatus(tx, planId, 'REJECTED', 'DRAFT', studentId, 'Revised after rejection');
    return tx.plan.update({
      where: { id: planId },
      data: { name, totalCredits, status: 'DRAFT', items: { create: sectionIds.map((sectionId) => ({ sectionId })) } },
    });
  }, TX);
}

async function deletePlan(studentId, planId) {
  await prisma.$transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, planId, studentId);
    const everSubmitted = await tx.planStatusHistory.count({ where: { planId, toStatus: { not: 'DRAFT' } } });
    if (plan.status !== 'DRAFT' || everSubmitted) throw new HttpError(409, 'Plans that have been submitted are kept as a record and cannot be deleted.');
    await tx.plan.delete({ where: { id: planId } });
  }, TX);
}

async function submitPlan(studentId, planId, advisorId) {
  return prisma.$transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, planId, studentId);
    if (plan.status !== 'DRAFT') throw new HttpError(409, plan.status === 'REJECTED' ? 'Edit this plan before submitting it again.' : 'This plan has already been submitted.');
    const now = new Date();
    if (now < plan.term.registrationOpen) throw new HttpError(409, `Registration for ${plan.term.name} has not opened yet.`);
    if (now > plan.term.registrationClose) throw new HttpError(409, `Registration for ${plan.term.name} is closed.`);
    const advisor = await tx.user.findFirst({ where: { id: advisorId, role: 'ADVISOR', active: true } });
    if (!advisor) throw new HttpError(400, 'Choose an advisor from the list.');
    const other = await tx.plan.findFirst({ where: { studentId, termId: plan.termId, status: { in: ['SUBMITTED', 'APPROVED'] } } });
    if (other) throw new HttpError(409, `You already have ${other.status === 'APPROVED' ? 'an approved plan' : 'a plan waiting for approval'} for ${plan.term.name}: "${other.name}".`);

    const check = await checkPlan(tx, { studentId, term: plan.term, sectionIds: sectionIdsOf(plan) });
    if (!check.valid) throw new HttpError(422, 'This plan cannot be submitted yet.', { issues: check.issues });

    await logStatus(tx, planId, 'DRAFT', 'SUBMITTED', studentId, `Sent to ${advisor.name}`);
    return tx.plan.update({ where: { id: planId }, data: { status: 'SUBMITTED', advisorId, totalCredits: check.credits } });
  }, TX);
}

async function withdrawPlan(studentId, planId) {
  return prisma.$transaction(async (tx) => {
    const plan = await lockOwnPlan(tx, planId, studentId);
    if (plan.status !== 'SUBMITTED') throw new HttpError(409, 'Only a plan that is waiting for approval can be withdrawn.');
    await logStatus(tx, planId, 'SUBMITTED', 'DRAFT', studentId, 'Withdrawn by student');
    return tx.plan.update({ where: { id: planId }, data: { status: 'DRAFT' } });
  }, TX);
}

// Approval reserves seats. Order of work inside the transaction:
//   1. lock the plan, then its sections (a second approval for the same section waits here),
//   2. re-check every rule against the now-current data,
//   3. take the seats and record the decision. Any failure rolls everything back.
async function decidePlan(advisorId, planId, { decision, remarks }) {
  return prisma.$transaction(async (tx) => {
    const plan = await lockPlan(tx, planId);
    if (plan.advisorId !== advisorId) throw new HttpError(404, 'That plan is not assigned to you.');
    if (plan.status !== 'SUBMITTED') throw new HttpError(409, 'This plan is no longer waiting for a decision.');

    if (decision === 'APPROVED') {
      await lockSections(tx, planId);
      const check = await checkPlan(tx, { studentId: plan.studentId, term: plan.term, sectionIds: sectionIdsOf(plan) });
      if (!check.valid) throw new HttpError(409, 'This plan can no longer be approved.', { issues: check.issues });
      await tx.section.updateMany({ where: { id: { in: sectionIdsOf(plan) } }, data: { enrolledCount: { increment: 1 } } });
    }
    await tx.approval.create({ data: { planId, advisorId, decision, remarks } });
    await logStatus(tx, planId, 'SUBMITTED', decision, advisorId, remarks);
    return tx.plan.update({ where: { id: planId }, data: { status: decision } });
  }, TX);
}

// Releases the seats of an approved plan and sends it back to the student.
async function revokeApproval(advisorId, planId, remarks) {
  return prisma.$transaction(async (tx) => {
    const plan = await lockPlan(tx, planId);
    if (plan.advisorId !== advisorId) throw new HttpError(404, 'That plan is not assigned to you.');
    if (plan.status !== 'APPROVED') throw new HttpError(409, 'Only an approved plan can be revoked.');
    await lockSections(tx, planId);
    await tx.section.updateMany({ where: { id: { in: sectionIdsOf(plan) } }, data: { enrolledCount: { decrement: 1 } } });
    await tx.approval.create({ data: { planId, advisorId, decision: 'REVOKED', remarks } });
    await logStatus(tx, planId, 'APPROVED', 'REJECTED', advisorId, `Approval revoked: ${remarks}`);
    return tx.plan.update({ where: { id: planId }, data: { status: 'REJECTED' } });
  }, TX);
}

// Turns database rows into the generator's input and explains the result.
async function suggestPlans(studentId, input) {
  const term = await getTerm(prisma, input.termId);
  const [ctx, sections, conflictRows] = await Promise.all([
    loadStudentContext(prisma, studentId),
    prisma.section.findMany({ where: { termId: term.id, course: { active: true } }, include: sectionInclude }),
    prisma.sectionConflict.findMany({ where: { sectionA: { termId: term.id } } }),
  ]);
  const must = new Set(input.mustInclude);
  const exclude = new Set(input.exclude);
  const offered = new Set(sections.map((s) => s.courseId));
  const open = new Map(); // courseId -> sections with a free seat
  for (const s of sections) {
    if (s.enrolledCount >= s.capacity) continue;
    if (!open.has(s.courseId)) open.set(s.courseId, []);
    open.get(s.courseId).push(s);
  }

  // A course the student insists on must be possible; say exactly why when it is not.
  for (const courseId of must) {
    const course = ctx.courses.get(courseId);
    if (!course) throw new HttpError(400, 'A required course does not exist.');
    if (exclude.has(courseId)) throw new HttpError(400, `${course.code} is marked both as required and as excluded.`);
    const { status, needs } = courseStatus(courseId, ctx);
    if (status === 'PASSED') throw new HttpError(422, `You have already passed ${course.code}.`);
    if (status === 'BLOCKED') throw new HttpError(422, `${course.code} cannot be planned yet. It needs ${needs.join(' and ')}.`);
    if (!offered.has(courseId)) throw new HttpError(422, `${course.code} has no sections in ${term.name}.`);
    if (!open.has(courseId)) throw new HttpError(422, `Every section of ${course.code} is full.`);
    if (course.creditHours === 0) throw new HttpError(422, `${course.code} carries no credit hours. Add it to your plan by hand.`);
  }

  const candidates = [];
  for (const [courseId, courseSections] of open) {
    const course = ctx.courses.get(courseId);
    const limit = ctx.groupLimits.get(course.groupId);
    if (exclude.has(courseId) || (limit === 0 && !must.has(courseId))) continue;
    const { status, coreqs = [] } = courseStatus(courseId, ctx);
    if (status !== 'ELIGIBLE' && status !== 'ELIGIBLE_WITH') continue;
    candidates.push({
      courseId,
      credits: course.creditHours,
      groupId: course.groupId,
      required: must.has(courseId),
      needs: coreqs,
      value: courseValue({ mandatory: limit === null, unlocks: ctx.unlocks.get(courseId) || 0, level: Number(course.code[3]), credits: course.creditHours }),
      sections: courseSections.map((s) => ({ id: s.id, slots: s.slots })),
    });
  }

  const started = Date.now();
  const result = generatePlans(candidates, {
    minCredits: term.minCredits,
    // The target is a ceiling: the generator fills up to it but never goes over.
    maxCredits: Math.min(term.maxCredits, Math.max(term.minCredits, input.targetCredits ?? term.maxCredits)),
    conflicts: new Set(conflictRows.map((c) => conflictKey(c.sectionAId, c.sectionBId))),
    groupLimits: ctx.groupLimits,
    prefs: input,
  });

  const byId = new Map(sections.map((s) => [s.id, s]));
  return {
    complete: result.complete,
    elapsedMs: Date.now() - started,
    candidateCourses: candidates.length,
    plans: result.plans.map((p) => {
      const planSections = p.sectionIds.map((sid) => byId.get(sid));
      const slots = planSections.flatMap((s) => s.slots);
      const outside = (s) =>
        (input.earliestStart != null && s.startTime < input.earliestStart) || (input.latestEnd != null && s.endTime > input.latestEnd);
      return {
        score: Math.round(p.score * 10) / 10,
        credits: p.credits,
        sections: planSections,
        facts: {
          outsideHours: slots.filter(outside).length,
          onFreeDay: input.freeDay ? slots.filter((s) => s.day === input.freeDay).length : 0,
          idleHours: p.idleHours,
          daysOnCampus: new Set(slots.map((s) => s.day)).size,
        },
      };
    }),
  };
}

module.exports = { planInclude, getTerm, sectionIdsOf, createPlan, updatePlan, deletePlan, submitPlan, withdrawPlan, decidePlan, revokeApproval, suggestPlans };
