const rateLimit = require("express-rate-limit");
const env = require("../config/env");
const { ERROR_CODES } = require("@gstock/shared");

/** Limite les tentatives de connexion et d'inscription (désactivé en test). */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => env.nodeEnv === "test",
  handler: (_req, res) =>
    res.status(429).json({ error: { code: ERROR_CODES.TOO_MANY_REQUESTS } }),
});

module.exports = { authLimiter };
