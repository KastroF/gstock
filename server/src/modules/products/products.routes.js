const router = require("express").Router();
const { z } = require("zod");
const service = require("./products.service");
const s = require("./products.schemas");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { notFound } = require("../../lib/errors");

// Un identifiant mal formé = produit introuvable (pas d'erreur 500).
router.param("id", (_req, _res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : next(notFound())));
router.param("packagingId", (_req, _res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : next(notFound())));

const listQuery = z.object({
  q: z.string().trim().max(60).optional(),
  categoryId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  lowStock: z.enum(["1", "true"]).optional(),
  archived: z.enum(["1", "true"]).optional(),
});

router.get(
  "/",
  validate(listQuery, "query"),
  wrap(async (req, res) => {
    const { q, categoryId, lowStock, archived } = req.validQuery;
    res.json(await service.list(req.structureId, { q, categoryId, lowStock: !!lowStock, active: !archived }));
  })
);

router.post("/preview-price", validate(s.previewSchema), wrap(async (req, res) => res.json(service.preview(req.body))));

router.post(
  "/",
  validate(s.createProductSchema),
  wrap(async (req, res) => res.status(201).json({ product: await service.create(req.structureId, req.user._id, req.body) }))
);

router.get("/:id", wrap(async (req, res) => res.json({ product: await service.get(req.structureId, req.params.id) })));

router.patch(
  "/:id",
  validate(s.updateProductSchema),
  wrap(async (req, res) => res.json({ product: await service.update(req.structureId, req.user._id, req.params.id, req.body) }))
);

router.put(
  "/:id/prices",
  validate(s.pricesSchema),
  wrap(async (req, res) => res.json({ product: await service.setPrices(req.structureId, req.user._id, req.params.id, req.body.prices) }))
);

router.put(
  "/:id/purchase-reference",
  validate(s.purchaseRefSchema),
  wrap(async (req, res) => res.json({ product: await service.setPurchaseReference(req.structureId, req.user._id, req.params.id, req.body) }))
);

router.post(
  "/:id/packagings",
  validate(s.addPackagingSchema),
  wrap(async (req, res) => res.status(201).json({ product: await service.addPackaging(req.structureId, req.user._id, req.params.id, req.body) }))
);

router.patch(
  "/:id/packagings/:packagingId",
  validate(s.updatePackagingSchema),
  wrap(async (req, res) =>
    res.json({ product: await service.updatePackaging(req.structureId, req.user._id, req.params.id, req.params.packagingId, req.body) })
  )
);

router.post(
  "/:id/initial-stock",
  validate(z.object({ packagingId: z.string().regex(/^[a-f0-9]{24}$/), qty: z.number().int("INVALID_QTY").min(0, "INVALID_QTY").max(10_000_000) })),
  wrap(async (req, res) => res.status(201).json({ product: await service.initStock(req.structureId, req.user._id, req.params.id, req.body) }))
);

router.post("/:id/archive", wrap(async (req, res) => res.json({ product: await service.archive(req.structureId, req.user._id, req.params.id, false) })));
router.post("/:id/restore", wrap(async (req, res) => res.json({ product: await service.archive(req.structureId, req.user._id, req.params.id, true) })));
router.get("/:id/movements", wrap(async (req, res) => res.json(await service.movements(req.structureId, req.params.id))));
router.get("/:id/price-history", wrap(async (req, res) => res.json(await service.priceHistory(req.structureId, req.params.id))));

module.exports = router;
