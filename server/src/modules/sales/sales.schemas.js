const { z } = require("zod");
const { PAYMENT_METHODS } = require("@gstock/shared");

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const amount = z.number().int("INVALID_AMOUNT").min(0, "INVALID_AMOUNT").max(1_000_000_000, "INVALID_AMOUNT");

const createSaleSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(64),
  lines: z
    .array(
      z.object({
        productId: oid,
        packagingId: oid,
        qty: z.number().int("INVALID_QTY").min(1, "INVALID_QTY").max(100_000, "INVALID_QTY"),
        // Absent = prix du catalogue. Présent = prix négocié au comptoir.
        unitPrice: amount.optional(),
      })
    )
    .min(1, "required")
    .max(200),
  discount: amount.default(0),
  payment: z.object({
    method: z.enum(PAYMENT_METHODS),
    received: amount.optional(),
    // Crédit : client existant (customerId) ou nouveau (customerName), et acompte éventuel.
    customerId: oid.optional(),
    customerName: z.string().trim().max(120).optional(),
    paidNow: amount.optional(),
  }),
  // Vente saisie hors connexion : date du téléphone, et l'écart de stock éventuel est toléré.
  offline: z.boolean().default(false),
  date: z.coerce
    .date()
    .refine((d) => d.getTime() <= Date.now() + 24 * 3600 * 1000, "futureDate")
    .refine((d) => d.getTime() >= Date.now() - 60 * 24 * 3600 * 1000, "tooOld")
    .optional(),
});

const cancelSchema = z.object({ reason: z.string().trim().min(3, "required").max(300) });

const listQuery = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  status: z.enum(["COMPLETED", "CANCELLED"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.coerce.date().optional(),
});

const summaryQuery = z.object({ from: z.coerce.date(), to: z.coerce.date() });

const resolveGapSchema = z.object({
  resolution: z.enum(["SUPPLY_FORGOTTEN", "COUNT_ERROR", "OTHER"]),
  note: z.string().trim().max(300).optional(),
});

module.exports = { createSaleSchema, cancelSchema, listQuery, summaryQuery, resolveGapSchema };
