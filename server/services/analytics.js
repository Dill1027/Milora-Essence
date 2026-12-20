import { Order, User, Product } from "../models/index.js";
import { catalogue } from "./catalogue.js";
import { Types } from "mongoose";
import { z } from "zod";
const date = (format) => ({
  $dateToString: { format, date: "$createdAt", timezone: "Asia/Colombo" },
});
const revenue = { $subtract: ["$total", { $ifNull: ["$payment.refund", 0] }] };
const fee = {
  $ifNull: ["$payment.koko.commission", { $ifNull: ["$payment.fee", 0] }],
};
const dollars = (field) => ({ $divide: [field, 100] });
const bucket = (key) => [
  {
    $group: {
      _id: key,
      sales: { $sum: revenue },
      profit: {
        $sum: {
          $subtract: [
            revenue,
            { $add: ["$cost", "$delivery", fee, { $ifNull: ["$tax", 0] }] },
          ],
        },
      },
      discount: { $sum: "$discount" },
      delivery: { $sum: "$delivery" },
      fees: { $sum: fee },
    },
  },
  {
    $project: {
      _id: 0,
      name: "$_id",
      sales: dollars("$sales"),
      profit: dollars("$profit"),
      fees: dollars("$fees"),
      discount: dollars("$discount"),
      delivery: dollars("$delivery"),
    },
  },
  { $sort: { name: 1 } },
];
const rank = (key) => [
  { $unwind: "$orderItems" },
  { $group: { _id: key, units: { $sum: "$orderItems.qty" } } },
  { $sort: { units: -1 } },
  { $limit: 10 },
  { $project: { _id: 0, name: "$_id", units: 1 } },
];
export const eligible = {
  $match: {
    "payment.status": "Paid",
    status: { $nin: ["Cancelled", "Returned"] },
  },
};
export async function analytics({ start, end }) {
  const range = {};
  if (start)
    range.$gte = new Date(z.iso.date().parse(start) + "T00:00:00+05:30");
  if (end)
    range.$lte = new Date(z.iso.date().parse(end) + "T23:59:59.999+05:30");
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const [summary] = await Order.aggregate([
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
      $facet: {
        statuses: [
          ...(start || end ? [{ $match: { createdAt: range } }] : []),
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ],
        today: [
          eligible,
          { $match: { $expr: { $eq: [date("%Y-%m-%d"), today] } } },
          ...bucket(null),
        ],
        month: [
          eligible,
          { $match: { $expr: { $eq: [date("%Y-%m"), today.slice(0, 7)] } } },
          ...bucket(null),
        ],
      },
    },
  ]);
  const [charts] = await Order.aggregate([
    ...(start || end ? [{ $match: { createdAt: range } }] : []),
    {
      $lookup: {
        from: "payments",
        localField: "_id",
        foreignField: "orderId",
        as: "payment",
      },
    },
    { $unwind: "$payment" },
    eligible,
    {
      $facet: {
        totals: bucket(null),
        daily: bucket(date("%Y-%m-%d")),
        monthly: bucket(date("%Y-%m")),
        methods: bucket("$payment.method"),
        best: rank("$orderItems.name"),
        sizes: rank({ $concat: [{ $toString: "$orderItems.ml" }, " ml"] }),
      },
    },
  ]);
  const customers = await User.aggregate([
    { $match: { role: "CUSTOMER" } },
    { $count: "count" },
  ]);
  const live = await catalogue();
  const ids = (arr) => arr.map((p) => new Types.ObjectId(p.id));
  const inGroup = (arr) => ({
    $sum: { $cond: [{ $in: ["$_id", ids(arr)] }, 1, 0] },
  });
  const stock = (p) => Math.max(0, ...p.variants.map((v) => v.stock));
  const [products] = await Product.aggregate([
    { $match: { _id: { $in: ids(live) } } },
    {
      $group: {
        _id: null,
        active: { $sum: 1 },
        low: inGroup(live.filter((p) => stock(p) > 0 && stock(p) <= 3)),
        sold: inGroup(live.filter((p) => !stock(p))),
      },
    },
  ]);
  return {
    ...summary,
    ...charts,
    products: products || { active: 0, low: 0, sold: 0 },
    customers: customers[0]?.count || 0,
  };
}
