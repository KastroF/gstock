const router = require("express").Router();
const { z } = require("zod");
const service = require("./inventories.service");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { notFound } = require("../../lib/errors");
const { GAP_REASONS } = require("@gstock/shared");

const oid = z.string().regex(/^[a-f0-9]{24}$/);
const q = z.number().int("INVALID_QTY").min(0, "INVALID_QTY").max(10_000_000);
router.param("id", (_req, _res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : next(notFound())));

router.get("/", wrap(async (req, res) => res.json(await service.list(req.structureId))));
router.post(
  "/",
  validate(z.object({ scope: z.enum(["ALL", "PARTIAL"]).default("ALL"), productIds: z.array(oid).max(1000).optional() })),
  wrap(async (req, res) => {
    const r = await service.open(req.structureId, req.user._id, req.body);
    res.status(r.existing ? 200 : 201).json(r);
  })
);
router.get("/:id", wrap(async (req, res) => res.json({ inventory: await service.get(req.structureId, req.params.id) })));
router.put(
  "/:id/counts",
  validate(z.object({ counts: z.array(z.object({ productId: oid, countedBase: q.nullable() })).min(1).max(1000) })),
  wrap(async (req, res) => res.json({ inventory: await service.saveCounts(req.structureId, req.params.id, req.body.counts) }))
);
router.post(
  "/:id/validate",
  validate(
    z.object({
      lines: z
        .array(
          z.object({
            productId: oid,
            theoreticalBase: z.number().int().min(0).optional(),
            breakdown: z.object(Object.fromEntries(GAP_REASONS.map((r) => [r, q.optional()]))).optional(),
            note: z.string().trim().max(300).optional(),
          })
        )
        .max(1000)
        .default([]),
    })
  ),
  wrap(async (req, res) => res.json({ inventory: await service.validate(req.structureId, req.user._id, req.params.id, req.body) }))
);
router.post("/:id/cancel", wrap(async (req, res) => res.json({ inventory: await service.cancel(req.structureId, req.params.id) })));

module.exports = router;
