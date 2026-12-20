import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import dotenv from "dotenv";
dotenv.config({ path: "server/.env" });
import { chromium } from "playwright";
import crypto from "node:crypto";
const url = new URL(process.env.MONGODB_URI);
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.endsWith("_dev")
)
  throw Error("Local development database required");
const schema = "qa_" + crypto.randomUUID().replaceAll("-", "") + "_dev";
url.pathname = "/" + schema;
const origin = "http://localhost:5189",
  backend = "http://localhost:4189";
Object.assign(process.env, {
  MONGODB_URI: String(url),
  JWT_SECRET: crypto.randomBytes(32).toString("hex"),
  PORT: "4189",
  ORIGIN: origin,
  BACKEND: backend,
  DEV_MAIL_DIR: mkdtempSync(join(tmpdir(), "milora-")),
  SMTP_URL: "",
  PAYHERE_SECRET: "test",
  PAYHERE_ID: "test",
});
const { connect, disconnect } = await import("../utils/db.js");
const { User, Bottle, Movement, Hold, Pack, Payment, Order } =
  await import("../models/index.js");
const { valid, signature } = await import("../services/orders.js");
const customer = Symbol("guest"),
  keys = new Map();
let apiServer, vite, products, admin, order;
async function call(path, data, cookie = "") {
  const r = await fetch(backend + "/api/" + path, {
    headers: {
      origin,
      cookie: cookie === customer ? "" : cookie,
      "X-Key": cookie === customer ? keys.get(path.split("/")[1]) || "" : "",
      "Content-Type": "application/json",
    },
    method: data ? "POST" : "GET",
    body: JSON.stringify(data),
  });
  const body = await r.json();
  if (cookie === customer && path === "orders" && body.key)
    keys.set(body.id, body.key);
  return {
    status: r.status,
    body,
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
}
before(async () => {
  execFileSync(process.execPath, ["server/scripts/seed.js"]);
  await connect();
  apiServer = spawn(process.execPath, ["server/index.js"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  apiServer.stdout.resume();
  vite = spawn("node_modules/.bin/vite", ["--port", "5189", "--strictPort"], {
    cwd: "client",
  });
  for (let i = 0; i < 60; i++) {
    try {
      products = (await call("store")).body.products;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  assert.ok(products);
});
after(async () => {
  apiServer?.kill();
  vite?.kill();
  if (User.db.name === schema) await User.db.dropDatabase();
  await disconnect();
  rmSync(process.env.DEV_MAIL_DIR, { recursive: true, force: true });
});
const buyer = {
  name: "Test Buyer",
  email: "buyer@example.com",
  address: "Example road",
  city: "Colombo",
  district: "Colombo",
  postal: "00100",
  mobile: "0771234567",
};
test("authentication and admin isolation", async () => {
  const b = { email: buyer.email, password: crypto.randomUUID() };
  for (const action of ["register", "login", "verify"])
    assert.equal((await call("auth/" + action, b)).status, 403);
  assert.equal((await call("auth/admin-login", b)).status, 401);
  assert.equal((await call("admin")).status, 403);
  const a = { ...b, email: "admin@example.com" };
  await User.create({
    ...a,
    role: "ADMIN",
    password: await bcrypt.hash(a.password, 10),
  });
  admin = (await call("auth/admin-login", a)).cookie;
  assert.equal((await call("admin", undefined, admin)).status, 200);
});
test("admin product edit, sale pricing, coupon and forged total rejection", async () => {
  const p = products.find((p) => p.sku === "AT2");
  p.name = "Test edit";
  assert.equal(
    (await call("admin", { action: "product", data: p }, admin)).status,
    200,
  );
  const input = {
    items: [{ id: p.variants.find((v) => v.ml === 5).id, qty: 2 }],
    district: buyer.district,
    coupon: "SCENT10",
  };
  const q = (await call("quote", input)).body;
  assert.equal(q.lines[0].name, p.name);
  assert.equal(q.total, 3500 - 350 + 350);
  assert.equal(
    (
      await call("orders", {
        ...input,
        total: 1,
        customer: buyer,
        method: "COD",
      })
    ).status,
    400,
  );
});
test("concurrent competing holds, owner isolation, capture once and cancellation", async () => {
  const p = products.find((p) => p.sku === "AT1"),
    input = {
      items: [{ id: p.variants.find((v) => v.ml === 30).id, qty: 3 }],
      district: buyer.district,
    };
  const total = (await call("quote", input)).body.total;
  const results = await Promise.all(
    [1, 2].map(() =>
      call(
        "orders",
        { ...input, total, customer: buyer, method: "Bank" },
        customer,
      ),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  order = results.find((r) => r.status === 200).body.id;
  assert.equal((await call("orders/" + order)).status, 403);
  assert.equal(
    (await call("orders/" + order, undefined, customer)).status,
    200,
  );
  const change = (status) =>
    call("admin", { action: "order", data: { id: order, status } }, admin);
  assert.equal((await change("Payment Verified")).status, 400);
  assert.equal(
    (
      await call(
        "orders/" + order,
        {
          file: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        },
        customer,
      )
    ).status,
    400,
  );
  const png = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  assert.equal(
    (
      await call(
        "orders/" + order,
        { file: "data:image/png;base64," + png.toString("base64") },
        customer,
      )
    ).status,
    200,
  );
  assert.equal((await change("Payment Verified")).status, 200);
  await change("Confirmed");
  await change("Confirmed");
  const remaining = async () =>
    (await Bottle.findOne({ productId: p.id })).remaining;
  assert.equal(await remaining(), 10);
  await change("Cancelled");
  assert.equal(await remaining(), 100);
});
test("PayHere signature and amount checks", () => {
  const o = { id: "123", total: 300, payments: [{ method: "PayHere" }] },
    b = {
      merchant_id: "test",
      order_id: "123",
      payhere_amount: "300.00",
      payhere_currency: "LKR",
      status_code: "2",
      payment_id: "1",
      md5sig: signature("123", "300.00", "2"),
    };
  assert.ok(valid(b, o));
  assert.ok(!valid({ ...b, md5sig: "invalid" }, o));
  assert.ok(!valid({ ...b, payhere_amount: "1.00" }, o));
});
test("mobile guest purchase through storefront", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 840 } });
    p.setDefaultTimeout(6000);
    p.on("pageerror", console.error);
    await p.goto(origin);
    await p.locator(".hero h1").waitFor();
    assert.match(await p.title(), /Milora Essence/);
    assert.equal(
      (await p.locator(".hero h1").innerText()).replace(/\s+/g, " "),
      "Discover Luxury, One Drop at a Time.",
    );
    await p.getByText("Shop now", { exact: true }).click();
    await p.locator("article a").first().click();
    await p.getByText("5 ml", { exact: true }).click();
    await p.getByText("Add to cart").click();
    await p.getByLabel("Quantity").fill("2");
    await p.getByText("Checkout", { exact: true }).click();
    for (const [k, v] of Object.entries(buyer))
      await p.locator("main input[name=" + k + "]").fill(v);
    await p.getByText("Total LKR", { exact: false }).first().waitFor();
    await p.getByText("Submit order or enquiry").click();
    await p.locator(".invoice").waitFor();
    assert.match(await p.locator(".invoice").innerText(), /Confirmed/);
    assert.match(await p.locator(".invoice").innerText(), /Milora Essence/);
    assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
  } finally {
    await browser.close();
  }
});
test("customer account APIs are closed and public pages never show login", async () => {
  for (const path of ["account", "bag", "orders"])
    assert.equal((await call(path)).status, 404);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(5000);
    for (const path of [
      "/",
      "/account",
      "/login",
      "/register",
      "/cart",
      "/track",
    ]) {
      await p.goto(origin + path);
      await p.locator("main").waitFor();
      assert.equal(
        await p
          .locator(
            'input[type=password],a[href="/account"],a[href="/register"]',
          )
          .count(),
        0,
      );
    }
    await p.goto(origin + "/admin");
    await p.getByText("Admin login", { exact: true }).waitFor();
  } finally {
    await browser.close();
  }
});
test("expired reservation releases stock and forbids capture", async () => {
  const input = {
    items: [{ id: products[1].variants[7].id, qty: 3 }],
    district: buyer.district,
  };
  const { total } = (await call("quote", input)).body;
  const {
    body: { id, key },
  } = await call("orders", {
    ...input,
    total,
    customer: buyer,
    method: "Bank",
  });
  assert.ok(key);
  assert.equal(
    (await fetch(backend + "/api/orders/" + id + "?invoice=1")).status,
    403,
  );
  const pdf = await fetch(backend + "/api/orders/" + id + "?invoice=1", {
    headers: { "X-Key": key },
  });
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString(),
    "%PDF",
  );
  assert.equal((await call("orders/" + id)).status, 403);
  await Hold.updateOne({ orderId: id }, { expires: new Date(0) });
  assert.equal((await call("quote", input)).status, 200);
  assert.equal(
    (
      await call(
        "admin",
        { action: "order", data: { id, status: "Confirmed" } },
        admin,
      )
    ).status,
    400,
  );
});
test("signed PayHere notification is idempotent and never confirms fulfilment", async () => {
  const config = (await call("store")).body.config;
  assert.equal(
    (
      await call(
        "admin",
        { action: "settings", data: { ...config, methods: ["PayHere"] } },
        admin,
      )
    ).status,
    200,
  );
  const input = {
    items: [{ id: products[3].variants[0].id, qty: 1 }],
    district: buyer.district,
  };
  const { total } = (await call("quote", input)).body;
  const {
    body: { id },
  } = await call(
    "orders",
    { ...input, total, customer: buyer, method: "PayHere" },
    customer,
  );
  const amount = total.toFixed(2);
  const b = {
    merchant_id: "test",
    order_id: id,
    payhere_amount: amount,
    payhere_currency: "LKR",
    status_code: "2",
    payment_id: "mock-ref",
    md5sig: signature(id, amount, "2"),
  };
  const post = (body) =>
    fetch(backend + "/api/notify", {
      method: "POST",
      body: new URLSearchParams(body),
    });
  assert.equal((await post({ ...b, md5sig: "bad" })).status, 400);
  assert.equal((await post(b)).status, 200);
  assert.equal((await post(b)).status, 200);
  const o = (await call("orders/" + id, undefined, customer)).body;
  assert.equal(o.status, "Payment Verified");
  assert.equal(o.payments[0].status, "Paid");
  assert.equal(o.orderStatusHistorys.length, 2);
  assert.equal(await Movement.countDocuments({ orderId: id }), 0);
});
test("signed failed payment releases liquid and both supply bins exactly once", async () => {
  const p = products.find((p) => p.sku === "AT2");
  const input = {
    items: [{ id: p.variants.find((v) => v.ml === 5).id, qty: 2 }],
    district: buyer.district,
  };
  const { total } = (await call("quote", input)).body;
  const before = await Bottle.findOne({ productId: p.id }),
    packs = await Pack.find({ ml: { $in: [0, 5] } });
  const {
    body: { id },
  } = await call(
    "orders",
    { ...input, total, customer: buyer, method: "PayHere" },
    customer,
  );
  assert.equal(
    (await Bottle.findById(before.id)).reserved,
    before.reserved + 10,
  );
  for (const bin of packs)
    assert.equal((await Pack.findById(bin.id)).reserved, bin.reserved + 2);
  const amount = total.toFixed(2);
  const body = {
    order_id: id,
    merchant_id: "test",
    payhere_currency: "LKR",
    payhere_amount: amount,
    status_code: "-2",
    payment_id: "failed-ref",
    md5sig: signature(id, amount, "-2"),
  };
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await fetch(backend + "/api/notify", {
          method: "POST",
          body: new URLSearchParams(body),
        })
      ).status,
      200,
    );
  assert.equal((await Payment.findOne({ orderId: id })).status, "Failed");
  assert.equal((await Order.findById(id)).status, "Cancelled");
  assert.equal((await Bottle.findById(before.id)).reserved, before.reserved);
  for (const bin of packs) {
    const current = await Pack.findById(bin.id);
    assert.equal(current.reserved, bin.reserved);
    assert.equal(current.quantity, bin.quantity);
  }
});
test("aggregate paid revenue by product, date, size, brand, customer and payment method", async () => {
  const order = await Payment.findOne({ reference: "mock-ref" });
  for (const group of [
    "Day",
    "Month",
    "Product",
    "Brand",
    "Size",
    "Customer",
    "Payment",
    "Inventory",
  ]) {
    const r = await call("admin/reports?group=" + group, undefined, admin);
    assert.equal(r.status, 200);
    assert.ok(r.body.length);
    if (group !== "Inventory")
      assert.equal(
        r.body[0].value,
        (await Order.findById(order.orderId)).subtotal / 100,
      );
  }
  assert.deepEqual(
    (await call("admin/reports?group=Day&end=2000-01-01", undefined, admin))
      .body,
    [],
  );
  assert.equal(
    (await call("admin/reports?group=Customer", undefined, customer)).status,
    403,
  );
});
test("split one sale across batches and reverse without losing wastage", async () => {
  const p = products.find((p) => p.sku === "AT1");
  const run = (action, data) => call("admin", { action, data }, admin);
  const config = (await call("store")).body.config;
  await run("settings", {
    ...config,
    methods: ["COD", "Bank", "WhatsApp"],
    whatsapp: "94771234567",
  });
  const bottle = await Bottle.findOne({ productId: p.id });
  assert.equal(
    (
      await run("adjust", {
        bottleId: bottle.id,
        delta: -96,
        reason: "Wastage",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await run("bottle", {
        productId: p.id,
        batch: "extra",
        supplier: "Test",
        capacity: 20,
        cost: 4000,
      })
    ).status,
    200,
  );
  const input = {
    items: [{ id: p.variants.find((v) => v.ml === 5).id, qty: 2 }],
    district: buyer.district,
  };
  const { total } = (await call("quote", input)).body;
  const packs = await Pack.find({ ml: { $in: [0, 5] } });
  const {
    body: { id },
  } = await call(
    "orders",
    { ...input, total, customer: buyer, method: "COD" },
    customer,
  );
  assert.equal((await Bottle.findById(bottle.id)).consumed, 4);
  assert.equal((await Bottle.findOne({ batch: "extra" })).consumed, 6);
  for (const bin of packs)
    assert.equal((await Pack.findById(bin.id)).quantity, bin.quantity - 2);
  await Promise.all([
    run("order", { id, status: "Cancelled" }),
    run("order", { id, status: "Cancelled" }),
  ]);
  const original = await Bottle.findById(bottle.id);
  assert.equal(original.wastage, 96);
  assert.equal(original.remaining, 4);
  assert.equal((await Bottle.findOne({ batch: "extra" })).remaining, 20);
  for (const bin of packs)
    assert.equal((await Pack.findById(bin.id)).quantity, bin.quantity);
});
test("admin browser dashboard binds MongoDB reports and modules", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p
      .context()
      .addCookies([
        { url: origin, name: "session", value: admin.split("=")[1] },
      ]);
    await p.goto(origin + "/admin");
    await p.locator(".recharts-wrapper").first().waitFor();
    for (const label of [
      "Orders",
      "Products",
      "Inventory",
      "Customers",
      "Marketing",
      "KOKO",
      "Settings",
      "Reports",
    ]) {
      await p.getByRole("button", { name: label, exact: true }).click();
      await p.getByRole("heading", { name: label, exact: true }).waitFor();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
test("cross-origin mutations rejected even with admin cookie", async () => {
  const r = await fetch(backend + "/api/admin", {
    method: "POST",
    headers: {
      origin: "https://other.example",
      cookie: admin,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      action: "zone",
      data: { district: "Test", fee: 100 },
    }),
  });
  assert.equal(r.status, 403);
});
test("guest can buy, track delivery and review once with private key", async () => {
  const p = products.find((p) => p.sku === "AT2");
  const review = { productId: p.id, rating: "4", body: "Test review" };
  const input = {
    items: [{ id: p.variants[0].id, qty: 1 }],
    district: buyer.district,
  };
  const { total } = (await call("quote", input)).body;
  const {
    body: { id },
  } = await call(
    "orders",
    { ...input, customer: buyer, total, method: "COD" },
    customer,
  );
  for (const status of ["Processing", "Packed", "Shipped", "Delivered"]) {
    assert.equal(
      (
        await call(
          "admin",
          {
            action: "order",
            data: {
              id,
              status,
              tracking: status === "Shipped" ? "SHIP-01" : "",
            },
          },
          admin,
        )
      ).status,
      200,
    );
  }
  const o = (await call("orders/" + id, undefined, customer)).body;
  assert.equal(o.customer.tracking, "SHIP-01");
  assert.equal(o.payments[0].status, "Paid");
  assert.equal(o.cost, undefined);
  assert.equal((await Order.findById(id)).cost, 40000);
  assert.equal((await call("orders/" + id, { review }, customer)).status, 200);
  assert.equal((await call("orders/" + id, { review }, customer)).status, 400);
  const r = (await call("admin", undefined, admin)).body.reviews[0];
  await call(
    "admin",
    { action: "review", data: { id: r.id, approved: true } },
    admin,
  );
  assert.equal(
    (await call("store")).body.products.find((x) => x.id === p.id).reviews[0]
      .rating,
    4,
  );
});
test("scheduled campaigns, subscriber list, delivery overrides and audit trail", async () => {
  const manage = (action, data) => call("admin", { action, data }, admin);
  const banner = {
    title: "Campaign",
    subtitle: "Weekend",
    image: "/test.jpg",
    start: "2020-01-01",
    end: "2040-01-01",
  };
  assert.equal((await manage("banner", banner)).status, 200);
  await manage("banner", { ...banner, title: "Future", start: "2039-01-01" });
  assert.equal((await call("store")).body.banner.title, banner.title);
  await call("news", { email: buyer.email });
  await manage("zone", { district: buyer.district, fee: 123 });
  const a = (await call("admin", undefined, admin)).body;
  assert.equal(a.subscribers.length, 1);
  const input = {
    items: [{ id: products[1].variants[0].id, qty: 1 }],
    district: buyer.district,
  };
  assert.equal((await call("quote", input)).body.delivery, 123);
  await manage("removeZone", { id: a.zones[0].id });
  await manage("unsubscribe", { id: a.subscribers[0].id });
  for (const b of a.banners) await manage("removeBanner", { id: b.id });
  assert.equal((await call("store")).body.banner, null);
  assert.ok(await User.db.model("Audit").exists({ action: /removeBanner/ }));
});
test("simultaneous COD retries share one order and one set of deductions", async () => {
  const p = products.find((p) => p.sku === "AT2");
  const input = {
    items: [{ id: p.variants[0].id, qty: 1 }],
    district: buyer.district,
  };
  const { total } = (await call("quote", input)).body;
  const body = {
    ...input,
    customer: buyer,
    total,
    method: "COD",
    requestId: crypto.randomUUID(),
  };
  const before = await Bottle.findOne({ productId: p.id });
  const [a, b] = await Promise.all([
    call("orders", body),
    call("orders", body),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(a.body.id, b.body.id);
  assert.equal(a.body.key, b.body.key);
  assert.equal(
    (await Bottle.findById(before.id)).remaining,
    before.remaining - p.variants[0].ml,
  );
});
test("admin reset links are single use, password reset invalidates sessions", async () => {
  const b = { email: "reset@example.com", password: crypto.randomUUID() };
  const token = async (type) => {
    for (let retry = 0; retry < 20; retry++) {
      const dir = process.env.DEV_MAIL_DIR;
      const outbox = readdirSync(dir)
        .map((f) => readFileSync(join(dir, f), "utf8"))
        .join("");
      const m = outbox.match(
        new RegExp("reset@example.com[^]*?token=(" + type + "[a-f0-9]+)"),
      );
      if (m) return m[1];
      await new Promise((r) => setTimeout(r, 30));
    }
    throw Error("No development email");
  };
  await User.create({
    ...b,
    role: "ADMIN",
    password: await bcrypt.hash(b.password, 10),
  });
  const old = (await call("auth/admin-login", b)).cookie;
  await call("auth/forgot", { email: b.email });
  const reset = { token: await token("reset"), password: crypto.randomUUID() };
  assert.equal((await call("auth/reset", reset)).status, 200);
  assert.equal((await call("auth/reset", reset)).status, 400);
  assert.equal((await call("admin", undefined, old)).status, 403);
  assert.equal((await call("auth/admin-login", b)).status, 401);
  assert.equal(
    (
      await call("auth/admin-login", {
        email: b.email,
        password: reset.password,
      })
    ).status,
    200,
  );
});

test("KOKO stays locked even for administrators and direct checkout requests", async () => {
  const config = (await call("store")).body.config;
  assert.equal(config.koko.enabled, false);
  assert.ok(!config.methods.includes("KOKO"));
  const save = (data) => call("admin", { action: "koko", data }, admin);
  assert.equal(
    (await save({ enabled: true, preview: true, commissionBps: 250 })).status,
    400,
  );
  assert.equal(
    (await save({ enabled: false, preview: false, commissionBps: 250 })).status,
    200,
  );
  assert.equal((await call("store")).body.config.koko.preview, false);
  assert.equal(
    (await save({ enabled: false, preview: true, commissionBps: null })).status,
    200,
  );
  const input = {
    items: [
      { id: products.find((p) => p.sku === "AT2").variants[0].id, qty: 1 },
    ],
    district: buyer.district,
  };
  const { total } = (await call("quote", input)).body;
  const prior = await Hold.countDocuments();
  const result = await call("orders", {
    ...input,
    total,
    method: "KOKO",
    customer: buyer,
  });
  assert.equal(result.status, 503);
  assert.equal(await Hold.countDocuments(), prior);
  assert.equal(await Payment.countDocuments({ method: "KOKO" }), 0);
});

test("demo estimates reflect sale price, size, quantity and final checkout amount", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 850 },
    });
    page.setDefaultTimeout(5000);
    await page.goto(origin + "/shop");
    await page.locator("article .instalments").first().waitFor();
    await page.locator('article a[href="/product/coco-noir"]').click();
    const amount = () => page.locator(".pair .instalments").innerText();
    assert.match(await amount(), /233.33/);
    await page.getByText("5 ml", { exact: true }).click();
    assert.match(await amount(), /583.33/);
    await page.getByLabel("Quantity").fill("2");
    assert.match(await amount(), /1,166.67/);
    await page.getByText("Add to cart").click();
    await page.getByText("Checkout", { exact: true }).click();
    await page.locator(".pair .instalments").waitFor();
    assert.match(await amount(), /1,283.33/);
    assert.equal(await page.locator("option[value=KOKO]").isDisabled(), true);
  } finally {
    await browser.close();
  }
});

test("KOKO internal settlement rules with isolated facts, no provider protocol", async () => {
  const { transaction } = await import("../utils/db.js");
  const { reserve } = await import("../services/inventory.js");
  const { transition, quote } = await import("../services/orders.js");
  const { pendingKoko, createKokoService, kokoService } =
    await import("../services/koko.js");
  assert.equal(pendingKoko(10001, 333, "test").koko.estimatedNet, 9668);
  const p = products.find((p) => p.sku === "AT2");
  async function fixture() {
    const { lines, ...cost } = await quote({
      items: [{ id: p.variants[0].id, qty: 1 }],
      district: buyer.district,
    });
    return transaction(async () => {
      const order = await Order.create({
        ...cost,
        status: "Awaiting Payment",
        customer: buyer,
        orderItems: lines,
        orderStatusHistorys: [{ status: "Awaiting Payment" }],
      });
      await Payment.create({
        method: "KOKO",
        orderId: order.id,
        ...pendingKoko(order.total, 250, "test"),
      });
      await reserve(order);
      return {
        orderId: order.id,
        amount: order.total,
        currency: "LKR",
        environment: "test",
        reference: crypto.randomUUID(),
        outcome: "paid",
      };
    });
  }
  // Supply only application-level facts at the verification boundary, never an HTTP fixture.
  const deliver = (facts) =>
    createKokoService(
      { authenticateAndVerify: async () => facts },
      transition,
    ).receive();
  const event = await fixture();
  const payment = () => Payment.findOne({ orderId: event.orderId });
  const liquid = async () =>
    (await Bottle.findOne({ productId: p.id })).remaining;
  const before = await liquid();
  await assert.rejects(kokoService(transition).receive({}));
  await assert.rejects(kokoService(transition).start(event.orderId));
  for (const invalid of [
    { amount: event.amount + 1 },
    { currency: "USD" },
    { outcome: "unknown" },
    { orderId: "bad" },
    { environment: "production" },
  ])
    await assert.rejects(deliver({ ...event, ...invalid }));
  assert.equal(await deliver({ ...event, outcome: "pending" }), false);
  assert.equal((await payment()).status, "Pending");
  assert.equal(
    (
      await call(
        "admin",
        {
          action: "order",
          data: { id: event.orderId, status: "Payment Verified" },
        },
        admin,
      )
    ).status,
    400,
  );
  const outcomes = await Promise.all([deliver(event), deliver(event)]);
  assert.equal(outcomes.filter(Boolean).length, 1);
  assert.equal((await payment()).status, "Paid");
  assert.equal(await liquid(), before);
  await transaction(() => transition(event.orderId, "Confirmed"));
  assert.equal(await deliver(event), false);
  assert.equal(await liquid(), before - 2);
  const staff = (await call("admin", undefined, admin)).body;
  const record = staff.orders.find((o) => o.id === event.orderId).payments[0];
  assert.equal(record.koko.commission, 2625);
  assert.equal(record.koko.estimatedNet, 102375);
  for (const outcome of ["failed", "cancelled"]) {
    const item = await fixture();
    await deliver({ ...item, outcome });
    assert.equal(await deliver({ ...item, outcome }), false);
    assert.equal((await Hold.findOne({ orderId: item.orderId })).active, false);
    assert.equal(
      (await Payment.findOne({ orderId: item.orderId })).status,
      outcome === "failed" ? "Failed" : "Cancelled",
    );
  }
  const late = await fixture();
  await Hold.updateOne({ orderId: late.orderId }, { expires: new Date(0) });
  await deliver(late);
  assert.equal(
    (await Payment.findOne({ orderId: late.orderId })).status,
    "Refund due",
  );
  assert.equal(await liquid(), before - 2);
});
const manage = (action, data, cookie = admin) =>
  call("admin", { action, data }, cookie);
test("Content role, sanitized drafts, publishing, revocation and restricted records", async () => {
  const user = {
    name: "Site editor",
    email: "editor@example.com",
    staffRole: "Content",
    password: crypto.randomUUID(),
    active: true,
  };
  assert.equal((await manage("staff", user)).status, 200);
  const { cookie } = await call("auth/admin-login", user);
  assert.ok(cookie);
  const a = (await call("admin", undefined, cookie)).body;
  assert.deepEqual(a.permissions, ["Content"]);
  assert.deepEqual([a.orders, a.users, a.bottles], [[], [], []]);
  for (const k of ["audit", "staff", "supplier"]) assert.equal(a[k], undefined);
  for (const k of ["admin/reports", "admin/metrics"])
    assert.equal((await call(k, undefined, cookie)).status, 403);
  for (const k of ["order", "settings", "staff", "refund", "product"])
    assert.equal((await manage(k, {}, cookie)).status, 403);
  const page = {
    slug: "guide",
    title: "Sample guide",
    draft: "<b>Care</b><script>alert(1)</script>",
  };
  assert.equal((await manage("page", page, cookie)).status, 200);
  assert.equal((await call("store")).body.pages.guide, undefined);
  assert.equal(
    (await manage("page", { ...page, publish: true }, cookie)).status,
    200,
  );
  assert.equal((await call("store")).body.pages.guide.html, "<b>Care</b>");
  assert.equal(
    (
      await manage("staff", {
        ...user,
        id: (await User.findOne({ email: user.email })).id,
        active: false,
      })
    ).status,
    200,
  );
  assert.equal((await call("admin", undefined, cookie)).status, 403);
});
test("Custom variants, receiving once, bundle deductions and cancellation", async () => {
  const workspace = async () => (await call("admin", undefined, admin)).body;
  const save = async (action, b) => {
    const r = await manage(action, b);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  };
  const product = async (sku, ml, components = []) => {
    await save("product", {
      ...products[1],
      id: undefined,
      name: sku,
      slug: sku,
      sku,
      variants: [
        {
          sku: sku + "-single",
          enabled: true,
          ml,
          price: 2000,
          sale: null,
          components,
        },
      ],
    });
    return (await workspace()).products.find((p) => p.sku === sku);
  };
  const single = await product("sample-seven", 7);
  await save("adjust", { ml: 7, delta: 10, reason: "new stock" });
  await save("purchase", {
    supplierId: (await workspace()).supplier[0].id,
    productId: single.id,
    invoice: "PO9",
    batch: "seven",
    quantity: 70,
    cost: 1000,
    orderedAt: new Date(),
  });
  const po = (await workspace()).purchases.find((p) => p.invoice === "PO9");
  const stock = async () => [
    (await Bottle.findOne({ batch: "seven" }))?.remaining,
    (await Pack.findOne({ ml: 7 })).quantity,
  ];
  assert.deepEqual(await stock(), [undefined, 10]);
  await save("receive", { id: po.id });
  assert.ok((await manage("receive", { id: po.id })).status >= 400);
  const set = await product("sample-set", 14, [
    { variantId: single.variants[0].id, qty: 2 },
  ]);
  const input = {
    items: [{ id: set.variants[0].id, qty: 2 }],
    district: buyer.district,
    method: "COD",
  };
  const { total } = (await call("quote", input)).body;
  const placed = await call("orders", { ...input, total, customer: buyer });
  assert.equal(placed.status, 200, JSON.stringify(placed.body));
  assert.deepEqual(await stock(), [42, 6]);
  await save("order", { id: placed.body.id, status: "Cancelled" });
  assert.deepEqual(await stock(), [70, 10]);
});
test("Mobile product editor opens within viewport", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 840 } });
    p.setDefaultTimeout(5000);
    await p
      .context()
      .addCookies([
        { url: origin, name: "session", value: admin.split("=")[1] },
      ]);
    await p.goto(origin + "/admin");
    await p.getByLabel("Toggle sidebar").click();
    await p.getByRole("button", { name: "Products", exact: true }).click();
    await p.getByText("Add product", { exact: true }).click();
    const box = await p.getByRole("dialog").boundingBox();
    assert.ok(box.x >= 0 && box.width + box.x <= 390);
  } finally {
    await browser.close();
  }
});
test("Staff OTP activation signs out sessions, requires fresh code and rejects replay", async () => {
  const { TOTP } = await import("otpauth");
  const user = {
    name: "Stock",
    email: "stock@example.com",
    staffRole: "Inventory",
    password: crypto.randomUUID(),
    active: true,
  };
  assert.equal((await manage("staff", user)).status, 200);
  const { cookie } = await call("auth/admin-login", user);
  const security = (action, code) =>
    call("admin/security", { password: user.password, action, code }, cookie);
  assert.match((await security("enroll")).body.qr, /^data:image\/png/);
  const account = await User.findOne({ email: user.email }).select(
    "+otpPending",
  );
  const data = Buffer.from(account.otpPending, "base64");
  const key = crypto
    .createHash("sha256")
    .update("staff-mfa:" + (process.env.MFA_SECRET || process.env.JWT_SECRET))
    .digest();
  const cipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    data.subarray(0, 12),
  );
  cipher.setAuthTag(data.subarray(12, 28));
  const otp = new TOTP({
    secret: Buffer.concat([
      cipher.update(data.subarray(28)),
      cipher.final(),
    ]).toString(),
  });
  assert.equal((await security("activate", otp.generate())).status, 200);
  assert.equal((await call("admin", undefined, cookie)).status, 403);
  assert.equal((await call("auth/admin-login", user)).status, 401);
  const code = otp.generate({ timestamp: Date.now() + 30000 });
  const current = await call("auth/admin-login", { ...user, code });
  assert.equal(current.status, 200);
  assert.equal((await call("auth/admin-login", { ...user, code })).status, 401);
  assert.equal(
    (await call("admin/audit", undefined, current.cookie)).status,
    403,
  );
  const records = await call("admin/audit?q=Security&page=1", undefined, admin);
  assert.ok(records.body.rows.some((r) => r.action === "Security activate"));
});
test("A delivered order accepts one owner return request and reports cumulative refunds", async () => {
  const user = await User.findOne({ email: buyer.email });
  const delivered = await Order.findOne({
    userId: user.id,
    status: "Delivered",
  });
  const path = "orders/" + delivered.id;
  const data = { returnReason: "Damaged parcel" };
  assert.equal((await call(path, data)).status, 403);
  assert.equal((await call(path, data, customer)).status, 200);
  assert.equal((await call(path, data, customer)).status, 409);
  assert.ok(
    (await call("admin", undefined, admin)).body.alerts.some(
      (x) =>
        x.title.startsWith("Return requested") && x.search === delivered.id,
    ),
  );
  const revenue = async () =>
    (await call("admin/metrics", undefined, admin)).body.totals[0].sales;
  const before = await revenue();
  const refund = {
    id: delivered.id,
    amount: 100,
    reason: "Reconciled partial refund",
  };
  assert.equal((await manage("refund", refund)).status, 200);
  assert.equal((await manage("refund", refund)).status, 400);
  assert.equal(await revenue(), before - 100);
});
test("Christmas offer expires at Sri Lankan midnight", async () => {
  const { currentSale } = await import("../services/requirements.js");
  const v = { sale: 650000, saleThrough: "2026-12-25" };
  assert.equal(currentSale(v, Date.parse("2026-12-25T18:29:59Z")), 650000);
  assert.equal(currentSale(v, Date.parse("2026-12-25T18:30:00Z")), null);
});
