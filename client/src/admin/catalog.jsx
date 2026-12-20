import React, { useState } from "react";
import Papa from "papaparse";
import { api, money } from "../lib";
import {
  Table,
  Add,
  Fields,
  Images,
  optional,
  num,
  pick,
  options,
  date,
  day,
  cash,
  csv,
  Popup,
} from "./ui";
import { ProductEditor } from "../editor";
const blank = {
  name: "",
  brand: "",
  category: "Perfume",
  family: "",
  gender: "Unisex",
  concentration: "EDP",
  description: "",
  notes: "",
  details: {},
  sku: "",
  slug: "",
  featured: false,
  best: false,
  fresh: true,
  archived: false,
  published: false,
  images: [],
  variants: [],
};
function Named({ rows, kind, send }) {
  const editor = (r = {}) => (
    <Add label={r.id ? "Edit" : "Add " + kind}>
      {(close) => (
        <Fields
          schema={{
            name: "text",
            ...(kind === "supplier"
              ? {
                  email: { type: "email", optional: true },
                  phone: optional,
                  address: optional,
                }
              : {
                  image: optional,
                  description: optional,
                  position: num,
                  active: { type: "check", default: true },
                  ...(kind === "brand"
                    ? { featured: "check" }
                    : kind === "category"
                      ? { navigation: "check" }
                      : {}),
                }),
          }}
          values={r}
          save={async (b) => {
            await send(kind)({ ...b, id: r.id });
            close();
          }}
        >
          {kind !== "supplier" &&
            ((setValue) => (
              <Images
                multiple={false}
                onAdd={(urls) =>
                  setValue("image", urls[0], { shouldDirty: true })
                }
              />
            ))}
        </Fields>
      )}
    </Add>
  );
  return (
    <Table
      title={kind + " directory"}
      rows={rows}
      columns={{
        Name: "name",
        ...(kind === "supplier"
          ? { Email: "email", Phone: "phone", Address: "address" }
          : {
              Description: "description",
              Position: "position",
              Active: (r) => (r.active === false ? "No" : "Yes"),
            }),
      }}
      action={editor}
    >
      {editor()}
    </Table>
  );
}
export function Products({ a, send }) {
  const [p, P] = useState(),
    [ids, I] = useState([]),
    [key, K] = useState("featured"),
    [value, V] = useState("true");
  const rows = a.products.map((x) => ({
    ...x,
    state: x.archived
      ? "Archived"
      : x.published === false
        ? "Draft"
        : "Published",
  }));
  return (
    <>
      <div className="tools">
        <button className="primary" onClick={() => P(blank)}>
          Add product
        </button>
        <button
          onClick={() =>
            csv(
              "catalogue",
              rows.map(
                ({
                  name,
                  sku,
                  slug,
                  brand,
                  category,
                  family,
                  gender,
                  concentration,
                  notes,
                  description,
                  details,
                  images,
                  variants,
                  related,
                  featured,
                  fresh,
                  best,
                  published,
                  archived,
                  id,
                }) => ({
                  name,
                  sku,
                  slug,
                  brand,
                  category,
                  family,
                  gender,
                  concentration,
                  notes,
                  description,
                  details: JSON.stringify(details),
                  images: JSON.stringify(images),
                  variants: JSON.stringify(variants),
                  related: JSON.stringify(related || []),
                  featured,
                  fresh,
                  best,
                  published,
                  archived,
                  id,
                }),
              ),
            )
          }
        >
          Export catalogue CSV
        </button>
        <label>
          Import CSV
          <input
            type="file"
            accept=".csv"
            onChange={async (e) => {
              const file = e.target.files[0];
              e.target.value = "";
              if (!file) return;
              const result = Papa.parse(await file.text(), {
                header: true,
                skipEmptyLines: "greedy",
              });
              if (result.errors.length) throw Error(result.errors[0].message);
              const rows = result.data.map((r) => {
                for (const k of ["details", "images", "variants", "related"])
                  r[k] = JSON.parse(r[k] || (k === "details" ? "{}" : "[]"));
                for (const k of [
                  "featured",
                  "fresh",
                  "best",
                  "archived",
                  "published",
                ])
                  r[k] = r[k] === "true";
                return r;
              });
              await send("import")({ rows });
            }}
          />
        </label>
      </div>
      <div className="tools">
        <button onClick={() => I(ids.length ? [] : rows.map((x) => x.id))}>
          {ids.length ? "Clear selection" : "Select all"}
        </button>
        <select value={key} onChange={(e) => K(e.target.value)}>
          {["featured", "best", "fresh", "published", "archived"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select value={value} onChange={(e) => V(e.target.value)}>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
        <button
          disabled={!ids.length}
          onClick={async () => {
            await send("bulk")({ ids, key, value: value === "true" });
            I([]);
          }}
        >
          Apply to {ids.length}
        </button>
      </div>
      <Table
        title="Catalogue"
        rows={rows}
        filters={["Brand", "Category", "State"]}
        columns={{
          Product: "name",
          Brand: "brand",
          SKU: "sku",
          Category: "category",
          State: "state",
          Variants: (p) => p.variants.filter((v) => v.enabled).length,
        }}
        action={(r) => (
          <>
            <input
              type="checkbox"
              aria-label={"Select " + r.name}
              checked={ids.includes(r.id)}
              onChange={() =>
                I(
                  ids.includes(r.id)
                    ? ids.filter((i) => i !== r.id)
                    : [...ids, r.id],
                )
              }
            />
            <button onClick={() => P(r)}>Edit</button>
            <button
              onClick={() =>
                P({
                  ...r,
                  id: undefined,
                  name: r.name + " copy",
                  published: false,
                  archived: false,
                  sku: "",
                  slug: "",
                  variants: r.variants.map((v) => ({
                    ...v,
                    id: undefined,
                    sku: "",
                  })),
                })
              }
            >
              Duplicate
            </button>
            <button
              onClick={() =>
                send("bulk")({
                  ids: [r.id],
                  key: "archived",
                  value: !r.archived,
                })
              }
            >
              {r.archived ? "Restore" : "Archive"}
            </button>
          </>
        )}
      />
      {p && (
        <Popup title={p.id ? p.name : "New fragrance"} close={() => P(null)}>
          <ProductEditor
            data={p}
            save={async (b) => {
              await send("product")(b);
              P(null);
            }}
          />
        </Popup>
      )}
      {["brand", "category", "family"].map((k) => (
        <Named
          key={k}
          kind={k}
          rows={k === "family" ? a.families : a[k]}
          send={send}
        />
      ))}
    </>
  );
}
export function Inventory({ a, send }) {
  const adjust = (r, liquid) => (
    <Add label="Adjust">
      {(close) => (
        <Fields
          schema={{
            delta: {
              type: "number",
              min: -1000000,
              label: "Signed change (negative for loss)",
            },
            reason: "text",
          }}
          save={async (b) => {
            await send("adjust")({
              ...b,
              ...(liquid ? { bottleId: r.id } : { ml: r.ml }),
            });
            close();
          }}
        />
      )}
    </Add>
  );
  const supply = (r = {}) => (
    <Add label={r.id ? "Rule" : "Add supply"}>
      {(close) => (
        <Fields
          values={r}
          schema={{
            label: "text",
            threshold: num,
            ...(r.id
              ? {}
              : {
                  ml: {
                    type: "number",
                    optional: true,
                    min: 1,
                    label: "Atomizer ml (leave blank for accessories)",
                  },
                }),
            ...(!r.id || r.ml < 0
              ? { perUnit: { ...num, label: "Accessories used per decant" } }
              : {}),
          }}
          save={async (b) => {
            await send("supply")({ ...b, perUnit: b.perUnit || 0, id: r.id });
            close();
          }}
        />
      )}
    </Add>
  );
  return (
    <>
      <Table
        title="Bottle inventory"
        rows={a.bottles}
        filters={["Product", "Supplier"]}
        columns={{
          Product: (r) => r.product.name,
          Batch: "batch",
          Capacity: "capacity",
          Available: "available",
          Reserved: "reserved",
          Sold: "consumed",
          Lost: "wastage",
          Remaining: "remaining",
          Cost: (r) => money(r.purchase.cost),
          "Cost/ml": (r) =>
            money(Math.round((r.purchase.cost * 100) / r.capacity) / 100),
          Supplier: (r) => r.purchase.supplier.name,
          Received: (r) => day(r.purchasedAt || r.createdAt),
          Expiry: (r) => day(r.expiry),
        }}
        action={(r) => adjust(r, true)}
      >
        <Add label="Receive bottle">
          {(close) => (
            <Fields
              schema={{
                productId: pick(options(a.products)),
                supplier: "text",
                batch: "text",
                capacity: num,
                cost: num,
                purchasedAt: "date",
                expiry: { type: "date", optional: true },
              }}
              label="Confirm goods received"
              save={async (b) => {
                await send("bottle")(b);
                close();
              }}
            />
          )}
        </Add>
      </Table>
      <Table
        title="Decant availability"
        rows={a.products.flatMap((p) =>
          p.variants.map((v) => ({ ...v, name: p.name })),
        )}
        columns={{
          Product: "name",
          SKU: "sku",
          Size: "ml",
          Available: "stock",
        }}
      />
      <Table
        title="Supplies"
        rows={a.packs}
        columns={{
          Item: (r) =>
            r.label || (r.ml ? r.ml + " ml atomizer" : "Packaging box"),
          Physical: "quantity",
          Reserved: "reserved",
          Available: (r) => r.quantity - r.reserved,
          "Per decant": (r) => (r.ml < 0 ? r.perUnit : 1),
          Threshold: "threshold",
        }}
        action={(r) => (
          <>
            {adjust(r, false)}
            {supply(r)}
          </>
        )}
      >
        {supply()}
      </Table>
      <Table
        title="Stock movements"
        rows={a.history}
        columns={{
          Time: (r) => date(r.createdAt),
          Item: (r) =>
            a.bottles.find((x) => x.id === r.bottleId)?.batch ||
            a.packs.find((x) => x.id === r.packId)?.label ||
            r.packId,
          Change: "delta",
          Reason: "reason",
          Order: "orderId",
        }}
      />
    </>
  );
}
export function Purchases({ a, send }) {
  return (
    <>
      <Named rows={a.supplier} kind="supplier" send={send} />
      <Table
        title="Supplier purchases"
        rows={a.purchases}
        columns={{
          Invoice: "invoice",
          Supplier: (r) => r.supplierId.name,
          Ordered: (r) => day(r.orderedAt),
          Item: (r) =>
            a.products.find((p) => p.id === r.productId)?.name ||
            a.packs.find((p) => p.id === r.packId)?.label ||
            r.packId,
          Quantity: "quantity",
          Cost: (r) => cash(r.cost),
          Outstanding: (r) => cash(r.cost - r.paid),
          Received: (r) => day(r.receivedAt) || "Pending",
        }}
        action={(r) => (
          <>
            {!r.receivedAt && (
              <button onClick={() => send("receive")({ id: r.id })}>
                Receive goods
              </button>
            )}
            {r.paid < r.cost && (
              <Add label="Record payment">
                {(close) => (
                  <Fields
                    schema={{ amount: num }}
                    save={async (b) => {
                      await send("supplierPayment")({ ...b, id: r.id });
                      close();
                    }}
                  />
                )}
              </Add>
            )}
          </>
        )}
      >
        <Add label="Purchase order">
          {(close) => (
            <>
              <p>
                Choose either perfume or supplies. Enter ml for perfume and
                units for supplies.
              </p>
              <Fields
                schema={{
                  supplierId: pick(options(a.supplier)),
                  invoice: "text",
                  orderedAt: "date",
                  productId: pick(options(a.products), true),
                  batch: optional,
                  expiry: { type: "date", optional: true },
                  packId: pick(
                    a.packs.map((p) => [
                      p.id,
                      p.label || (p.ml ? p.ml + " ml" : "Box"),
                    ]),
                    true,
                  ),
                  quantity: num,
                  cost: num,
                }}
                save={async (b) => {
                  await send("purchase")(b);
                  close();
                }}
              />
            </>
          )}
        </Add>
      </Table>
    </>
  );
}
