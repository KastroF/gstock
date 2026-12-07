const mongoose = require("mongoose");

/**
 * Note de table (bar, restaurant) : les consommations s'ajoutent au fil du
 * service et sortent du stock à chaque ajout. Au paiement, la note devient
 * une vente. `clientId` est créé par le téléphone : la note existe donc
 * aussi hors connexion, et chaque opération renvoyée est reconnue.
 */
const tabLineSchema = new mongoose.Schema(
  {
    lineId: { type: String, required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    packagingId: { type: mongoose.Schema.Types.ObjectId, required: true },
    packagingLabel: { type: String, required: true },
    qty: { type: Number, required: true },
    qtyInBase: { type: Number, required: true },
    qtyBase: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    catalogPrice: Number,
    lineTotal: { type: Number, required: true },
    unitCostBase: { type: Number, required: true },
    cogs: { type: Number, required: true },
    shortageBase: { type: Number, default: 0 },
    addedAt: { type: Date, required: true },
    offline: { type: Boolean, default: false },
    removed: { type: Boolean, default: false },
    removedAt: Date,
  },
  { _id: false }
);

const tabSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    clientId: { type: String, required: true },
    tableLabel: { type: String, required: true, trim: true, maxlength: 40 },
    status: { type: String, enum: ["OPEN", "PAID", "CANCELLED"], default: "OPEN" },
    lines: [tabLineSchema],
    total: { type: Number, default: 0 },
    openedAt: { type: Date, required: true },
    openedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    closedAt: Date,
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale" },
    saleNumber: String,
    cancelReason: String,
  },
  { timestamps: true }
);

tabSchema.index({ structureId: 1, clientId: 1 }, { unique: true });
tabSchema.index({ structureId: 1, status: 1, openedAt: -1 });

module.exports = mongoose.model("Tab", tabSchema);
