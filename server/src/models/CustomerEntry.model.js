const mongoose = require("mongoose");

/**
 * Journal des dettes d'un client (immuable). `amount` signé : + la dette
 * augmente (vente à crédit), − elle diminue (remboursement, vente annulée).
 */
const customerEntrySchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
    type: { type: String, enum: ["CREDIT_SALE", "PAYMENT", "SALE_CANCEL"], required: true },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    method: String,
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale" },
    saleNumber: String,
    note: String,
    idempotencyKey: String,
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: { createdAt: "at", updatedAt: false } }
);

customerEntrySchema.index({ structureId: 1, customerId: 1, at: -1 });
customerEntrySchema.index({ structureId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });

module.exports = mongoose.model("CustomerEntry", customerEntrySchema);
