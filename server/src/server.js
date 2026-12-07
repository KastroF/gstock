const env = require("./config/env");
const { connectDb } = require("./config/db");
const app = require("./app");

// Hôte du cluster sans identifiants, pour les logs (jamais le mot de passe).
const mongoHost = (() => {
  try {
    return new URL(env.mongoUri).host;
  } catch {
    return "?";
  }
})();

console.log(`Connexion à MongoDB (${mongoHost})…`);
connectDb(env.mongoUri)
  .then((conn) => {
    console.log(`Connexion à MongoDB réussie — base « ${conn.name} » sur ${conn.host}`);
    conn.on("disconnected", () => console.warn("MongoDB déconnecté, reconnexion en cours…"));
    conn.on("reconnected", () => console.log("MongoDB reconnecté"));
    app.listen(env.port, () => console.log(`API G-STOCK sur le port ${env.port}`));
  })
  .catch((err) => {
    console.error("Connexion MongoDB impossible :", err.message);
    process.exit(1);
  });
