const { ERROR_CODES } = require("@gstock/shared");

/** Erreur métier : un code stable (traduit par les apps), un statut HTTP, des détails. */
class AppError extends Error {
  constructor(status, code, details) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const notFound = () => new AppError(404, ERROR_CODES.NOT_FOUND);
const forbidden = () => new AppError(403, ERROR_CODES.FORBIDDEN);

module.exports = { AppError, notFound, forbidden, ERROR_CODES };
