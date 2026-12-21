const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const { jwtSecret } = require('../lib/config');
const { HttpError, asyncHandler } = require('../lib/httpError');

// Verifies "Authorization: Bearer <token>" and loads the user, so a deactivated
// account or changed role takes effect immediately instead of when the token expires.
const requireAuth = asyncHandler(async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Please sign in to continue.');
  let payload;
  try {
    payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again.');
  }
  const user = await prisma.user.findUnique({
    where: { id: payload.id },
    select: { id: true, name: true, email: true, role: true, regNo: true, active: true },
  });
  if (!user || !user.active) throw new HttpError(401, 'This account is no longer active.');
  req.user = user;
  next();
});

const requireRole = (...roles) => (req, _res, next) =>
  next(roles.includes(req.user.role) ? undefined : new HttpError(403, 'Your account does not have access to this.'));

module.exports = { requireAuth, requireRole };
