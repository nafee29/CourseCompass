const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const { jwtSecret } = require('../lib/config');
const { HttpError, ok } = require('../lib/httpError');

const publicUser = ({ id, name, email, role, regNo, active }) => ({ id, name, email, role, regNo, active });
const signToken = (user) => jwt.sign({ id: user.id, role: user.role }, jwtSecret, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });

// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync('no-such-account', 10);

// Self-registration always creates a student. Advisors and administrators are created by an administrator.
exports.register = async (req, res) => {
  const { password, ...data } = req.body;
  const taken = await prisma.user.findFirst({ where: { OR: [{ email: data.email }, { regNo: data.regNo }] } });
  if (taken) throw new HttpError(409, taken.email === data.email ? 'An account with this email already exists.' : 'An account with this registration number already exists.');
  const user = await prisma.user.create({ data: { ...data, role: 'STUDENT', passwordHash: await bcrypt.hash(password, 10) } });
  ok(res, { token: signToken(user), user: publicUser(user) }, 201);
};

exports.login = async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.body.email } });
  const matches = await bcrypt.compare(req.body.password, user?.passwordHash || DUMMY_HASH);
  if (!user || !matches) throw new HttpError(401, 'The email or password is incorrect.');
  if (!user.active) throw new HttpError(403, 'This account has been deactivated. Contact the department office.');
  ok(res, { token: signToken(user), user: publicUser(user) });
};

exports.me = async (req, res) => ok(res, publicUser(req.user));

exports.listUsers = async (_req, res) =>
  ok(res, (await prisma.user.findMany({ orderBy: [{ role: 'desc' }, { name: 'asc' }] })).map(publicUser));

exports.createUser = async (req, res) => {
  const { password, ...data } = req.body;
  const user = await prisma.user.create({ data: { ...data, passwordHash: await bcrypt.hash(password, 10) } });
  ok(res, publicUser(user), 201);
};

exports.updateUser = async (req, res) => {
  if (req.params.id === req.user.id) throw new HttpError(409, 'You cannot deactivate your own account.');
  if (!req.body.active) {
    const waiting = await prisma.plan.count({ where: { advisorId: req.params.id, status: 'SUBMITTED' } });
    if (waiting) throw new HttpError(409, `This advisor still has ${waiting} plan${waiting === 1 ? '' : 's'} waiting for a decision.`);
  }
  ok(res, publicUser(await prisma.user.update({ where: { id: req.params.id }, data: req.body })));
};

exports.listAdvisors = async (_req, res) =>
  ok(res, await prisma.user.findMany({ where: { role: 'ADVISOR', active: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }));
