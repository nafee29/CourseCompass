// Fills the database with the real course catalogue and the real Fall 2026 timetable of the
// Department of Computer Science, COMSATS University Islamabad (prisma/timetable/timetable.json,
// read from the department's PDF by prisma/timetable/parse_timetable.py).
// Only an administrator and two advisor accounts are created; students register themselves.
// Running it again erases the database first.
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const prisma = require('../src/lib/prisma');
const { rebuildTermConflicts } = require('../src/services/conflicts');
const { setStaffPasswords, report } = require('../scripts/staff-passwords');
const { courseMatcher, norm } = require('../src/lib/courseMatch');
const { groups, sampleRules } = require('./catalogue');
const timetable = require('./timetable/timetable.json');

// ---- Turning class blocks into sections -----------------------------------------------------
// A block such as "BCS-6AB" holds theory classes shared by BCS-6A and BCS-6B plus 6A's labs;
// the "BCS-6B" block then lists only 6B's labs. Both sections get the shared theory classes.
function classSections(classes) {
  const out = [];
  const shared = new Map(); // "BCS-6" -> the AB block
  let lastCapacity = null;
  for (const block of classes) {
    const capacity = block.capacity ?? lastCapacity; // the PDF prints the size on the first block of a batch
    lastCapacity = capacity;
    const ab = block.class.match(/^(.*\d)AB$/);
    if (ab) {
      shared.set(ab[1], block);
      out.push({ ...block, class: `${ab[1]}A`, capacity });
      continue;
    }
    const b = block.class.match(/^(.*\d)B$/);
    const base = b && shared.get(b[1]);
    if (!base) { out.push({ ...block, capacity }); continue; }
    const theory = base.sessions.filter((s) => !s.lab);
    const courses = base.courses.map((c) => {
      const own = block.courses.find((o) => o.code === c.code && o.title === c.title);
      return { ...c, teacher: own?.teacher || c.teacher, lab: own ? own.lab : null };
    });
    out.push({ class: block.class, capacity: capacity ?? base.capacity, sessions: [...theory, ...block.sessions], courses });
  }
  return out;
}

// The PDF writes some names several ways ("Tanveer Ahmed", "Mr. Tanveer Ahmed"). Names that differ only
// by a title or capital letters are one person; the fullest spelling is kept. Rooms get tidy spacing.
const personKey = (name) => name.toLowerCase().replace(/\b(mr|ms|mrs|dr|prof)\b\.?/g, '').replace(/\(?\bvf\b\)?/g, '').replace(/[^a-z]/g, '');
function canonicalNames(names) {
  const best = new Map();
  for (const name of names) {
    const key = personKey(name);
    const current = best.get(key);
    const score = (n) => (/^(Mr|Ms|Mrs|Dr|Prof)\b/.test(n) ? 100 : 0) + (/[a-z] [a-z]/.test(n) ? 0 : 10) + n.length;
    if (!current || score(name) > score(current)) best.set(key, name);
  }
  // "0", "TBA" and "New faculty 04" in the teacher column mean nobody is named yet.
  const unnamed = (name) => !name || /^(0|-|tba|ta\s*\/?\s*tba)$/i.test(name.trim()) || /^new faculty/i.test(name.trim());
  return (name) => (unnamed(name) ? null : best.get(personKey(name)) || name);
}
const tidyRoom = (room) => room && room.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s{2,}/g, ' ').trim();

const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`;

async function main() {
  await prisma.$executeRawUnsafe('TRUNCATE users, course_groups, courses, terms, sections, plans RESTART IDENTITY CASCADE');

  const catalogue = [];
  const courseId = new Map();
  const rules = [];
  for (const [name, requiredCount, rows] of groups) {
    const group = await prisma.courseGroup.create({ data: { name, requiredCount } });
    for (const [code, title, credits, prereqs] of rows) {
      const [lecture, lab] = credits.split(',').map(Number);
      const type = lab && lecture ? 'THEORY_LAB' : lab ? 'LAB' : 'THEORY';
      const course = await prisma.course.create({ data: { code, title, creditHours: lecture + lab, type, groupId: group.id } });
      catalogue.push(course);
      courseId.set(code, course.id);
      if (prereqs) rules.push([code, prereqs.split(' ').map((p) => [{ code: p }])]);
    }
  }
  rules.push(...Object.entries(sampleRules));
  await prisma.prerequisite.createMany({
    data: rules.flatMap(([code, ruleGroups]) => ruleGroups.flatMap((alternatives, i) =>
      alternatives.map((a) => ({ courseId: courseId.get(code), prereqCourseId: courseId.get(a.code), groupNo: i + 1, minGrade: a.minGrade || 'D', concurrent: !!a.concurrent })))),
  });

  // Registration dates are not in the timetable. They are set around today so the term can be
  // used at once; the administrator changes them on the Terms page.
  const day = 24 * 60 * 60 * 1000;
  const term = await prisma.term.create({
    data: { name: timetable.term, registrationOpen: new Date(Date.now() - 7 * day), registrationClose: new Date(Date.now() + 60 * day), minCredits: 12, maxCredits: 18 },
  });

  const match = courseMatcher(catalogue);
  const skipped = new Map(); // course -> reason, for courses that got no section at all
  const placed = new Set();
  const blocks = classSections(timetable.classes);
  const person = canonicalNames(blocks.flatMap((b) => b.courses.flatMap((c) => [c.teacher, c.lab]).filter(Boolean)));
  let sectionCount = 0;
  for (const block of blocks) {
    const made = new Map(); // course id -> section data, so a course listed twice becomes one section
    for (const entry of block.courses) {
      const course = match(entry);
      const label = `${entry.code} ${entry.title}`;
      if (!course) { skipped.set(label, 'not in the BCS scheme of studies'); continue; }
      const sessions = block.sessions.filter((s) => s.code === entry.code && (norm(s.title).startsWith(norm(entry.title).slice(0, 12)) || norm(entry.title).startsWith(norm(s.title).slice(0, 12))));
      if (!sessions.length) { skipped.set(label, 'no weekly class times in the timetable (online or project)'); continue; }
      const section = made.get(course.id) || {
        courseId: course.id, termId: term.id, name: block.class,
        instructor: person(entry.teacher) || 'To be announced', labInstructor: person(entry.lab) || null,
        capacity: block.capacity || 50, slots: new Map(),
      };
      for (const s of sessions) {
        section.slots.set(`${s.day}-${s.start}`, { day: s.day, startTime: s.start, endTime: s.end, kind: s.lab ? 'LAB' : 'LECTURE', room: tidyRoom(s.room) || null });
      }
      made.set(course.id, section);
      placed.add(label);
    }
    for (const { slots, ...data } of made.values()) {
      const list = [...slots.values()].sort((a, b) => a.day - b.day || a.startTime - b.startTime);
      const room = (list.find((s) => s.kind === 'LECTURE') || list[0]).room || 'To be announced';
      await prisma.section.create({ data: { ...data, room, slots: { create: list } } });
      sectionCount++;
    }
  }
  await prisma.$transaction((tx) => rebuildTermConflicts(tx, term.id));

  // Random first, so an account without a usable STAFF_PASSWORD is locked rather than open.
  const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 10);
  const account = (name, handle, role) => prisma.user.create({ data: { name, email: `${handle}@coursecompass.test`, role, passwordHash } });
  await account('Registrar Office', 'admin', 'ADMIN');
  await account('Dr. Salman Raza', 'advisor', 'ADVISOR');
  await account('Dr. Nida Farhan', 'advisor2', 'ADVISOR');
  report(await setStaffPasswords(prisma, process.env.STAFF_PASSWORD));

  const teachers = new Set((await prisma.section.findMany({ select: { instructor: true } })).map((s) => s.instructor));
  console.log(`Seeded ${courseId.size} courses and ${sectionCount} ${timetable.term} sections taught by ${teachers.size} teachers, from ${timetable.source}.`);
  console.log(`${await prisma.sectionConflict.count()} clashing pairs. Accounts: 1 administrator, 2 advisors, no students.`);
  for (const label of placed) skipped.delete(label);
  if (skipped.size) {
    console.log(`Left out ${skipped.size} timetable courses:`);
    for (const [label, reason] of [...skipped].sort()) console.log(`  ${label}: ${reason}`);
  }
  for (const problem of timetable.problems) console.log(`  Unreadable in the PDF: ${problem}`);
  if (process.env.SHOW_TIMES) {
    for (const s of await prisma.section.findMany({ include: { course: true, slots: true }, orderBy: [{ course: { code: 'asc' } }, { name: 'asc' }] })) {
      console.log(s.course.code, s.name, s.instructor, '|', s.labInstructor || '-', '|', s.slots.map((x) => `${x.day}:${hhmm(x.startTime)}-${hhmm(x.endTime)}${x.kind === 'LAB' ? 'L' : ''}@${x.room}`).join(' '));
    }
  }
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
