import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brand } from "./brand.js";
import { Settings } from "../models/index.js";
import { z } from "zod";
import crypto from "node:crypto";
import nodemailer from "nodemailer";
export const env = process.env,
  origin = env.ORIGIN,
  secret = z.string().min(32).parse(env.JWT_SECRET);
export function fail(message, status = 400) {
  throw Object.assign(Error(message), { safe: status });
}
export const plain = (o) => JSON.parse(JSON.stringify(o));
export const random = () => crypto.randomBytes(32).toString("hex"),
  digest = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const defaults = {
  ...brand,
  delivery: 350,
  methods: ["COD"],
  demo: true,
  ink: "#121212",
  gold: "#C9A96E",
  paper: "#FAF7F2",
  logo: "",
  bank: "",
  whatsapp: "",
  instagram: "",
  email: "",
  policies: {},
};
export async function settings() {
  const s = await Settings.findOne({ key: "main" });
  return s ? { ...defaults, ...s.data, delivery: s.delivery / 100 } : defaults;
}
export async function saveSettings({ delivery, ...data }) {
  await Settings.updateOne(
    { key: "main" },
    { data, delivery: delivery * 100 },
    { upsert: true, runValidators: true },
  );
}
export async function mail(to, subject, text) {
  const identity = { ...brand, ...(await settings()) };
  subject = identity.name + " · " + subject;
  text = identity.name + "\n" + identity.tagline + "\n\n" + text;
  if (env.SMTP_URL)
    await nodemailer
      .createTransport(env.SMTP_URL)
      .sendMail({ from: env.MAIL_FROM, to, subject, text });
  else if (env.NODE_ENV !== "production") {
    const dir =
      env.DEV_MAIL_DIR ||
      fileURLToPath(new URL("../../.local/mail/", import.meta.url));
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const file = join(dir, random() + ".json");
    await writeFile(file, JSON.stringify({ to, subject, text }), {
      mode: 0o600,
      flag: "wx",
    });
  }
}
