import bcrypt from "bcryptjs";
import { login } from "../services/security.js";
import { Session, User } from "../models/index.js";
import { env, origin, fail, random, digest, mail } from "../utils/core.js";
import { email, password } from "../validators/index.js";
import { z } from "zod";
export async function auth(req, res) {
  const action = req.params.action,
    b = req.body;
  if (action === "logout") {
    if (req.sid) await Session.deleteOne({ _id: req.sid });
    res.clearCookie("session");
    return res.json(true);
  }
  if (!["admin-login", "forgot", "reset"].includes(action))
    fail("Staff access only", 403);
  const staff = { role: "ADMIN", active: true };
  if (action === "reset") {
    const token = digest(z.string().startsWith("reset").parse(b.token));
    const hash = await bcrypt.hash(password.parse(b.password), 12);
    const u = await User.findOneAndUpdate(
      { ...staff, token, expires: { $gt: new Date() } },
      {
        $set: { password: hash },
        $inc: { version: 1 },
        $unset: { token: 1, expires: 1 },
      },
    );
    if (!u) fail("Expired link");
    await Session.deleteMany({ userId: u.id });
    return res.json(true);
  }
  const address = email.parse(b.email);
  if (action === "forgot") {
    if (env.NODE_ENV === "production" && !env.SMTP_URL)
      fail("Staff password recovery requires email configuration", 503);
    const key = "reset" + random();
    const u = await User.findOneAndUpdate(
      { ...staff, email: address },
      { token: digest(key), expires: new Date(Date.now() + 3600000) },
    );
    if (u)
      await mail(
        address,
        "Reset your staff password",
        "Follow this link within one hour: " +
          origin +
          "/admin/reset?token=" +
          key,
      );
    return res.json(true);
  }
  const u = await User.findOne({ ...staff, email: address }).select(
    "+password +otpKey",
  );
  if (!u || !(await bcrypt.compare(password.parse(b.password), u.password)))
    fail("Invalid credentials", 401);
  return login(req, res, u);
}
