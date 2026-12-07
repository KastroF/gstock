const router = require("express").Router();
const service = require("./auth.service");
const Structure = require("../../models/Structure.model");
const { validate } = require("../../middlewares/validate.middleware");
const { authenticate } = require("../../middlewares/auth.middleware");
const { authLimiter } = require("../../middlewares/rateLimit.middleware");
const { registerSchema, loginSchema, refreshSchema, languageSchema } = require("./auth.schemas");

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

router.post(
  "/register",
  authLimiter,
  validate(registerSchema),
  wrap(async (req, res) => res.status(201).json(await service.register(req.body)))
);

router.post(
  "/login",
  authLimiter,
  validate(loginSchema),
  wrap(async (req, res) => res.json(await service.login(req.body)))
);

router.post(
  "/refresh",
  validate(refreshSchema),
  wrap(async (req, res) => res.json(await service.refresh(req.body.refreshToken)))
);

// Les jetons sont gardés par le client : il lui suffit de les oublier.
router.post("/logout", (_req, res) => res.status(204).end());

router.get(
  "/me",
  authenticate,
  wrap(async (req, res) => {
    const structure = req.user.structureId ? await Structure.findById(req.user.structureId) : null;
    res.json({
      user: req.user.toPublic(),
      structure: structure && service.publicStructure(structure),
    });
  })
);

router.patch(
  "/me/language",
  authenticate,
  validate(languageSchema),
  wrap(async (req, res) => {
    req.user.language = req.body.language;
    await req.user.save();
    res.json({ user: req.user.toPublic() });
  })
);

module.exports = router;
