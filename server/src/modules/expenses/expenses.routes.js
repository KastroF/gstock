const router = require("express").Router();
const { z } = require("zod");
const Expense = require("../../models/Expense.model");
const AuditLog = require("../../models/AuditLog.model");
const catalog = require("../catalog/catalog.service");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");

router.param("id", (_req, _res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : next(notFound())));

router.get(
  "/",
  validate(z.object({ from: z.coerce.date(), to: z.coerce.date(), status: z.enum(["ACTIVE", "CANCELLED"]).optional() }), "query"),
  wrap(async (req, res) => {
    const { from, to, status } = req.validQuery;
    const items = await Expense.find({ structureId: req.structureId, date: { $gte: from, $lt: to }, ...(status ? { status } : {}) })
      .sort({ date: -1 })
      .limit(500);
    res.json({ items });
  })
);

router.post(
  "/",
  validate(
    z.object({
      idempotencyKey: z.string().trim().min(8).max(64),
      categoryCode: z.string().trim().min(1, "required").max(40),
      label: z.string().trim().max(120).optional(),
      amount: z.number().int("INVALID_AMOUNT").min(1, "INVALID_AMOUNT").max(1_000_000_000),
      paymentMethod: z.enum(["CASH", "MOBILE_MONEY", "CARD"]).default("CASH"),
      note: z.string().trim().max(300).optional(),
      date: z.coerce
        .date()
        .refine((d) => d.getTime() <= Date.now() + 24 * 3600 * 1000, "futureDate")
        .optional(),
    })
  ),
  wrap(async (req, res) => {
    const { idempotencyKey } = req.body;
    const existing = await Expense.findOne({ structureId: req.structureId, idempotencyKey });
    if (existing) return res.json({ expense: existing, replayed: true });
    await catalog.assertOption(req.structureId, "EXPENSE_CATEGORY", req.body.categoryCode, "categoryCode");
    try {
      const expense = await Expense.create({ ...req.body, date: req.body.date || new Date(), structureId: req.structureId, createdBy: req.user._id });
      res.status(201).json({ expense, replayed: false });
    } catch (e) {
      if (e.code === 11000) return res.json({ expense: await Expense.findOne({ structureId: req.structureId, idempotencyKey }), replayed: true });
      throw e;
    }
  })
);

router.post(
  "/:id/cancel",
  validate(z.object({ reason: z.string().trim().min(3, "required").max(300) })),
  wrap(async (req, res) => {
    const e = await Expense.findOneAndUpdate(
      { _id: req.params.id, structureId: req.structureId, status: "ACTIVE" },
      { $set: { status: "CANCELLED", cancelReason: req.body.reason, cancelledBy: req.user._id, cancelledAt: new Date() } },
      { new: true }
    );
    if (!e) {
      if (await Expense.exists({ _id: req.params.id, structureId: req.structureId })) throw new AppError(409, ERROR_CODES.ALREADY_CANCELLED);
      throw notFound();
    }
    await AuditLog.create({ structureId: req.structureId, actorId: req.user._id, action: "EXPENSE_CANCEL", entity: "Expense", entityId: e._id, data: { reason: req.body.reason, amount: e.amount } });
    res.json({ expense: e });
  })
);

module.exports = router;
