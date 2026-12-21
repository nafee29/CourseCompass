const { HttpError } = require('../lib/httpError');

// validate({ body, query, params }) replaces each part of the request with its parsed value.
const validate = (schemas) => (req, _res, next) => {
  const details = {};
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (result.success) req[part] = result.data;
    else for (const issue of result.error.issues) details[issue.path.join('.') || part] ??= issue.message;
  }
  const messages = Object.values(details);
  next(messages.length ? new HttpError(400, messages.length === 1 ? messages[0] : 'Please correct the highlighted fields.', { fields: details }) : undefined);
};

module.exports = validate;
