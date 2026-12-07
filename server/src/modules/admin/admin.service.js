const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const Structure = require("../../models/Structure.model");
const User = require("../../models/User.model");
const AuditLog = require("../../models/AuditLog.model");
const Notification = require("../../models/Notification.model");
const { withTransaction } = require("../../lib/transaction");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");
const { STRUCTURE_STATUS: S, USER_STATUS, USER_ROLES } = require("@gstock/shared");

/**
 * Transitions autorisées. Chaque action précise :
 *  - from : statuts de départ acceptés (filtre atomique : deux admins qui
 *    cliquent en même temps → un seul réussit, l'autre reçoit INVALID_TRANSITION) ;
 *  - to : statut du commerce ; userStatus : statut du responsable ;
 *  - revoke : déconnecte le responsable (tokenVersion++).
 */
const ACTIONS = {
  approve: { from: [S.PENDING, S.INFO_REQUESTED], to: S.APPROVED, userStatus: USER_STATUS.ACTIVE },
  reject: { from: [S.PENDING, S.INFO_REQUESTED], to: S.REJECTED, userStatus: USER_STATUS.REJECTED, field: "rejectionReason" },
  requestInfo: { from: [S.PENDING, S.INFO_REQUESTED], to: S.INFO_REQUESTED, userStatus: USER_STATUS.PENDING },
  suspend: { from: [S.APPROVED], to: S.SUSPENDED, userStatus: USER_STATUS.SUSPENDED, field: "suspensionReason", revoke: true },
  reactivate: { from: [S.SUSPENDED], to: S.APPROVED, userStatus: USER_STATUS.ACTIVE },
};

const NOTIFICATION_TYPE = {
  approve: "STRUCTURE_APPROVED",
  reject: "STRUCTURE_REJECTED",
  requestInfo: "STRUCTURE_INFO_REQUESTED",
  suspend: "STRUCTURE_SUSPENDED",
  reactivate: "STRUCTURE_REACTIVATED",
};

async function transition(action, structureId, admin, { reason, message } = {}, ip) {
  const rule = ACTIONS[action];
  return withTransaction(async (session) => {
    const current = await Structure.findById(structureId).session(session);
    if (!current) throw notFound();

    const set = { status: rule.to };
    if (rule.field) set[rule.field] = reason;
    if (action === "requestInfo") {
      set.infoRequest = { message, requestedAt: new Date() };
    }
    const structure = await Structure.findOneAndUpdate(
      { _id: structureId, status: { $in: rule.from } },
      {
        $set: set,
        $push: { statusHistory: { from: current.status, to: rule.to, by: admin._id, reason: reason || message } },
      },
      { new: true, session }
    );
    if (!structure) throw new AppError(409, ERROR_CODES.INVALID_TRANSITION, { status: current.status });

    const userUpdate = { $set: { status: rule.userStatus } };
    if (rule.revoke) userUpdate.$inc = { tokenVersion: 1 };
    await User.updateOne({ _id: structure.ownerId }, userUpdate, { session });

    await Notification.create(
      [
        {
          userId: structure.ownerId,
          structureId: structure._id,
          type: NOTIFICATION_TYPE[action],
          data: { reason, message, structureName: structure.name },
        },
      ],
      { session }
    );
    await AuditLog.create(
      [
        {
          structureId: structure._id,
          actorId: admin._id,
          action: `structure.${action}`,
          entity: "Structure",
          entityId: structure._id,
          data: { from: current.status, to: rule.to, reason, message },
          ip,
        },
      ],
      { session }
    );
    // TODO sprint notifications : envoi push FCM après la transaction.
    return structure;
  });
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function listStructures({ status, q, page, limit }) {
  const filter = {};
  if (status) filter.status = status;
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    const owners = await User.find({ $or: [{ fullName: rx }, { phone: rx }] }, { _id: 1 }).limit(200);
    filter.$or = [{ name: rx }, { district: rx }, { city: rx }, { ownerId: { $in: owners.map((o) => o._id) } }];
  }
  const [items, total] = await Promise.all([
    Structure.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("ownerId", "fullName phone status language"),
    Structure.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}

async function overview() {
  const rows = await Structure.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
  const byStatus = Object.fromEntries(Object.values(S).map((k) => [k, 0]));
  for (const r of rows) byStatus[r._id] = r.n;
  return { structures: byStatus, total: rows.reduce((a, r) => a + r.n, 0) };
}

async function getStructure(id) {
  const structure = await Structure.findById(id).populate("ownerId", "fullName phone status language lastLoginAt createdAt");
  if (!structure) throw notFound();
  return structure;
}

/**
 * Pas de SMS ni d'e-mail (décision D1) : l'admin génère un mot de passe
 * temporaire qu'il communique au responsable. Toutes ses sessions sont fermées.
 */
async function resetOwnerPassword(structureId, admin, ip) {
  const structure = await Structure.findById(structureId);
  if (!structure) throw notFound();
  const temporaryPassword = crypto.randomInt(100000, 1000000).toString();
  await User.updateOne(
    { _id: structure.ownerId, role: USER_ROLES.OWNER },
    { $set: { passwordHash: await bcrypt.hash(temporaryPassword, 12) }, $inc: { tokenVersion: 1 } }
  );
  await AuditLog.create({
    structureId: structure._id,
    actorId: admin._id,
    action: "owner.passwordReset",
    entity: "User",
    entityId: structure.ownerId,
    ip,
  });
  return { temporaryPassword };
}

module.exports = { ACTIONS, transition, listStructures, overview, getStructure, resetOwnerPassword };
