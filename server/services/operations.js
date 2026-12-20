import { z } from "zod";
import { Order, Payment, User, Zone, Coupon, Review } from "../models/index.js";
import { id, field } from "../validators/index.js";
import { checkout } from "./orders.js";
import { fail } from "../utils/core.js";
const amount = z.coerce.number().int().min(0).max(100000000),
  text = z.string().trim().max(2000).optional();
const cents = (v) => amount.parse(v || 0) * 100;
export async function operations(action, b, actor) {
  switch (action) {
    case "manual": {
      const source = z
        .enum(["Telephone", "WhatsApp", "In store"])
        .parse(b.source);
      if (!["Bank", "COD", "WhatsApp"].includes(b.method))
        fail("Use online checkout for gateway payments");
      return checkout(b, { id: actor, source });
    }
    case "orderNotes":
      return Order.findByIdAndUpdate(id.parse(b.id), {
        $set: {
          internalNotes: text.parse(b.internalNotes),
          "customer.tracking": text.parse(b.tracking),
          provider: text.parse(b.provider),
        },
      }).orFail();
    case "settlement": {
      const settled = Math.round(
        z.coerce.number().min(0).max(100000000).parse(b.amount) * 100,
      );
      return Payment.findOneAndUpdate(
        {
          orderId: id.parse(b.id),
          status: { $in: ["Paid", "Refund due", "Refunded"] },
        },
        {
          settled,
          settledAt: z.coerce.date().parse(b.date),
          settlementRef: field.parse(b.reference),
        },
      ).orFail();
    }
    case "refund": {
      const order = await Order.findById(id.parse(b.id)).orFail();
      const payment = await Payment.findOne({
        orderId: order.id,
        status: { $in: ["Paid", "Refund due"] },
      }).orFail();
      const refund = Math.round(
        z.coerce.number().positive().parse(b.amount) * 100,
      );
      if (refund <= payment.refund || refund > order.total)
        fail("Enter cumulative refund up to the paid total");
      payment.refund = refund;
      payment.refundNote = field.parse(b.reason);
      if (refund === order.total) payment.status = "Refunded";
      return payment.save();
    }
    case "customer":
      return User.findOneAndUpdate(
        { _id: id.parse(b.id), role: "CUSTOMER" },
        {
          segment: text.parse(b.segment),
          internalNotes: text.parse(b.internalNotes),
        },
      ).orFail();
    case "review":
      return Review.findByIdAndUpdate(
        id.parse(b.id),
        z
          .object({
            approved: z.boolean(),
            rejected: z.boolean().optional(),
            reply: text,
            flagged: z.boolean().optional(),
          })
          .parse(b),
      ).orFail();
    case "zone":
      return Zone.updateOne(
        { district: field.parse(b.district) },
        {
          fee: cents(b.fee),
          freeAt: cents(b.freeAt),
          codFee: cents(b.codFee),
          duration: text.parse(b.duration),
          provider: text.parse(b.provider),
          blocked: z.boolean().default(false).parse(b.blocked),
          cod: z.boolean().default(true).parse(b.cod),
        },
        { upsert: true },
      );
    case "coupon": {
      const start = z.coerce.date().parse(b.start),
        end = z.coerce.date().parse(b.end);
      if (end <= start) fail("End date must follow start");
      const kind = z
        .enum(["Percentage", "Fixed", "Free delivery"])
        .default("Percentage")
        .parse(b.kind);
      const data = {
        kind,
        start,
        end,
        fixed: cents(b.fixed),
        minimum: cents(b.minimum),
        minQty: amount.parse(b.minQty || 0),
        firstOnly: z.boolean().default(false).parse(b.firstOnly),
        limit: amount.parse(b.limit || 0),
        percent: amount.max(100).parse(b.percent || 0),
      };
      for (const k of ["productId", "brandId", "categoryId"])
        data[k] = b[k] ? id.parse(b[k]) : null;
      if (
        (kind === "Percentage" && !data.percent) ||
        (kind === "Fixed" && !data.fixed)
      )
        fail("Discount required");
      return Coupon.updateOne(
        { code: field.parse(b.code).toUpperCase() },
        data,
        { upsert: true },
      );
    }
  }
}
