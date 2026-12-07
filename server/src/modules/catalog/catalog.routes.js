const router = require("express").Router();
const { z } = require("zod");
const service = require("./catalog.service");
const Category = require("../../models/Category.model");
const { validate } = require("../../middlewares/validate.middleware");
const { wrap, nameKey } = require("../../lib/http");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");
const { CATALOG_KINDS } = require("@gstock/shared");

router.get("/catalog-options", wrap(async (req, res) => res.json(await service.listOptions(req.structureId))));

router.post(
  "/catalog-options",
  validate(z.object({ kind: z.enum(CATALOG_KINDS), label: z.string().trim().min(1, "required").max(60) })),
  wrap(async (req, res) => res.status(201).json(await service.addOption(req.structureId, req.body.kind, req.body.label)))
);

router.get(
  "/categories",
  wrap(async (req, res) => {
    const items = await Category.find({ structureId: req.structureId, active: true }).sort({ name: 1 });
    res.json({ items });
  })
);

const categoryBody = z.object({ name: z.string().trim().min(1, "required").max(60) });

router.post(
  "/categories",
  validate(categoryBody),
  wrap(async (req, res) => {
    // Même nom (aux accents près) : on renvoie la catégorie existante.
    const cat = await Category.findOneAndUpdate(
      { structureId: req.structureId, key: nameKey(req.body.name) },
      { $setOnInsert: { name: req.body.name }, $set: { active: true } },
      { upsert: true, new: true }
    );
    res.status(201).json({ category: cat });
  })
);

router.patch(
  "/categories/:id",
  validate(categoryBody.partial().extend({ active: z.boolean().optional() })),
  wrap(async (req, res) => {
    const set = { ...req.body };
    if (set.name) set.key = nameKey(set.name);
    try {
      const cat = await Category.findOneAndUpdate({ _id: req.params.id, structureId: req.structureId }, { $set: set }, { new: true });
      if (!cat) throw notFound();
      res.json({ category: cat });
    } catch (e) {
      if (e.code === 11000) throw new AppError(409, ERROR_CODES.DUPLICATE_NAME, { fields: { name: "DUPLICATE_NAME" } });
      throw e;
    }
  })
);

module.exports = router;
