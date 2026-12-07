const mongoose = require("mongoose");
const { STRUCTURE_STATUS, BUSINESS_TYPES } = require("@gstock/shared");

const statusEntrySchema = new mongoose.Schema(
  {
    from: String,
    to: { type: String, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reason: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

/**
 * Un commerce. Créé à l'inscription (PENDING) en même temps que son
 * responsable : la demande d'inscription EST la structure, il n'y a pas de
 * second compte à créer après validation.
 */
const structureSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    businessType: { type: String, enum: BUSINESS_TYPES, required: true },
    businessTypeOther: { type: String, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    district: { type: String, required: true, trim: true, maxlength: 80 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: Object.values(STRUCTURE_STATUS),
      default: STRUCTURE_STATUS.PENDING,
      index: true,
    },
    statusHistory: { type: [statusEntrySchema], default: [] },
    infoRequest: {
      message: String,
      requestedAt: Date,
      answer: String,
      answeredAt: Date,
    },
    rejectionReason: String,
    suspensionReason: String,
    settings: {
      stockMode: { type: String, enum: ["REALTIME", "PERIODIC"], default: "REALTIME" },
      // Tables et salons (bar, restaurant) : liste libre, dans l'ordre choisi.
      tables: { type: [String], default: [] },
      priceRounding: { type: Number, enum: [0, 5, 25, 50, 100], default: 25 },
      defaultMarginMethod: {
        type: String,
        enum: ["MARKUP_ON_COST", "MARGIN_ON_PRICE", "FIXED_PROFIT"],
        default: "MARKUP_ON_COST",
      },
      defaultMarginValue: { type: Number, default: 20 },
    },
  },
  { timestamps: true }
);

structureSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("Structure", structureSchema);
