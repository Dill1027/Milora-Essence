// Public Milora Essence posts, reviewed 21 December 2026. Insert only.
// Keep full bottles as enquiries. A sealed bottle is not a decant allocation.
import { connect, disconnect, transaction } from "../utils/db.js";
import { env, settings, saveSettings } from "../utils/core.js";
import { Product, Variant } from "../models/index.js";
import { saveProduct } from "../services/catalogue.js";
const page = "https://www.facebook.com/people/Milora-Essence/61597226783705/";
const perfumes = [
  [
    "vulcan-bleu",
    "French Avenue",
    "Vulcan Bleu",
    2900,
    17000,
    "Unspecified",
    "Unspecified",
    "Unspecified",
    "Unspecified",
    "The turquoise French Avenue edition in a travel spray.",
  ],
  [
    "freeze-in-flames",
    "RiiFFS",
    "Freeze In Flames",
    2700,
    16000,
    "Unisex",
    "Extrait",
    "Aromatic",
    "Raspberry, Spearmint, Cedarwood",
    "Cool mint and bright berries settle into a warm cedar finish.",
  ],
  [
    "9pm-elixir",
    "Afnan",
    "9 PM Elixir",
    3000,
    17000,
    "Unisex",
    "Extrait",
    "Amber",
    "Cardamom, Leather, Vanilla",
    "A spicy opening gives way to leather and soft vanilla.",
  ],
  [
    "khamrah",
    "Lattafa",
    "Khamrah",
    2700,
    14000,
    "Unisex",
    "EDP",
    "Spicy",
    "Cinnamon, Dates and praline, Tonka",
    "Warm cinnamon and dates with a rich praline heart.",
  ],
  [
    "mayar",
    "Lattafa",
    "Mayar",
    2350,
    12500,
    "Women",
    "EDP",
    "Floral",
    "Lychee and raspberry, Magnolia and rose, Amber and patchouli",
    "A juicy lychee opening with a delicate floral heart.",
    "mayar-box",
  ],
  [
    "9pm-rebel",
    "Afnan",
    "9 PM Rebel",
    3000,
    17000,
    "Unisex",
    "EDP",
    "Woody",
    "Pineapple and mandarin, Cedarwood, Caramel",
    "Tart pineapple and mandarin over cedar and caramel.",
    "rebel-box",
  ],
  [
    "pink-cloud",
    "Atralia",
    "Sugar Mallow Pink Cloud",
    2250,
    15000,
    "Women",
    "EDP",
    "Floral",
    "Strawberry and pear, Orange blossom and violet, Caramel and moss",
    "A soft fruit and floral blend with strawberry, orange blossom and caramel.",
  ],
  [
    "club-de-nuit-woman",
    "Armaf",
    "Club de Nuit Woman",
    2500,
    16500,
    "Women",
    "EDP",
    "Floral",
    "Peach and bergamot, Jasmine and rose, Musk and patchouli",
    "A bright citrus and peach opening with a rose and jasmine heart.",
  ],
];
const photo = (slug) => "/catalogue/" + slug + ".jpg";
const variant = (sku, price, ml = 10) => ({
  sku: sku + "-" + ml,
  price,
  sale: null,
  ml,
  enabled: true,
});
const base = {
  featured: true,
  best: false,
  fresh: false,
  category: "Perfume",
  published: true,
};
const skuFor = (slug) => "ME-" + slug.toUpperCase();
async function insert(data) {
  const existing = await Product.findOne({ slug: data.slug });
  if (existing) {
    if (existing.sku !== data.sku)
      throw Error("Slug already used: " + data.slug);
    return existing;
  }
  return saveProduct({ ...base, ...data });
}
if (
  env.NODE_ENV === "production" ||
  !new URL(env.MONGODB_URI).pathname.endsWith("_dev")
)
  throw Error("Development database only");
await connect();
try {
  await transaction(async () => {
    const components = [];
    for (const [
      slug,
      brand,
      name,
      price,
      bottle,
      gender,
      concentration,
      family,
      notes,
      description,
      extra,
    ] of perfumes) {
      const sku = skuFor(slug);
      const p = await insert({
        slug,
        sku,
        brand,
        name,
        gender,
        concentration,
        family,
        notes,
        description,
        details: {
          "Full bottle":
            (brand === "Armaf" ? 105 : 100) +
            " ml · LKR " +
            bottle.toLocaleString("en-US") +
            " · Enquire via WhatsApp",
        },
        fresh: ["pink-cloud", "club-de-nuit-woman"].includes(slug),
        featured: !["pink-cloud", "club-de-nuit-woman"].includes(slug),
        images: [slug, extra].filter(Boolean).map(photo),
        variants: [variant(sku, price)],
      });
      if (["vulcan-bleu", "khamrah", "9pm-elixir"].includes(slug)) {
        const v = await Variant.findOne({ productId: p.id, ml: 10 }).orFail();
        components.push({ variantId: v.id, qty: 1 });
      }
    }
    const slug = "christmas-trio",
      sku = skuFor(slug);
    await insert({
      sku,
      slug,
      brand: "Milora Essence",
      name: "Christmas Discovery Trio",
      category: "Discovery sets",
      featured: false,
      gender: "Unisex",
      concentration: "Unspecified",
      family: "Discovery",
      notes: "Unspecified",
      details: {},
      description:
        "Three 10 ml sprays of French Avenue Vulcan Bleu, Lattafa Khamrah and Afnan 9 PM Elixir. One of each.",
      images: [photo(slug)],
      variants: [
        {
          ...variant(sku, 7000, 30),
          components,
          sale: 6500,
          saleThrough: "2026-12-25",
        },
      ],
    });
    const config = await settings();
    await saveSettings({
      ...config,
      facebook: config.facebook || page,
      whatsapp: config.whatsapp || "94706316056",
    });
    if (config.demo)
      for (const [i, slug] of [
        "the-one",
        "coco-noir",
        "bleu-de-chanel",
        "n-5",
        "amber-discovery-trio",
      ].entries()) {
        await Product.updateOne(
          { sku: "AT" + (i + 1), slug, archived: false },
          { $set: { published: false } },
        );
      }
  });
  console.log("Milora Essence catalogue imported. Inventory unchanged.");
} finally {
  await disconnect();
}
