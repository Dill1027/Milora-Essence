import {
  Bottle,
  Pack,
  Purchase,
  Supplier,
  Movement,
  Hold,
  Product,
} from "../models/index.js";
import { usableBottle } from "./requirements.js";
import { z } from "zod";
import { fail } from "../utils/core.js";
import { id, sizes, field } from "../validators/index.js";
const int = z.coerce.number().int().min(0).max(100000000);
export async function purchase(input) {
  const { productId, batch, capacity, supplier, cost } = z
    .object({
      productId: id,
      batch: field,
      capacity: int.positive(),
      supplier: field,
      cost: int,
    })
    .parse(input);
  await Product.findById(productId).orFail();
  const s = await Supplier.findOneAndUpdate(
    { name: supplier },
    { $setOnInsert: { name: supplier } },
    { upsert: true, returnDocument: "after" },
  );
  const p = await Purchase.create({ supplierId: s.id, cost: cost * 100 });
  const b = await Bottle.create({
    productId,
    batch,
    purchasedAt: input.purchasedAt || new Date(),
    expiry: input.expiry || undefined,
    capacity,
    remaining: capacity,
    purchaseId: p.id,
  });
  await Movement.create({
    bottleId: b.id,
    delta: capacity,
    reason: "Purchase",
  });
}
export async function adjust(input) {
  const delta = z.coerce
      .number()
      .int()
      .min(-1000000)
      .max(1000000)
      .parse(input.delta),
    reason = field.parse(input.reason);
  if (input.bottleId) {
    const bottleId = id.parse(input.bottleId);
    const updated = await Bottle.updateOne(
      {
        _id: bottleId,
        ...(delta < 0
          ? {
              $expr: {
                $gte: [{ $subtract: ["$remaining", "$reserved"] }, -delta],
              },
            }
          : { wastage: { $gte: delta } }),
      },
      { $inc: { remaining: delta, wastage: -delta } },
    );
    if (!updated.modifiedCount) fail("Invalid adjustment or reserved volume");
    await Movement.create({ bottleId, delta, reason });
  } else {
    const ml = z.coerce.number().int().parse(input.ml);
    const p = await Pack.findOneAndUpdate(
      {
        ml,
        $expr: { $gte: [{ $subtract: ["$quantity", "$reserved"] }, -delta] },
      },
      { $inc: { quantity: delta } },
    );
    if (!p) fail("Insufficient unreserved supplies");
    await Movement.create({ packId: p.id, delta, reason });
  }
}
export async function balances() {
  const volumes = await Bottle.aggregate([
    { $match: usableBottle() },
    {
      $group: {
        _id: "$productId",
        available: { $sum: { $subtract: ["$remaining", "$reserved"] } },
      },
    },
  ]);
  const result = Object.fromEntries(volumes.map((b) => [b._id, b.available]));
  for (const p of await Pack.find()) result[p.ml] = p.quantity - p.reserved;
  return result;
}
// All allocations run inside the caller's transaction. A write conflict retries
// the entire checkout with a new snapshot, including the quote.
export async function reserve(order) {
  const allocations = [];
  let cost = order.cost || 0;
  for (const line of order.parts || order.orderItems) {
    let need = line.ml * line.qty;
    for (const b of await Bottle.find({
      productId: line.productId,
      ...usableBottle(),
    }).sort({ purchasedAt: 1, createdAt: 1, _id: 1 })) {
      const units = Math.min(need, b.remaining - b.reserved);
      if (units <= 0) continue;
      const r = await Bottle.updateOne(
        {
          _id: b.id,
          $expr: { $gte: [{ $subtract: ["$remaining", "$reserved"] }, units] },
        },
        { $inc: { reserved: units } },
      );
      if (!r.modifiedCount) fail("Volume unavailable");
      const purchase = await Purchase.findById(b.purchaseId).orFail();
      // Round the prorated batch cost once per allocation, to the nearest cent.
      const allocated = Number(
        (BigInt(purchase.cost) * BigInt(units) +
          BigInt(Math.floor(b.capacity / 2))) /
          BigInt(b.capacity),
      );
      cost += allocated;
      allocations.push({ bottleId: b.id, units, cost: allocated });
      need -= units;
      if (!need) break;
    }
    if (need) fail("Insufficient perfume");
    for (const [ml, units] of line.packaging || [
      [0, line.qty],
      [line.ml, line.qty],
    ]) {
      const pack = await Pack.findOneAndUpdate(
        {
          ml,
          $expr: {
            $gte: [{ $subtract: ["$quantity", "$reserved"] }, units],
          },
        },
        { $inc: { reserved: units } },
      );
      if (!pack) fail("Insufficient supplies");
      allocations.push({ packId: pack.id, units });
    }
  }
  await Hold.create({
    orderId: order.id,
    expires: new Date(Date.now() + 1800000),
    allocations,
  });
  return cost;
}
export async function settle(orderId, mode) {
  const undo = mode === "restore",
    sale = mode === "sale";
  const hold = await Hold.findOneAndUpdate(
    {
      orderId,
      active: !undo,
      ...(sale ? { expires: { $gt: new Date() } } : {}),
    },
    { $set: { active: false } },
  );
  if (!hold) fail("Reservation expired or already settled");
  for (const { bottleId, packId, units } of hold.allocations) {
    const delta = undo ? units : sale ? -units : 0,
      inc = { reserved: undo ? 0 : -units };
    const filter = { _id: bottleId || packId };
    if (!undo) filter.reserved = { $gte: units };
    if (bottleId) {
      inc.remaining = delta;
      inc.consumed = -delta;
      if (undo) filter.consumed = { $gte: units };
    } else inc.quantity = delta;
    const result = await (bottleId ? Bottle : Pack).updateOne(filter, {
      $inc: inc,
    });
    if (!result.modifiedCount) fail("Inventory mismatch");
    if (delta)
      await Movement.create({
        orderId,
        bottleId,
        packId,
        delta,
        reason: sale ? "Sale" : "Cancellation",
      });
  }
}
