const mongoose = require("mongoose");

const categorySchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // Clé de comparaison (sans accents ni casse) : « Épicerie » = « epicerie ».
    key: { type: String, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

categorySchema.index({ structureId: 1, key: 1 }, { unique: true });

module.exports = mongoose.model("Category", categorySchema);
