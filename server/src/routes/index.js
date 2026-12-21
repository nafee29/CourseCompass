// All routes live under /api/v1. Versioning the URI means a future change to the
// response shape can ship as /api/v2 without breaking clients that still use v1.
const express = require('express');

const { Router } = express;
const { rateLimit } = require('express-rate-limit');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler: h } = require('../lib/httpError');
const validate = require('../middleware/validate');
const v = require('../validators');
const auth = require('../controllers/authController');
const catalogue = require('../controllers/catalogueController');
const student = require('../controllers/studentController');
const staff = require('../controllers/staffController');

const router = Router();
const withId = { params: v.idParam };

// Slows password guessing: 30 failed attempts per address every 15 minutes.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { success: false, error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

// Public
router.get('/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));
router.post('/auth/register', loginLimiter, validate({ body: v.register }), h(auth.register));
router.post('/auth/login', loginLimiter, validate({ body: v.login }), h(auth.login));

// Any signed-in user
router.use(requireAuth);
router.get('/auth/me', h(auth.me));
router.get('/course-groups', h(catalogue.listGroups));
router.get('/courses', validate({ query: v.courseQuery }), h(catalogue.listCourses));
router.get('/courses/:id', validate(withId), h(catalogue.getCourse));
router.get('/terms', h(catalogue.listTerms));
router.get('/sections', validate({ query: v.sectionQuery }), h(catalogue.listSections));
router.get('/advisors', h(auth.listAdvisors));

// Student
const isStudent = requireRole('STUDENT');
router.get('/transcript', isStudent, h(student.getTranscript));
router.put('/transcript', isStudent, validate({ body: v.transcriptEntry }), h(student.saveTranscriptEntry));
router.delete('/transcript/:id', isStudent, validate(withId), h(student.deleteTranscriptEntry));
// The result card PDF is sent as the raw request body (at most 5 MB), not as JSON.
router.post('/transcript/import', isStudent, express.raw({ type: 'application/pdf', limit: '5mb' }), h(student.previewImport));
router.post('/transcript/import/save', isStudent, validate({ body: v.transcriptImport }), h(student.saveImport));
router.get('/studying', isStudent, h(student.listStudying));
router.get('/eligibility', isStudent, validate({ query: v.termQuery }), h(student.getEligibility));
router.get('/plans', isStudent, h(student.listPlans));
router.post('/plans', isStudent, validate({ body: v.planCreate }), h(student.createPlan));
router.post('/plans/validate', isStudent, validate({ body: v.planValidate }), h(student.validatePlan));
router.post('/plans/generate', isStudent, validate({ body: v.planGenerate }), h(student.generatePlans));
router.get('/plans/:id', requireRole('STUDENT', 'ADVISOR'), validate(withId), h(student.getPlan));
router.put('/plans/:id', isStudent, validate({ ...withId, body: v.planUpdate }), h(student.updatePlan));
router.delete('/plans/:id', isStudent, validate(withId), h(student.deletePlan));
router.post('/plans/:id/submit', isStudent, validate({ ...withId, body: v.planSubmit }), h(student.submitPlan));
router.post('/plans/:id/withdraw', isStudent, validate(withId), h(student.withdrawPlan));

// Advisor
const isAdvisor = requireRole('ADVISOR');
router.get('/reviews', isAdvisor, h(staff.listReviews));
router.post('/plans/:id/decision', isAdvisor, validate({ ...withId, body: v.decision }), h(staff.decide));
router.post('/plans/:id/revoke', isAdvisor, validate({ ...withId, body: v.revoke }), h(staff.revoke));

// Administrator
const isAdmin = requireRole('ADMIN');
router.get('/users', isAdmin, h(auth.listUsers));
router.post('/users', isAdmin, validate({ body: v.userCreate }), h(auth.createUser));
router.patch('/users/:id', isAdmin, validate({ ...withId, body: v.userUpdate }), h(auth.updateUser));
router.post('/courses', isAdmin, validate({ body: v.course }), h(catalogue.createCourse));
router.put('/courses/:id', isAdmin, validate({ ...withId, body: v.course }), h(catalogue.updateCourse));
router.delete('/courses/:id', isAdmin, validate(withId), h(catalogue.deleteCourse));
router.put('/courses/:id/prerequisites', isAdmin, validate({ ...withId, body: v.prerequisites }), h(catalogue.setPrerequisites));
router.post('/terms', isAdmin, validate({ body: v.term }), h(catalogue.createTerm));
router.put('/terms/:id', isAdmin, validate({ ...withId, body: v.term }), h(catalogue.updateTerm));
router.delete('/terms/:id', isAdmin, validate(withId), h(catalogue.deleteTerm));
router.post('/sections', isAdmin, validate({ body: v.sectionCreate }), h(catalogue.createSection));
router.put('/sections/:id', isAdmin, validate({ ...withId, body: v.sectionUpdate }), h(catalogue.updateSection));
router.delete('/sections/:id', isAdmin, validate(withId), h(catalogue.deleteSection));
router.get('/reports/demand', isAdmin, validate({ query: v.termQuery }), h(staff.demandReport));

module.exports = router;
