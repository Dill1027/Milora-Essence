import { Order, Bottle } from "../models/index.js";
import { z } from "zod";
const period = (format) => ({
  $dateToString: { format, date: "$createdAt", timezone: "Asia/Colombo" },
});
const groups = {
  Day: period("%Y-%m-%d"),
  Month: period("%Y-%m"),
  Product: "$orderItems.name",
  Brand: "$orderItems.brand",
  Size: { $concat: [{ $toString: "$orderItems.ml" }, " ml"] },
  Payment: "$payment.method",
  Customer: "$customer.email",
};
export async function report({ group, start, end }) {
  if (group === "Inventory")
    return Bottle.aggregate([
      {
        $project: {
          _id: 0,
          name: { $concat: ["$batch", " · ", { $toString: "$_id" }] },
          value: { $subtract: ["$remaining", "$reserved"] },
        },
      },
    ]);
  const key = z.enum(Object.keys(groups)).parse(group);
  const date = {};
  if (start)
    date.$gte = new Date(z.iso.date().parse(start) + "T00:00:00+05:30");
  if (end)
    date.$lte = new Date(z.iso.date().parse(end) + "T23:59:59.999+05:30");
  return Order.aggregate([
    ...(start || end ? [{ $match: { createdAt: date } }] : []),
    {
      $lookup: {
        from: "payments",
        localField: "_id",
        foreignField: "orderId",
        as: "payment",
      },
    },
    { $unwind: "$payment" },
    {
      $match: {
        "payment.status": "Paid",
        status: { $nin: ["Cancelled", "Returned"] },
      },
    },
    {
      $set: {
        ratio: {
          $cond: [
            { $gt: ["$total", 0] },
            {
              $divide: [
                { $subtract: ["$total", { $ifNull: ["$payment.refund", 0] }] },
                "$total",
              ],
            },
            0,
          ],
        },
      },
    },
    { $unwind: "$orderItems" },
    {
      $group: {
        _id: groups[key],
        net: {
          $sum: { $round: [{ $multiply: ["$orderItems.net", "$ratio"] }, 0] },
        },
        units: { $sum: "$orderItems.qty" },
      },
    },
    { $sort: { net: -1 } },
    {
      $project: {
        _id: 0,
        name: "$_id",
        value: { $divide: ["$net", 100] },
        units: 1,
      },
    },
  ]);
}
