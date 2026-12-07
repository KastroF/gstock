const router = require("express").Router();

router.get("/health", (_req, res) => res.json({ ok: true }));
router.use("/v1/auth", require("../modules/auth/auth.routes"));
router.use("/v1/registration", require("../modules/registration/registration.routes"));
router.use("/v1/admin", require("../modules/admin/admin.routes"));

module.exports = router;
