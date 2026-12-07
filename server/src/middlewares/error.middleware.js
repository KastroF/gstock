const { AppError, ERROR_CODES } = require("../lib/errors");

function notFoundHandler(_req, _res, next) {
  next(new AppError(404, ERROR_CODES.NOT_FOUND));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, details: err.details } });
  }
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: ERROR_CODES.VALIDATION_FAILED } });
  }
  if (err && err.name === "CastError") {
    return res.status(404).json({ error: { code: ERROR_CODES.NOT_FOUND } });
  }
  console.error(err);
  res.status(500).json({ error: { code: ERROR_CODES.INTERNAL } });
}

module.exports = { notFoundHandler, errorHandler };
