import { Instalments } from "./Koko";
import React from "react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Cards } from "./main";
import { first, Form, money, price, unique, useShop } from "./lib";
export function Shop({ title }) {
  const { products, page, wish } = useShop(),
    [f, F] = useState(Object.fromEntries(new URLSearchParams(location.search))),
    [limit, L] = useState(12);
  const filter = (k, v) => F({ ...f, [k]: v });
  const list = products.filter(
    (p) =>
      (({
        men: p.gender === "Men",
        women: p.gender === "Women",
        unisex: p.gender === "Unisex",
        best: p.best,
        new: p.fresh,
        sets: p.category === "Discovery sets",
        offers: p.variants.some((v) => v.sale),
        wishlist: wish.includes(p.id),
      })[page] ??
        true) &&
      ["gender", "category", "brand", "family", "concentration"].every(
        (k) => !f[k] || p[k] === f[k],
      ) &&
      [p.name, p.brand, p.notes]
        .join(" ")
        .toLowerCase()
        .includes((f.search || "").toLowerCase()) &&
      p.variants.some(
        (v) =>
          v.enabled &&
          (!f.stock || v.stock) &&
          (!f.ml || v.ml == f.ml) &&
          price(v) >= (+f.min || 0) &&
          price(v) <= (+f.max || Infinity),
      ),
  );
  const cost = (p) => price(first(p));
  list.sort(
    (a, b) =>
      ({
        "Price \u2191": cost(a) - cost(b),
        "Price \u2193": cost(b) - cost(a),
        "Best selling": +b.best - +a.best,
        "A\u2013Z": a.name.localeCompare(b.name),
      })[f.Sort] || 0,
  );
  return (
    <section>
      <h1>{title}</h1>
      {page === "brands" && (
        <div className="flex flex-wrap gap-6 mb-8">
          {unique(products.map((p) => p.brand)).map((b) => (
            <Link key={b} to={"/shop?brand=" + encodeURIComponent(b)}>
              {b}
            </Link>
          ))}
        </div>
      )}
      <div className="filters">
        {["search", "min", "max"].map((k) => (
          <input
            key={k}
            placeholder={k}
            type={k === "search" ? "search" : "number"}
            onChange={(e) => filter(k, e.target.value)}
          />
        ))}
        {["brand", "gender", "family", "concentration", "ml", "Sort"].map(
          (k) => (
            <select
              key={k}
              aria-label={k}
              value={f[k] || ""}
              onChange={(e) => filter(k, e.target.value)}
            >
              <option value="">{k}</option>
              {(k === "Sort"
                ? [
                    "Newest",
                    "Price \u2191",
                    "Price \u2193",
                    "Best selling",
                    "A\u2013Z",
                  ]
                : k === "ml"
                  ? unique(products.flatMap((p) => p.variants.map((v) => v.ml)))
                  : unique(products.map((p) => p[k]))
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ),
        )}
        <label>
          <input
            type="checkbox"
            onChange={(e) => filter("stock", e.target.checked)}
          />{" "}
          In stock
        </label>
      </div>
      <Cards list={list.slice(0, limit)} />
      {!list.length &&
        (page === "wishlist" ? "Your wishlist is empty." : "No matches")}
      {list.length > limit && (
        <button onClick={() => L(limit + 12)}>Load more</button>
      )}
    </section>
  );
}
export function Product({ p }) {
  const { c, cart, setCart, nav, T, wish, setWish, products } = useShop(),
    [v, V] = useState(first(p)),
    [qty, Q] = useState(1),
    [img, I] = useState(p.images[0]);
  return (
    <section className="pair">
      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Product",
          name: p.name,
          brand: p.brand,
          image: p.images,
          description: p.description,
          offers: v.stock
            ? { "@type": "Offer", price: price(v), priceCurrency: "LKR" }
            : undefined,
        }).replaceAll("<", "\\u003c")}
      </script>
      <div>
        <div className="zoom">
          <img src={img} alt={p.name} />
        </div>
        {p.images.map((x) => (
          <button key={x} onClick={() => I(x)}>
            <img width="70" src={x} />
          </button>
        ))}
      </div>
      <div>
        <small>
          {[p.brand, p.concentration, p.gender]
            .filter((x) => x !== "Unspecified")
            .join(" · ")}
        </small>
        <h1>{p.name}</h1>
        <h3>
          {money(price(v))} {v.sale && <del>{money(v.price)}</del>}
        </h3>
        {Number.isInteger(qty) && qty > 0 && qty <= v.stock && (
          <Instalments total={price(v) * qty} />
        )}
        <p>{p.description}</p>
        {v.sale && v.saleThrough && <p>Offer valid through {v.saleThrough}</p>}
        {c.whatsapp && (!v.stock || p.details?.["Full bottle"]) && (
          <a
            className="btn"
            href={
              "https://wa.me/" +
              c.whatsapp +
              "?text=" +
              encodeURIComponent(
                "Hello Milora Essence, could you confirm availability for " +
                  p.brand +
                  " " +
                  p.name +
                  "?",
              )
            }
          >
            Check availability on WhatsApp
          </a>
        )}
        <div className="flex flex-wrap gap-2">
          {p.variants.map((x) => (
            <button
              key={x.id}
              disabled={!x.stock}
              className={
                "border p-3 " + (x.id === v.id ? "bg-black text-white" : "")
              }
              onClick={() => {
                V(x);
                Q(1);
              }}
            >
              {x.ml} ml
            </button>
          ))}
        </div>
        <p>
          {v.sku} · {v.stock} available
        </p>
        <label>
          Quantity
          <input
            type="number"
            min="1"
            max={v.stock}
            value={qty}
            onChange={(e) => Q(+e.target.value)}
          />
        </label>
        <button
          className="btn"
          disabled={!Number.isInteger(qty) || qty < 1 || qty > v.stock}
          onClick={() => {
            const old = cart.find((i) => i.id === v.id);
            if ((old?.qty || 0) + qty > v.stock) return T("Insufficient stock");
            setCart([
              ...cart.filter((i) => i.id !== v.id),
              { id: v.id, qty: qty + (old?.qty || 0) },
            ]);
            nav("/cart");
          }}
        >
          Add to cart
        </button>{" "}
        <button
          onClick={() =>
            setWish(
              wish.includes(p.id)
                ? wish.filter((i) => i !== p.id)
                : [...wish, p.id],
            )
          }
        >
          {wish.includes(p.id) ? "Remove from wishlist" : "Save to wishlist"}
        </button>
        <p>
          {p.notes !== "Unspecified" && (
            <>
              {p.family} · Top / heart / base — {p.notes}
            </>
          )}
        </p>
        {Object.entries(p.details || {})
          .filter(([k]) => !k.startsWith("seo"))
          .map(([k, x]) => (
            <div key={k}>
              {k} · {String(x)}
            </div>
          ))}
        {products
          .filter((x) => p.related?.includes(x.id))
          .map((x) => (
            <p key={x.id}>
              <Link to={"/product/" + x.slug}>Also discover {x.name}</Link>
            </p>
          ))}
        <h3>
          Reviews{" "}
          {p.reviews.length > 0 &&
            "· " +
              (
                p.reviews.reduce((n, r) => n + r.rating, 0) / p.reviews.length
              ).toFixed(1) +
              "/5"}
        </h3>
        {p.reviews.map((r, i) => (
          <p key={i}>
            {r.rating}/5 · {r.body}
            {r.reply && <strong> · Store reply — {r.reply}</strong>}
          </p>
        ))}
      </div>
    </section>
  );
}
export function Quiz() {
  const { products } = useShop(),
    [result, R] = useState();
  return (
    <section>
      <h1>Fragrance Finder</h1>
      <Form
        label="Find my fragrance"
        fields={["budget"]}
        submit={(b) =>
          R(
            products
              .filter((p) => first(p).stock && price(first(p)) <= +b.budget)
              .map((p) => ({
                ...p,
                match: Object.keys(b)
                  .filter((k) => b[k] && (p[k] || p.details[k]) === b[k])
                  .map((k) => b[k]),
              }))
              .sort((a, b2) => b2.match.length - a.match.length)
              .slice(0, 3),
          )
        }
      >
        {["family", "gender", "occasion", "time", "projection"].map((k) => (
          <label key={k}>
            {k === "projection" ? "Intensity" : k}
            <select name={k}>
              <option value="">Any</option>
              {unique(
                products.map((p) => p[k] || p.details[k]).filter(Boolean),
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        ))}
      </Form>
      {result?.map((p) => (
        <p key={p.id}>
          <Link to={"/product/" + p.slug}>
            {p.name} — Within budget · {p.match.join(" \xB7 ")}
          </Link>
        </p>
      ))}
      {result && !result.length && "No fragrances within budget"}
    </section>
  );
}
