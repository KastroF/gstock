const mongoose = require("mongoose");

/** Client du commerce. `balance` = ce qu'il doit (négatif : avoir en sa faveur). */
const customerSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameKey: { type: String, required: true },
    phone: { type: String, trim: true, maxlength: 30 },
    note: { type: String, trim: true, maxlength: 300 },
    balance: { type: Number, default: 0 },
    lastActivityAt: Date,
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

customerSchema.index({ structureId: 1, nameKey: 1 }, { unique: true });
customerSchema.index({ structureId: 1, balance: -1 });

module.exports = mongoose.model("Customer", customerSchema);
