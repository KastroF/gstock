const router = require("express").Router();
const { z } = require("zod");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");
const service = require("./voice.service");

/** Note vocale transcrite par le téléphone → champs pré-remplis (rien n'est enregistré). */
router.post(
  "/parse",
  validate(
    z.object({
      kind: z.enum(service.KINDS),
      text: z.string().trim().min(2, "required").max(1500),
      lang: z.enum(["fr", "ar"]).default("fr"),
    })
  ),
  wrap(async (req, res) => {
    res.json(await service.parse(req.structureId, req.body));
  })
);

module.exports = router;
