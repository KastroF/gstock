const mongoose = require("mongoose");

/**
 * Compteur des notes vocales analysées, par commerce et par jour (UTC) :
 * sert au quota et au suivi du coût. Aucun texte ni son n'est conservé.
 */
const voiceUsageSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    day: { type: String, required: true }, // AAAA-MM-JJ
    count: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
  },
  { timestamps: true }
);

voiceUsageSchema.index({ structureId: 1, day: 1 }, { unique: true });

module.exports = mongoose.model("VoiceUsage", voiceUsageSchema);
