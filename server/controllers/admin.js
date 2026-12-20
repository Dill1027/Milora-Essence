import { v2 as cloud } from "cloudinary";
import { z } from "zod";
import {
  Audit,
  Brand,
  Category,
  Supplier,
  Bottle,
  Pack,
  Movement,
  Review,
  User,
  Coupon,
  Subscriber,
  Zone,
  Banner,
  Payment,
} from "../models/index.js";
import { transaction } from "../utils/db.js";
import { plain, settings, saveSettings, fail, env } from "../utils/core.js";
import { upload } from "../utils/image.js";
import { id, field } from "../validators/index.js";
import { orders, transition, next, notifyOrder } from "../services/orders.js";
import { site, content } from "../services/content.js";
import { operations } from "../services/operations.js";
import { merchandise } from "../services/merchandise.js";
import { adjust, purchase } from "../services/inventory.js";
import { catalogue, saveProduct } from "../services/catalogue.js";
import { kokoConfig, configureKoko } from "../services/koko.js";
import { report } from "../services/reports.js";
import { workspace } from "../services/workspace.js";
import { staff } from "../services/security.js";
import { checkAction } from "../middleware/permissions.js";
import { analytics } from "../services/analytics.js";
export async function audit(req, res) {
  const { q, page, sort } = z
    .object({
      q: z.string().max(100).default(""),
      page: z.coerce.number().int().min(1).max(100000).default(1),
      sort: z.enum(["newest", "oldest"]).default("newest"),
    })
    .parse(req.query);
  const direction = sort === "newest" ? -1 : 1;
  const filter = q
    ? { action: { $regex: q.replace(/[^a-z0-9 ]/gi, "\\$&"), $options: "i" } }
    : {};
  const rows = await Audit.find(filter)
    .sort({ createdAt: direction, _id: direction })
    .skip((page - 1) * 20)
    .limit(21)
    .populate("userId", "email");
  res.json({ more: rows.length > 20, rows: rows.slice(0, 20) });
}
function activity(action, data, changed) {
  const target =
    [data.id, data.bottleId, changed?.id].find(
      (x) => typeof x === "string" && /^[a-f0-9]{24}$/.test(x),
    ) || "";
  let detail = "";
  if (action === "product")
    detail = JSON.stringify({
      archived: data.archived,
      prices: data.variants.map((v) => [v.ml, v.price, v.sale]),
    });
  if (action === "order") detail = data.status;
  if (action === "adjust") detail = String(Number(data.delta));
  if (action === "page")
    detail =
      data.slug +
      " " +
      (data.publish ? "publish" : data.unpublish ? "unpublish" : "draft");
  if (action === "bulk")
    detail = data.key + " " + data.value + " " + data.ids.join(",");
  if (action === "staff")
    detail = data.staffRole + " " + (data.active ? "active" : "disabled");
  if (["refund", "settlement", "supplierPayment"].includes(action))
    detail = String(Number(data.amount));
  return [action, target, detail].filter(Boolean).join(" ");
}
export async function metrics(req, res) {
  res.json(await analytics(req.query));
}
export async function dashboard(req, res) {
  res.json(await workspace(req.user, req.sid));
}
export async function receipt(req, res) {
  const p = await Payment.findOne({
    _id: id.parse(req.params.id),
    hasReceipt: true,
  })
    .select("+receipt")
    .orFail();
  res.type("image/jpeg").send(p.receipt);
}
export async function reports(req, res) {
  res.json(await report(req.query));
}
const amount = z.coerce.number().int().min(0).max(1000000);
async function manage(action, b, actor) {
  switch (action) {
    case "page":
    case "homepage":
    case "media":
    case "archiveMedia":
      return content(action, b);

    case "manual":
    case "refund":
    case "settlement":
    case "customer":
    case "orderNotes":
    case "review":
    case "zone":
    case "coupon":
      return operations(action, b, actor);
    case "staff":
      return staff(b, actor);
    case "read":
      return User.updateOne({ _id: actor }, { lastRead: new Date() });

    case "brand":
    case "category":
    case "supplier":
    case "family":
    case "bulk":
    case "import":
    case "seo":
    case "supply":
    case "purchase":
    case "receive":
    case "supplierPayment":
      return merchandise(action, b);
    case "product":
      return saveProduct(b);
    case "order":
      return transition(
        id.parse(b.id),
        field.parse(b.status),
        undefined,
        b.tracking,
        actor,
      );
    case "user":
      return User.findOneAndUpdate(
        { _id: id.parse(b.id), role: "CUSTOMER" },
        { $set: { active: z.boolean().parse(b.active) }, $inc: { version: 1 } },
      ).orFail();
    case "bottle":
      return purchase(b);
    case "adjust":
      return adjust(b);
    case "koko":
      return configureKoko(b);
    case "settings": {
      const previous = await settings();
      return saveSettings({ ...previous, ...site.parse(b) });
    }
    case "logo":
      return saveSettings({ ...(await settings()), logo: b, invoiceLogo: b });
    case "banner": {
      const start = b.start ? z.coerce.date().parse(b.start) : new Date(),
        end = b.end ? z.coerce.date().parse(b.end) : new Date("9999-01-01");
      if (end <= start) fail("Invalid campaign window");
      return Banner.create({
        title: field.parse(b.title),
        subtitle: z.string().max(80).optional().parse(b.subtitle),
        image: z
          .string()
          .regex(/^(https:\/\/|\/[\w-])/)
          .parse(b.image),
        start,
        end,
      });
    }
    case "removeZone":
      return Zone.findByIdAndDelete(id.parse(b.id)).orFail();
    case "removeCoupon":
      return Coupon.findByIdAndDelete(id.parse(b.id)).orFail();
    case "unsubscribe":
      return Subscriber.findByIdAndDelete(id.parse(b.id)).orFail();
    case "removeBanner":
      return Banner.findByIdAndDelete(id.parse(b.id)).orFail();
    default:
      fail("Unknown operation");
  }
}
export async function change(req, res) {
  const action = field.parse(req.body.action);
  let data = req.body.data,
    result = true;
  checkAction(req.user, action, data);
  if (["logo", "upload"].includes(action)) {
    const jpg = await upload(data);
    data = "data:image/jpeg;base64," + jpg.bytes.toString("base64");
    if (action === "upload") {
      if (!env.CLOUDINARY_URL) fail("Configure Cloudinary or use image URLs");
      result = (await cloud.uploader.upload(data, { resource_type: "image" }))
        .secure_url;
    }
  }
  let manual;
  const changed = await transaction(async () => {
    const changed =
      action === "upload" ? true : await manage(action, data, req.user.id);
    if (action === "manual") {
      manual = changed;
      result = { id: changed.id };
    }
    if (action === "order" && !changed) return false;
    await Audit.create({
      userId: req.user.id,
      action: activity(action, data || {}, changed),
    });
    return true;
  });
  res.json(result);
  if (manual && !manual.replay)
    void notifyOrder(manual.id, manual.key).catch(() =>
      console.warn("Order notification failed"),
    );
  if (changed && action === "order")
    void notifyOrder(data.id).catch(() =>
      console.warn("Order notification failed"),
    );
}
