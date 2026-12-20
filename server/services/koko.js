import { z } from "zod";
import { KokoConfig, Payment, Order, Hold } from "../models/index.js";
import { fail, env } from "../utils/core.js";
import { transaction } from "../utils/db.js";
import { id } from "../validators/index.js";

// No transport is registered until the merchant contract and branding are verified.
// Never accept an adapter, merchant keys or verified events from an HTTP body.
const merchantAdapter = null;
const mode = ["test", "production"].includes(env.KOKO_MODE)
  ? env.KOKO_MODE
  : "off";
export async function kokoConfig() {
  const row = await KokoConfig.findOne({ key: "main" });
  const ready = Boolean(
    merchantAdapter && mode !== "off" && env.KOKO_CREDENTIALS,
  );
  return {
    mode,
    ready,
    enabled: ready && row?.enabled === true,
    preview: row?.preview ?? true,
    commissionBps: row?.commissionBps ?? null,
  };
}
export async function configureKoko(input) {
  const data = z
    .object({
      enabled: z.boolean(),
      preview: z.boolean(),
      commissionBps: z.number().int().min(0).max(10000).nullable(),
    })
    .strict()
    .parse(input);
  if (
    data.enabled &&
    (!(await kokoConfig()).ready || data.commissionBps === null)
  )
    fail("KOKO merchant setup is incomplete");
  await KokoConfig.updateOne(
    { key: "main" },
    { $set: data },
    { upsert: true, runValidators: true },
  );
}
export function pendingKoko(total, commissionBps, environment) {
  z.number().int().positive().parse(total);
  z.number().int().min(0).max(10000).parse(commissionBps);
  z.enum(["test", "production"]).parse(environment);
  const commission = Number(
    (BigInt(total) * BigInt(commissionBps) + 5000n) / 10000n,
  );
  return {
    status: "Pending",
    koko: {
      environment,
      currency: "LKR",
      amount: total,
      commissionBps,
      commission,
      estimatedNet: total - commission,
    },
  };
}

// Internal settlement facts, NOT a wire format. Only a reviewed adapter may derive
// these after authenticating a notification and independently checking the merchant.
const facts = z
  .object({
    orderId: id,
    amount: z.number().int().positive(),
    currency: z.literal("LKR"),
    environment: z.enum(["test", "production"]),
    reference: z.string().trim().min(1).max(256),
    outcome: z.enum(["pending", "paid", "failed", "cancelled"]),
  })
  .strict();

export function createKokoService(adapter, transition) {
  async function start(orderId) {
    const config = await kokoConfig();
    if (!adapter || !config.enabled) fail("KOKO unavailable", 503);
    const order = await Order.findOne({
      _id: orderId,
      status: "Awaiting Payment",
    }).orFail();
    const payment = await Payment.findOne({
      orderId,
      method: "KOKO",
      status: "Pending",
    }).orFail();
    if (
      payment.koko.environment !== config.mode ||
      order.total !== payment.koko.amount ||
      !(await Hold.exists({
        orderId,
        active: true,
        expires: { $gt: new Date() },
      }))
    )
      fail("Payment unavailable");
    // The official adapter must provide idempotent creation and validate the redirect destination.
    return adapter.begin(order, payment, env.KOKO_CREDENTIALS);
  }
  async function receive(raw) {
    if (!adapter) fail("KOKO verification unavailable", 503);
    const event = facts.parse(
      await adapter.authenticateAndVerify(raw, env.KOKO_CREDENTIALS),
    );
    return transaction(async () => {
      const order = await Order.findById(event.orderId).orFail();
      const payment = await Payment.findOne({
        orderId: order.id,
        method: "KOKO",
      }).orFail();
      if (
        payment.koko.environment !== event.environment ||
        payment.koko.currency !== event.currency ||
        order.total !== event.amount ||
        payment.koko.amount !== event.amount
      )
        fail("KOKO payment mismatch");
      const reference = "KOKO:" + event.environment + ":" + event.reference;
      if (payment.reference && payment.reference !== reference)
        fail("KOKO reference conflict");
      if (event.outcome === "pending" || payment.reference === reference)
        return false;
      if (event.outcome !== "paid") {
        if (order.status !== "Awaiting Payment") return false;
        await transition(order.id, "Cancelled");
        await Payment.updateOne(
          { _id: payment.id },
          { status: event.outcome === "failed" ? "Failed" : "Cancelled" },
        );
        return true;
      }
      const active = await Hold.exists({
        orderId: order.id,
        active: true,
        expires: { $gt: new Date() },
      });
      if (!active) {
        if (order.status !== "Cancelled")
          await transition(order.id, "Cancelled");
        await Payment.updateOne(
          { _id: payment.id },
          { reference, status: "Refund due" },
        );
        return true;
      }
      await transition(order.id, "Payment Verified", reference);
      return true;
    });
  }
  return { start, receive };
}
export const kokoService = (transition) =>
  createKokoService(merchantAdapter, transition);
