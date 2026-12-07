const router = require("express").Router();
const service = require("./supplies.service");
const s = require("./supplies.schemas");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { notFound } = require("../../lib/errors");

router.param("id", (_req, _res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : next(notFound())));

router.get("/", validate(s.listQuery, "query"), wrap(async (req, res) => res.json(await service.list(req.structureId, req.validQuery))));
router.post("/preview", validate(s.previewSchema), wrap(async (req, res) => res.json(await service.preview(req.structureId, req.body))));
router.post(
  "/",
  validate(s.createSupplySchema),
  wrap(async (req, res) => {
    const { supply, replayed } = await service.create(req.structureId, req.user._id, req.body);
    res.status(replayed ? 200 : 201).json({ supply, replayed });
  })
);
router.get("/:id", wrap(async (req, res) => res.json({ supply: await service.get(req.structureId, req.params.id) })));
router.post(
  "/:id/cancel",
  validate(s.cancelSchema),
  wrap(async (req, res) => res.json({ supply: await service.cancel(req.structureId, req.user._id, req.params.id, req.body.reason) }))
);

module.exports = router;
