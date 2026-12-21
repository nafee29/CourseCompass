const { HttpError } = require('../lib/httpError');

const notFound = (req, _res, next) => next(new HttpError(404, 'Route not found'));

// A broken unique constraint names its columns, which tells the user which field to change.
const DUPLICATES = {
  email: 'An account with this email already exists.',
  regNo: 'An account with this registration number already exists.',
  code: 'A course with this code already exists.',
  name: 'This name is already in use.',
};
function duplicateDetails(err) {
  const columns = [].concat(err.meta?.target || []);
  const field = ['email', 'regNo', 'code', 'name'].find((c) => columns.includes(c) || (c === 'regNo' && columns.includes('reg_no')));
  return field ? [DUPLICATES[field], { fields: { [field]: DUPLICATES[field] } }] : ['A record with these details already exists.'];
}

// Centralised error handler (four parameters tell Express it is one).
// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  let { status, message, details } = err;
  if (err.type === 'entity.parse.failed') [status, message] = [400, 'The request body is not valid JSON.'];
  else if (err.type === 'entity.too.large') [status, message] = [413, 'The request is too large.'];
  else if (err.code === 'P2002') [status, message, details] = [409, ...duplicateDetails(err)];
  else if (err.code === 'P2003') [status, message] = [409, 'This record is linked to other records, so it cannot be changed this way.'];
  else if (err.code === 'P2025') [status, message] = [404, 'That record no longer exists.'];
  else if (!(err instanceof HttpError)) {
    console.error(err);
    [status, message, details] = [500, 'Something went wrong on the server. Please try again.', undefined];
  }
  res.status(status).json({ success: false, error: message, ...(details && { details }) });
}

module.exports = { notFound, errorHandler };
