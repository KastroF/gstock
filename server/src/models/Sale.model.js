const mongoose = require("mongoose");
const { PAYMENT_METHODS } = require("@gstock/shared");

const lineSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    packagingId: { type: mongoose.Schema.Types.ObjectId, required: true },
    packagingLabel: { type: String, required: true },
    qty: { type: Number, required: true },
    qtyInBase: { type: Number, required: true },
    qtyBase: { type: Number, required: true },
    // Prix appliqué (catalogue ou négocié) et coût figé au moment de la vente (R-42).
    unitPrice: { type: Number, required: true },
    catalogPrice: Number,
    lineTotal: { type: Number, required: true },
    unitCostBase: { type: Number, required: true },
    cogs: { type: Number, required: true },
    // Hors connexion : quantité vendue au-delà du stock serveur (écart à régulariser).
    shortageBase: { type: Number, default: 0 },
  },
  { _id: true }
);

const saleSchema = new mongoose.Schema(
  {
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "Structure", required: true },
    number: { type: String, required: true },
    date: { type: Date, required: true },
    lines: { type: [lineSchema], validate: (v) => v.length >= 1 },
    subtotal: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    total: { type: Number, required: true },
    cogs: { type: Number, required: true },
    grossMargin: { type: Number, required: true },
    payment: {
      // NONE : ventes estimées à l'inventaire (moyen de paiement inconnu).
      method: { type: String, enum: [...PAYMENT_METHODS, "NONE"], required: true },
      received: Number,
      change: Number,
      customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" },
      customerName: String,
      // Vente à crédit : payé tout de suite, et reste dû ajouté à la dette du client.
      paidNow: Number,
      credited: Number,
    },
    status: { type: String, enum: ["COMPLETED", "CANCELLED"], default: "COMPLETED" },
    cancelReason: String,
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    cancelledAt: Date,
    source: { type: String, enum: ["REALTIME", "INVENTORY_ESTIMATE"], default: "REALTIME" },
    // Saisie hors connexion, envoyée plus tard par la file d'attente du téléphone.
    offline: { type: Boolean, default: false },
    inventoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Inventory" },
    // Vente issue d'une note de table.
    tabId: { type: mongoose.Schema.Types.ObjectId, ref: "Tab" },
    tableLabel: String,
    idempotencyKey: { type: String, required: true },
    soldBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

saleSchema.index({ structureId: 1, idempotencyKey: 1 }, { unique: true });
saleSchema.index({ structureId: 1, number: 1 }, { unique: true });
saleSchema.index({ structureId: 1, date: -1 });

module.exports = mongoose.model("Sale", saleSchema);
