const router = require("express").Router();

router.get("/health", (_req, res) => res.json({ ok: true }));
router.use("/v1/auth", require("../modules/auth/auth.routes"));
router.use("/v1/registration", require("../modules/registration/registration.routes"));
router.use("/v1/admin", require("../modules/admin/admin.routes"));

// Espace commerçant : toutes les routes sont cloisonnées par req.structureId.
const { authenticate, requireActiveMerchant } = require("../middlewares/auth.middleware");
const merchant = require("express").Router();
merchant.use(authenticate, requireActiveMerchant);
merchant.use("/", require("../modules/catalog/catalog.routes"));
merchant.use("/products", require("../modules/products/products.routes"));
merchant.use("/supplies", require("../modules/supplies/supplies.routes"));
merchant.use("/", require("../modules/sales/sales.routes"));
merchant.use("/customers", require("../modules/customers/customers.routes"));
merchant.use("/inventories", require("../modules/inventories/inventories.routes"));
merchant.use("/settings", require("../modules/settings/settings.routes"));
merchant.use("/expenses", require("../modules/expenses/expenses.routes"));
merchant.use("/reports", require("../modules/reports/reports.routes"));
merchant.use("/tabs", require("../modules/tabs/tabs.routes"));
merchant.use("/voice", require("../modules/voice/voice.routes"));
router.use("/v1", merchant);

module.exports = router;
