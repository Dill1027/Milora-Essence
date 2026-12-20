import {
  Audit,
  Brand,
  Category,
  Supplier,
  Family,
  Bottle,
  Pack,
  Movement,
  Review,
  User,
  Coupon,
  Subscriber,
  Zone,
  Banner,
  Page,
  Media,
  SupplyOrder,
  Session,
  Purchase,
} from "../models/index.js";
import { plain, settings } from "../utils/core.js";
import { access, roles } from "../middleware/permissions.js";
import { orders, next } from "./orders.js";
import { catalogue } from "./catalogue.js";
import { kokoConfig } from "./koko.js";
export async function workspace(user, sid) {
  const permissions = access(user),
    can = (...keys) => keys.some((k) => permissions.includes(k));
  const a = {
    permissions,
    next,
    roles: can("Team") ? roles : undefined,
    sid,
    sessions: await Session.find({
      userId: user.id,
      expires: { $gt: new Date() },
    }),
    config: await settings(),
    orders: [],
    products: [],
    packs: [],
    bottles: [],
    users: [],
    history: [],
    alerts: [],
  };
  if (!can("Settings"))
    a.config = {
      methods: a.config.methods,
      fees: can("Products") ? a.config.fees : undefined,
      announcement: a.config.announcement,
      home: a.config.home,
      demo: a.config.demo,
    };
  if (
    can(
      "Products",
      "Inventory",
      "Purchases",
      "Marketing",
      "Orders",
      "Content",
      "Dashboard",
      "Reports",
    )
  ) {
    a.products = await catalogue(true);
    a.brand = await Brand.find().sort({ position: 1 });
    a.category = await Category.find().sort({ position: 1 });
    a.families = await Family.find();
    if (!can("Products", "Inventory", "Purchases", "Reports"))
      for (const p of a.products)
        for (const v of p.variants) {
          delete v.packaging;
          delete v.handling;
          delete v.atomizer;
        }
  }
  if (can("Orders", "Customers", "Payments", "KOKO", "Reports", "Dashboard")) {
    a.orders = await orders({}, true);
    if (!can("Orders", "Customers", "Payments", "Reports", "Dashboard"))
      a.orders = a.orders.filter((o) => o.payments[0].method === "KOKO");
    if (!can("Orders", "Payments", "Customers"))
      for (const o of a.orders)
        o.customer = can("Reports")
          ? { district: o.customer.district, tracking: o.customer.tracking }
          : {};
    if (!can("Orders"))
      for (const o of a.orders) {
        delete o.internalNotes;
        delete o.returnReason;
      }
    if (!can("Payments", "Reports", "Dashboard", "KOKO"))
      for (const o of a.orders) {
        delete o.cost;
        for (const p of o.payments) {
          delete p.refundNote;
          delete p.reference;
          delete p.fee;
          delete p.koko;
          delete p.settled;
          delete p.settlementRef;
          p.paymentReceipts = [];
        }
      }
  }
  if (can("Customers"))
    a.users = await User.find({ role: "CUSTOMER" }).select(
      "email name active verified addresses segment internalNotes createdAt",
    );
  if (can("Team"))
    a.staff = await User.find({ role: "ADMIN" }).select(
      "name email active staffRole permissions otpEnabled",
    );

  if (can("Inventory", "Purchases", "Products", "Reports")) {
    const bottles = await Bottle.find()
      .populate("productId")
      .populate({ path: "purchaseId", populate: "supplierId" });
    a.bottles = bottles.map((b) => ({
      ...plain(b),
      product: b.productId,
      available: b.remaining - b.reserved,
      purchase: {
        supplier: b.purchaseId.supplierId,
        cost: b.purchaseId.cost / 100,
      },
    }));
    a.packs = await Pack.find().sort({ ml: 1 });
    a.history = await Movement.find().sort({ createdAt: -1 });
    a.supplier = await Supplier.find();
    a.purchases = await SupplyOrder.find()
      .populate("supplierId")
      .sort({ createdAt: -1 });
  }
  if (can("Marketing", "Content")) a.banners = await Banner.find();
  if (can("Marketing")) {
    a.subscribers = await Subscriber.find();
    a.reviews = await Review.find();
    a.coupons = await Coupon.find();
  }
  if (can("Delivery", "Orders"))
    a.zones = (await Zone.find()).map((x) => ({
      ...plain(x),
      fee: x.fee / 100,
    }));
  if (can("KOKO", "Products")) a.koko = await kokoConfig();
  if (can("Content")) {
    a.pages = await Page.find();
    a.media = await Media.find({ archived: { $ne: true } });
  }
  const alert = (tab, title, item, search) => {
    if (can(tab))
      a.alerts.push({
        tab,
        title,
        search,
        at: item.updatedAt || item.createdAt,
      });
  };
  for (const o of a.orders) {
    const p = o.payments[0];
    alert("Orders", o.status + " order · " + o.customer.name, o, o.id);
    if (o.returnRequestedAt && o.status === "Delivered")
      alert(
        "Orders",
        "Return requested · " + o.customer.name,
        { createdAt: o.returnRequestedAt },
        o.id,
      );
    if (p.status !== "Unpaid" || p.hasReceipt)
      alert(
        "Payments",
        p.method +
          " · " +
          (p.hasReceipt && p.status === "Unpaid" ? "Review receipt" : p.status),
        p,
        o.id,
      );
  }
  for (const p of a.products)
    if (!p.archived && !p.variants.some((v) => v.stock > 3))
      alert(
        "Inventory",
        (p.variants.some((v) => v.stock) ? "Low stock · " : "Sold out · ") +
          p.name,
        p,
        p.name,
      );
  for (const p of a.packs)
    if (p.quantity - p.reserved <= (p.threshold ?? 5))
      alert(
        "Inventory",
        "Low supplies · " + (p.label || p.ml + " ml"),
        p,
        p.label || String(p.ml),
      );
  for (const r of a.reviews || [])
    if (!r.approved && !r.rejected)
      alert("Marketing", "Review pending", r, r.body);
  a.alerts.sort((a, b) => new Date(b.at) - new Date(a.at));
  a.unread = a.alerts.filter(
    (x) => !user.lastRead || new Date(x.at) > user.lastRead,
  ).length;
  return a;
}
