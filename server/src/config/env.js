require("dotenv").config();

const nodeEnv = process.env.NODE_ENV || "development";

function required(name) {
  const value = process.env[name];
  if (!value && nodeEnv === "production") {
    throw new Error(`Variable d'environnement manquante : ${name}`);
  }
  return value;
}

module.exports = {
  nodeEnv,
  port: Number(process.env.PORT) || 4000,
  mongoUri: required("MONGODB_URI") || "mongodb://127.0.0.1:27017/gstock?replicaSet=rs0",
  jwtAccessSecret: required("JWT_ACCESS_SECRET") || "dev-access-secret",
  jwtRefreshSecret: required("JWT_REFRESH_SECRET") || "dev-refresh-secret",
  accessTtl: process.env.JWT_ACCESS_TTL || "15m",
  refreshTtl: process.env.JWT_REFRESH_TTL || "30d",
  corsOrigins: (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};
