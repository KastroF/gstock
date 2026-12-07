const mongoose = require("mongoose");

/**
 * Dépense générale (loyer, électricité, salaires…). Les frais liés à un
 * achat de marchandises n'en font pas partie : ils sont dans le coût de
 * revient via l'approvisionnement (R-12), pour ne jamais être comptés deux fois.
 */
const expenseSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    date: { type: Date, required: true },
    categoryCode: { type: String, required: true },
    label: { type: String, trim: true, maxlength: 120 },
    amount: { type: Number, required: true, min: 1 },
    paymentMethod: { type: String, enum: ["CASH", "MOBILE_MONEY", "CARD"], default: "CASH" },
    note: { type: String, trim: true, maxlength: 300 },
    status: { type: String, enum: ["ACTIVE", "CANCELLED"], default: "ACTIVE" },
    cancelReason: String,
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    cancelledAt: Date,
    idempotencyKey: { type: String, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

expenseSchema.index({ structureId: 1, idempotencyKey: 1 }, { unique: true });
expenseSchema.index({ structureId: 1, status: 1, date: -1 });

module.exports = mongoose.model("Expense", expenseSchema);
