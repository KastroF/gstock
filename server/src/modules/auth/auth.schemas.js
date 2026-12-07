const { z } = require("zod");
const { BUSINESS_TYPES, LANGUAGES } = require("@gstock/shared");

const text = (max) => z.string().trim().min(1, "required").max(max);

const registerSchema = z
  .object({
    fullName: text(120),
    phone: text(30),
    password: z.string().min(6, "passwordTooShort").max(128),
    language: z.enum(LANGUAGES).default("fr"),
    business: z.object({
      name: text(120),
      businessType: z.enum(BUSINESS_TYPES),
      businessTypeOther: z.string().trim().max(60).optional(),
      district: text(80),
      city: text(80),
      description: z.string().trim().max(1000).default(""),
    }),
  })
  .refine((v) => v.business.businessType !== "AUTRE" || !!v.business.businessTypeOther, {
    message: "required",
    path: ["business", "businessTypeOther"],
  });

const loginSchema = z.object({
  phone: text(30),
  password: z.string().min(1, "required").max(128),
});

const refreshSchema = z.object({ refreshToken: z.string().min(1) });

const languageSchema = z.object({ language: z.enum(LANGUAGES) });

module.exports = { registerSchema, loginSchema, refreshSchema, languageSchema };
