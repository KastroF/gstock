const router = require("express").Router();
const { z } = require("zod");
const service = require("./customers.service");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { notFound } = require("../../lib/errors");

router.param("id", (_req, _res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : next(notFound())));

const body = z.object({
  name: z.string().trim().min(1, "required").max(120),
  phone: z.string().trim().max(30).optional(),
  note: z.string().trim().max(300).optional(),
});

router.get(
  "/",
  validate(z.object({ q: z.string().trim().max(60).optional(), withDebt: z.enum(["1", "true"]).optional() }), "query"),
  wrap(async (req, res) => res.json(await service.list(req.structureId, { q: req.validQuery.q, withDebt: !!req.validQuery.withDebt })))
);
router.post("/", validate(body), wrap(async (req, res) => res.status(201).json({ customer: await service.create(req.structureId, req.user._id, req.body) })));
router.get("/:id", wrap(async (req, res) => res.json(await service.get(req.structureId, req.params.id))));
router.patch("/:id", validate(body.partial()), wrap(async (req, res) => res.json({ customer: await service.update(req.structureId, req.params.id, req.body) })));
router.post(
  "/:id/payments",
  validate(
    z.object({
      amount: z.number().int("INVALID_AMOUNT").min(1, "INVALID_AMOUNT").max(1_000_000_000),
      method: z.enum(["CASH", "MOBILE_MONEY", "CARD"]),
      note: z.string().trim().max(300).optional(),
      idempotencyKey: z.string().trim().min(8).max(64),
    })
  ),
  wrap(async (req, res) => {
    const r = await service.pay(req.structureId, req.user._id, req.params.id, req.body);
    res.status(r.replayed ? 200 : 201).json(r);
  })
);

module.exports = router;
