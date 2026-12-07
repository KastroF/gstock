const mongoose = require("mongoose");

/**
 * Notification in-app. `type` + `data` suffisent à l'app pour composer le
 * texte dans la langue de l'utilisateur ; aucune phrase n'est stockée.
 */
const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure" },
    type: { type: String, required: true },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    readAt: Date,
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("Notification", notificationSchema);
