import { z } from "zod";
import sanitize from "sanitize-html";
import {
  Media,
  Page,
  Product,
  Banner,
  Brand,
  Family,
  Category,
} from "../models/index.js";
import { settings, saveSettings, fail } from "../utils/core.js";
import { id, field } from "../validators/index.js";
const path = z
  .string()
  .regex(/^\/[a-zA-Z0-9?&=._%/-]*$/)
  .refine((s) => !s.startsWith("//"));
const image = z.union([z.literal(""), path, z.url({ protocol: /^https$/ })]);
const text = z.string().max(2000).optional();
const link = z.object({
  label: field,
  path,
  place: z.enum(["Header", "Shop", "Footer"]),
  hidden: z.boolean(),
});
const home = z.object({
  announcement: text,
  headline: text,
  subtitle: text,
  heroText: text,
  hero: image.optional(),
  mobile: image.optional(),
  button: text,
  target: path.or(z.literal("")).optional(),
  sections: z.array(z.enum(["best", "featured", "fresh", "sets"])).max(4),
  links: z.array(link).max(40),
  collections: z.boolean(),
  education: z.boolean(),
  gallery: z.boolean(),
});
export async function content(action, b) {
  if (action === "homepage") {
    const data = home.parse(b);
    return saveSettings({
      ...(await settings()),
      announcement: data.announcement,
      home: data,
    });
  }
  if (action === "page") {
    const slug = z
      .enum([
        "about",
        "contact",
        "faq",
        "shipping",
        "privacy",
        "terms",
        "returns",
        "guide",
      ])
      .parse(b.slug);
    const draft = sanitize(z.string().max(60000).parse(b.draft), {
      allowedTags: [
        "p",
        "br",
        "ul",
        "ol",
        "li",
        "b",
        "strong",
        "i",
        "em",
        "h2",
        "h3",
        "div",
        "a",
      ],
      allowedAttributes: { a: ["href"] },
      allowedSchemes: ["https", "mailto"],
      allowProtocolRelative: false,
    });
    const data = { draft, title: field.parse(b.title) };
    if (b.publish) {
      data.html = draft;
      data.published = true;
      data.liveTitle = data.title;
    }
    if (b.unpublish) data.published = false;
    return Page.updateOne({ slug }, data, { upsert: true });
  }
  if (action === "media") {
    const data = {
      url: image.parse(b.url),
      alt: field.parse(b.alt),
      category: field.parse(b.category),
    };
    if (!data.url) fail("Image required");
    if (!b.id) return Media.create(data);
    const old = await Media.findByIdAndUpdate(id.parse(b.id), data).orFail();
    if (old.url !== data.url) {
      await Product.updateMany(
        { images: old.url },
        { $set: { "images.$[item]": data.url } },
        { arrayFilters: [{ item: old.url }] },
      );
      for (const m of [Banner, Brand, Family, Category])
        await m.updateMany({ image: old.url }, { image: data.url });
      const c = await settings();
      if (c.home) {
        for (const k of ["hero", "mobile"])
          if (c.home[k] === old.url) c.home[k] = data.url;
        await saveSettings(c);
      }
    }
    return true;
  }
  const item = await Media.findById(id.parse(b.id)).orFail();
  if (
    (await Product.exists({ images: item.url })) ||
    JSON.stringify(await settings()).includes(item.url)
  )
    fail("Media is in use");
  for (const m of [Banner, Brand, Family, Category])
    if (await m.exists({ image: item.url })) fail("Media is in use");
  item.archived = true;
  return item.save();
}
export const site = z.object({
  name: field,
  tagline: text,
  delivery: z.number().int().min(0).max(1000000),
  demo: z.boolean().optional(),
  announcement: text,
  methods: z.array(z.enum(["COD", "Bank", "PayHere", "WhatsApp"])).min(1),
  policies: z.record(z.string(), z.string()),
  whatsapp: z.string().regex(/^\d{8,15}$|^$/),
  instagram: z.union([z.literal(""), z.url({ protocol: /^https$/ })]),
  facebook: z
    .url({ protocol: /^https$/ })
    .or(z.literal(""))
    .optional(),
  bank: text,
  address: text,
  phone: text,
  email: z.email().or(z.literal("")).optional(),
  favicon: image.optional(),
  description: text,
  seoTitle: text,
  maintenance: z.boolean().optional(),
  orderAlerts: z.boolean().optional(),
  currency: z.literal("LKR").optional(),
  freeAt: z.number().int().nonnegative().optional(),
  taxBps: z.number().int().min(0).max(10000).optional(),
  fees: z
    .record(
      z.enum(["COD", "Bank", "PayHere", "WhatsApp"]),
      z.number().int().min(0).max(10000),
    )
    .optional(),
  ...Object.fromEntries(
    ["ink", "paper", "gold", "mocha"].map((k) => [
      k,
      z
        .string()
        .regex(/^#[a-fA-F0-9]{6}$/)
        .optional(),
    ]),
  ),
});
