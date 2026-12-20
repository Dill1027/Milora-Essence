import { z } from "zod";
import { Order, Coupon, Zone, User } from "../models/index.js";
import { id } from "../validators/index.js";
import { balances } from "./inventory.js";
import { requirements, units, currentSale } from "./requirements.js";
import { fail, settings } from "../utils/core.js";
export async function quote(input, userId) {
  const { items, coupon, district, method } = z
    .object({
      items: z
        .array(z.object({ id, qty: z.number().int().min(1).max(100) }))
        .min(1)
        .max(50),
      coupon: z.string().trim().toUpperCase().default(""),
      district: z.string().trim().default(""),
      method: z.string().default(""),
    })
    .parse(input);
  const config = await settings();
  if (config.maintenance) fail("Checkout paused for maintenance", 503);
  const stock = await balances(),
    { map, plan } = await requirements(),
    lines = [],
    parts = [];
  let subtotal = 0,
    cost = 0;
  for (const i of items) {
    const v = map.get(i.id),
      recipe = plan(v);
    if (units(stock, recipe) < i.qty)
      fail("Insufficient stock or unavailable item");
    for (const [k, n] of Object.entries(recipe.demand)) stock[k] -= n * i.qty;
    for (const part of recipe.parts) {
      const unit = map.get(part.variantId);
      if (unit.id !== v.id)
        cost +=
          ((unit.atomizer || 0) +
            (unit.packaging || 0) +
            (unit.handling || 0)) *
          part.qty *
          i.qty;
      parts.push({
        ...part,
        qty: part.qty * i.qty,
        packaging: part.packaging.map(([k, n]) => [k, n * i.qty]),
      });
    }
    cost +=
      ((v.atomizer || 0) + (v.packaging || 0) + (v.handling || 0)) * i.qty;
    const price = currentSale(v) ?? v.price,
      p = v.productId;
    subtotal += price * i.qty;
    lines.push({
      productId: p.id,
      variantId: v.id,
      name: p.name,
      brand: p.brandId.name,
      brandId: p.brandId.id,
      categoryId: p.categoryId.id,
      ml: v.ml,
      price,
      qty: i.qty,
      net: price * i.qty,
    });
  }
  const now = new Date(),
    c =
      coupon &&
      (await Coupon.findOne({
        code: coupon,
        start: { $lte: now },
        end: { $gt: now },
      }));
  if (coupon && !c) fail("Invalid coupon");
  let discount = 0;
  if (c) {
    if (c.limit && c.used >= c.limit) fail("Coupon limit reached");
    if (
      c.firstOnly &&
      input.customer &&
      (!userId ||
        (await Order.exists({ userId, status: { $ne: "Cancelled" } })))
    )
      fail("First order only");
    const eligible = lines.filter((l) =>
      ["brandId", "categoryId", "productId"].every(
        (k) => !c[k] || String(c[k]) === l[k],
      ),
    );
    const base = eligible.reduce((n, l) => n + l.net, 0);
    if (
      !base ||
      base < (c.minimum || 0) ||
      eligible.reduce((n, l) => n + l.qty, 0) < (c.minQty || 0)
    )
      fail("Coupon conditions not met");
    discount =
      c.kind === "Free delivery"
        ? 0
        : c.kind === "Fixed"
          ? Math.min(base, c.fixed)
          : (base / 100) * c.percent;
    let remaining = discount;
    for (const [index, l] of eligible.entries()) {
      const cut =
        index === eligible.length - 1
          ? remaining
          : Number((BigInt(l.net) * BigInt(discount)) / BigInt(base));
      l.net -= cut;
      remaining -= cut;
    }
  }
  const zone = await Zone.findOne({ district });
  if (zone?.blocked) fail("Delivery is unavailable in this district");
  if (method === "COD" && zone?.cod === false)
    fail("Cash on delivery unavailable here");
  const freeAt = zone?.freeAt || config.freeAt * 100;
  const delivery =
    (c?.kind === "Free delivery" || (freeAt && subtotal - discount >= freeAt)
      ? 0
      : (zone?.fee ?? config.delivery * 100)) +
    (method === "COD" ? zone?.codFee || 0 : 0);
  const tax = Number(
    (BigInt(subtotal - discount) * BigInt(config.taxBps || 0) + 5000n) / 10000n,
  );
  return {
    lines,
    parts,
    cost,
    subtotal,
    discount,
    delivery,
    tax,
    coupon,
    total: subtotal - discount + delivery + tax,
    provider: zone?.provider,
    duration: zone?.duration,
  };
}
export async function claimCoupon(code, userId) {
  if (!code) return;
  const coupon = await Coupon.findOneAndUpdate(
    { code },
    { $inc: { used: 1 } },
    { returnDocument: "after" },
  ).orFail();
  if (coupon.limit && coupon.used > coupon.limit) fail("Coupon limit reached");
  if (coupon.firstOnly)
    await User.updateOne({ _id: userId }, { $set: { updatedAt: new Date() } });
}
