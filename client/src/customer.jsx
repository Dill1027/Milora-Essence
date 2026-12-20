import { Instalments } from "./Koko";
import React from "react";
import { http } from "./lib";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { api, cached, fields, Form, money, useShop, Upload } from "./lib";
export const summary = (o) =>
  (o.duration ? "Estimated delivery " + o.duration + "\n" : "") +
  "Subtotal " +
  money(o.subtotal) +
  "\nDelivery " +
  money(o.delivery) +
  "\nDiscount \u2212" +
  money(o.discount) +
  (o.tax ? "\nTax " + money(o.tax) : "") +
  "\nTotal " +
  money(o.total);
function Bag() {
  const [requestId] = useState(() => crypto.randomUUID());
  const { c, cart, setCart, products, nav, page, reload, T } = useShop(),
    [method, changeMethod] = useState(c.methods[0]),
    [coupon, C] = cached("coupon", ""),
    [district, D] = useState(""),
    [quote, S] = useState();
  const checking = page === "checkout",
    input = { items: cart, coupon, district, method };
  useEffect(() => {
    let active = true;
    S(null);
    if (cart.length)
      api("quote", input)
        .then((v) => active && S(v))
        .catch((e) => active && S({ error: e.message }));
    return () => {
      active = false;
    };
  }, [cart, coupon, district, method]);
  if (!cart.length)
    return (
      <section>
        Your bag is empty. <Link to="/shop">Shop fragrances</Link>
      </section>
    );
  return (
    <section className="pair">
      <div>
        <h2>{checking ? "Order summary" : "Shopping cart"}</h2>
        {cart.map((item, j) => {
          const p = products.find((p2) =>
            p2.variants.some((v) => v.id === item.id),
          );
          const change = (patch) =>
            setCart(cart.map((v, k) => (k === j ? { ...v, ...patch } : v)));
          return (
            <div className="line" key={j}>
              {p && (
                <>
                  <img width="66" src={p.images[0]} />
                  <div>
                    {p.name}
                    <select
                      aria-label="Size"
                      value={item.id}
                      onChange={(e) => change({ id: e.target.value })}
                    >
                      {p.variants.map((v) => (
                        <option value={v.id} disabled={!v.stock} key={v.id}>
                          {v.ml} ml · {money(v.sale ?? v.price)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    aria-label="Quantity"
                    type="number"
                    min="1"
                    value={item.qty}
                    onChange={(e) => change({ qty: +e.target.value })}
                  />
                </>
              )}
              <button onClick={() => setCart(cart.filter((_, k) => k !== j))}>
                Remove
              </button>
            </div>
          );
        })}
        <label>
          Coupon
          <input value={coupon} onChange={(e) => C(e.target.value)} />
        </label>
        <p className="whitespace-pre-line">
          {quote?.error || (quote ? summary(quote) : "Calculating\u2026")}
        </p>
        {!checking && quote?.total != null && (
          <Link className="btn" to="/checkout">
            Checkout
          </Link>
        )}
      </div>
      {checking && (
        <div>
          <h2>Delivery</h2>
          <div
            onChange={(e) => {
              if (e.target.name === "district") D(e.target.value);
            }}
          >
            <Form
              fields={fields}
              label="Submit order or enquiry"
              submit={async (b) => {
                if (quote?.total == null || b.district !== district)
                  return T("Wait for a valid order total");
                const r = await api("orders", {
                  ...input,
                  requestId,
                  customer: b,
                  method: b.method,
                  total: quote.total,
                });
                if (r.key) localStorage.setItem(r.id, r.key);
                setCart([]);
                C("");
                nav("/track/" + r.id);
                reload();
              }}
            >
              <label>
                Payment
                <select
                  required
                  name="method"
                  value={method}
                  onChange={(e) => changeMethod(e.target.value)}
                >
                  {c.methods.map((m) => (
                    <option key={m} value={m}>
                      {m === "WhatsApp"
                        ? "WhatsApp enquiry only"
                        : m === "COD"
                          ? "Cash on delivery"
                          : m}
                    </option>
                  ))}
                  {c.koko?.preview && (
                    <option disabled value="KOKO">
                      KOKO · Preview only, unavailable
                    </option>
                  )}
                </select>
              </label>
              <Instalments total={quote?.total} />
              <p>
                Unconfirmed orders expire after 30 minutes. Use 07XXXXXXXX and a
                five-digit postal code.
              </p>
            </Form>
          </div>
        </div>
      )}
    </section>
  );
}
async function download(id) {
  const r = await http.get("orders/" + id + "?invoice=1", {
    responseType: "blob",
    headers: { "X-Key": localStorage.getItem(id) || "" },
  });

  const link = document.createElement("a");
  link.href = URL.createObjectURL(r.data);
  link.download = "INV-" + id + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3e4);
}
export function Invoice({ o }) {
  const { c } = useShop(),
    p = o.payments[0],
    b = o.customer;
  return (
    <div className="invoice">
      {c.logo && <img width="90" src={c.logo} />}
      <h3>
        {c.name} · Invoice INV-{o.id}
      </h3>
      <p>
        Order {o.id} · {o.status}
        <br />
        {b.name} · {b.mobile} · {b.email}
        <br />
        {b.address}, {b.city}, {b.district} {b.postal}
        <br />
        {b.notes}
      </p>
      {o.orderItems.map((i, j) => (
        <div key={j}>
          {i.brand} {i.name} · {i.ml} ml × {i.qty} @ {money(i.price)}
        </div>
      ))}
      <p className="whitespace-pre-line">{summary(o)}</p>
      {p.method} · {p.status}
      <p>Tracking {b.tracking}</p>
      {o.orderStatusHistorys.map((h) => (
        <div key={h.id}>
          {new Date(h.createdAt).toLocaleString()} · {h.status}
        </div>
      ))}
      <button className="btn" onClick={() => window.print()}>
        Print
      </button>{" "}
      <button className="btn" onClick={() => download(o.id)}>
        Download PDF
      </button>
    </div>
  );
}
function Track() {
  const [error, setError] = useState("");
  const { id, c, nav, T } = useShop(),
    [o, O] = useState(),
    key = location.hash.slice(1) || localStorage.getItem(id) || "",
    load = () => api("orders/" + id, void 0, key).then(O);
  useEffect(() => {
    if (id)
      load()
        .then(() => {
          if (key) localStorage.setItem(id, key);
        })
        .catch((e) => setError(e.message));
  }, [id]);
  if (!id)
    return (
      <section>
        <h2>Track order</h2>
        <Form
          fields={["reference"]}
          label="Track"
          submit={(b) => nav("/track/" + encodeURIComponent(b.reference))}
        />
      </section>
    );
  if (error)
    return (
      <section>
        {error} · <Link to="/track">Try another reference</Link>
      </section>
    );
  if (!o) return <section>Checking order access…</section>;
  const p = o.payments[0],
    message = [
      c.name + " \xB7 Order enquiry only \xB7 " + id,
      ...o.orderItems.map(
        (i) =>
          i.name + " " + i.ml + " ml \xD7 " + i.qty + " @ " + money(i.price),
      ),
      summary(o),
    ].join("\n");
  return (
    <section>
      <h2>{c.name}</h2>
      <p className="signature">{c.tagline}</p>
      <Invoice o={o} />
      {o.status === "Delivered" &&
        key &&
        [...new Map(o.orderItems.map((i) => [i.productId, i])).values()].map(
          (i) => (
            <details key={i.productId}>
              <summary>Review {i.name}</summary>
              <Form
                fields={["rating", "body"]}
                label="Submit review"
                submit={async (b) => {
                  await api(
                    "orders/" + id,
                    { review: { ...b, productId: i.productId } },
                    key,
                  );
                  T("Review submitted for moderation");
                }}
              />
            </details>
          ),
        )}
      {o.status === "Delivered" &&
        key &&
        (o.returnRequestedAt ? (
          <p>Return request received</p>
        ) : (
          <Form
            fields={["returnReason"]}
            label="Request a return"
            submit={async (data) => {
              await api("orders/" + id, data, key);
              await load();
            }}
          />
        ))}
      {p.method === "WhatsApp" && o.status === "Pending" && (
        <a
          className="btn"
          href={
            "https://wa.me/" +
            c.whatsapp +
            "?text=" +
            encodeURIComponent(message)
          }
        >
          Send WhatsApp enquiry
        </a>
      )}
      {p.method === "Bank" && o.status === "Awaiting Payment" && (
        <div>
          {c.bank}
          {p.paymentReceipts.length ? (
            " Receipt submitted"
          ) : (
            <Upload
              onFile={async (file) => {
                await api("orders/" + id, { file }, key);
                load();
              }}
            />
          )}
        </div>
      )}
      {o.gateway && (
        <form method="post" action={o.gateway.url}>
          {Object.entries(o.gateway.fields).map(([k, v]) => (
            <input type="hidden" key={k} name={k} value={String(v)} />
          ))}
          <button className="btn">Pay with PayHere</button>
        </form>
      )}
    </section>
  );
}
export default function Customer() {
  const { page, id, nav, reload, T } = useShop();
  if (["cart", "checkout"].includes(page)) return <Bag />;
  if (page === "track") return <Track />;
  if (page !== "admin")
    return (
      <section>
        <h1>Page unavailable</h1>
        <Link to="/shop">Shop fragrances</Link> ·{" "}
        <Link to="/track">Track order</Link>
      </section>
    );
  if (["forgot", "reset"].includes(id))
    return (
      <section className="max-w-xl mx-auto">
        <h1>Admin password recovery</h1>
        <Form
          fields={[id === "forgot" ? "email" : "password"]}
          label={id === "forgot" ? "Send reset link" : "Reset password"}
          submit={async (b) => {
            await api("auth/" + id, {
              ...b,
              token: new URLSearchParams(location.search).get("token"),
            });
            T(id === "forgot" ? "Check your staff email" : "Password updated");
            nav("/admin");
          }}
        />
        <Link to="/admin">Back to admin login</Link>
      </section>
    );
  return (
    <section className="max-w-xl mx-auto">
      <small>Milora Essence · Staff access</small>
      <h1>Admin login</h1>
      <Form
        fields={["email", "password"]}
        label="Open dashboard"
        submit={async (b) => {
          await api("auth/admin-login", b);
          await reload();
        }}
      >
        <label>
          Authenticator code (if enabled)
          <input name="code" inputMode="numeric" autoComplete="one-time-code" />
        </label>
      </Form>
      <Link to="/admin/forgot">Forgot password?</Link>
    </section>
  );
}
