const mongoose = require("mongoose");
const { CHARGE_TYPES, ALLOCATION_METHODS } = require("@gstock/shared");

const lineSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    packagingId: { type: mongoose.Schema.Types.ObjectId, required: true },
    packagingLabel: { type: String, required: true },
    qty: { type: Number, required: true },
    qtyInBase: { type: Number, required: true },
    qtyBase: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    lineTotal: { type: Number, required: true },
    allocatedCharges: { type: Number, required: true },
    unitCostBase: { type: Number, required: true },
    // Coût moyen du produit avant / après cette entrée (pour l'annulation et l'historique).
    avgCostBefore: Number,
    avgCostAfter: Number,
  },
  { _id: true }
);

/**
 * Approvisionnement. Les frais sont portés ICI et répartis sur les lignes :
 * ils ne doivent jamais être saisis une seconde fois en dépense (R-12).
 */
const supplySchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    number: { type: String, required: true },
    supplierName: { type: String, trim: true, maxlength: 120 },
    date: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 500 },
    lines: { type: [lineSchema], validate: (v) => v.length >= 1 },
    charges: [{ type: { type: String, enum: CHARGE_TYPES }, label: String, amount: Number, _id: false }],
    allocationMethod: { type: String, enum: Object.values(ALLOCATION_METHODS), required: true },
    totals: { goods: Number, charges: Number, grand: Number },
    status: { type: String, enum: ["POSTED", "CANCELLED"], default: "POSTED" },
    cancelReason: String,
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    cancelledAt: Date,
    // Clé envoyée par le téléphone : un double envoi (réseau, double appui) n'enregistre qu'un achat.
    idempotencyKey: { type: String, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

supplySchema.index({ structureId: 1, idempotencyKey: 1 }, { unique: true });
supplySchema.index({ structureId: 1, number: 1 }, { unique: true });
supplySchema.index({ structureId: 1, date: -1 });

module.exports = mongoose.model("Supply", supplySchema);
