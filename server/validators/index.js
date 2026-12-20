import { z } from "zod";
export const sizes = [2, 3, 5, 8, 10, 15, 20, 30];
const string = z.string().trim().min(1).max(2000),
  money = z.coerce.number().positive().max(9999999).int();
export const product = z.object({
  name: string,
  brand: string,
  category: string,
  sku: string,
  slug: z.string().regex(/^[a-z0-9-]+$/),
  gender: z.enum(["Men", "Women", "Unisex", "Unspecified"]),
  family: string,
  concentration: z.enum(["EDT", "EDP", "Parfum", "Extrait", "Unspecified"]),
  description: string,
  notes: string,
  details: z.record(z.string(), z.string()),
  featured: z.boolean(),
  fresh: z.boolean(),
  best: z.boolean(),
  published: z.boolean().default(true),
  related: z.array(z.string().regex(/^[a-f0-9]{24}$/)).default([]),
  archived: z.boolean().default(false),
  images: z.array(z.string().regex(/^(https:\/\/|\/[\w-])/)).min(1),
  variants: z
    .array(
      z
        .object({
          sku: string,
          ml: z.number().int().min(1).max(10000),
          atomizer: z.number().int().nonnegative().max(100000).default(0),
          packaging: z.number().int().nonnegative().max(100000).default(0),
          handling: z.number().int().nonnegative().max(100000).default(0),
          components: z
            .array(
              z.object({
                variantId: z.string().regex(/^[a-f0-9]{24}$/),
                qty: z.number().int().min(1).max(30),
              }),
            )
            .max(30)
            .default([]),
          price: money,
          sale: money.nullable(),
          saleThrough: z.iso.date().or(z.literal("")).default(""),
          enabled: z.boolean(),
        })
        .refine((v) => !v.sale || v.sale < v.price),
    )
    .min(1),
});
export const field = z.string().trim().min(1).max(300);
export const customer = z.object({
  name: field,
  email: z.email(),
  mobile: z.string().regex(/^(?:0|\+94)\d{9}$/),
  address: field,
  city: field,
  district: field,
  postal: z.string().regex(/^\d{5}$/),
  notes: z.string().max(500).optional(),
});
export const id = z.string().regex(/^[a-f0-9]{24}$/),
  email = z.email().toLowerCase(),
  password = z
    .string()
    .min(10)
    .max(64)
    .refine((s) => Buffer.byteLength(s) <= 72);
