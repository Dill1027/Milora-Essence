import { fail } from "../utils/core.js";
export const roles = {
  Owner: [
    "Dashboard",
    "Reports",
    "Products",
    "Inventory",
    "Purchases",
    "Orders",
    "Payments",
    "KOKO",
    "Customers",
    "Marketing",
    "Delivery",
    "Content",
    "Settings",
    "Team",
    "Audit",
  ],
  Manager: [
    "Products",
    "Inventory",
    "Purchases",
    "Orders",
    "Customers",
    "Marketing",
    "Delivery",
  ],
  Inventory: ["Inventory", "Purchases"],
  Processing: ["Orders", "Delivery"],
  Content: ["Content"],
};
export function access(u) {
  if (u?.role !== "ADMIN") return [];
  if (!u.staffRole || u.staffRole === "Owner") return roles.Owner;
  return u.permissions ?? roles[u.staffRole] ?? [];
}
export const allowed = (u, key) => access(u).includes(key);
export const requireAccess = (key) => (req, res, next) => {
  if (!allowed(req.user, key)) fail("Permission required", 403);
  next();
};
const actions = {
  Products: "product bulk import brand category family",
  Inventory: "bottle adjust supply",
  Purchases: "supplier purchase receive supplierPayment",
  Orders: "order manual orderNotes",
  Payments: "settlement refund",
  Customers: "user customer",
  Marketing: "coupon removeCoupon review unsubscribe banner removeBanner",
  Delivery: "zone removeZone",
  KOKO: "koko",
  Content: "page homepage media archiveMedia seo",
  Settings: "settings logo",
  Team: "staff",
};
export function checkAction(user, action, b) {
  if (action === "read") return;
  let key = Object.keys(actions).find((k) =>
    actions[k].split(" ").includes(action),
  );
  if (
    action === "upload" &&
    ["Products", "Content", "Marketing", "Settings"].some((k) =>
      allowed(user, k),
    )
  )
    return;
  if (action === "order" && b.status === "Payment Verified") key = "Payments";
  if (["banner", "removeBanner"].includes(action) && allowed(user, "Content"))
    return;
  if (!key || !allowed(user, key)) fail("Permission required", 403);
}
