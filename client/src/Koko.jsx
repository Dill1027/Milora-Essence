import React from "react";
import { useShop, money } from "./lib";

const lkr = new Intl.NumberFormat("en-LK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export function Instalments({ total }) {
  const { c } = useShop();
  if (
    !(c.koko?.enabled || c.koko?.preview) ||
    !Number.isFinite(total) ||
    total <= 0
  )
    return null;
  // Only an estimate. The provider determines allocation of any residual cents.
  const cents = Math.round(total * 100);
  return (
    <div className="instalments" aria-live="polite">
      KOKO {c.koko.preview ? "preview" : "estimate"} · 3 payments of about LKR{" "}
      {lkr.format(Math.round(cents / 3) / 100)}
    </div>
  );
}
export function KokoPanel({ data, save }) {
  const k = data.koko;
  const rows = data.orders.filter((o) => o.payments[0]?.method === "KOKO");
  const paid = rows.filter((o) => o.payments[0].status === "Paid");
  const sum = (field) =>
    money(paid.reduce((s, o) => s + o.payments[0].koko[field], 0) / 100);
  return (
    <>
      <p>
        {k.ready
          ? (k.enabled ? "Enabled" : "Disabled") + " · " + k.mode
          : "Payments locked. Merchant API documentation, branding approval and verified credentials are required."}
      </p>
      <form
        key={JSON.stringify(k)}
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            rate = f.get("rate");
          await save({
            enabled: f.has("enabled"),
            preview: f.has("preview"),
            commissionBps: rate === "" ? null : Math.round(Number(rate) * 100),
          });
        }}
      >
        <label>
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={k.enabled}
            disabled={!k.ready}
          />{" "}
          Enable KOKO payments
        </label>
        <label>
          <input type="checkbox" name="preview" defaultChecked={k.preview} />{" "}
          Show estimates in demo mode
        </label>
        <label>
          Merchant commission (%)
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            name="rate"
            defaultValue={k.commissionBps == null ? "" : k.commissionBps / 100}
          />
        </label>
        <p>
          Use the contracted percentage. Estimates apply to the charged total,
          including delivery. Changes apply to future transactions.
        </p>
        <button className="btn">Save KOKO settings</button>
      </form>
      <h3>KOKO transactions</h3>
      <p>
        Paid orders · Estimated commission {sum("commission")} · Estimated net
        revenue {sum("estimatedNet")}
      </p>
      {!rows.length && <p>No KOKO transactions yet.</p>}
      {rows.map((o) => {
        const p = o.payments[0],
          k = p.koko;
        return (
          <details key={o.id}>
            <summary>
              {o.id} · {p.status} · {money(o.total)}
            </summary>
            <p>
              {new Date(o.createdAt).toLocaleString()} · {k.environment} ·{" "}
              {p.reference || "Awaiting reference"}
            </p>
            <p>
              Estimated commission ({k.commissionBps / 100}%){" "}
              {money(k.commission / 100)} · Estimated net{" "}
              {money(k.estimatedNet / 100)}
            </p>
          </details>
        );
      })}
    </>
  );
}
