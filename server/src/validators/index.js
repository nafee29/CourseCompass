const { z } = require('zod');
const { GRADES, MIN_GRADES } = require('../engine/grades');

const id = z.coerce.number().int().positive();
const text = (label, max = 120, min = 2) =>
  z.string({ required_error: `Enter ${label}.` }).trim().min(min, `Enter ${label}.`).max(max, `Keep ${label} under ${max} characters.`);

const email = z.string({ required_error: 'Enter your email.' }).trim().toLowerCase().max(160).email('Enter a valid email address.');
const password = z
  .string({ required_error: 'Enter a password.' })
  .max(72, 'Use at most 72 characters.')
  .refine((v) => v.length >= 10 && /[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v) && /[!@#$%]/.test(v) && !/\s/.test(v),
    'Use 10 or more characters with an uppercase letter, a lowercase letter, a digit and one of ! @ # $ %, without spaces.');
const regNo = z.string({ required_error: 'Enter your registration number.' }).trim().toUpperCase()
  .regex(/^(FA|SP)\d{2}-[A-Z]{3}-\d{3}$/, 'Use the format FA24-BCS-001.');

const idParam = z.object({ id });
const termQuery = z.object({ termId: id });

const register = z.object({ name: text('your full name'), email, regNo, password });
const login = z.object({ email, password: z.string({ required_error: 'Enter your password.' }).min(1, 'Enter your password.') });

const userCreate = z
  .object({ name: text('a name'), email, password, role: z.enum(['STUDENT', 'ADVISOR', 'ADMIN']), regNo: regNo.optional() })
  .refine((v) => v.role !== 'STUDENT' || v.regNo, { path: ['regNo'], message: 'Students need a registration number.' })
  .transform((v) => (v.role === 'STUDENT' ? v : { ...v, regNo: undefined }));
const userUpdate = z.object({ active: z.boolean() });

const course = z.object({
  code: z.string({ required_error: 'Enter a course code.' }).trim().toUpperCase().regex(/^[A-Z]{3}\d{3}$/, 'Use three letters and three digits, like CSC336.'),
  title: text('a course title'),
  creditHours: z.coerce.number({ invalid_type_error: 'Enter the credit hours.' }).int('Use a whole number.').min(0, 'Credit hours cannot be negative.').max(6, 'Use 6 credit hours or fewer.'),
  type: z.enum(['THEORY', 'LAB', 'THEORY_LAB']),
  groupId: id,
  active: z.boolean().default(true),
});
const courseQuery = z.object({
  search: z.string().trim().max(80).optional(),
  groupId: id.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
});

const prerequisites = z.object({
  groups: z.array(
    z.array(z.object({
      courseId: id,
      minGrade: z.enum(MIN_GRADES).default('D'),
      concurrent: z.boolean().default(false),
    })).min(1, 'Each group needs at least one course.').max(10)
      .refine((g) => new Set(g.map((a) => a.courseId)).size === g.length, 'A course appears twice in the same group.')
  ).max(10, 'Use 10 groups or fewer.'),
});

const term = z
  .object({
    name: text('a term name', 60),
    registrationOpen: z.coerce.date({ errorMap: () => ({ message: 'Choose the opening date.' }) }),
    registrationClose: z.coerce.date({ errorMap: () => ({ message: 'Choose the closing date.' }) }),
    minCredits: z.coerce.number().int().min(0).max(30),
    maxCredits: z.coerce.number().int().min(1, 'Enter a maximum above zero.').max(30, 'Use 30 or fewer.'),
  })
  .refine((v) => v.registrationOpen < v.registrationClose, { path: ['registrationClose'], message: 'Registration must close after it opens.' })
  .refine((v) => v.minCredits <= v.maxCredits, { path: ['maxCredits'], message: 'The maximum must be at least the minimum.' });

const slot = z
  .object({
    day: z.coerce.number().int().min(1).max(6),
    startTime: z.coerce.number().int().min(0).max(1439),
    endTime: z.coerce.number().int().min(1).max(1440),
    kind: z.enum(['LECTURE', 'LAB']).default('LECTURE'),
    room: z.string().trim().max(30).nullish().transform((v) => v || null),
  })
  .refine((s) => s.startTime < s.endTime, { path: ['endTime'], message: 'Each slot must end after it starts.' });
const sectionFields = {
  name: text('a section name', 20, 1),
  instructor: text('an instructor'),
  labInstructor: z.string().trim().max(120, 'Keep the lab teacher under 120 characters.').nullish().transform((v) => v || null),
  room: text('a room', 30, 1),
  capacity: z.coerce.number({ invalid_type_error: 'Enter a capacity.' }).int().min(1, 'Capacity must be at least 1.').max(500),
  slots: z.array(slot).min(1, 'Add at least one weekly time slot.').max(12)
    .refine((slots) => !slots.some((a, i) => slots.some((b, j) => j > i && a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime)),
      'Two time slots of this section overlap each other.'),
};
const sectionCreate = z.object({ courseId: id, termId: id, ...sectionFields });
const sectionUpdate = z.object(sectionFields);
const sectionQuery = z.object({ termId: id, courseId: id.optional() });

const transcriptImport = z.object({
  entries: z.array(z.object({ courseId: id, grade: z.enum(GRADES), term: text('the term', 30) })).max(100)
    .refine((v) => new Set(v.map((e) => e.courseId)).size === v.length, 'A course is listed twice.'),
  studying: z.array(z.object({ courseId: id, term: text('the term', 30) })).max(20)
    .refine((v) => new Set(v.map((e) => e.courseId)).size === v.length, 'A course is listed twice.').optional(),
}).refine((v) => v.entries.length || v.studying, { message: 'Choose at least one course.', path: ['entries'] });
const transcriptEntry = z.object({ courseId: id, grade: z.enum(GRADES, { errorMap: () => ({ message: 'Choose a grade.' }) }), term: text('the term you took it', 30) });

const sectionIds = z.array(id).max(15, 'A plan can hold at most 15 sections.').refine((v) => new Set(v).size === v.length, 'A section is listed twice.');
const planCreate = z.object({ termId: id, name: text('a plan name', 60).default('My plan'), sectionIds: sectionIds.default([]) });
const planUpdate = z.object({ name: text('a plan name', 60), sectionIds });
const planValidate = z.object({ termId: id, sectionIds });
const planGenerate = z.object({
  termId: id,
  targetCredits: z.coerce.number().int().min(1).max(30).nullish(),
  earliestStart: z.number().int().min(0).max(1439).nullish(),
  latestEnd: z.number().int().min(1).max(1440).nullish(),
  freeDay: z.number().int().min(1).max(6).nullish(),
  compact: z.boolean().default(false),
  mustInclude: z.array(id).max(10).default([]),
  exclude: z.array(id).max(60).default([]),
});
const planSubmit = z.object({ advisorId: id });
const decision = z
  .object({ decision: z.enum(['APPROVED', 'REJECTED']), remarks: z.string().trim().max(1000, 'Keep remarks under 1000 characters.').default('') })
  .refine((v) => v.decision === 'APPROVED' || v.remarks.length >= 3, { path: ['remarks'], message: 'Tell the student why the plan is rejected.' });
const revoke = z.object({ remarks: z.string({ required_error: 'Give a reason.' }).trim().min(3, 'Give a reason for revoking the approval.').max(1000) });

module.exports = {
  transcriptImport,
  password, idParam, termQuery, register, login, userCreate, userUpdate, course, courseQuery, prerequisites, term,
  sectionCreate, sectionUpdate, sectionQuery, transcriptEntry, planCreate, planUpdate, planValidate, planGenerate,
  planSubmit, decision, revoke,
};
