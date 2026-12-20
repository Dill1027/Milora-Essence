import {
  Order,
  User,
  Payment,
  Variant,
  Hold,
  Coupon,
  Zone,
} from "../models/index.js";
import {
  settings,
  fail,
  plain,
  env,
  mail,
  random,
  digest,
  origin,
} from "../utils/core.js";
import { transaction } from "../utils/db.js";
import { customer, field, id } from "../validators/index.js";
import { z } from "zod";
import { reserve, settle, balances } from "./inventory.js";
import { kokoConfig, pendingKoko } from "./koko.js";
import crypto from "node:crypto";
export function display(o) {
  const out = { ...o };
  for (const key of ["subtotal", "discount", "delivery", "total", "tax"])
    out[key] = (o[key] || 0) / 100;
  for (const key of ["orderItems", "lines"])
    if (o[key])
      out[key] = o[key].map((i) => ({
        ...i,
        price: i.price / 100,
        net: i.net / 100,
      }));
  delete out.cost;
  delete out.guestHash;
  delete out.requestHash;
  delete out.parts;
  return out;
}
export async function orders(filter, staff = false) {
  const rows = await Order.find(filter).sort({ createdAt: -1 });
  const payments = await Payment.find({
    orderId: { $in: rows.map((o) => o.id) },
  });
  const byOrder = new Map(
    payments.map((p) => [
      String(p.orderId),
      { ...plain(p), paymentReceipts: p.hasReceipt ? [{ id: p.id }] : [] },
    ]),
  );
  return rows.map((o) => {
    const result = display({ ...plain(o), payments: [byOrder.get(o.id)] });
    if (staff) result.cost = o.cost / 100;
    else {
      delete result.cost;
      delete result.internalNotes;
      for (const h of result.orderStatusHistorys) delete h.actor;
      for (const p of result.payments)
        for (const k of [
          "koko",
          "fee",
          "settled",
          "settledAt",
          "settlementRef",
          "refundNote",
        ])
          delete p[k];
    }
    return result;
  });
}
import { quote, claimCoupon } from "./pricing.js";
export { quote };
export async function checkout(input, staff) {
  const nonce = z.uuid().optional().parse(input.requestId);
  const requestHash = nonce
    ? digest(JSON.stringify([nonce, null, input]))
    : undefined;
  const key = nonce ? digest("guest:" + nonce) : random();
  if (requestHash) {
    const previous = await Order.findOne({ requestHash });
    if (previous) return { id: previous.id, key, replay: true };
  }
  const buyer = customer.parse(input.customer);
  buyer.email = buyer.email.toLowerCase();
  // Keep an internal customer contact for reporting. Only the private order key grants access.
  const contact = await User.findOneAndUpdate(
    { email: buyer.email },
    { $setOnInsert: { name: buyer.name, role: "CUSTOMER" } },
    { upsert: true, returnDocument: "after" },
  );
  const contactId = contact.role === "CUSTOMER" ? contact.id : undefined;
  const { lines, ...cost } = await quote(input, contactId),
    config = await settings();
  if (
    input.district !== buyer.district ||
    Math.round(z.number().parse(input.total) * 100) !== cost.total
  )
    fail("Refresh order total");
  const method = z
    .enum(["COD", "WhatsApp", "PayHere", "Bank", "KOKO"])
    .parse(input.method);
  if (
    (method !== "KOKO" && !config.methods.includes(method)) ||
    (method === "WhatsApp" && !config.whatsapp) ||
    (method === "PayHere" && (!env.PAYHERE_SECRET || !env.PAYHERE_ID))
  )
    fail("Method unavailable");
  let payment = { status: "Unpaid" };
  if (method === "KOKO") {
    const k = await kokoConfig();
    if (!k.enabled) fail("KOKO unavailable", 503);
    payment = pendingKoko(cost.total, k.commissionBps, k.mode);
  }
  const status = ["COD", "WhatsApp"].includes(method)
    ? "Pending"
    : "Awaiting Payment";
  await claimCoupon(cost.coupon, contactId);
  const o = await Order.create({
    source: staff?.source || "Web",
    ...cost,
    requestHash,
    customer: buyer,
    userId: contactId,
    guestHash: digest(key),
    status,
    orderItems: lines,
    orderStatusHistorys: [{ status, actor: staff?.id }],
  });
  await Payment.create({
    orderId: o.id,
    method,
    ...payment,
    fee: Number(
      (BigInt(o.total) * BigInt(config.fees?.[method] || 0) + 5000n) / 10000n,
    ),
  });
  o.cost = await reserve(o);
  await o.save();
  if (method === "COD")
    await transition(o.id, "Confirmed", undefined, undefined, staff?.id);
  return { id: o.id, key };
}
export const next = {
  Pending: ["Confirmed", "Cancelled"],
  "Awaiting Payment": ["Payment Verified", "Cancelled"],
  "Payment Verified": ["Confirmed", "Cancelled"],
  Confirmed: ["Processing", "Cancelled"],
  Processing: ["Packed", "Cancelled"],
  Packed: ["Shipped", "Cancelled"],
  Shipped: ["Delivered", "Returned"],
  Delivered: ["Returned"],
};
export async function transition(orderId, status, reference, tracking, actor) {
  const o = await Order.findById(orderId).orFail();
  if (status === o.status) return false;
  if (!next[o.status]?.includes(status)) fail("Invalid order transition");
  const p = await Payment.findOne({ orderId }).orFail();
  if (status === "Payment Verified") {
    if (
      (["PayHere", "KOKO"].includes(p.method) && !reference) ||
      (p.method === "Bank" && !p.hasReceipt)
    )
      fail("Payment evidence required");
    await Hold.findOneAndUpdate(
      { orderId, active: true, expires: { $gt: new Date() } },
      { expires: new Date("9999-01-01") },
    ).orFail();
    p.status = "Paid";
    if (reference) p.reference = reference;
  }
  if (status === "Confirmed") await settle(orderId, "sale");
  if (status === "Cancelled" && p.method === "KOKO" && p.status === "Pending")
    p.status = "Cancelled";
  if (status === "Cancelled")
    await settle(
      orderId,
      o.orderStatusHistorys.some((h) => h.status === "Confirmed")
        ? "restore"
        : "release",
    );
  if (status === "Delivered" && ["COD", "WhatsApp"].includes(p.method))
    p.status = "Paid";
  if (["Cancelled", "Returned"].includes(status) && p.status === "Paid")
    p.status = "Refund due";
  if (p.status === "Paid" && !p.paidAt) p.paidAt = new Date();
  if (status === "Cancelled" && o.coupon)
    await Coupon.updateOne(
      { code: o.coupon, used: { $gt: 0 } },
      { $inc: { used: -1 } },
    );
  await p.save();
  await Order.findOneAndUpdate(
    { _id: o.id, status: o.status },
    {
      $set: {
        status,
        ...(tracking ? { "customer.tracking": field.parse(tracking) } : {}),
      },
      $push: { orderStatusHistorys: { status, actor, createdAt: new Date() } },
    },
  ).orFail();
  return true;
}
export async function expire() {
  const expired = await Hold.find({
    active: true,
    expires: { $lte: new Date() },
  });
  for (const h of expired) {
    const changed = await transaction(async () => {
      if (
        !(await Hold.exists({
          _id: h.id,
          active: true,
          expires: { $lte: new Date() },
        }))
      )
        return false;
      await transition(h.orderId, "Cancelled");
      return true;
    });
    if (changed)
      void notifyOrder(h.orderId).catch(() =>
        console.warn("Order notification failed"),
      );
  }
}
export async function notifyOrder(id, key) {
  const o = await Order.findById(id);
  const config = await settings();
  if (config.orderAlerts && config.email)
    await mail(
      config.email,
      "Order " + id + " · " + o.status,
      origin + "/admin/orders?q=" + id,
    ).catch(() => console.warn("Staff notification failed"));
  await mail(
    o.customer.email,
    "Order " + id + " · " + o.status,
    o.status +
      " " +
      (o.customer.tracking || "") +
      "\n" +
      origin +
      "/track/" +
      id +
      (key ? "#" + key : ""),
  );
}
const md5 = (s) =>
  crypto.createHash("md5").update(s).digest("hex").toUpperCase();
export function signature(id, amount, status = "") {
  return md5(
    env.PAYHERE_ID + id + amount + "LKR" + status + md5(env.PAYHERE_SECRET),
  );
}
export function valid(b, o, status = "2") {
  return (
    !!env.PAYHERE_SECRET &&
    !!env.PAYHERE_ID &&
    b.merchant_id === env.PAYHERE_ID &&
    b.status_code === status &&
    b.payhere_currency === "LKR" &&
    b.payhere_amount === Number(o.total).toFixed(2) &&
    b.order_id === o.id &&
    !!b.payment_id &&
    b.md5sig === signature(o.id, b.payhere_amount, status) &&
    o.payments[0].method === "PayHere"
  );
}
export function gateway(o) {
  const c = o.customer,
    amount = Number(o.total).toFixed(2),
    url = origin + "/track/" + o.id;
  return {
    url:
      "https://" +
      (env.PAYHERE_LIVE === "true" ? "www" : "sandbox") +
      ".payhere.lk/pay/checkout",
    fields: {
      merchant_id: env.PAYHERE_ID,
      return_url: url,
      cancel_url: url,
      notify_url: env.API_URL + "/api/notify",
      order_id: o.id,
      items: "Milora Essence perfume decants",
      currency: "LKR",
      amount,
      first_name: c.name,
      last_name: c.name,
      email: c.email,
      phone: c.mobile,
      address: c.address,
      city: c.city,
      country: "Sri Lanka",
      hash: signature(o.id, amount),
    },
  };
}
