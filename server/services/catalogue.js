import { Product, Brand, Category, Variant, Review } from "../models/index.js";
import { requirements, units, currentSale } from "./requirements.js";
import { Pack, Family } from "../models/index.js";
import { product, id } from "../validators/index.js";
import { plain, fail } from "../utils/core.js";
import { balances } from "./inventory.js";
export async function saveProduct(input) {
  const { brand, category, variants, ...data } = product.parse(input);
  if (new Set(variants.map((v) => v.ml)).size !== variants.length)
    fail("Duplicate size");
  const named = (Model, name) =>
    Model.findOneAndUpdate(
      { name },
      { $setOnInsert: { name } },
      { upsert: true, returnDocument: "after" },
    );
  data.brandId = (await named(Brand, brand)).id;
  data.categoryId = (await named(Category, category)).id;
  await named(Family, data.family);
  const p = input.id
    ? await Product.findByIdAndUpdate(id.parse(input.id), data, {
        returnDocument: "after",
        runValidators: true,
      }).orFail()
    : await Product.create(data);
  await Variant.updateMany({ productId: p.id }, { enabled: false });
  for (const v of variants) {
    if (v.components.length) {
      const refs = v.components.map((c) => c.variantId);
      if (
        (await Variant.countDocuments({
          _id: { $in: refs },
          productId: { $ne: p.id },
          "components.0": { $exists: false },
        })) !== refs.length
      )
        fail("Invalid bundle components");
      const existing = await Variant.findOne({ productId: p.id, ml: v.ml });
      if (
        existing &&
        (await Variant.exists({ "components.variantId": existing.id }))
      )
        fail("Nested bundles are unsupported");
    }
    await Pack.updateOne(
      { ml: v.ml },
      { $setOnInsert: { quantity: 0 } },
      { upsert: true },
    );
    await Variant.updateOne(
      { productId: p.id, ml: v.ml },
      {
        $set: {
          ...v,
          atomizer: v.atomizer * 100,
          packaging: v.packaging * 100,
          handling: v.handling * 100,
          price: v.price * 100,
          sale: v.sale ? v.sale * 100 : null,
        },
      },
      { upsert: true, runValidators: true },
    );
  }
  return p;
}
export async function catalogue(admin = false) {
  const products = await Product.find(admin ? {} : { archived: false })
    .populate("brandId categoryId")
    .sort({ createdAt: -1 });
  const { variants, plan } = await requirements(),
    reviews = await Review.find({ approved: true }),
    stock = await balances();
  const hidden = new Set(
    (await Family.find({ active: false })).map((f) => f.name),
  );
  return products
    .filter(
      (p) =>
        admin ||
        (p.published !== false &&
          p.categoryId.active !== false &&
          p.brandId.active !== false &&
          !hidden.has(p.family)),
    )
    .map((p) => ({
      ...plain(p),
      details:p.details||{},
      brand: p.brandId.name,
      category: p.categoryId.name,
      brandId: p.brandId.id,
      categoryId: p.categoryId.id,
      reviews: reviews
        .filter((r) => r.productId.equals(p._id))
        .map(({ rating, body, reply }) => ({ rating, body, reply })),
      variants: variants
        .filter((v) => v.productId.id === p.id)
        .map((v) => ({
          id: v.id,
          sku: v.sku,
          enabled: v.enabled,
          ml: v.ml,
          price: v.price / 100,
          sale: currentSale(v) ? v.sale / 100 : null,
          saleThrough: v.saleThrough,
          stock: units(stock, plan(v)),
          ...(admin
            ? {
                atomizer: v.atomizer / 100,
                handling: v.handling / 100,
                packaging: v.packaging / 100,
                components: v.components,
              }
            : {}),
        })),
    }));
}
