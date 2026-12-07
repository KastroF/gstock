const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const env = require("./config/env");
const routes = require("./routes");
const { notFoundHandler, errorHandler } = require("./middlewares/error.middleware");

const app = express();

app.set("trust proxy", 1); // Render est derrière un proxy : req.ip et le rate-limit en dépendent.
app.use(helmet());
// En développement, toute page locale (localhost ou 127.0.0.1, n'importe quel port) est acceptée en plus.
const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
app.use(
  cors({
    origin:
      env.corsOrigins.length === 0
        ? true
        : (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin) || (env.nodeEnv !== "production" && localOrigin.test(origin))),
  })
);
app.use(express.json({ limit: "1mb" }));
if (env.nodeEnv !== "test") app.use(morgan(env.nodeEnv === "production" ? "combined" : "dev"));

app.use("/api", routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
