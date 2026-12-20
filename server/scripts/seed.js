import { connect, transaction, disconnect } from "../utils/db.js";
import { Product, Coupon, Pack } from "../models/index.js";
import { brand as identity } from "../utils/brand.js";
import { saveSettings, defaults, env } from "../utils/core.js";
import { sizes } from "../validators/index.js";
import { saveProduct } from "../services/catalogue.js";
import { purchase } from "../services/inventory.js";
if (
  env.NODE_ENV === "production" ||
  !new URL(env.MONGODB_URI).pathname.endsWith("_dev")
)
  throw Error("Development only");
await connect();
try {
  await transaction(async () => {
    if (await Product.exists({})) return;
    await saveSettings({
      ...defaults,
      methods: ["COD", "Bank"],
      bank: "Demo only. Do not transfer funds.",
    });
    for (const ml of [0, ...sizes])
      await Pack.updateOne({ ml }, { quantity: 100 }, { upsert: true });
    let n = 0;
    for (const [name, brand, gender, family, photo, notes] of [
      [
        "The One",
        "Dolce & Gabbana",
        "Men",
        "Woody",
        "1616949755610-8c9bbc08f138",
        "Grapefruit, Ginger, Tobacco",
      ],
      [
        "Coco Noir",
        "Chanel",
        "Women",
        "Amber",
        "1594035910387-fea47794261f",
        "Bergamot, Rose, Patchouli",
      ],
      [
        "Bleu de Chanel",
        "Chanel",
        "Men",
        "Fresh",
        "1523293182086-7651a899d37f",
        "Lemon, Ginger, Cedar",
      ],
      [
        "N°5",
        "Chanel",
        "Women",
        "Floral",
        "1541643600914-78b084683601",
        "Neroli, Jasmine, Vanilla",
      ],
      [
        "Amber Discovery Trio",
        identity.name,
        "Unisex",
        "Amber",
        "1588405748880-12d1d2a59f75",
        "Orange, Iris, Sandalwood",
      ],
    ]) {
      const sku = "AT" + ++n;
      const p = await saveProduct({
        name,
        brand,
        gender,
        family,
        sku,
        category: n === 5 ? "Discovery sets" : "Perfume",
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        notes,
        description:
          "Opens with " +
          notes.split(", ")[0].toLowerCase() +
          " and settles into a soft trail of " +
          notes.split(", ")[2].toLowerCase() +
          ".",
        details: {
          occasion: n % 2 ? "Evening" : "Everyday",
          time: n % 2 ? "Night" : "Day",
          projection: n % 2 ? "Bold" : "Soft",
          longevity: "6 hours",
          capacity: "100 ml",
        },
        concentration: "EDP",
        featured: true,
        best: n <= 3,
        fresh: n > 2,
        images: ["/" + photo + ".jpg"],
        variants: sizes.map((ml) => ({
          sku: sku + "-" + ml,
          ml,
          price: ml * (300 + n * 50),
          sale: n === 2 ? ml * 350 : null,
          enabled: true,
        })),
      });
      await purchase({
        productId: p.id,
        batch: sku,
        capacity: 100,
        cost: 20000,
        supplier: "Sample",
      });
    }
    await Coupon.create({
      code: "SCENT10",
      percent: 10,
      start: new Date(),
      end: new Date("2035-01-01"),
    });
  });
} finally {
  await disconnect();
}
