import mongoose from "mongoose";
const { Schema } = mongoose;
const required = { type: String, trim: true, required: true };
const unique = { ...required, unique: true };
const ref = (name, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required,
  index: true,
});
const count = {
  type: Number,
  min: 0,
  default: 0,
  validate: Number.isSafeInteger,
};
const money = {
  type: Number,
  min: 0,
  required: true,
  validate: Number.isSafeInteger,
};
const model = (name, collection, fields, indexes = []) => {
  const schema = new Schema(fields, {
    timestamps: true,
    versionKey: false,
    toJSON: {
      virtuals: true,
      transform: (_, o) => {
        delete o._id;
        return o;
      },
    },
  });
  for (const args of indexes) schema.index(...args);
  return mongoose.model(name, schema, collection);
};
export const User = model("User", "users", {
  name: { type: String, default: "" },
  email: unique,
  password: {
    type: String,
    required: function () {
      return this.role === "ADMIN";
    },
    select: false,
  },
  staffRole: String,
  permissions: { type: [String], default: undefined },
  lastRead: Date,
  segment: String,
  internalNotes: String,
  otpKey: { type: String, select: false },
  otpPending: { type: String, select: false },
  otpEnabled: Boolean,
  otpStep: Number,
  verified: Boolean,
  active: { type: Boolean, default: true },
  version: count,
  role: { type: String, enum: ["CUSTOMER", "ADMIN"], default: "CUSTOMER" },
  token: { type: String, select: false, index: true },
  expires: Date,
  addresses: [{ data: Schema.Types.Mixed }],
});
export const Brand = model("Brand", "brands", {
    name: unique,
    image: String,
    description: String,
    featured: Boolean,
    position: count,
    active: Boolean,
  }),
  Category = model("Category", "categories", {
    name: unique,
    image: String,
    description: String,
    active: Boolean,
    position: count,
    navigation: Boolean,
  }),
  Supplier = model("Supplier", "suppliers", {
    name: unique,
    email: String,
    phone: String,
    address: String,
  });
export const Product = model(
  "Product",
  "products",
  {
    name: required,
    slug: unique,
    sku: unique,
    brandId: ref("Brand"),
    categoryId: ref("Category"),
    gender: required,
    family: required,
    concentration: required,
    notes: required,
    description: required,
    details: Schema.Types.Mixed,
    images: [String],
    featured: Boolean,
    best: Boolean,
    fresh: Boolean,
    published: { type: Boolean, default: true },
    related: [ref("Product")],
    archived: Boolean,
  },
  [[{ name: "text", notes: "text" }], [{ archived: 1, createdAt: -1 }]],
);
export const Variant = model(
  "Variant",
  "productVariants",
  {
    sku: unique,
    productId: ref("Product"),
    ml: { type: Number, required: true, min: 1, max: 10000 },
    atomizer: count,
    packaging: count,
    handling: count,
    components: [{ variantId: ref("Variant"), qty: count }],
    price: money,
    saleThrough: String,
    sale: {
      ...money,
      required: false,
      validate: (v) => v == null || Number.isSafeInteger(v),
    },
    enabled: Boolean,
  },
  [[{ productId: 1, ml: 1 }, { unique: true }]],
);
export const Purchase = model("Purchase", "purchases", {
  supplierId: ref("Supplier"),
  cost: money,
});
export const Bottle = model("Bottle", "perfumeBottles", {
  purchaseId: ref("Purchase"),
  productId: ref("Product"),
  purchasedAt: Date,
  expiry: Date,
  batch: required,
  capacity: { ...money, min: 1 },
  remaining: count,
  reserved: count,
  consumed: count,
  wastage: count,
});
export const Pack = model("Pack", "packagingInventory", {
  ml: { type: Number, required: true, unique: true },
  label: String,
  threshold: count,
  perUnit: count,
  quantity: count,
  reserved: count,
});
export const Movement = model("Movement", "inventoryTransactions", {
  orderId: ref("Order", false),
  bottleId: ref("Bottle", false),
  packId: ref("Pack", false),
  delta: { type: Number, required: true, validate: Number.isSafeInteger },
  reason: required,
});
export const Hold = model(
  "Hold",
  "stockReservations",
  {
    orderId: { ...ref("Order"), unique: true },
    active: { type: Boolean, default: true },
    expires: { type: Date, required: true },
    allocations: [
      {
        bottleId: ref("Bottle", false),
        packId: ref("Pack", false),
        units: count,
        cost: count,
      },
    ],
  },
  [[{ active: 1, expires: 1 }]],
);
export const Cart = model("Cart", "carts", {
  userId: { ...ref("User"), unique: true },
  items: [{ variantId: ref("Variant"), qty: count }],
});
export const Wishlist = model("Wishlist", "wishlists", {
  userId: { ...ref("User"), unique: true },
  products: [ref("Product")],
});
export const Order = model(
  "Order",
  "orders",
  {
    userId: ref("User", false),
    requestHash: { type: String, select: false, unique: true, sparse: true },
    internalNotes: String,
    returnReason: String,
    returnRequestedAt: Date,
    source: String,
    provider: String,
    duration: String,
    tax: count,
    guestHash: { type: String, select: false },
    customer: { type: Schema.Types.Mixed, required: true },
    status: required,
    cost: count,
    subtotal: money,
    delivery: money,
    discount: money,
    total: money,
    coupon: String,
    parts: { type: [Schema.Types.Mixed], default: undefined },
    orderItems: [
      {
        variantId: ref("Variant"),
        productId: ref("Product"),
        name: required,
        brand: required,
        ml: count,
        qty: count,
        price: money,
        net: money,
      },
    ],
    orderStatusHistorys: [
      {
        actor: ref("User", false),
        status: required,
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  [[{ status: 1, createdAt: -1 }]],
);
export const Payment = model("Payment", "payments", {
  orderId: { ...ref("Order"), unique: true },
  status: required,
  method: { ...required, enum: ["COD", "WhatsApp", "Bank", "PayHere", "KOKO"] },
  reference: { type: String, unique: true, sparse: true },
  paidAt: Date,
  fee: count,
  refund: count,
  refundNote: String,
  settled: count,
  settledAt: Date,
  settlementRef: String,
  receipt: { type: Buffer, select: false },
  hasReceipt: Boolean,
  koko: {
    type: new Schema(
      {
        environment: {
          type: String,
          required: true,
          enum: ["test", "production"],
        },
        currency: { type: String, required: true, enum: ["LKR"] },
        amount: money,
        commissionBps: { ...money, max: 10000 },
        commission: money,
        estimatedNet: money,
      },
      { _id: false },
    ),
    required: function () {
      return this.method === "KOKO";
    },
  },
});
export const Coupon = model("Coupon", "coupons", {
  code: unique,
  kind: String,
  fixed: count,
  minimum: count,
  minQty: count,
  limit: count,
  used: count,
  firstOnly: Boolean,
  productId: ref("Product", false),
  categoryId: ref("Category", false),
  brandId: ref("Brand", false),
  percent: { type: Number, min: 0, max: 100, required: true },
  start: Date,
  end: Date,
});
export const Review = model(
  "Review",
  "reviews",
  {
    productId: ref("Product"),
    userId: ref("User"),
    rating: { type: Number, min: 1, max: 5 },
    body: required,
    reply: String,
    flagged: Boolean,
    rejected: Boolean,
    approved: { type: Boolean, default: false },
  },
  [[{ userId: 1, productId: 1 }, { unique: true }]],
);
export const Banner = model("Banner", "banners", {
  title: required,
  image: required,
  start: Date,
  end: Date,
  subtitle: String,
});
export const Zone = model("Zone", "deliveryZones", {
  district: unique,
  freeAt: count,
  codFee: count,
  cod: Boolean,
  blocked: Boolean,
  provider: String,
  duration: String,
  fee: money,
});
export const Subscriber = model("Subscriber", "newsletterSubscribers", {
  email: unique,
});
export const Settings = model("Settings", "settings", {
  key: unique,
  data: Schema.Types.Mixed,
  delivery: money,
});
export const Audit = model(
  "Audit",
  "auditLogs",
  {
    userId: ref("User"),
    action: required,
  },
  [[{ createdAt: -1, _id: -1 }]],
);

export const KokoConfig = model("KokoConfig", "kokoConfig", {
  key: unique,
  enabled: { type: Boolean, default: false },
  preview: { type: Boolean, default: true },
  commissionBps: {
    type: Number,
    min: 0,
    max: 10000,
    validate: (v) => v == null || Number.isInteger(v),
  },
});

export const Session = model("Session", "sessions", {
  userId: ref("User"),
  expires: { type: Date, expires: 0 },
  rotation: count,
  agent: String,
});
export const Family = model("Family", "families", {
  name: unique,
  description: String,
  image: String,
  position: count,
  active: Boolean,
});
export const Page = model("Page", "pages", {
  slug: unique,
  title: required,
  liveTitle: String,
  draft: String,
  html: String,
  published: Boolean,
});
export const Media = model("Media", "media", {
  url: unique,
  publicId: String,
  alt: required,
  category: String,
  archived: Boolean,
});
export const SupplyOrder = model("SupplyOrder", "supplyOrders", {
  supplierId: ref("Supplier"),
  invoice: String,
  productId: ref("Product", false),
  packId: ref("Pack", false),
  batch: String,
  quantity: money,
  cost: money,
  paid: count,
  orderedAt: Date,
  receivedAt: Date,
  expiry: Date,
});
