const mongoose = require("mongoose");
const { CATALOG_KINDS } = require("@gstock/shared");

/**
 * Valeur ajoutée par un commerçant à une liste ouverte (nature, présentation,
 * unité). Les valeurs par défaut ne sont pas en base : elles viennent de
 * @gstock/shared et sont fusionnées à la lecture.
 */
const catalogOptionSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    kind: { type: String, enum: CATALOG_KINDS, required: true },
    code: { type: String, required: true },
    label: { type: String, required: true, trim: true, maxlength: 60 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

catalogOptionSchema.index({ structureId: 1, kind: 1, code: 1 }, { unique: true });

module.exports = mongoose.model("CatalogOption", catalogOptionSchema);
