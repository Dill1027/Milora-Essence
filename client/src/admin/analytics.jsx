import React, { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { api, money } from "../lib";
import { Table, cash, date, day } from "./ui";
function Chart({ title, data, field, lines = false }) {
  const ChartType = lines ? LineChart : BarChart;
  return (
    <div className="panel">
      <h3>{title}</h3>
      {data.length ? (
        <ResponsiveContainer width="100%" height={235}>
          <ChartType data={data}>
            <CartesianGrid vertical={false} stroke="#eee" />
            <XAxis dataKey="name" fontSize={11} />
            <YAxis width={60} fontSize={11} />
            <Tooltip />
            {lines ? (
              <>
                <Legend />
                <Line dataKey="sales" stroke="#292928" />
                <Line dataKey="profit" stroke="#b58c41" />
              </>
            ) : (
              <Bar fill="#c9a96e" dataKey={field} radius={[5, 5, 0, 0]} />
            )}
          </ChartType>
        </ResponsiveContainer>
      ) : (
        <p className="empty">No sales recorded</p>
      )}
    </div>
  );
}
function Range({ start, end, S, E }) {
  return (
    <div className="tools">
      From
      <input
        aria-label="Start date"
        type="date"
        value={start}
        onChange={(e) => S(e.target.value)}
      />
      To
      <input
        type="date"
        aria-label="End date"
        value={end}
        onChange={(e) => E(e.target.value)}
      />
      <button
        onClick={() => {
          S("");
          E("");
        }}
      >
        All dates
      </button>
    </div>
  );
}
export function Overview({ a, go }) {
  const [start, S] = useState(""),
    [end, E] = useState(""),
    [m, M] = useState();
  useEffect(() => {
    let live = true;
    api("admin/metrics?" + new URLSearchParams({ start, end })).then(
      (x) => live && M(x),
    );
    return () => {
      live = false;
    };
  }, [start, end, a]);
  if (!m)
    return (
      <div className="animate-pulse h-64 bg-white">Calculating sales…</div>
    );
  const totals = m.totals[0] || {},
    sum = (k) => money(totals[k] || 0),
    count = (...keys) =>
      m.statuses.reduce(
        (n, s) => n + (!keys.length || keys.includes(s._id) ? s.count : 0),
        0,
      );
  const live = a.products.filter((p) => !p.archived && p.published !== false),
    stock = (p) => Math.max(0, ...p.variants.map((v) => v.stock)),
    low = live.filter((p) => stock(p) <= 3);
  const cards = {
    "Total sales": sum("sales"),
    Today: money(m.today[0]?.sales || 0),
    "This month": money(m.month[0]?.sales || 0),
    "Estimated gross profit": sum("profit"),
    Orders: count(),
    Pending: count("Pending", "Awaiting Payment", "Payment Verified"),
    Completed: count("Delivered"),
    Cancelled: count("Cancelled"),
    Customers: m.customers,
    "Active products": m.products.active,
    "Low stock": m.products.low,
    "Sold out": m.products.sold,
    Discounts: sum("discount"),
    Delivery: sum("delivery"),
    "Gateway fees": sum("fees"),
    ...Object.fromEntries(
      ["COD", "Bank", "PayHere", "KOKO"].map((k) => [
        k + " sales",
        money(m.methods.find((x) => x.name === k)?.sales || 0),
      ]),
    ),
  };
  return (
    <>
      <Range {...{ start, end, S, E }} />
      <div className="tiles">
        {Object.entries(cards).map(([k, v]) => (
          <div className="tile" key={k}>
            {k}
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="grid2">
        <Chart
          title="Daily sales and estimated gross profit"
          data={m.daily}
          lines
        />
        <Chart
          title="Monthly sales and estimated gross profit"
          data={m.monthly}
          lines
        />
        <Chart title="Best sellers · units" data={m.best} field="units" />
        <Chart title="Popular sizes · units" data={m.sizes} field="units" />
      </div>
      <Chart title="Sales by payment method" data={m.methods} field="sales" />
      <Table
        title="Recent orders"
        rows={a.orders.slice(0, 10)}
        columns={{
          Reference: "id",
          Customer: (o) => o.customer.name,
          Status: "status",
          Total: (o) => money(o.total),
        }}
        action={(o) => <button onClick={() => go("Orders", o.id)}>View</button>}
      />
      <Table
        title="Stock alerts"
        rows={low}
        columns={{ Product: "name", "Available units (smallest size)": stock }}
      />
    </>
  );
}
export function Reports({ a }) {
  const [start, S] = useState(""),
    [end, E] = useState(""),
    [group, G] = useState("Day"),
    [rows, R] = useState([]);
  const groups = [
    "Day",
    "Month",
    "Product",
    "Brand",
    "Size",
    "Customer",
    "Payment",
    "Inventory",
  ];
  useEffect(() => {
    let live = true;
    if (groups.includes(group))
      api("admin/reports?" + new URLSearchParams({ start, end, group })).then(
        (x) => live && R(x),
      );
    return () => {
      live = false;
    };
  }, [start, end, group, a]);
  const within = (r) =>
    (!start || day(r.createdAt) >= start) && (!end || day(r.createdAt) <= end);
  const custom = {
    "Bottle valuation": [
      a.bottles,
      {
        Batch: "batch",
        Product: (b) => b.product.name,
        "Remaining ml": "remaining",
        Value: (b) =>
          money(
            Math.round((b.purchase.cost * 100 * b.remaining) / b.capacity) /
              100,
          ),
      },
    ],
    "Low stock": [
      a.products.filter((p) => !p.variants.some((v) => v.stock > 3)),
      { Product: "name", SKU: "sku" },
    ],
    Wastage: [
      a.bottles.filter((b) => b.wastage),
      {
        Batch: "batch",
        Product: (b) => b.product.name,
        "Lost ml": "wastage",
        Cost: (b) =>
          money(
            Math.round((b.purchase.cost * 100 * b.wastage) / b.capacity) / 100,
          ),
      },
    ],
    Purchases: [
      a.purchases.filter(within),
      {
        Date: (p) => date(p.createdAt),
        Supplier: (p) => p.supplierId.name,
        Invoice: "invoice",
        Cost: (p) => cash(p.cost),
        Outstanding: (p) => cash(p.cost - p.paid),
      },
    ],
    "Delivery and returns": [
      a.orders.filter(within),
      {
        Order: "id",
        Status: "status",
        District: (o) => o.customer.district,
        Tracking: (o) => o.customer.tracking,
        Delivery: (o) => money(o.delivery),
      },
    ],
    "Fees and reconciliation": [
      a.orders.filter(within),
      {
        Order: "id",
        Method: (o) => o.payments[0].method,
        Status: (o) => o.payments[0].status,
        Fees: (o) => cash(o.payments[0].koko?.commission ?? o.payments[0].fee),
        Refund: (o) => cash(o.payments[0].refund),
        Settlement: (o) => cash(o.payments[0].settled),
      },
    ],
    "Estimated gross profit": [
      a.orders.filter(
        (o) =>
          within(o) &&
          o.payments[0].status === "Paid" &&
          !["Cancelled", "Returned"].includes(o.status),
      ),
      {
        Order: "id",
        Sales: (o) => money(o.total),
        Costs: (o) => money(o.cost),
        Profit: (o) =>
          cash(
            Math.round((o.total - o.delivery - o.cost - (o.tax || 0)) * 100) -
              (o.payments[0].koko?.commission ?? o.payments[0].fee ?? 0) -
              (o.payments[0].refund || 0),
          ),
      },
    ],
  };
  const [data, columns] = custom[group] || [
    rows,
    {
      Group: "name",
      [group === "Inventory" ? "Available ml" : "Net sales LKR"]: "value",
      Units: "units",
    },
  ];
  return (
    <>
      <div className="tools">
        <select value={group} onChange={(e) => G(e.target.value)}>
          {[...groups, ...Object.keys(custom)].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {!["Inventory", "Wastage", "Bottle valuation", "Low stock"].includes(
        group,
      ) && <Range {...{ start, end, S, E }} />}
      <Table key={group} title={group} rows={data} columns={columns} />
      <p>
        Gross profit estimates exclude overhead and supplier liabilities.
        Inventory and wastage show current balances.
      </p>
    </>
  );
}
