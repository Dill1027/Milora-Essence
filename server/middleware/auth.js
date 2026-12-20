import jwt from "jsonwebtoken";
import { issue } from "../services/security.js";
import { User, Session } from "../models/index.js";
import { secret, origin, fail } from "../utils/core.js";
export async function session(req, res, next) {
  if (!["GET", "HEAD"].includes(req.method) && req.headers.origin !== origin)
    fail("Origin denied", 403);
  let token;
  try {
    if (req.cookies.session)
      token = jwt.verify(req.cookies.session, secret, {
        algorithms: ["HS256"],
      });
  } catch {}
  if (token)
    req.user = await User.findOne({
      _id: token.id,
      role: "ADMIN",
      version: token.version,
      active: true,
    }).select(
      "name email verified role addresses staffRole permissions otpEnabled lastRead version",
    );
  if (req.user?.role === "ADMIN") {
    const s =
      token.sid &&
      (await Session.findOne({
        _id: token.sid,
        userId: req.user.id,
        rotation: token.rotation,
        expires: { $gt: new Date() },
      }));
    if (!s) req.user = null;
    else {
      req.sid = s.id;
      if (Date.now() / 1000 - token.iat > 900) {
        const rotated = await Session.findOneAndUpdate(
          { _id: s.id, rotation: s.rotation },
          { $inc: { rotation: 1 } },
          { returnDocument: "after" },
        );
        if (rotated) issue(res, req.user, rotated);
      }
    }
  }
  res.set("Cache-Control", "no-store");
  next();
}
export function signedIn(req, res, next) {
  if (!req.user) fail("Login required", 401);
  next();
}
export function adminOnly(req, res, next) {
  if (req.user?.role !== "ADMIN") fail("Administrator required", 403);
  next();
}
