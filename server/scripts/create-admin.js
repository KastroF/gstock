/**
 * Crée (ou promeut) un administrateur de la plateforme.
 *   npm run create-admin --workspace server -- "+241077000000" "Nom Prénom" "motdepasse"
 * Utilise MONGODB_URI (.env ou variables Render).
 */
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const env = require("../src/config/env");
const User = require("../src/models/User.model");
const { normalizePhone, USER_ROLES, USER_STATUS } = require("@gstock/shared");

(async () => {
  const [rawPhone, fullName, password] = process.argv.slice(2);
  const phone = normalizePhone(rawPhone);
  if (!phone || !fullName || !password || password.length < 8) {
    console.error('Usage : create-admin "<téléphone>" "<nom>" "<mot de passe ≥ 8 caractères>"');
    process.exit(1);
  }
  await mongoose.connect(env.mongoUri);
  const existing = await User.findOne({ phone });
  if (existing && existing.structureId) {
    console.error("Ce numéro appartient à un commerçant : choisissez un autre numéro.");
    process.exit(1);
  }
  await User.updateOne(
    { phone },
    {
      $set: {
        fullName,
        role: USER_ROLES.SUPER_ADMIN,
        status: USER_STATUS.ACTIVE,
        passwordHash: await bcrypt.hash(password, 12),
      },
      $inc: { tokenVersion: 1 },
    },
    { upsert: true }
  );
  console.log(`Administrateur prêt : ${phone}`);
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
