const bcrypt = require("bcryptjs");
const User = require("../../models/User.model");
const Structure = require("../../models/Structure.model");
const { withTransaction } = require("../../lib/transaction");
const { signTokens, verifyRefresh } = require("../../lib/jwt");
const { AppError, ERROR_CODES } = require("../../lib/errors");
const { normalizePhone, USER_ROLES, USER_STATUS, STRUCTURE_STATUS } = require("@gstock/shared");

// Haché factice : un numéro inconnu coûte le même temps qu'un mauvais mot de passe.
const DUMMY_HASH = bcrypt.hashSync("gstock-dummy", 12);

function phoneOrThrow(raw) {
  const phone = normalizePhone(raw);
  if (!phone) {
    throw new AppError(400, ERROR_CODES.INVALID_PHONE, { fields: { phone: "INVALID_PHONE" } });
  }
  return phone;
}

const isDuplicatePhone = (err) => err && err.code === 11000 && /phone/.test(err.message);

/** Session renvoyée au client : jetons + profil + état du commerce. */
async function sessionFor(user) {
  const structure = user.structureId ? await Structure.findById(user.structureId) : null;
  return { ...signTokens(user), user: user.toPublic(), structure: structure && publicStructure(structure) };
}

function publicStructure(s) {
  return {
    id: String(s._id),
    name: s.name,
    businessType: s.businessType,
    businessTypeOther: s.businessTypeOther,
    district: s.district,
    city: s.city,
    description: s.description,
    status: s.status,
    rejectionReason: s.rejectionReason,
    suspensionReason: s.suspensionReason,
    infoRequest: s.infoRequest && s.infoRequest.message ? s.infoRequest : null,
    settings: s.settings,
    createdAt: s.createdAt,
  };
}

/**
 * Inscription : crée en une transaction le responsable (PENDING) et son
 * commerce (PENDING). Aucune vérification par appel ni SMS (décision D1) :
 * le numéro est seulement refusé s'il existe déjà.
 */
async function register(input) {
  const phone = phoneOrThrow(input.phone);
  if (await User.exists({ phone })) {
    throw new AppError(409, ERROR_CODES.PHONE_TAKEN, { fields: { phone: "PHONE_TAKEN" } });
  }
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    const user = await withTransaction(async (session) => {
      const [owner] = await User.create(
        [
          {
            fullName: input.fullName,
            phone,
            passwordHash,
            role: USER_ROLES.OWNER,
            status: USER_STATUS.PENDING,
            language: input.language,
          },
        ],
        { session }
      );
      const [structure] = await Structure.create(
        [
          {
            ...input.business,
            ownerId: owner._id,
            status: STRUCTURE_STATUS.PENDING,
            statusHistory: [{ to: STRUCTURE_STATUS.PENDING, by: owner._id }],
          },
        ],
        { session }
      );
      owner.structureId = structure._id;
      await owner.save({ session });
      return owner;
    });
    return sessionFor(user);
  } catch (err) {
    // Deux inscriptions simultanées avec le même numéro : l'index unique tranche.
    if (isDuplicatePhone(err)) {
      throw new AppError(409, ERROR_CODES.PHONE_TAKEN, { fields: { phone: "PHONE_TAKEN" } });
    }
    throw err;
  }
}

/**
 * Connexion autorisée quel que soit le statut : un compte en attente, refusé
 * ou suspendu voit son écran de suivi. L'espace commercial, lui, exige ACTIVE.
 */
async function login({ phone: rawPhone, password }) {
  const phone = normalizePhone(rawPhone);
  const user = phone ? await User.findOne({ phone }).select("+passwordHash") : null;
  // Comparaison même sans utilisateur : même durée de réponse, pas d'énumération des numéros.
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw new AppError(401, ERROR_CODES.INVALID_CREDENTIALS);
  user.lastLoginAt = new Date();
  await user.save();
  return sessionFor(user);
}

async function refresh(refreshToken) {
  let payload;
  try {
    payload = verifyRefresh(refreshToken);
  } catch {
    throw new AppError(401, ERROR_CODES.UNAUTHENTICATED);
  }
  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.tv) throw new AppError(401, ERROR_CODES.UNAUTHENTICATED);
  return sessionFor(user);
}

module.exports = { register, login, refresh, sessionFor, publicStructure };
