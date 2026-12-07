const mongoose = require("mongoose");
const { MARGIN_METHODS } = require("@gstock/shared");

/**
 * Conditionnement : comment le produit est acheté et/ou vendu.
 * `qtyInBase` = nombre d'unités de base qu'il contient (carton de 24 → 24).
 * Le conditionnement « unité de base » (qtyInBase = 1) existe toujours.
 */
const packagingSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 60 },
    presentationCode: { type: String, required: true },
    qtyInBase: { type: Number, required: true, min: 1, validate: Number.isInteger },
    isBase: { type: Boolean, default: false },
    purchasable: { type: Boolean, default: true },
    sellable: { type: Boolean, default: true },
    // Prix choisi par le commerçant (entier FCFA). Absent = pas encore fixé.
    salePrice: { type: Number, min: 0, validate: Number.isInteger },
    // Figé à vrai dès qu'un mouvement l'utilise : qtyInBase ne change plus.
    locked: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { _id: true }
);

const productSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameKey: { type: String, required: true },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Category" },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    photoUrl: String,
    natureCode: { type: String, required: true },
    presentationCode: { type: String, required: true },
    baseUnit: {
      code: { type: String, required: true },
      label: { type: String, required: true },
    },
    packagings: { type: [packagingSchema], validate: (v) => v.length >= 1 && v.length <= 20 },
    stock: {
      qtyBase: { type: Number, default: 0, min: 0 },
      // Coût moyen pondéré par unité de base (4 décimales).
      avgCostBase: { type: Number, default: 0, min: 0 },
      lowStockThreshold: { type: Number, default: 0, min: 0 },
      initialized: { type: Boolean, default: false },
    },
    // Dernier achat de référence (prix et frais) et règle de marge choisie.
    lastPurchase: {
      packagingId: mongoose.Schema.Types.ObjectId,
      unitPrice: Number,
      qty: Number,
      charges: [{ type: { type: String }, amount: Number, _id: false }],
      unitCostBase: Number,
      at: Date,
    },
    pricing: {
      method: { type: String, enum: Object.values(MARGIN_METHODS) },
      value: Number,
    },
    active: { type: Boolean, default: true },
    version: { type: Number, default: 0 },
  },
  { timestamps: true }
);

productSchema.index({ structureId: 1, nameKey: 1 }, { unique: true });
productSchema.index({ structureId: 1, active: 1, categoryId: 1 });

module.exports = mongoose.model("Product", productSchema);
