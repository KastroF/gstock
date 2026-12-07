const { z } = require("zod");
const { CHARGE_TYPES, ALLOCATION_METHODS } = require("@gstock/shared");

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const amount = z.number().int("INVALID_AMOUNT").min(0, "INVALID_AMOUNT").max(1_000_000_000, "INVALID_AMOUNT");

const line = z.object({
  productId: oid,
  packagingId: oid,
  qty: z.number().int("INVALID_QTY").min(1, "INVALID_QTY").max(1_000_000, "INVALID_QTY"),
  unitPrice: amount,
  manualCharges: amount.optional(),
});

const base = z.object({
  lines: z.array(line).min(1, "required").max(100),
  charges: z.array(z.object({ type: z.enum(CHARGE_TYPES), amount, label: z.string().trim().max(60).optional() })).max(10).default([]),
  allocationMethod: z.enum(Object.values(ALLOCATION_METHODS)).default("BY_VALUE"),
});

const createSupplySchema = base.extend({
  idempotencyKey: z.string().trim().min(8).max(64),
  supplierName: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  // Date d'achat : jamais dans le futur (petite tolérance pour l'horloge du téléphone).
  date: z.coerce
    .date()
    .refine((d) => d.getTime() <= Date.now() + 24 * 3600 * 1000, "futureDate")
    .optional(),
});

const cancelSchema = z.object({ reason: z.string().trim().min(3, "required").max(300) });

const listQuery = z.object({
  status: z.enum(["POSTED", "CANCELLED"]).optional(),
  productId: oid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  before: z.coerce.date().optional(),
});

module.exports = { previewSchema: base, createSupplySchema, cancelSchema, listQuery };
