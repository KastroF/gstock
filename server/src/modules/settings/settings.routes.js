const router = require("express").Router();
const { z } = require("zod");
const Structure = require("../../models/Structure.model");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const { publicStructure } = require("../auth/auth.service");

/** Réglages du commerce : mode de stock (temps réel ou inventaire périodique). */
router.patch(
  "/",
  validate(
    z.object({
      stockMode: z.enum(["REALTIME", "PERIODIC"]).optional(),
      tables: z
        .array(z.string().trim().min(1).max(40))
        .max(100)
        .refine((t) => new Set(t.map((x) => x.toLowerCase())).size === t.length, "duplicate")
        .optional(),
    })
  ),
  wrap(async (req, res) => {
    const set = Object.fromEntries(Object.entries(req.body).map(([k, v]) => [`settings.${k}`, v]));
    const s = await Structure.findByIdAndUpdate(req.structureId, { $set: set }, { new: true });
    res.json({ structure: publicStructure(s) });
  })
);

module.exports = router;
