const mongoose = require("mongoose");

/**
 * Écart à régulariser : une vente faite HORS CONNEXION a dépassé le stock
 * du serveur (deux téléphones ont vendu le même dernier article, ou un achat
 * n'a pas été saisi). La vente est gardée, le stock ramené à 0, et l'écart
 * est signalé au commerçant. Seule exception tracée à « jamais de stock négatif ».
 */
const stockGapSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    baseUnitLabel: String,
    // Vente d'origine ; pour une note de table, rattachée au paiement de la note.
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale" },
    tabId: { type: mongoose.Schema.Types.ObjectId, ref: "Tab" },
    tabLineId: String,
    saleNumber: String,
    missingBase: { type: Number, required: true, min: 1 },
    unitCostBase: Number,
    status: { type: String, enum: ["OPEN", "RESOLVED", "CANCELLED"], default: "OPEN" },
    resolution: { type: String, enum: ["SUPPLY_FORGOTTEN", "COUNT_ERROR", "OTHER"] },
    note: String,
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resolvedAt: Date,
  },
  { timestamps: true }
);

stockGapSchema.index({ structureId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("StockGap", stockGapSchema);
