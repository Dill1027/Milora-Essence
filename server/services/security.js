import crypto from "node:crypto";
import { TOTP, Secret } from "otpauth";
import QRCode from "qrcode";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { Session, User, Audit } from "../models/index.js";
import { secret, env, fail } from "../utils/core.js";
import { email, password, id, field } from "../validators/index.js";
import { roles } from "../middleware/permissions.js";
const key = crypto
  .createHash("sha256")
  .update("staff-mfa:" + (env.MFA_SECRET || secret))
  .digest();
function encrypt(value) {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function authenticator(user, encoded) {
  const data = Buffer.from(encoded, "base64"),
    cipher = crypto.createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(12, 28));
  return new TOTP({
    issuer: "Milora Essence",
    label: user.email,
    secret: Buffer.concat([
      cipher.update(data.subarray(28)),
      cipher.final(),
    ]).toString(),
  });
}
export async function verifyCode(user, code, enrolling = false) {
  const encrypted = enrolling ? user.otpPending : user.otpKey;
  if (!encrypted || typeof code !== "string" || !/^\d{6}$/.test(code))
    fail("Enter your authenticator code", 401);
  const now = Date.now(),
    offset = authenticator(user, encrypted).validate({
      token: code,
      timestamp: now,
      window: 1,
    });
  if (offset === null) fail("Invalid authenticator code", 401);
  const step = Math.floor(now / 30000) + offset;
  const match = enrolling
    ? { otpPending: encrypted }
    : {
        otpKey: encrypted,
        $or: [{ otpStep: { $lt: step } }, { otpStep: { $exists: false } }],
      };
  const ok = await User.updateOne(
    { _id: user.id, ...match },
    {
      $set: {
        otpStep: step,
        ...(enrolling ? { otpEnabled: true, otpKey: encrypted } : {}),
      },
      ...(enrolling ? { $unset: { otpPending: 1 } } : {}),
    },
  );
  if (!ok.modifiedCount) fail("Use a new authenticator code", 401);
}
export function issue(res, u, s) {
  const maxAge = s ? Math.max(1, s.expires - Date.now()) : 86400000;
  res.cookie(
    "session",
    jwt.sign(
      {
        id: u.id,
        version: u.version,
        ...(s ? { sid: s.id, rotation: s.rotation } : {}),
      },
      secret,
      { expiresIn: Math.ceil(maxAge / 1000) },
    ),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      maxAge,
    },
  );
}
export async function login(req, res, u) {
  let session;
  if (u.role === "ADMIN") {
    if (u.otpEnabled) await verifyCode(u, req.body.code);
    session = await Session.create({
      userId: u.id,
      expires: new Date(Date.now() + 28800000),
      agent: req.get("user-agent")?.slice(0, 160),
    });
    await Audit.create({ userId: u.id, action: "Staff login" });
  }
  issue(res, u, session);
  res.json(true);
}
export async function security(req, res) {
  const user = await User.findById(req.user.id).select(
    "+password +otpKey +otpPending",
  );
  const { action, code } = req.body;
  if (action === "revoke") {
    await Session.deleteOne({ _id: id.parse(req.body.id), userId: user.id });
  } else {
    if (
      !(await bcrypt.compare(password.parse(req.body.password), user.password))
    )
      fail("Invalid password", 401);
    if (action === "enroll" && !user.otpEnabled) {
      const encoded = encrypt(new Secret({ size: 20 }).base32);
      await User.updateOne({ _id: user.id }, { otpPending: encoded });
      return res.json({
        qr: await QRCode.toDataURL(authenticator(user, encoded).toString()),
      });
    }
    if (action === "activate" && !user.otpEnabled)
      await verifyCode(user, code, true);
    else if (action === "disable" && user.otpEnabled) {
      await verifyCode(user, code);
      await User.updateOne(
        { _id: user.id },
        { $unset: { otpKey: 1, otpStep: 1 }, otpEnabled: false },
      );
    } else if (action === "password") {
      if (user.otpEnabled) await verifyCode(user, code);
      await User.updateOne(
        { _id: user.id },
        {
          password: await bcrypt.hash(password.parse(req.body.newPassword), 12),
        },
      );
    } else fail("Invalid security action");
    await User.updateOne({ _id: user.id }, { $inc: { version: 1 } });
    await Session.deleteMany({ userId: user.id });
    res.clearCookie("session");
  }
  await Audit.create({ userId: user.id, action: "Security " + action });
  res.json(true);
}
export async function staff(b, actor) {
  const staffRole = z.enum(Object.keys(roles)).parse(b.staffRole);
  const permissions =
    staffRole === "Owner"
      ? undefined
      : (z
          .array(
            z.enum(
              roles.Owner.filter(
                (x) => !["Team", "Settings", "Audit"].includes(x),
              ),
            ),
          )
          .optional()
          .parse(b.permissions) ?? roles[staffRole]);
  const data = {
    name: field.parse(b.name),
    staffRole,
    active: z.boolean().parse(b.active),
    permissions,
  };
  if (!b.id)
    return User.create({
      ...data,
      role: "ADMIN",
      email: email.parse(b.email),
      password: await bcrypt.hash(password.min(14).parse(b.password), 12),
      verified: true,
    });
  if (id.parse(b.id) === actor) fail("Cannot change your own access");
  await User.findOneAndUpdate(
    { _id: b.id, role: "ADMIN" },
    { $set: data, $inc: { version: 1 } },
  ).orFail();
  await Session.deleteMany({ userId: b.id });
}
