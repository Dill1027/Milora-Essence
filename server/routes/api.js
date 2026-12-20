import express from "express";
import { rateLimit } from "express-rate-limit";
import { session, adminOnly } from "../middleware/auth.js";
import * as account from "../controllers/account.js";
import * as store from "../controllers/store.js";
import * as admin from "../controllers/admin.js";
import { security } from "../services/security.js";
import { requireAccess } from "../middleware/permissions.js";
const api = express.Router();
api.post("/notify", store.notify);
api.use(session);
api.post(
  "/auth/:action",
  rateLimit({ windowMs: 600000, limit: 25 }),
  account.auth,
);
api.get("/store", store.store);
api.post("/news", store.news);
api.post("/quote", store.calculate);
api.post("/orders", store.place);
api.route("/orders/:id").get(store.detail).post(store.detail);
api.all(["/account", "/bag", "/orders"], (req, res) =>
  res.status(404).json({ error: "Unavailable" }),
);
api.use("/admin", adminOnly);
api.post(
  "/admin/security",
  rateLimit({ windowMs: 600000, limit: 15 }),
  security,
);
api.get("/admin/audit", requireAccess("Audit"), admin.audit);
api.get("/admin/metrics", requireAccess("Dashboard"), admin.metrics);
api.get("/admin", admin.dashboard);
api.post("/admin", admin.change);
api.get("/admin/reports", requireAccess("Reports"), admin.reports);
api.get("/admin/receipt/:id", requireAccess("Payments"), admin.receipt);
export default api;
