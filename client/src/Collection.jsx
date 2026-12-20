import React, { useState } from "react";
import { MessageCircle, ArrowUpRight } from "lucide-react";
import products from "./collection.json";
import { money } from "./lib";
const chat = "https://wa.me/94706316056?text=";
export default function Collection() {
  const [filter, F] = useState("All");
  return (
    <div className="site offline collection">
      <div className="notice">
        Islandwide delivery <span>✦</span> Sri Lanka
      </div>
      <header>
        <a className="logo" href="/">
          <img src="/milora.svg" alt="" />
          Milora Essence
        </a>
        <a
          className="inline-flex items-center gap-1"
          href={
            chat +
            encodeURIComponent(
              "Hello Milora Essence, I'd like to enquire about your perfumes.",
            )
          }
        >
          <MessageCircle size={17} />
          WhatsApp
        </a>
      </header>
      <section>
        <small>Milora Essence · Perfume decants</small>
        <h1>
          Discover Luxury, <em>One Drop at a Time.</em>
        </h1>
        <p>
          Explore 10 ml decants and full bottles. Confirm stock and order
          directly with us on WhatsApp.
        </p>
        <div className="flex flex-wrap gap-2 my-6">
          {["All", "Women", "Unisex", "Discovery sets"].map((k) => (
            <button
              key={k}
              className="border rounded-full px-4 py-2 text-sm"
              aria-pressed={filter === k}
              onClick={() => F(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <div className="cards">
          {products
            .filter(
              (p) =>
                filter === "All" ||
                (filter === "Discovery sets" ? !p.bottle : filter === p.gender),
            )
            .map((p) => {
              const sale =
                p.sale &&
                Date.now() <
                  Date.parse(p.saleThrough + "T00:00:00+05:30") + 86400000;
              const href =
                chat +
                encodeURIComponent(
                  "Hello Milora Essence, could you confirm availability and pricing for " +
                    p.brand +
                    " " +
                    p.name +
                    "?",
                );
              return (
                <article key={p.name}>
                  <a href={href}>
                    <div>
                      <img src={p.images[0]} alt={p.brand + " " + p.name} />
                    </div>
                    <small>{p.brand}</small>
                    <h3>{p.name}</h3>
                  </a>
                  <b>
                    {p.bottle ? "10 ml" : "3 × 10 ml"} ·{" "}
                    {money(sale ? p.sale : p.price)}
                  </b>
                  {sale && <p>Through 25 December 2026</p>}
                  <p>{p.bottle?.split(" · Enquire")[0] || p.description}</p>
                  <a
                    className="inline-flex items-center gap-1 border-b mt-3"
                    href={href}
                  >
                    Enquire <ArrowUpRight size={16} />
                  </a>
                </article>
              );
            })}
        </div>
      </section>
      <footer>
        <a href="https://www.facebook.com/people/Milora-Essence/61597226783705/">
          Milora Essence · Facebook
        </a>
        <a href="tel:+94706316056">070 631 6056</a>
      </footer>
    </div>
  );
}
