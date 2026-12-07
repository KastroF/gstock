const router = require("express").Router();
const { z } = require("zod");
const service = require("./tabs.service");
const { createSaleSchema } = require("../sales/sales.schemas");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { notFound } = require("../../lib/errors");

const clientKey = z.string().trim().min(8).max(64).regex(/^[A-Za-z0-9-]+$/);
router.param("clientId", (_req, _res, next, id) => (clientKey.safeParse(id).success ? next() : next(notFound())));

const when = z.coerce
  .date()
  .refine((d) => d.getTime() <= Date.now() + 24 * 3600 * 1000, "futureDate")
  .optional();

router.get("/", wrap(async (req, res) => res.json(await service.list(req.structureId, ["PAID", "CANCELLED"].includes(req.query.status) ? req.query.status : "OPEN"))));

router.post(
  "/",
  validate(z.object({ clientId: clientKey, tableLabel: z.string().trim().min(1, "required").max(40), date: when })),
  wrap(async (req, res) => {
    const r = await service.open(req.structureId, req.user._id, req.body);
    res.status(r.replayed ? 200 : 201).json(r);
  })
);

router.post(
  "/:clientId/lines",
  validate(
    z.object({
      lineId: clientKey,
      productId: z.string().regex(/^[a-f0-9]{24}$/),
      packagingId: z.string().regex(/^[a-f0-9]{24}$/),
      qty: z.number().int("INVALID_QTY").min(1, "INVALID_QTY").max(10000),
      unitPrice: z.number().int().min(0).optional(),
      offline: z.boolean().default(false),
      date: when,
    })
  ),
  wrap(async (req, res) => {
    const r = await service.addLine(req.structureId, req.user._id, req.params.clientId, req.body);
    res.status(r.replayed ? 200 : 201).json(r);
  })
);

router.post("/:clientId/lines/:lineId/remove", validate(z.object({}).passthrough()), wrap(async (req, res) => res.json(await service.removeLine(req.structureId, req.user._id, req.params.clientId, req.params.lineId))));

// Paiement : mêmes règles qu'une vente (moyens, crédit, acompte, remise).
const paySchema = createSaleSchema.omit({ lines: true });
router.post(
  "/:clientId/pay",
  validate(paySchema),
  wrap(async (req, res) => {
    const r = await service.pay(req.structureId, req.user._id, req.params.clientId, req.body);
    res.status(r.replayed ? 200 : 201).json(r);
  })
);

router.post("/:clientId/cancel", validate(z.object({ reason: z.string().trim().min(3, "required").max(300) })), wrap(async (req, res) => res.json(await service.cancel(req.structureId, req.user._id, req.params.clientId, req.body.reason))));

module.exports = router;
