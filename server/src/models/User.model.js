const mongoose = require("mongoose");
const { USER_ROLES, USER_STATUS, LANGUAGES } = require("@gstock/shared");

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    // Format international normalisé (+241077123456) : identifiant de connexion.
    phone: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: Object.values(USER_ROLES), required: true },
    // Vide pour les administrateurs de la plateforme.
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", index: true },
    status: { type: String, enum: Object.values(USER_STATUS), required: true },
    language: { type: String, enum: LANGUAGES, default: "fr" },
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: Date,
    fcmTokens: { type: [String], default: [] },
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id),
    fullName: this.fullName,
    phone: this.phone,
    role: this.role,
    status: this.status,
    language: this.language,
    structureId: this.structureId ? String(this.structureId) : null,
  };
};

module.exports = mongoose.model("User", userSchema);
