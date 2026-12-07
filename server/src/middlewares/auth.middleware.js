const User = require("../models/User.model");
const { verifyAccess } = require("../lib/jwt");
const { AppError, ERROR_CODES } = require("../lib/errors");
const { USER_STATUS, USER_ROLES } = require("@gstock/shared");

/** Charge l'utilisateur du jeton dans req.user ; refuse un jeton révoqué (tokenVersion). */
async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) throw new AppError(401, ERROR_CODES.UNAUTHENTICATED);
    let payload;
    try {
      payload = verifyAccess(token);
    } catch (e) {
      throw new AppError(
        401,
        e.name === "TokenExpiredError" ? ERROR_CODES.TOKEN_EXPIRED : ERROR_CODES.UNAUTHENTICATED
      );
    }
    const user = await User.findById(payload.sub);
    if (!user || user.tokenVersion !== payload.tv) {
      throw new AppError(401, ERROR_CODES.UNAUTHENTICATED);
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

const requireRole =
  (...roles) =>
  (req, _res, next) =>
    roles.includes(req.user.role) ? next() : next(new AppError(403, ERROR_CODES.FORBIDDEN));

const requireAdmin = requireRole(USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN);

/**
 * Espace commerçant : compte actif et rattaché à une structure. Pose
 * req.structureId, la SEULE source du cloisonnement des données : le client
 * n'envoie jamais de structureId.
 */
function requireActiveMerchant(req, _res, next) {
  const { user } = req;
  if (![USER_ROLES.OWNER, USER_ROLES.STAFF].includes(user.role) || !user.structureId) {
    return next(new AppError(403, ERROR_CODES.FORBIDDEN));
  }
  const blocked = {
    [USER_STATUS.PENDING]: ERROR_CODES.ACCOUNT_PENDING,
    [USER_STATUS.SUSPENDED]: ERROR_CODES.ACCOUNT_SUSPENDED,
    [USER_STATUS.REJECTED]: ERROR_CODES.ACCOUNT_REJECTED,
  }[user.status];
  if (blocked) return next(new AppError(403, blocked));
  req.structureId = user.structureId;
  next();
}

module.exports = { authenticate, requireRole, requireAdmin, requireActiveMerchant };
