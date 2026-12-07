const { AppError, ERROR_CODES } = require("../lib/errors");

/** Valide req[source] avec un schéma zod et le remplace par la valeur nettoyée. */
const validate =
  (schema, source = "body") =>
  (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const fields = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join(".") || "_";
        if (!fields[key]) fields[key] = issue.message;
      }
      return next(new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields }));
    }
    if (source === "query") req.validQuery = result.data;
    else req[source] = result.data;
    next();
  };

module.exports = { validate };
