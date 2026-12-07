const mongoose = require("mongoose");

/** Compteurs de numérotation par commerce (APP-2026-0001…), incrémentés atomiquement. */
const counterSchema = new mongoose.Schema({
  structureId: { type: mongoose.Schema.Types.ObjectId, required: true },
  key: { type: String, required: true },
  seq: { type: Number, default: 0 },
});
counterSchema.index({ structureId: 1, key: 1 }, { unique: true });

const Counter = mongoose.model("Counter", counterSchema);

async function nextNumber(structureId, prefix, session, pad = 4) {
  const year = new Date().getFullYear();
  const c = await Counter.findOneAndUpdate(
    { structureId, key: `${prefix}-${year}` },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session }
  );
  return `${prefix}-${year}-${String(c.seq).padStart(pad, "0")}`;
}

module.exports = Counter;
module.exports.nextNumber = nextNumber;
