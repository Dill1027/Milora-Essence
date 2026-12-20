import { Variant, Pack, Family } from "../models/index.js";
export function currentSale(v, now = Date.now()) {
  return v.saleThrough &&
    now >= Date.parse(v.saleThrough + "T00:00:00+05:30") + 86400000
    ? null
    : v.sale;
}
export const usableBottle = () => ({
  $or: [{ expiry: null }, { expiry: { $gt: new Date() } }],
});
export async function requirements() {
  const variants = await Variant.find()
    .populate({ path: "productId", populate: "categoryId brandId" })
    .sort({ ml: 1 });
  const inactive = new Set(
    (await Family.find({ active: false })).map((f) => f.name),
  );
  const map = new Map(variants.map((v) => [v.id, v]));
  const supplies = await Pack.find({ ml: { $lt: 0 }, perUnit: { $gt: 0 } });
  const active = (v) =>
    v?.enabled &&
    v.productId &&
    !v.productId.archived &&
    v.productId.published !== false &&
    v.productId.categoryId.active !== false &&
    v.productId.brandId.active !== false &&
    !inactive.has(v.productId.family);
  function plan(v) {
    if (!active(v)) return null;
    const lines = v.components.length
      ? v.components.map((c) => [map.get(String(c.variantId)), c.qty])
      : [[v, 1]];
    const demand = {},
      parts = [];
    for (const [item, qty] of lines) {
      if (!active(item) || item.components.length) return null;
      const packaging = [
        [0, qty],
        [item.ml, qty],
        ...supplies.map((p) => [p.ml, p.perUnit * qty]),
      ];
      for (const [k, n] of [[item.productId.id, item.ml * qty], ...packaging])
        demand[k] = (demand[k] || 0) + n;
      parts.push({
        productId: item.productId.id,
        ml: item.ml,
        qty,
        packaging,
        variantId: item.id,
        name: item.productId.name,
      });
    }
    return { parts, demand };
  }
  return { map, variants, plan };
}
export const units = (stock, recipe) =>
  recipe
    ? Math.min(
        ...Object.entries(recipe.demand).map(([k, n]) =>
          Math.floor((stock[k] || 0) / n),
        ),
      )
    : 0;
