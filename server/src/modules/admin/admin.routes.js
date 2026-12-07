const router = require("express").Router();
const { z } = require("zod");
const service = require("./admin.service");
const { authenticate, requireAdmin } = require("../../middlewares/auth.middleware");
const { validate } = require("../../middlewares/validate.middleware");
const { STRUCTURE_STATUS } = require("@gstock/shared");

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

router.use(authenticate, requireAdmin);

router.get("/overview", wrap(async (_req, res) => res.json(await service.overview())));

const statsService = require("./stats.service");
router.get(
  "/stats",
  validate(
    z
      .object({
        from: z.coerce.date(),
        to: z.coerce.date(),
        tz: z
          .string()
          .default("Africa/Libreville")
          .refine((v) => {
            try {
              new Intl.DateTimeFormat("en", { timeZone: v });
              return true;
            } catch {
              return false;
            }
          }, "invalidTimezone"),
      })
      .refine((q) => q.to > q.from && q.to - q.from <= 366 * 86400000, { message: "invalidPeriod", path: ["to"] }),
    "query"
  ),
  wrap(async (req, res) => res.json(await statsService.stats(req.validQuery)))
);

const listQuery = z.object({
  status: z.enum(Object.values(STRUCTURE_STATUS)).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

router.get(
  "/structures",
  validate(listQuery, "query"),
  wrap(async (req, res) => res.json(await service.listStructures(req.validQuery)))
);

router.get(
  "/structures/:id",
  wrap(async (req, res) => {
    const structure = await service.getStructure(req.params.id);
    res.json({ structure, activity: await statsService.structureActivity(structure._id) });
  })
);

const reason = z.object({ reason: z.string().trim().min(3, "required").max(500) });
const message = z.object({ message: z.string().trim().min(3, "required").max(1000) });
const empty = z.object({}).passthrough();

const ACTION_ROUTES = [
  ["approve", "approve", empty],
  ["reject", "reject", reason],
  ["request-info", "requestInfo", message],
  ["suspend", "suspend", reason],
  ["reactivate", "reactivate", empty],
];

for (const [path, action, schema] of ACTION_ROUTES) {
  router.post(
    `/structures/:id/${path}`,
    validate(schema),
    wrap(async (req, res) => {
      const structure = await service.transition(action, req.params.id, req.user, req.body, req.ip);
      res.json({ structure });
    })
  );
}

router.post(
  "/structures/:id/reset-owner-password",
  wrap(async (req, res) => res.json(await service.resetOwnerPassword(req.params.id, req.user, req.ip)))
);

module.exports = router;
