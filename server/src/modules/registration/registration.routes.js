const router = require("express").Router();
const { z } = require("zod");
const Structure = require("../../models/Structure.model");
const Notification = require("../../models/Notification.model");
const { authenticate, requireRole } = require("../../middlewares/auth.middleware");
const { validate } = require("../../middlewares/validate.middleware");
const { publicStructure } = require("../auth/auth.service");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");
const { USER_ROLES, STRUCTURE_STATUS, BUSINESS_TYPES } = require("@gstock/shared");

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

router.use(authenticate, requireRole(USER_ROLES.OWNER));

/** Suivi de la demande par le responsable (statut, motif, message de l'équipe). */
router.get(
  "/me",
  wrap(async (req, res) => {
    const s = await Structure.findById(req.user.structureId);
    if (!s) throw notFound();
    res.json({ structure: publicStructure(s) });
  })
);

const answerSchema = z.object({
  answer: z.string().trim().min(1, "required").max(1000),
  business: z
    .object({
      name: z.string().trim().min(1).max(120),
      businessType: z.enum(BUSINESS_TYPES),
      businessTypeOther: z.string().trim().max(60),
      district: z.string().trim().min(1).max(80),
      city: z.string().trim().min(1).max(80),
      description: z.string().trim().max(1000),
    })
    .partial()
    .optional(),
});

/**
 * Réponse à « informations demandées » : la demande repart en PENDING.
 * Seul ce statut l'autorise (filtre atomique : pas de double réponse).
 */
router.patch(
  "/me",
  validate(answerSchema),
  wrap(async (req, res) => {
    const s = await Structure.findOneAndUpdate(
      { _id: req.user.structureId, status: STRUCTURE_STATUS.INFO_REQUESTED },
      {
        $set: {
          ...Object.fromEntries(Object.entries(req.body.business || {}).map(([k, v]) => [k, v])),
          status: STRUCTURE_STATUS.PENDING,
          "infoRequest.answer": req.body.answer,
          "infoRequest.answeredAt": new Date(),
        },
        $push: {
          statusHistory: {
            from: STRUCTURE_STATUS.INFO_REQUESTED,
            to: STRUCTURE_STATUS.PENDING,
            by: req.user._id,
          },
        },
      },
      { new: true, runValidators: true }
    );
    if (!s) throw new AppError(409, ERROR_CODES.INVALID_TRANSITION);
    res.json({ structure: publicStructure(s) });
  })
);

/** Notifications du responsable (validation, refus, demande d'infos…). */
router.get(
  "/notifications",
  wrap(async (req, res) => {
    const items = await Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50);
    res.json({ items });
  })
);

module.exports = router;
