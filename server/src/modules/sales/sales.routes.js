const router = require("express").Router();
const service = require("./sales.service");
const s = require("./sales.schemas");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { notFound } = require("../../lib/errors");

router.param("id", (_req, _res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : next(notFound())));

router.get("/sales", validate(s.listQuery, "query"), wrap(async (req, res) => res.json(await service.list(req.structureId, req.validQuery))));
router.get("/sales/summary", validate(s.summaryQuery, "query"), wrap(async (req, res) => res.json(await service.summary(req.structureId, req.validQuery))));
router.post(
  "/sales",
  validate(s.createSaleSchema),
  wrap(async (req, res) => {
    const { sale, replayed } = await service.create(req.structureId, req.user._id, req.body);
    res.status(replayed ? 200 : 201).json({ sale, replayed });
  })
);
router.get("/sales/:id", wrap(async (req, res) => res.json({ sale: await service.get(req.structureId, req.params.id) })));
router.post("/sales/:id/cancel", validate(s.cancelSchema), wrap(async (req, res) => res.json({ sale: await service.cancel(req.structureId, req.user._id, req.params.id, req.body.reason) })));

router.get("/stock-gaps", wrap(async (req, res) => res.json(await service.listGaps(req.structureId, req.query.status === "RESOLVED" ? "RESOLVED" : "OPEN"))));
router.post("/stock-gaps/:id/resolve", validate(s.resolveGapSchema), wrap(async (req, res) => res.json({ gap: await service.resolveGap(req.structureId, req.user._id, req.params.id, req.body) })));

module.exports = router;
