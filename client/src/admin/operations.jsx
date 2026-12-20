import React, { useState } from "react";
import { Link } from "react-router-dom";
import { api, baseURL, money, fields } from "../lib";
import { summary } from "../customer";
import {
  Table,
  Add,
  Fields,
  optional,
  num,
  pick,
  options,
  date,
  cash,
  day,
  Images,
} from "./ui";
export function Orders({ a, send }) {
  const [start, S] = useState(""),
    [end, E] = useState("");
  const choices = a.products.flatMap((p) =>
    p.variants
      .filter((v) => v.stock)
      .map((v) => [v.id, p.name + " · " + v.ml + " ml"]),
  );
  const payments = a.permissions.includes("Payments");
  return (
    <>
      <div className="tools">
        From
        <input type="date" onChange={(e) => S(e.target.value)} />
        To
        <input type="date" onChange={(e) => E(e.target.value)} />
        <Add label="Manual order">
          {(close) => <Manual {...{ a, send, choices, close }} />}
        </Add>
      </div>
      <Table
        title="Order book"
        rows={a.orders.filter(
          (o) => day(o.createdAt) >= start && (!end || day(o.createdAt) <= end),
        )}
        columns={{
          Reference: "id",
          Date: (o) => day(o.createdAt),
          Customer: (o) => o.customer.name + " · " + o.customer.mobile,
          Channel: (o) => o.source || "Web",
          Method: (o) => o.payments[0].method,
          Payment: (o) => o.payments[0].status,
          Fulfilment: "status",
          Total: (o) => money(o.total),
        }}
        filters={["Channel", "Method", "Payment", "Fulfilment"]}
        action={(o) => (
          <Add label="Details">
            {(close) => {
              const p = o.payments[0],
                b = o.customer,
                steps = (a.next[o.status] || []).filter(
                  (s) =>
                    s !== "Payment Verified" ||
                    (payments && p.method === "Bank" && p.hasReceipt),
                );
              return (
                <>
                  <h3>
                    {o.id} · {o.status}
                  </h3>
                  <p>
                    {b.name} · {b.mobile} · {b.email}
                    <br />
                    {b.address}, {b.city}, {b.district} {b.postal}
                    <br />
                    {b.notes}
                    {o.returnRequestedAt && (
                      <strong className="block">
                        Return requested {date(o.returnRequestedAt)} ·{" "}
                        {o.returnReason}
                      </strong>
                    )}
                  </p>
                  {o.orderItems.map((i, j) => (
                    <div key={j}>
                      {i.brand} {i.name} · {i.qty} × {i.ml} ml ·{" "}
                      {money(i.price)}
                    </div>
                  ))}
                  <p className="whitespace-pre-line">{summary(o)}</p>
                  <div className="tools">
                    <a
                      target="_blank"
                      href={baseURL + "/orders/" + o.id + "?invoice=1"}
                    >
                      Invoice PDF
                    </a>
                    <a
                      target="_blank"
                      href={baseURL + "/orders/" + o.id + "?packing=1"}
                    >
                      Packing slip
                    </a>
                    {payments && p.hasReceipt && (
                      <a
                        target="_blank"
                        href={baseURL + "/admin/receipt/" + p.id}
                      >
                        Open bank receipt
                      </a>
                    )}
                  </div>
                  {steps.length > 0 && (
                    <Fields
                      schema={{ status: pick(steps), tracking: optional }}
                      values={{ tracking: b.tracking }}
                      label="Update status"
                      save={async (data) => {
                        await send("order")({ ...data, id: o.id });
                        close();
                      }}
                    />
                  )}
                  <Fields
                    schema={{
                      internalNotes: { type: "textarea", optional: true },
                      tracking: optional,
                      provider: optional,
                    }}
                    values={{ ...o, tracking: b.tracking }}
                    save={async (data) => {
                      await send("orderNotes")({ ...data, id: o.id });
                      close();
                    }}
                  />
                  {o.orderStatusHistorys.map((h) => (
                    <p key={h.id || h._id}>
                      {date(h.createdAt)} · {h.status} ·{" "}
                      {a.staff?.find((u) => u.id === h.actor)?.email ||
                        h.actor ||
                        "System"}
                    </p>
                  ))}
                </>
              );
            }}
          </Add>
        )}
      />
    </>
  );
}
function Manual({ a, send, choices, close }) {
  const [lines, L] = useState([]),
    [requestId] = useState(() => crypto.randomUUID());
  return (
    <>
      <Fields
        schema={{
          variant: pick(choices),
          qty: { type: "number", min: 1, max: 100, default: 1 },
        }}
        label="Add line"
        save={(b) => L([...lines, { id: b.variant, qty: b.qty }])}
      />
      {lines.map((l, i) => (
        <button key={i} onClick={() => L(lines.filter((_, j) => i !== j))}>
          {choices.find((x) => x[0] === l.id)?.[1]} × {l.qty} · Remove
        </button>
      ))}
      <Fields
        schema={{
          source: pick(["Telephone", "WhatsApp", "In store"]),
          ...Object.fromEntries(
            fields.map((f) => [
              f,
              f === "notes" ? optional : f === "email" ? "email" : "text",
            ]),
          ),
          method: pick(
            a.config.methods.filter((m) =>
              ["Bank", "COD", "WhatsApp"].includes(m),
            ),
          ),
          coupon: optional,
        }}
        label="Review total"
        save={async (b) => {
          if (!lines.length) throw Error("Add a line first");
          const order = {
            requestId,
            customer: b,
            items: lines,
            district: b.district,
            coupon: b.coupon,
            method: b.method,
            source: b.source,
          };
          const quote = await api("quote", order);
          if (confirm(summary(quote) + "\nPlace order?")) {
            await send("manual")({ ...order, total: quote.total });
            close();
          }
        }}
      />
    </>
  );
}
export function Payments({ a, send }) {
  const rows = a.orders.map((o) => ({
    ...o.payments[0],
    customer: o.customer.name,
    total: o.total,
    orderId: o.id,
  }));
  return (
    <>
      <Table
        title="Payment transactions"
        rows={rows}
        filters={["Method", "Status", "Settlement"]}
        columns={{
          Order: "orderId",
          Customer: "customer",
          Method: "method",
          Reference: "reference",
          Gross: (r) => money(r.total),
          Fee: (r) => cash(r.koko?.commission ?? r.fee),
          Refund: (r) => cash(r.refund),
          Estimated: (r) =>
            cash(
              Math.round(r.total * 100) -
                (r.koko?.commission ?? r.fee) -
                r.refund,
            ),
          Status: "status",
          Paid: (r) => date(r.paidAt),
          Settlement: (r) => (r.settledAt ? "Reconciled" : "Open"),
          Received: (r) => cash(r.settled),
          Date: (r) => date(r.settledAt),
          "Settlement reference": "settlementRef",
        }}
        action={(p) => (
          <>
            {p.hasReceipt && (
              <a href={baseURL + "/admin/receipt/" + p.id} target="_blank">
                Receipt
              </a>
            )}
            {p.hasReceipt && p.status === "Unpaid" && (
              <button
                onClick={() =>
                  send("order")({ id: p.orderId, status: "Payment Verified" })
                }
              >
                Verify payment
              </button>
            )}
            {["Paid", "Refund due", "Refunded"].includes(p.status) && (
              <Add label="Reconcile">
                {(close) => (
                  <Fields
                    schema={{
                      amount: { ...num, step: 0.01 },
                      date: "date",
                      reference: "text",
                    }}
                    save={async (b) => {
                      await send("settlement")({ ...b, id: p.orderId });
                      close();
                    }}
                  />
                )}
              </Add>
            )}
            {["Paid", "Refund due"].includes(p.status) && (
              <Add label="Record refund">
                {(close) => (
                  <>
                    <p>
                      Record the cumulative amount already refunded externally.
                      This does not transfer money.
                    </p>
                    <Fields
                      schema={{
                        amount: { ...num, step: 0.01 },
                        reason: "text",
                      }}
                      save={async (b) => {
                        await send("refund")({ ...b, id: p.orderId });
                        close();
                      }}
                    />
                  </>
                )}
              </Add>
            )}
          </>
        )}
      />
    </>
  );
}
export function Customers({ a, send }) {
  const rows = a.users.map((u) => ({
    ...u,
    orders: a.orders.filter((o) => o.userId === u.id),
  }));
  return (
    <Table
      title="Customer accounts"
      rows={rows}
      filters={["Segment", "Status"]}
      columns={{
        Name: "name",
        Email: "email",
        Phone: (u) =>
          u.addresses.at(-1)?.data.mobile || u.orders[0]?.customer.mobile,
        Orders: (u) => u.orders.length,
        Spent: (u) =>
          cash(
            u.orders
              .filter((o) => o.payments[0].status === "Paid")
              .reduce(
                (s, o) =>
                  s + Math.round(o.total * 100) - (o.payments[0].refund || 0),
                0,
              ),
          ),
        Last: (u) => date(u.orders[0]?.createdAt),
        Segment: "segment",
        Status: (u) => (u.active ? "Active" : "Disabled"),
      }}
      action={(u) => (
        <Add label="Profile">
          {(close) => (
            <>
              <h3>{u.email}</h3>
              {u.addresses.map((x) => (
                <p key={x.id || x._id}>{Object.values(x.data).join(" · ")}</p>
              ))}
              <Fields
                schema={{
                  segment: optional,
                  internalNotes: { type: "textarea", optional: true },
                }}
                values={u}
                save={async (b) => {
                  await send("customer")({ ...b, id: u.id });
                  close();
                }}
              />
              <button
                onClick={async () => {
                  await send("user")({ id: u.id, active: !u.active });
                  close();
                }}
              >
                {u.active ? "Disable" : "Restore"} account
              </button>
              {u.orders.map((o) => (
                <p key={o.id}>
                  <Link to={"/track/" + o.id}>{o.id}</Link> · {o.status} ·{" "}
                  {money(o.total)}
                </p>
              ))}
            </>
          )}
        </Add>
      )}
    />
  );
}
export function Delivery({ a, send }) {
  const editor = (r = {}) => (
    <Add label={r.id ? "Edit" : "Add district"}>
      {(close) => (
        <Fields
          schema={{
            district: "text",
            fee: num,
            provider: optional,
            duration: optional,
            freeAt: { ...num, label: "Free from LKR (0 uses store default)" },
            codFee: num,
            cod: { type: "check", default: true, label: "Allow COD" },
            blocked: "check",
          }}
          values={{
            ...r,
            codFee: (r.codFee || 0) / 100,
            freeAt: (r.freeAt || 0) / 100,
          }}
          save={async (b) => {
            await send("zone")(b);
            close();
          }}
        />
      )}
    </Add>
  );
  return (
    <Table
      title="Delivery zones"
      rows={a.zones}
      columns={{
        District: "district",
        Fee: (r) => money(r.fee),
        Provider: "provider",
        Duration: "duration",
        COD: (r) => (r.cod === false ? "No" : "Yes"),
        Blocked: "blocked",
      }}
      action={(r) => (
        <>
          {editor(r)}
          <button onClick={() => send("removeZone")({ id: r.id })}>
            Delete
          </button>
        </>
      )}
    >
      {editor()}
    </Table>
  );
}
export function BannerManager({ a, send }) {
  return (
    <Table
      title="Campaign banners"
      rows={a.banners}
      columns={{
        Title: "title",
        Start: (r) => day(r.start),
        End: (r) => day(r.end),
      }}
      action={(r) => (
        <button onClick={() => send("removeBanner")({ id: r.id })}>
          Remove
        </button>
      )}
    >
      <Add label="Schedule banner">
        {(close) => (
          <Fields
            schema={{
              title: "text",
              subtitle: optional,
              image: "text",
              start: "date",
              end: "date",
            }}
            save={async (b) => {
              await send("banner")(b);
              close();
            }}
          />
        )}
      </Add>
    </Table>
  );
}
export function Marketing({ a, send }) {
  const coupon = (r = {}) => (
    <Add label={r.id ? "Edit" : "Create coupon"}>
      {(close) => (
        <Fields
          schema={{
            code: "text",
            kind: pick(["Percentage", "Fixed", "Free delivery"]),
            percent: { ...num, max: 100 },
            fixed: num,
            minimum: num,
            minQty: num,
            limit: { ...num, label: "Uses (0 unlimited)" },
            firstOnly: "check",
            productId: pick(options(a.products), true),
            brandId: pick(options(a.brand), true),
            categoryId: pick(options(a.category), true),
            start: "date",
            end: "date",
          }}
          values={{
            ...r,
            kind: r.kind || "Percentage",
            fixed: (r.fixed || 0) / 100,
            minimum: (r.minimum || 0) / 100,
          }}
          save={async (b) => {
            await send("coupon")(b);
            close();
          }}
        />
      )}
    </Add>
  );
  return (
    <>
      <Table
        title="Promotions"
        rows={a.coupons}
        columns={{
          Code: "code",
          Kind: "kind",
          "%": "percent",
          Fixed: (r) => cash(r.fixed),
          Used: "used",
          Start: (r) => day(r.start),
          End: (r) => day(r.end),
        }}
        action={(r) => (
          <>
            {coupon(r)}
            <button onClick={() => send("removeCoupon")({ id: r.id })}>
              Delete
            </button>
          </>
        )}
      >
        {coupon()}
      </Table>
      <BannerManager {...{ a, send }} />
      <Table
        title="Verified purchase reviews"
        rows={a.reviews}
        filters={["State", "Flagged"]}
        columns={{
          Product: (r) => a.products.find((p) => p.id === r.productId)?.name,
          Rating: "rating",
          Review: "body",
          State: (r) =>
            r.approved ? "Published" : r.rejected ? "Rejected" : "Hidden",
          Flagged: (r) => (r.flagged ? "Yes" : "No"),
        }}
        action={(r) => (
          <Add label="Moderate">
            {(close) => (
              <Fields
                schema={{
                  state: pick(["Published", "Hidden", "Rejected"]),
                  flagged: "check",
                  reply: { type: "textarea", optional: true },
                }}
                values={{
                  ...r,
                  state: r.approved
                    ? "Published"
                    : r.rejected
                      ? "Rejected"
                      : "Hidden",
                }}
                save={async (b) => {
                  await send("review")({
                    id: r.id,
                    approved: b.state === "Published",
                    rejected: b.state === "Rejected",
                    flagged: b.flagged,
                    reply: b.reply,
                  });
                  close();
                }}
              />
            )}
          </Add>
        )}
      />
      <Table
        title="Subscribers"
        rows={a.subscribers}
        columns={{ Email: "email", Since: (r) => day(r.createdAt) }}
        action={(r) => (
          <button onClick={() => send("unsubscribe")({ id: r.id })}>
            Unsubscribe
          </button>
        )}
      />
    </>
  );
}
