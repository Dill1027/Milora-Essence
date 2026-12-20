import { z } from "zod";
import {
  Product,
  Pack,
  Family,
  Supplier,
  Brand,
  Category,
  SupplyOrder,
  Movement,
} from "../models/index.js";
import { id, field } from "../validators/index.js";
import { fail } from "../utils/core.js";
import { purchase } from "./inventory.js";
import { saveProduct } from "./catalogue.js";
const int = z.coerce.number().int().min(0).max(10000000);
const image = z
  .string()
  .regex(/^(https:\/\/|\/[\w-])/)
  .or(z.literal(""))
  .optional();
export async function merchandise(action, b) {
  switch (action) {
    case "bulk": {
      const ids = z.array(id).min(1).max(500).parse(b.ids);
      const key = z
        .enum(["archived", "published", "best", "fresh", "featured"])
        .parse(b.key);
      return Product.updateMany(
        { _id: { $in: ids } },
        { $set: { [key]: z.boolean().parse(b.value) } },
      );
    }
    case "import": {
      for (const row of z
        .array(z.object({}).passthrough())
        .min(1)
        .max(100)
        .parse(b.rows))
        await saveProduct(row);
      return true;
    }
    case "seo":
      return Product.findByIdAndUpdate(id.parse(b.id), {
        $set: {
          "details.seoTitle": field.parse(b.title),
          "details.seoDescription": field.parse(b.description),
        },
      }).orFail();
    case "brand":
    case "category":
    case "supplier":
    case "family": {
      const M = {
        brand: Brand,
        category: Category,
        supplier: Supplier,
        family: Family,
      }[action];
      const data = z
        .object({
          name: field,
          description: z.string().max(1500).optional(),
          image,
          active: z.boolean().optional(),
          navigation: z.boolean().optional(),
          featured: z.boolean().optional(),
          position: int.optional(),
          email: z.email().or(z.literal("")).optional(),
          phone: z.string().optional(),
          address: z.string().optional(),
        })
        .parse(b);
      if (!b.id) return M.create(data);
      const prev = await M.findByIdAndUpdate(id.parse(b.id), data).orFail();
      if (action === "family")
        await Product.updateMany({ family: prev.name }, { family: data.name });
      return true;
    }
    case "supply": {
      const data = z
        .object({ label: field, threshold: int, perUnit: int.max(100) })
        .parse(b);
      if (b.id) return Pack.findByIdAndUpdate(id.parse(b.id), data).orFail();
      const ml = b.ml
        ? int.positive().max(10000).parse(b.ml)
        : Math.min(0, (await Pack.findOne().sort({ ml: 1 }))?.ml || 0) - 1;
      return Pack.create({ ...data, ml });
    }
    case "purchase": {
      const {
        invoice,
        supplierId,
        productId,
        packId,
        batch,
        quantity,
        cost,
        orderedAt,
        expiry,
      } = z
        .object({
          invoice: field,
          supplierId: id,
          productId: id.or(z.literal("")).optional(),
          packId: id.or(z.literal("")).optional(),
          batch: z.string().optional(),
          quantity: int.positive(),
          cost: int,
          orderedAt: z.coerce.date(),
          expiry: z.string().optional(),
        })
        .parse(b);
      if (!!packId === !!productId || (productId && !batch))
        fail("Choose one item and include a batch for liquid");
      await Supplier.findById(supplierId).orFail();
      if (productId) await Product.findById(productId).orFail();
      if (packId) await Pack.findById(packId).orFail();
      return SupplyOrder.create({
        invoice,
        supplierId,
        productId: productId || undefined,
        packId: packId || undefined,
        batch,
        quantity,
        cost: cost * 100,
        orderedAt,
        expiry: expiry || undefined,
      });
    }
    case "receive": {
      const po = await SupplyOrder.findOneAndUpdate(
        { _id: id.parse(b.id), receivedAt: null },
        { receivedAt: new Date() },
      )
        .populate("supplierId")
        .orFail();
      if (po.productId)
        return purchase({
          productId: String(po.productId),
          capacity: po.quantity,
          batch: po.batch,
          cost: po.cost / 100,
          supplier: po.supplierId.name,
          purchasedAt: po.orderedAt,
          expiry: po.expiry,
        });
      await Pack.findByIdAndUpdate(po.packId, {
        $inc: { quantity: po.quantity },
      }).orFail();
      return Movement.create({
        packId: po.packId,
        delta: po.quantity,
        reason: "Goods received " + po.invoice,
      });
    }
    case "supplierPayment": {
      const paid = int.positive().parse(b.amount) * 100;
      return SupplyOrder.findOneAndUpdate(
        {
          _id: id.parse(b.id),
          $expr: { $gte: [{ $subtract: ["$cost", "$paid"] }, paid] },
        },
        { $inc: { paid } },
      ).orFail();
    }
    default:
      fail("Unknown operation");
  }
}
