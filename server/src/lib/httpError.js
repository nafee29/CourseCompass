// An error the client is allowed to see. Anything else becomes a plain 500.
class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Forwards rejected promises to the error handler (Express 4 does not do this itself).
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const ok = (res, data, status = 200, meta) => res.status(status).json({ success: true, data, ...(meta && { meta }) });

module.exports = { HttpError, asyncHandler, ok };
