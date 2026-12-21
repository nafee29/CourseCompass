const prisma = require('../lib/prisma');
const { reviewUrl } = require('../lib/teacherReviews');
const { HttpError, ok } = require('../lib/httpError');
const { findCycle } = require('../engine/graph');
const { rebuildSectionConflicts, takeLock, LOCKS } = require('../services/conflicts');
const { sectionInclude } = require('../services/planRules');

const prereqInclude = { prereq: { select: { id: true, code: true, title: true } } };
const ruleOrder = [{ groupNo: 'asc' }, { id: 'asc' }];

// --- Courses ---------------------------------------------------------------

exports.listGroups = async (_req, res) => ok(res, await prisma.courseGroup.findMany({ orderBy: { id: 'asc' } }));

exports.listCourses = async (req, res) => {
  const { search, groupId, page, limit } = req.query;
  const where = {
    ...(groupId && { groupId }),
    ...(search && { OR: [{ code: { contains: search, mode: 'insensitive' } }, { title: { contains: search, mode: 'insensitive' } }] }),
  };
  const [total, courses] = await Promise.all([
    prisma.course.count({ where }),
    prisma.course.findMany({
      where, orderBy: { code: 'asc' }, skip: (page - 1) * limit, take: limit,
      include: { group: true, prerequisites: { include: prereqInclude, orderBy: ruleOrder } },
    }),
  ]);
  ok(res, courses, 200, { total, page, limit, pages: Math.ceil(total / limit) });
};

exports.getCourse = async (req, res) => {
  const course = await prisma.course.findUnique({
    where: { id: req.params.id },
    include: {
      group: true,
      prerequisites: { include: prereqInclude, orderBy: ruleOrder },
      unlocks: { include: { course: { select: { id: true, code: true, title: true } } } },
    },
  });
  if (!course) throw new HttpError(404, 'That course does not exist.');
  ok(res, course);
};

exports.createCourse = async (req, res) => ok(res, await prisma.course.create({ data: req.body }), 201);
exports.updateCourse = async (req, res) => ok(res, await prisma.course.update({ where: { id: req.params.id }, data: req.body }));

exports.deleteCourse = async (req, res) => {
  const id = req.params.id;
  const [sections, completions, dependants] = await Promise.all([
    prisma.section.count({ where: { courseId: id } }),
    prisma.completedCourse.count({ where: { courseId: id } }),
    prisma.prerequisite.findMany({ where: { prereqCourseId: id }, include: { course: true } }),
  ]);
  if (dependants.length) throw new HttpError(409, `This course is a prerequisite of ${[...new Set(dependants.map((d) => d.course.code))].join(', ')}. Change those rules first.`);
  if (sections || completions) throw new HttpError(409, 'This course has sections or transcript records. Mark it inactive instead.');
  await prisma.course.delete({ where: { id } });
  ok(res, {});
};

// Replaces the whole rule of one course. The new edge set is checked for cycles
// together with every other rule before anything is committed (FR3).
exports.setPrerequisites = async (req, res) => {
  const courseId = req.params.id;
  const rows = req.body.groups.flatMap((group, index) =>
    group.map((alt) => ({ courseId, prereqCourseId: alt.courseId, groupNo: index + 1, minGrade: alt.minGrade, concurrent: alt.concurrent })));

  await prisma.$transaction(async (tx) => {
    await takeLock(tx, LOCKS.PREREQUISITES);
    const courses = new Map((await tx.course.findMany({ select: { id: true, code: true } })).map((c) => [c.id, c.code]));
    if (!courses.has(courseId)) throw new HttpError(404, 'That course does not exist.');
    if (rows.some((r) => !courses.has(r.prereqCourseId))) throw new HttpError(400, 'A prerequisite course does not exist.');
    if (rows.some((r) => r.prereqCourseId === courseId)) throw new HttpError(409, `${courses.get(courseId)} cannot be its own prerequisite.`);

    const others = await tx.prerequisite.findMany({ where: { courseId: { not: courseId } } });
    const cycle = findCycle([...rows, ...others].map((r) => [r.courseId, r.prereqCourseId]));
    if (cycle) {
      const path = cycle.map((id) => courses.get(id));
      throw new HttpError(409, `This rule is circular: ${path[0]} needs ${path.slice(1).join(', which needs ')}.`, { cycle: path });
    }
    await tx.prerequisite.deleteMany({ where: { courseId } });
    await tx.prerequisite.createMany({ data: rows });
  });
  ok(res, await prisma.prerequisite.findMany({ where: { courseId }, include: prereqInclude, orderBy: ruleOrder }));
};

// --- Terms -----------------------------------------------------------------

exports.listTerms = async (_req, res) => {
  const now = new Date();
  const terms = await prisma.term.findMany({ orderBy: { registrationOpen: 'desc' }, include: { _count: { select: { sections: true } } } });
  ok(res, terms.map(({ _count, ...t }) => ({ ...t, sectionCount: _count.sections, isOpen: t.registrationOpen <= now && now <= t.registrationClose })));
};
exports.createTerm = async (req, res) => ok(res, await prisma.term.create({ data: req.body }), 201);
exports.updateTerm = async (req, res) => ok(res, await prisma.term.update({ where: { id: req.params.id }, data: req.body }));
exports.deleteTerm = async (req, res) => {
  const where = { termId: req.params.id };
  const used = (await prisma.section.count({ where })) + (await prisma.plan.count({ where }));
  if (used) throw new HttpError(409, 'This term has sections or plans, so it cannot be deleted.');
  await prisma.term.delete({ where: { id: req.params.id } });
  ok(res, {});
};

// --- Sections --------------------------------------------------------------

// Each class carries links to its teachers' review pages on CUI Rank, when they have one.
exports.listSections = async (req, res) => {
  const sections = await prisma.section.findMany({ where: req.query, include: sectionInclude, orderBy: [{ course: { code: 'asc' } }, { name: 'asc' }] });
  ok(res, sections.map((s) => ({ ...s, reviewUrl: reviewUrl(s.instructor), labReviewUrl: reviewUrl(s.labInstructor) })));
};

exports.createSection = async (req, res) => {
  const { slots, ...data } = req.body;
  const section = await prisma.$transaction(async (tx) => {
    await takeLock(tx, LOCKS.SECTIONS);
    const created = await tx.section.create({ data: { ...data, slots: { create: slots } } });
    await rebuildSectionConflicts(tx, created.id);
    return tx.section.findUnique({ where: { id: created.id }, include: sectionInclude });
  });
  ok(res, section, 201);
};

const slotKey = (slots) => slots.map((s) => `${s.day}:${s.startTime}-${s.endTime}`).sort().join('|');

exports.updateSection = async (req, res) => {
  const id = req.params.id;
  const { slots, ...data } = req.body;
  const section = await prisma.$transaction(async (tx) => {
    await takeLock(tx, LOCKS.SECTIONS);
    await tx.$queryRaw`SELECT id FROM sections WHERE id = ${id} FOR UPDATE`; // waits for approvals in progress
    const current = await tx.section.findUnique({ where: { id }, include: { slots: true } });
    if (!current) throw new HttpError(404, 'That section does not exist.');
    const seats = current.enrolledCount;
    if (data.capacity < seats) throw new HttpError(409, `${seats} seat${seats === 1 ? ' is' : 's are'} already reserved, so capacity cannot go below that.`);
    if (seats > 0 && slotKey(slots) !== slotKey(current.slots)) {
      throw new HttpError(409, `${seats} approved plan${seats === 1 ? ' uses' : 's use'} these timings. Changing them could create clashes, so open a new section instead.`);
    }
    await tx.sectionSlot.deleteMany({ where: { sectionId: id } });
    await tx.section.update({ where: { id }, data: { ...data, slots: { create: slots } } });
    await rebuildSectionConflicts(tx, id);
    return tx.section.findUnique({ where: { id }, include: sectionInclude });
  });
  ok(res, section);
};

exports.deleteSection = async (req, res) => {
  const used = await prisma.planItem.count({ where: { sectionId: req.params.id } });
  if (used) throw new HttpError(409, `This section is in ${used} student plan${used === 1 ? '' : 's'}, so it cannot be deleted.`);
  await prisma.section.delete({ where: { id: req.params.id } });
  ok(res, {});
};
