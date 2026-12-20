import {
  Payment,
  Review,
  Order,
  Hold,
  Banner,
  Subscriber,
  Product,
} from "../models/index.js";
import { fail, digest, settings, env, origin } from "../utils/core.js";
import { transaction } from "../utils/db.js";
import { id, email, field } from "../validators/index.js";
import { catalogue } from "../services/catalogue.js";
import {
  orders,
  expire,
  quote,
  checkout,
  transition,
  display,
  valid,
  gateway,
  notifyOrder,
} from "../services/orders.js";
import { kokoConfig } from "../services/koko.js";
import { Page, Media, Brand, Category, Family } from "../models/index.js";
import { invoice, packing } from "../services/invoice.js";
import { upload } from "../utils/image.js";
import { allowed } from "../middleware/permissions.js";
export async function store(req, res) {
  const config = { ...(await settings()) };
  delete config.fees;
  delete config.orderAlerts;
  delete config.invoiceLogo;
  config.methods = config.methods.filter((m) =>
    m === "PayHere"
      ? env.PAYHERE_ID && env.PAYHERE_SECRET
      : m === "WhatsApp"
        ? config.whatsapp
        : true,
  );
  const k = await kokoConfig();
  config.koko = {
    enabled: k.enabled,
    preview: Boolean(config.demo && k.preview && !k.enabled),
  };
  if (k.enabled) config.methods.push("KOKO");
  res.json({
    config,
    pages: Object.fromEntries(
      (await Page.find({ published: true })).map((p) => [
        p.slug,
        { title: p.liveTitle, html: p.html },
      ]),
    ),
    brands: await Brand.find({ active: { $ne: false } }).sort({ position: 1 }),
    categories: await Category.find({ active: { $ne: false } }).sort({
      position: 1,
    }),
    families: await Family.find({ active: { $ne: false } }).sort({
      position: 1,
    }),
    alt: Object.fromEntries(
      (await Media.find({ archived: { $ne: true } })).map((m) => [
        m.url,
        m.alt,
      ]),
    ),
    products: await catalogue(),
    banner: await Banner.findOne({
      start: { $lte: new Date() },
      end: { $gt: new Date() },
    }).sort({ createdAt: -1 }),
    user: req.user && {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      addresses: req.user.addresses,
      verified: req.user.verified,
      otpEnabled: req.user.otpEnabled,
    },
  });
}
export async function news(req, res) {
  const address = email.parse(req.body.email);
  await Subscriber.updateOne(
    { email: address },
    { $setOnInsert: { email: address } },
    { upsert: true },
  );
  res.json(true);
}
export async function calculate(req, res) {
  await expire();
  res.json(display(await quote(req.body)));
}
export async function place(req, res) {
  await expire();
  const attempt = () => transaction(() => checkout(req.body));
  const result = await attempt().catch((err) => {
    if (err.code === 11000 && err.keyPattern?.requestHash) return attempt();
    throw err;
  });
  res.json(result);
  if (!result.replay)
    void notifyOrder(result.id, result.key).catch(() =>
      console.warn("Order notification failed"),
    );
}
export async function detail(req, res) {
  const orderId = id.parse(req.params.id);
  const filter = { _id: orderId };
  if (
    req.method === "POST" ||
    (!allowed(req.user, "Orders") && !allowed(req.user, "Payments"))
  )
    filter.guestHash = digest(req.get("X-Key") || "");
  const [o] = await orders(filter);
  if (!o) fail("Access denied", 403);
  if (req.query.packing === "1") {
    if (!allowed(req.user, "Orders")) fail("Staff only", 403);
    return packing(res, o, await settings());
  }
  if (req.query.invoice === "1") return invoice(res, o, await settings());
  const p = o.payments[0];
  if (req.method === "POST") {
    if (req.body.review) {
      const { productId, rating, body } = req.body.review;
      const product = id.parse(productId);
      if (
        !o.userId ||
        o.status !== "Delivered" ||
        !o.orderItems.some((i) => String(i.productId) === product) ||
        ![1, 2, 3, 4, 5].includes(Number(rating))
      )
        fail("Delivered purchase and rating from 1 to 5 required");
      await Review.create({
        userId: o.userId,
        productId: product,
        rating: Number(rating),
        body: field.parse(body),
      });
      return res.json(true);
    }
    if (req.body.returnReason !== undefined) {
      const result = await Order.updateOne(
        { ...filter, status: "Delivered", returnRequestedAt: null },
        {
          $set: {
            returnRequestedAt: new Date(),
            returnReason: field.parse(req.body.returnReason),
          },
        },
      );
      if (!result.modifiedCount) fail("Return unavailable", 409);
      return res.json(true);
    }
    if (p.method !== "Bank" || o.status !== "Awaiting Payment" || p.hasReceipt)
      fail("Receipt unavailable");
    const image = await upload(req.body.file);
    await transaction(async () => {
      await Hold.findOneAndUpdate(
        { orderId, active: true, expires: { $gt: new Date() } },
        { expires: new Date(Date.now() + 86400000) },
      ).orFail();
      await Payment.findOneAndUpdate(
        { orderId, hasReceipt: { $ne: true }, status: "Unpaid" },
        { receipt: image.bytes, hasReceipt: true },
      ).orFail();
    });
    return res.json(true);
  }
  if (p.method === "PayHere" && o.status === "Awaiting Payment")
    o.gateway = gateway(o);
  delete o.userId;
  res.json(o);
}
export async function notify({ body: b }, res) {
  const orderId = id.parse(b.order_id),
    code = b.status_code;
  if (
    !["2", "-1", "-2", "-3"].includes(code) ||
    typeof b.payment_id !== "string"
  )
    fail("Invalid notification");
  const changed = await transaction(async () => {
    const [o] = await orders({ _id: orderId });
    if (!o || !valid(b, o, code)) fail("Invalid notification");
    const payment = o.payments[0];
    if (code === "-3") {
      if (payment.reference !== b.payment_id) fail("Reference mismatch");
      await Payment.updateOne({ orderId }, { status: "Charged back" });
      return true;
    }
    if (code !== "2") {
      if (o.status !== "Awaiting Payment") return false;
      await transition(orderId, "Cancelled");
      await Payment.updateOne({ orderId }, { status: "Failed" });
      return true;
    }
    if (payment.reference === b.payment_id) return false;
    if (payment.reference) fail("Reference conflict");
    if (
      await Hold.exists({ orderId, active: true, expires: { $gt: new Date() } })
    )
      await transition(orderId, "Payment Verified", b.payment_id);
    else {
      if (o.status !== "Cancelled") await transition(orderId, "Cancelled");
      await Payment.updateOne(
        { orderId },
        { reference: b.payment_id, status: "Refund due" },
      );
    }
    return true;
  });
  res.sendStatus(200);
  if (changed)
    void notifyOrder(orderId).catch(() =>
      console.warn("Order notification failed"),
    );
}
export async function sitemap(req, res) {
  const links = [
    "",
    "shop",
    "brands",
    ...(await Product.find({ archived: false })).map(
      (p) => "product/" + p.slug,
    ),
  ];
  res
    .type("xml")
    .send(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        links
          .map((p) => "<url><loc>" + origin + "/" + p + "</loc></url>")
          .join("") +
        "</urlset>",
    );
}
