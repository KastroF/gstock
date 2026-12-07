const env = require("./config/env");
const { connectDb } = require("./config/db");
const app = require("./app");

connectDb(env.mongoUri)
  .then(() => {
    app.listen(env.port, () => console.log(`API G-STOCK sur le port ${env.port}`));
  })
  .catch((err) => {
    console.error("Connexion MongoDB impossible :", err.message);
    process.exit(1);
  });
