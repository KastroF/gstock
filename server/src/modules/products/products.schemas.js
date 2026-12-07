const { z } = require("zod");
const { MARGIN_METHODS, CHARGE_TYPES } = require("@gstock/shared");

const amount = z.number().int("INVALID_AMOUNT").min(0, "INVALID_AMOUNT").max(1_000_000_000, "INVALID_AMOUNT");
const qty = z.number().int("INVALID_QTY").min(1, "INVALID_QTY").max(1_000_000, "INVALID_QTY");
const code = z.string().trim().min(1, "required").max(40);
const key = z.string().trim().min(1).max(40);

const packagingInput = z.object({
  key,
  label: z.string().trim().min(1, "required").max(60),
  presentationCode: code,
  qtyInBase: qty,
  purchasable: z.boolean().default(true),
  sellable: z.boolean().default(true),
});

const charge = z.object({ type: z.enum(CHARGE_TYPES), amount });

const purchaseInput = z.object({
  packagingKey: key,
  unitPrice: amount,
  qty: qty.default(1),
  charges: z.array(charge).max(10).default([]),
});

const pricingInput = z
  .object({ method: z.enum(Object.values(MARGIN_METHODS)), value: z.number().min(0, "INVALID_MARGIN").max(10000, "INVALID_MARGIN") })
  .refine((p) => p.method !== "MARGIN_ON_PRICE" || p.value < 100, { message: "INVALID_MARGIN", path: ["value"] })
  .refine((p) => p.method !== "FIXED_PROFIT" || Number.isInteger(p.value), { message: "INVALID_MARGIN", path: ["value"] });

/**
 * Création d'un produit en un envoi (l'assistant mobile en 4 étapes).
 * Le conditionnement « unité de base » est créé par le serveur (clé « base ») ;
 * `packagings` ne contient que les autres (carton, casier…).
 */
const createProductSchema = z
  .object({
    name: z.string().trim().min(1, "required").max(120),
    categoryId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
    description: z.string().trim().max(1000).default(""),
    natureCode: code,
    presentationCode: code,
    baseUnit: z.object({ code, label: z.string().trim().min(1, "required").max(40) }),
    packagings: z.array(packagingInput).max(10).default([]),
    purchase: purchaseInput.optional(),
    pricing: pricingInput.optional(),
    prices: z.array(z.object({ packagingKey: key, salePrice: amount })).max(11).default([]),
    lowStockThreshold: z.number().int().min(0).max(1_000_000).default(0),
    initialStock: z.object({ packagingKey: key, qty: z.number().int("INVALID_QTY").min(0, "INVALID_QTY").max(10_000_000) }).optional(),
  })
  .superRefine((v, ctx) => {
    const keys = ["base", ...v.packagings.map((p) => p.key)];
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: "duplicateKey", path: ["packagings"] });
    const known = new Set(keys);
    if (v.purchase && !known.has(v.purchase.packagingKey)) ctx.addIssue({ code: "custom", message: "unknownPackaging", path: ["purchase", "packagingKey"] });
    v.prices.forEach((p, i) => {
      if (!known.has(p.packagingKey)) ctx.addIssue({ code: "custom", message: "unknownPackaging", path: ["prices", i, "packagingKey"] });
    });
    if (v.initialStock && !known.has(v.initialStock.packagingKey)) ctx.addIssue({ code: "custom", message: "unknownPackaging", path: ["initialStock", "packagingKey"] });
    if (v.initialStock && v.initialStock.qty > 0 && !v.purchase) {
      // Sans prix d'achat, le stock de départ n'a pas de valeur : on le refuse.
      ctx.addIssue({ code: "custom", message: "purchaseRequired", path: ["purchase"] });
    }
  });

const updateProductSchema = z.object({
  version: z.number().int().min(0),
  name: z.string().trim().min(1, "required").max(120).optional(),
  categoryId: z.string().regex(/^[a-f0-9]{24}$/).nullable().optional(),
  description: z.string().trim().max(1000).optional(),
  natureCode: code.optional(),
  presentationCode: code.optional(),
  lowStockThreshold: z.number().int().min(0).max(1_000_000).optional(),
  pricing: pricingInput.optional(),
});

const pricesSchema = z.object({
  prices: z
    .array(z.object({ packagingId: z.string().regex(/^[a-f0-9]{24}$/), salePrice: amount }))
    .min(1)
    .max(11),
});

const addPackagingSchema = packagingInput.omit({ key: true }).extend({ salePrice: amount.optional() });

const updatePackagingSchema = z.object({
  label: z.string().trim().min(1).max(60).optional(),
  qtyInBase: qty.optional(),
  purchasable: z.boolean().optional(),
  sellable: z.boolean().optional(),
  active: z.boolean().optional(),
});

const purchaseRefSchema = z.object({
  packagingId: z.string().regex(/^[a-f0-9]{24}$/),
  unitPrice: amount,
  qty: qty.default(1),
  charges: z.array(charge).max(10).default([]),
});

const previewSchema = z.object({
  purchase: z.object({ unitPrice: amount, qty: qty.default(1), qtyInBase: qty, charges: z.array(amount).max(10).default([]) }).optional(),
  unitCostBase: z.number().min(0).optional(),
  pricing: pricingInput,
  qtyInBase: z.array(qty).min(1).max(11).default([1]),
});

module.exports = {
  createProductSchema,
  updateProductSchema,
  pricesSchema,
  addPackagingSchema,
  updatePackagingSchema,
  purchaseRefSchema,
  previewSchema,
};
