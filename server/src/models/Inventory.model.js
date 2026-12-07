const mongoose = require("mongoose");

const lineSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    baseUnitLabel: String,
    // Stock théorique : photo à l'ouverture, puis valeur réelle au moment de la validation.
    theoreticalBase: { type: Number, required: true },
    countedBase: { type: Number, min: 0 },
    diffBase: Number,
    // Ventilation d'un manque (somme = −diff) ; un surplus n'a pas de ventilation.
    breakdown: {
      ESTIMATED_SALE: { type: Number, default: 0 },
      LOSS: { type: Number, default: 0 },
      BREAKAGE: { type: Number, default: 0 },
      INTERNAL_USE: { type: Number, default: 0 },
      OTHER_OUT: { type: Number, default: 0 },
    },
    note: String,
    unitCostBase: Number,
    unitPriceBase: Number,
  },
  { _id: false }
);

/**
 * Inventaire : on compte ce qui reste, l'écart est expliqué par le
 * commerçant (jamais supposé être des ventes). Brouillon modifiable jusqu'à
 * la validation, qui écrit les mouvements dans une transaction.
 */
const inventorySchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    number: { type: String, required: true },
    scope: { type: String, enum: ["ALL", "PARTIAL"], required: true },
    status: { type: String, enum: ["DRAFT", "VALIDATED", "CANCELLED"], default: "DRAFT" },
    lines: [lineSchema],
    totals: {
      countedProducts: Number,
      estimatedSalesValue: Number,
      lossesValue: Number,
      surplusValue: Number,
    },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    validatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    validatedAt: Date,
  },
  { timestamps: true }
);

inventorySchema.index({ structureId: 1, number: 1 }, { unique: true });
// Un seul brouillon à la fois par commerce.
inventorySchema.index({ structureId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: "DRAFT" } });

module.exports = mongoose.model("Inventory", inventorySchema);
