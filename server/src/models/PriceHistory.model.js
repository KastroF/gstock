const mongoose = require("mongoose");

/** Historique des prix d'achat et de vente (jamais modifié). */
const priceHistorySchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    packagingId: mongoose.Schema.Types.ObjectId,
    kind: { type: String, enum: ["PURCHASE", "SALE"], required: true },
    price: { type: Number, required: true, min: 0 },
    previousPrice: Number,
    unitCostBase: Number,
    suggestedPrice: Number,
    source: { type: String, enum: ["PRODUCT_CREATE", "MANUAL", "SUPPLY"], required: true },
    refId: mongoose.Schema.Types.ObjectId,
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: { createdAt: "at", updatedAt: false } }
);

priceHistorySchema.index({ structureId: 1, productId: 1, at: -1 });

module.exports = mongoose.model("PriceHistory", priceHistorySchema);
