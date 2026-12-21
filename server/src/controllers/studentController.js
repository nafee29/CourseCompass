const prisma = require('../lib/prisma');
const { pdfLines, parseResultCard } = require('../lib/resultCard');
const { courseMatcher } = require('../lib/courseMatch');
const { HttpError, ok } = require('../lib/httpError');
const { loadStudentContext, courseStatus } = require('../services/rules');
const { checkPlan } = require('../services/planRules');
const plans = require('../services/planService');

// --- Transcript ------------------------------------------------------------

const transcriptOf = (studentId) =>
  prisma.completedCourse.findMany({ where: { studentId }, include: { course: { include: { group: true } } }, orderBy: { course: { code: 'asc' } } });

exports.getTranscript = async (req, res) => ok(res, await transcriptOf(req.user.id));

// Recording a course again replaces the old grade, which is how a retake is entered.
exports.saveTranscriptEntry = async (req, res) => {
  const { courseId, grade, term } = req.body;
  if (!(await prisma.course.findUnique({ where: { id: courseId } }))) throw new HttpError(400, 'Choose a course from the list.');
  const key = { studentId: req.user.id, courseId };
  ok(res, await prisma.completedCourse.upsert({
    where: { studentId_courseId: key }, create: { ...key, grade, term }, update: { grade, term }, include: { course: true },
  }));
};

exports.deleteTranscriptEntry = async (req, res) => {
  const { count } = await prisma.completedCourse.deleteMany({ where: { id: req.params.id, studentId: req.user.id } });
  if (!count) throw new HttpError(404, 'That transcript entry does not exist.');
  ok(res, {});
};

// --- Importing a CU Online result card ---------------------------------------
// Step 1 reads the PDF and says what would change; nothing is saved. Step 2 saves the rows the
// student confirmed. Only a card with the student's own registration number is accepted.

exports.previewImport = async (req, res) => {
  const pdf = req.body;
  if (!Buffer.isBuffer(pdf) || !pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new HttpError(400, 'Choose the result card PDF saved from CU Online.');
  }
  let lines;
  try { lines = await pdfLines(pdf); } catch (err) {
    console.error('Result card PDF could not be read:', err); // shows in the server or Vercel logs
    throw new HttpError(400, err.tooLong ? 'This PDF has too many pages for a result card.' : 'This PDF could not be read. Save the result card from CU Online again and retry.');
  }
  const card = parseResultCard(lines);
  if (!card || !card.semesters.some((s) => s.courses.length)) {
    throw new HttpError(400, 'No result card was found in this PDF. In CU Online open Result Card, then Print and Save as PDF.');
  }
  if (card.regNo && req.user.regNo && card.regNo !== req.user.regNo) {
    throw new HttpError(409, `This result card is for ${card.regNo}, but you are signed in as ${req.user.regNo}. Only your own result card can be imported.`);
  }

  const [catalogue, transcript] = await Promise.all([
    prisma.course.findMany({ select: { id: true, code: true, title: true, creditHours: true } }),
    prisma.completedCourse.findMany({ where: { studentId: req.user.id } }),
  ]);
  const match = courseMatcher(catalogue);
  const recorded = new Map(transcript.map((t) => [t.courseId, t]));
  const latest = new Map(); // a retaken course: only its latest graded attempt is imported
  card.semesters.forEach((sem, i) => sem.courses.forEach((c) => { const m = match(c); if (m && c.grade) latest.set(m.id, i); }));

  const semesters = card.semesters.map((sem, i) => ({
    term: sem.term,
    courses: sem.courses.map((c) => {
      const course = match(c);
      const base = { code: c.code, title: c.title, credits: c.credits, grade: c.grade, shown: c.shown, course: course && { id: course.id, code: course.code, title: course.title } };
      if (!course) return { ...base, status: 'UNKNOWN' };
      if (!c.grade) return { ...base, status: c.shown === '-' ? 'IN_PROGRESS' : 'NO_GRADE' };
      if (latest.get(course.id) !== i) return { ...base, status: 'RETAKEN' };
      const old = recorded.get(course.id);
      if (!old) return { ...base, status: 'NEW' };
      if (old.grade === c.grade && old.term === sem.term) return { ...base, status: 'SAME' };
      return { ...base, status: 'CHANGED', was: { grade: old.grade, term: old.term } };
    }),
  }));
  ok(res, { regNo: card.regNo, name: card.name, program: card.program, semesters });
};

// entries: graded courses for the transcript. studying: the current semester's courses, which
// replace the previous list; leaving it out keeps that list. A course that now has a grade is
// no longer being studied.
exports.saveImport = async (req, res) => {
  const { entries, studying } = req.body;
  const ids = [...new Set([...entries, ...(studying || [])].map((e) => e.courseId))];
  const known = await prisma.course.count({ where: { id: { in: ids } } });
  if (known !== ids.length) throw new HttpError(400, 'One of these courses no longer exists. Read the result card again.');
  const me = req.user.id;
  await prisma.$transaction([
    ...entries.map(({ courseId, grade, term }) => {
      const key = { studentId: me, courseId };
      return prisma.completedCourse.upsert({ where: { studentId_courseId: key }, create: { ...key, grade, term }, update: { grade, term } });
    }),
    ...(studying ? [
      prisma.studyingCourse.deleteMany({ where: { studentId: me } }),
      prisma.studyingCourse.createMany({ data: studying.map(({ courseId, term }) => ({ studentId: me, courseId, term })) }),
    ] : []),
    prisma.studyingCourse.deleteMany({ where: { studentId: me, courseId: { in: entries.map((e) => e.courseId) } } }),
  ]);
  ok(res, await transcriptOf(me));
};

exports.listStudying = async (req, res) => ok(res, await prisma.studyingCourse.findMany({
  where: { studentId: req.user.id }, include: { course: { select: { code: true, title: true, creditHours: true, type: true } } }, orderBy: { course: { code: 'asc' } },
}));

// --- Eligibility -----------------------------------------------------------

exports.getEligibility = async (req, res) => {
  const term = await plans.getTerm(prisma, req.query.termId);
  const [ctx, sections] = await Promise.all([
    loadStudentContext(prisma, req.user.id),
    prisma.section.findMany({ where: { termId: term.id }, select: { courseId: true, capacity: true, enrolledCount: true } }),
  ]);
  const offered = new Map();
  for (const s of sections) {
    const entry = offered.get(s.courseId) || { sections: 0, seatsLeft: 0 };
    entry.sections += 1;
    entry.seatsLeft += s.capacity - s.enrolledCount;
    offered.set(s.courseId, entry);
  }
  ok(res, [...ctx.courses.values()]
    .filter((c) => c.active || ctx.completed.has(c.id))
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((c) => ({
      id: c.id, code: c.code, title: c.title, creditHours: c.creditHours, type: c.type, group: c.group,
      stillNeeded: ctx.groupLimits.get(c.groupId), // null = mandatory, 0 = requirement already met
      unlocks: ctx.unlocks.get(c.id) || 0,
      sections: offered.get(c.id)?.sections || 0,
      seatsLeft: offered.get(c.id)?.seatsLeft || 0,
      grade: ctx.completed.get(c.id) || null,
      ...courseStatus(c.id, ctx),
    })));
};

// --- Plans -----------------------------------------------------------------

exports.listPlans = async (req, res) =>
  ok(res, await prisma.plan.findMany({ where: { studentId: req.user.id }, include: plans.planInclude, orderBy: { updatedAt: 'desc' } }));

exports.validatePlan = async (req, res) => {
  const term = await plans.getTerm(prisma, req.body.termId);
  const { sections, ...result } = await checkPlan(prisma, { studentId: req.user.id, term, sectionIds: req.body.sectionIds });
  ok(res, result);
};

exports.generatePlans = async (req, res) => ok(res, await plans.suggestPlans(req.user.id, req.body));
exports.createPlan = async (req, res) => ok(res, await plans.createPlan(req.user.id, req.body), 201);
exports.updatePlan = async (req, res) => ok(res, await plans.updatePlan(req.user.id, req.params.id, req.body));
exports.submitPlan = async (req, res) => ok(res, await plans.submitPlan(req.user.id, req.params.id, req.body.advisorId));
exports.withdrawPlan = async (req, res) => ok(res, await plans.withdrawPlan(req.user.id, req.params.id));
exports.deletePlan = async (req, res) => { await plans.deletePlan(req.user.id, req.params.id); ok(res, {}); };

// Shared by the student who owns the plan and the advisor it was sent to.
exports.getPlan = async (req, res) => {
  const plan = await prisma.plan.findUnique({ where: { id: req.params.id }, include: plans.planInclude });
  const isOwner = plan?.studentId === req.user.id;
  const isReviewer = req.user.role === 'ADVISOR' && plan?.advisorId === req.user.id && plan.status !== 'DRAFT';
  if (!isOwner && !isReviewer) throw new HttpError(404, 'That plan does not exist.');
  // Rules, seats and timings may have changed since the plan was saved, so it is checked again.
  // An approved plan already holds its seats and is not re-judged.
  const check = plan.status === 'APPROVED' ? null : await checkPlan(prisma, { studentId: plan.studentId, term: plan.term, sectionIds: plans.sectionIdsOf(plan) });
  ok(res, {
    ...plan,
    check: check && { valid: check.valid, issues: check.issues, credits: check.credits },
    ...(isReviewer && { transcript: await transcriptOf(plan.studentId) }),
  });
};
