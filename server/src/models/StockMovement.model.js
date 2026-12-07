const mongoose = require("mongoose");

const MOVEMENT_TYPES = [
  "INITIAL",
  "SUPPLY",
  "SUPPLY_CANCEL",
  "SALE",
  "SALE_CANCEL",
  "INVENTORY_ADJUST",
  "LOSS",
  "BREAKAGE",
  "INTERNAL_USE",
  "OTHER_OUT",
  "ESTIMATED_SALE",
];

/** Journal immuable des mouvements de stock : on corrige par un mouvement inverse. */
const stockMovementSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    // Signé, en unités de base : + entrée, − sortie.
    qtyBase: { type: Number, required: true, validate: Number.isInteger },
    packagingId: mongoose.Schema.Types.ObjectId,
    packagingQty: Number,
    unitCostBase: { type: Number, required: true, min: 0 },
    balanceAfter: { type: Number, required: true, min: 0 },
    refType: String,
    refId: mongoose.Schema.Types.ObjectId,
    reason: String,
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: { createdAt: "at", updatedAt: false } }
);

stockMovementSchema.index({ structureId: 1, productId: 1, at: -1 });

module.exports = mongoose.model("StockMovement", stockMovementSchema);
module.exports.MOVEMENT_TYPES = MOVEMENT_TYPES;
