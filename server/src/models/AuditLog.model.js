const mongoose = require("mongoose");

/** Journal des actions sensibles (validation, rejet, suspension…). Jamais modifié. */
const auditLogSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", index: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    data: mongoose.Schema.Types.Mixed,
    ip: String,
  },
  { timestamps: { createdAt: "at", updatedAt: false } }
);

module.exports = mongoose.model("AuditLog", auditLogSchema);
