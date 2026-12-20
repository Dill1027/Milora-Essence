import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { connect } from "./utils/db.js";
import { origin, env } from "./utils/core.js";
import { expire } from "./services/orders.js";
import { sitemap } from "./controllers/store.js";
import api from "./routes/api.js";
if (!origin || new URL(origin).origin !== origin)
  throw Error("Set ORIGIN without a trailing slash");
if (
  env.NODE_ENV === "production" &&
  (!env.MFA_SECRET ||
    env.MFA_SECRET.length < 32 ||
    !origin.startsWith("https://") ||
    Boolean(env.SMTP_URL) !== Boolean(env.MAIL_FROM))
)
  throw Error("Configure HTTPS, MFA_SECRET and SMTP");

const app = express();
if (env.PROXY_HOPS) app.set("trust proxy", Number(env.PROXY_HOPS));
app.use(
  helmet(),
  cors({ origin, credentials: true }),
  rateLimit({ windowMs: 60000, limit: 240 }),
  cookieParser(),
  express.json({ limit: "4mb" }),
  express.urlencoded({ extended: false }),
);
app.get("/api/health", (_, res) =>
  res
    .set("Cache-Control", "no-store")
    .json({
      ok: true,
      service: "Milora Essence API",
      databaseConfigured: Boolean(env.MONGODB_URI),
      mailConfigured: Boolean(env.SMTP_URL),
    }),
);
app.use(async (req, res, next) => {
  try {
    await connect();
    next();
  } catch (err) {
    console.warn("Database unavailable", err.name, err.code);
    res
      .set("Cache-Control", "no-store")
      .status(503)
      .json({ error: "Database unavailable" });
  }
});
app.get("/health", (_, res) => res.json({ ok: true }));
app.get("/api/expire", async (req, res) => {
  if (
    !env.CRON_SECRET ||
    req.get("Authorization") !== "Bearer " + env.CRON_SECRET
  )
    return res.sendStatus(403);
  await expire();
  res.sendStatus(204);
});
let lastRun = 0;
app.use(async (req, res, next) => {
  if (env.VERCEL && Date.now() - lastRun > 30000) {
    lastRun = Date.now();
    await expire();
  }
  next();
});
app.get("/sitemap.xml", sitemap);
app.use("/api", api);
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(err.safe || 400).json({
    error: err.safe
      ? err.message
      : err instanceof z.ZodError
        ? "Check " + err.issues[0].path.join(".")
        : "Unable to process this request",
  });
});

export default app;
