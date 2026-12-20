import React from "react";
import { useState } from "react";
import { Images, useDesk } from "./admin/ui";
import { money, Form } from "./lib";
export function ProductEditor({ data, save }) {
  const { a } = useDesk();
  const [extra, X] = useState(""),
    [preview, V] = useState(false);

  const [p, P] = useState({ ...data, images: data.images.join("\n") });
  const bottles = a.bottles.filter((b) => b.product.id === p.id);
  const total = bottles.reduce((s, b) => s + b.capacity, 0);
  const unit = total
    ? bottles.reduce((s, b) => s + Math.round(b.purchase.cost * 100), 0) / total
    : 0;
  const list = p.images.split("\n").filter(Boolean);
  const update = (k, value) => P((prev) => ({ ...prev, [k]: value }));
  const control = (k, v, onChange, type = "text") => (
    <label key={k}>
      {k}
      <input
        value={v ?? ""}
        type={type}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
  return (
    <Form
      label="Save product"
      submit={() =>
        save({
          ...p,
          images: p.images
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        })
      }
    >
      <div className="grid sm:grid-cols-2 gap-3">
        {[
          "name",
          "brand",
          "category",
          "sku",
          "slug",
          "family",

          "description",
        ].map((k) => control(k, p[k], (v) => update(k, v)))}
        {Object.entries({
          gender: ["Men", "Women", "Unisex", "Unspecified"],
          concentration: ["EDT", "EDP", "Parfum", "Extrait", "Unspecified"],
        }).map(([k, list]) => (
          <label key={k}>
            {k}
            <select value={p[k]} onChange={(e) => update(k, e.target.value)}>
              {list.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        ))}
        {[
          "capacity",
          "longevity",
          "projection",
          "occasion",
          "time",
          "seoTitle",
          "seoDescription",
        ].map((k) =>
          control(k, p.details[k], (v) =>
            update("details", { ...p.details, [k]: v }),
          ),
        )}
        {["featured", "best", "fresh", "published", "archived"].map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={!!p[k]}
              onChange={(e) => update(k, e.target.checked)}
            />{" "}
            {k}
          </label>
        ))}
      </div>
      <label>
        Image URLs, one per line
        <textarea
          value={p.images}
          onChange={(e) => update("images", e.target.value)}
        />
      </label>
      <Images
        onAdd={(urls) => update("images", [...list, ...urls].join("\n"))}
      />
      <div className="tools">
        {list.map((x, i) => (
          <div key={i}>
            <img className="thumb" src={x} alt="" />
            <button
              type="button"
              onClick={() =>
                update(
                  "images",
                  [x, ...list.filter((_, j) => i !== j)].join("\n"),
                )
              }
            >
              {i ? "Make main" : "Main"}
            </button>
            <button
              type="button"
              onClick={() =>
                update("images", list.filter((_, j) => i !== j).join("\n"))
              }
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <div className="grid2">
        {["Top notes", "Heart notes", "Base notes"].map((k, i) =>
          control(k, p.notes.split(",")[i] || "", (x) => {
            const n = p.notes.split(",");
            n[i] = x.replaceAll(",", " / ");
            update("notes", n.join(","));
          }),
        )}
      </div>
      <label>
        Related fragrances
        <select
          multiple
          value={p.related || []}
          onChange={(e) =>
            update(
              "related",
              [...e.target.selectedOptions].map((x) => x.value),
            )
          }
        >
          {a.products
            .filter((x) => x.id !== p.id)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
      </label>
      <div className="tools">
        <input
          type="number"
          placeholder="Custom ml"
          value={extra}
          onChange={(e) => X(e.target.value)}
        />
        <button
          type="button"
          onClick={() => {
            if (
              +extra > 0 &&
              Number.isInteger(+extra) &&
              !p.variants.some((v) => v.ml === +extra)
            ) {
              update("variants", [
                ...p.variants,
                {
                  ml: +extra,
                  price: 1,
                  sale: null,
                  enabled: true,
                  sku: p.sku + "-" + extra,
                },
              ]);
              X("");
            }
          }}
        >
          Add size
        </button>
      </div>
      <p>
        Average perfume cost per ml{" "}
        {total
          ? money(Math.round(unit) / 100)
          : "unknown — receive stock first"}
      </p>
      {[
        ...new Set([
          2,
          3,
          5,
          8,
          10,
          15,
          20,
          30,
          ...p.variants.map((v) => v.ml),
        ]),
      ]
        .sort((x, y) => x - y)
        .map((ml) => {
          const v = p.variants.find((x) => x.ml === ml);
          const change = (patch) =>
            update("variants", [
              ...p.variants.filter((x) => x.ml !== ml),
              {
                ml,
                sku: p.sku + "-" + ml,
                price: 1,
                sale: null,
                ...v,
                ...patch,
              },
            ]);
          return (
            <div key={ml} className="border-b py-3">
              <label>
                <input
                  type="checkbox"
                  checked={v?.enabled || false}
                  onChange={(e) => change({ enabled: e.target.checked })}
                />{" "}
                {ml} ml
              </label>
              {v?.enabled && (
                <div className="grid grid-cols-3 gap-2">
                  {[
                    "sku",
                    "price",
                    "sale",
                    "atomizer",
                    "packaging",
                    "handling",
                  ].map((k) =>
                    control(
                      k,
                      v[k],
                      (x) =>
                        change({
                          [k]:
                            k === "sku" ? x : x ? +x : k === "sale" ? null : 0,
                        }),
                      k === "sku" ? "text" : "number",
                    ),
                  )}
                </div>
              )}
              {v?.enabled && (
                <>
                  {v.sale &&
                    control(
                      "Sale through (Sri Lanka)",
                      v.saleThrough,
                      (x) => change({ saleThrough: x }),
                      "date",
                    )}
                  <label>
                    Discovery set components
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value)
                          change({
                            components: [
                              ...(v.components || []),
                              { variantId: e.target.value, qty: 1 },
                            ],
                          });
                      }}
                    >
                      <option value="">Add fragrance…</option>
                      {a.products
                        .filter((x) => x.id !== p.id)
                        .flatMap((x) =>
                          x.variants
                            .filter((w) => w.enabled && !w.components?.length)
                            .map((w) => (
                              <option key={w.id} value={w.id}>
                                {x.name} · {w.ml} ml
                              </option>
                            )),
                        )}
                    </select>
                  </label>
                  {v.components?.map((c, i) => (
                    <div key={i} className="tools">
                      {
                        a.products.find((x) =>
                          x.variants.some((w) => w.id === c.variantId),
                        )?.name
                      }
                      <input
                        type="number"
                        min="1"
                        value={c.qty}
                        onChange={(e) =>
                          change({
                            components: v.components.map((x, j) =>
                              i === j ? { ...x, qty: +e.target.value } : x,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          change({
                            components: v.components.filter((_, j) => j !== i),
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <p>
                    {v.stock ?? 0} available · Discount{" "}
                    {money(v.price - (v.sale || v.price))}
                  </p>
                  {total && !v.components?.length && (
                    <details>
                      <summary>Estimated gross profit by method</summary>
                      {[...a.config.methods, "KOKO"].map((m) => {
                        const price = (v.sale || v.price) * 100,
                          rate =
                            m === "KOKO"
                              ? a.koko?.commissionBps
                              : a.config.fees?.[m] || 0;
                        if (rate == null)
                          return <p key={m}>{m} commission unknown</p>;
                        const fee = Math.round((price * rate) / 10000),
                          liquid = Math.round(unit * ml),
                          cost =
                            liquid +
                            ((v.atomizer || 0) +
                              (v.packaging || 0) +
                              (v.handling || 0)) *
                              100 +
                            fee;
                        return (
                          <p key={m}>
                            {m} · Liquid {money(liquid / 100)} · Fee{" "}
                            {money(fee / 100)} · Cost {money(cost / 100)} ·
                            Profit {money((price - cost) / 100)} ·{" "}
                            {price
                              ? (((price - cost) * 100) / price).toFixed(1)
                              : 0}
                            %
                          </p>
                        );
                      })}
                    </details>
                  )}
                </>
              )}
            </div>
          );
        })}
      <button type="button" onClick={() => V(!preview)}>
        Toggle preview
      </button>
      {preview && (
        <div className="panel">
          <img width="160" src={list[0]} />
          <small>{p.brand}</small>
          <h3>{p.name}</h3>
          <p>{p.description}</p>
          {p.variants
            .filter((v) => v.enabled)
            .map((v) => (
              <p key={v.ml}>
                {v.ml} ml · {money(v.sale || v.price)}
              </p>
            ))}
        </div>
      )}
    </Form>
  );
}
