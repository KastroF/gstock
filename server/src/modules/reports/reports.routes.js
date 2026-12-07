const router = require("express").Router();
const { z } = require("zod");
const service = require("./reports.service");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap } = require("../../lib/http");

const tz = z
  .string()
  .default("Africa/Libreville")
  .refine((v) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, "invalidTimezone");

router.get(
  "/dashboard",
  validate(
    z
      .object({ from: z.coerce.date(), to: z.coerce.date(), tz })
      .refine((q) => q.to > q.from && q.to - q.from <= 366 * 86400000, { message: "invalidPeriod", path: ["to"] }),
    "query"
  ),
  wrap(async (req, res) => res.json(await service.dashboard(req.structureId, req.validQuery)))
);

module.exports = router;
