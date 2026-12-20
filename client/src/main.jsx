import DOMPurify from "dompurify";
import { Instalments } from "./Koko";
import { Provider, useDispatch, useSelector } from "react-redux";
import { store, loaded, cartChanged, wishlistChanged } from "./store";
import React, { useState, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Menu,
  MessageCircle,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import { motion } from "framer-motion";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/playfair-display/latin-400.css";
import "@fontsource/playfair-display/latin-400-italic.css";
import "./style.css";
import {
  api,
  Context,
  first,
  Form,
  money,
  price,
  unique,
  useShop,
} from "./lib";
import { Shop, Product, Quiz } from "./shop";
const Customer = lazy(() => import("./customer")),
  Admin = lazy(() => import("./admin"));
const links = {
  shop: "Shop All",
  men: "Men",
  women: "Women",
  unisex: "Unisex",
  brands: "Brands",
  new: "New Arrivals",
  best: "Best Sellers",
  sets: "Discovery Sets",
  offers: "Special Offers",
  finder: "Fragrance Finder",
  wishlist: "Wishlist",
};
const pages = {
  guide: ["Perfume decant guide", "Choose a size and fragrance to explore."],
  about: [
    "About Us",
    "Explore fragrance in smaller sizes before choosing a full bottle.",
  ],
  contact: [
    "Contact Us",
    "Use the contact channels below for product or order questions.",
  ],
  faq: [
    "FAQs",
    "What is a decant? A smaller portion of perfume transferred from a larger bottle into a travel spray. Choose your size on each fragrance page.",
  ],
  shipping: [
    "Delivery & Shipping",
    "Select your district at checkout to review delivery charges.",
  ],
  privacy: [
    "Privacy Policy",
    "Contact and delivery information is used to process orders.",
  ],
  terms: [
    "Terms & Conditions",
    "Review your selected volume and order total before placing an order.",
  ],
  returns: [
    "Refunds & Returns",
    "Contact the store with your order reference to request a return.",
  ],
};
const Collection = lazy(() => import("./Collection"));
function App() {
  const [offline, offlineChanged] = useState(false);
  const dispatch = useDispatch(),
    data = useSelector((s) => s.data),
    cart = useSelector((s) => s.cart),
    wish = useSelector((s) => s.wish);
  const set = (value) => dispatch(loaded(value)),
    setCart = (value) => dispatch(cartChanged(value)),
    setWish = (value) => dispatch(wishlistChanged(value)),
    [owner, setOwner] = useState(""),
    [menu, M] = useState(""),
    [toast, T] = useState(""),
    [q, Q] = useState("");
  const loc = useLocation(),
    [page, id] = loc.pathname.slice(1).split("/"),
    nav = useNavigate(),
    reload = () =>
      api("store")
        .then((value) => {
          if (!value?.config || !Array.isArray(value.products))
            throw Error("Unavailable");
          offlineChanged(false);
          set(value);
        })
        .catch(() => offlineChanged(true));
  useEffect(() => {
    const bag = JSON.parse(
      localStorage.getItem("guestBag") || '{"cart":[],"wish":[]}',
    );
    setCart(bag.cart);
    setWish(bag.wish);
    setOwner("guest");
  }, []);
  useEffect(() => {
    if (owner) localStorage.setItem("guestBag", JSON.stringify({ cart, wish }));
  }, [cart, wish, owner]);
  useEffect(() => {
    reload();
    window.onunhandledrejection = (e) => {
      T(e.reason.message);
      e.preventDefault();
    };
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => T(""), 4500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    M("");
    window.scrollTo(0, 0);
  }, [loc]);
  const c = data?.config,
    p = data?.products.find((p2) => p2.slug === id);
  useEffect(() => {
    if (c) {
      document.querySelector('link[rel="icon"]').href =
        c.favicon || "/milora.svg";
      document.title =
        (p?.details.seoTitle ||
          p?.name ||
          links[page] ||
          pages[page]?.[0] ||
          page ||
          c.seoTitle ||
          "Luxury Perfume Decants Sri Lanka") +
        " \xB7 " +
        c.name;
      document
        .querySelector('meta[property="og:title"]')
        .setAttribute("content", document.title);
      const description =
        c.name +
        " \xB7 " +
        (p?.details.seoDescription ||
          p?.description ||
          c.description ||
          c.tagline);
      for (const meta of document.querySelectorAll(
        'meta[name=description],meta[property="og:description"]',
      ))
        meta.setAttribute("content", description);
    }
  }, [data, page, id]);
  if (
    offline &&
    import.meta.env.VITE_PUBLIC_CATALOGUE === "true" &&
    [
      "",
      "shop",
      "product",
      "offers",
      "sets",
      "new",
      "women",
      "men",
      "unisex",
    ].includes(page)
  )
    return (
      <Suspense fallback="Loading Milora Essence…">
        <Collection />
      </Suspense>
    );
  if (offline)
    return (
      <div className="site offline">
        <header>
          <div className="logo">
            <img src="/milora.svg" alt="" />
            Milora Essence
          </div>
        </header>
        <div className="hero">
          <img src="/1588405748880-12d1d2a59f75.jpg" alt="" />
          <div className="copy">
            <small>Fine perfume decants · Sri Lanka</small>
            <h1>
              Discover Luxury,
              <br />
              <em>One Drop at a Time.</em>
            </h1>
            <p>The shop is currently offline. Orders are unavailable.</p>
            <button
              className="btn"
              onClick={() => {
                offlineChanged(false);
                reload();
              }}
            >
              Retry connection
            </button>
          </div>
        </div>
      </div>
    );
  if (!data || !owner)
    return (
      <div className="p-12 animate-pulse bg-stone-200">
        {toast || "Opening Milora Essence\u2026"}
      </div>
    );
  const { products, user } = data,
    search = products.filter((p2) =>
      [p2.name, p2.brand, p2.notes]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
    );
  const published = data.pages?.[page],
    menuLinks = (place) =>
      (c.home?.links || [])
        .filter((l) => !l.hidden && l.place === place)
        .map((l) => (
          <Link key={l.path + l.label} to={l.path}>
            {l.label}
          </Link>
        ));
  if (
    c.maintenance &&
    user?.role !== "ADMIN" &&
    !["admin", "track"].includes(page)
  )
    return (
      <section>
        <h1>{c.name}</h1>We are updating the shop. Please check back soon.
      </section>
    );
  const logo = (
    <Link to="/" className="logo">
      <img alt="" src={c.logo || "/milora.svg"} />
      {c.name}
    </Link>
  );
  const toggle = (k) => M(menu === k ? "" : k);
  return (
    <Context.Provider
      value={{
        ...data,
        c,
        cart,
        setCart,
        wish,
        setWish,
        reload,
        T,
        nav,
        page,
        id,
      }}
    >
      <div
        style={{
          "--mocha": c.mocha,
          "--gold": c.gold,
          "--ink": c.ink,
          "--paper": c.paper,
        }}
        className={
          page === "admin" && user?.role === "ADMIN"
            ? "site backoffice"
            : "site"
        }
      >
        <div className="notice">
          {c.announcement || "Islandwide delivery across Sri Lanka"}{" "}
          <span>✦</span> {c.demo ? "Demo store" : "Perfume decants"}
        </div>
        <header>
          <button
            className="lg:hidden"
            aria-label="Menu"
            onClick={() => toggle("menu")}
          >
            <Menu />
          </button>
          {logo}
          <nav className="hidden lg:flex">
            <button onClick={() => toggle("shop")}>
              Shop <ChevronDown size={15} />
            </button>
            {menuLinks("Header")}
            {["brands", "best", "new", "finder"].map((k) => (
              <Link key={k} to={"/" + k}>
                {links[k]}
              </Link>
            ))}
          </nav>
          <nav>
            {[
              ["search", Search],

              ["wishlist", Heart],
              ["cart", ShoppingBag],
            ].map(([k, Icon]) => (
              <button
                key={k}
                aria-label={k}
                className={k === "wishlist" ? "hidden md:flex" : ""}
                onClick={() => (k === "search" ? toggle(k) : nav("/" + k))}
              >
                <Icon />
                {k === "cart" && (
                  <sup>{cart.reduce((n, i) => n + i.qty, 0)}</sup>
                )}
              </button>
            ))}
          </nav>
          {menu && (
            <aside>
              <button className="float-right" onClick={() => M("")}>
                <X />
              </button>
              {menu === "search" ? (
                <>
                  <input
                    autoFocus
                    placeholder="Search fragrances, brands or notes"
                    value={q}
                    onChange={(e) => Q(e.target.value)}
                  />
                  {search.slice(0, 6).map((p2) => (
                    <Link key={p2.id} to={"/product/" + p2.slug}>
                      {p2.brand} · {p2.name}
                    </Link>
                  ))}
                  {!search.length && "No matches"}
                </>
              ) : (
                <>
                  {menuLinks("Shop")}
                  {menuLinks("Header")}
                  {data.categories
                    ?.filter((x) => x.navigation)
                    .map((x) => (
                      <Link
                        key={x.id}
                        to={"/shop?category=" + encodeURIComponent(x.name)}
                      >
                        {x.name}
                      </Link>
                    ))}
                  {Object.entries(links).map(([k, v]) => (
                    <Link key={k} to={"/" + k}>
                      {v}
                    </Link>
                  ))}
                </>
              )}
            </aside>
          )}
        </header>
        <Suspense fallback={<div className="animate-pulse p-16">Loading…</div>}>
          <motion.main
            key={loc.pathname}
            initial={{ opacity: 0.4 }}
            animate={{ opacity: 1 }}
          >
            {!page ? (
              <Home />
            ) : page === "finder" ? (
              <Quiz />
            ) : links[page] ? (
              <Shop title={links[page]} />
            ) : page === "product" && p ? (
              <Product p={p} />
            ) : page === "admin" &&
              user?.role === "ADMIN" &&
              !["forgot", "reset"].includes(id) ? (
              <Admin />
            ) : published ? (
              <section>
                <h1>{published.title}</h1>
                <div
                  className="rich"
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(published.html),
                  }}
                />
              </section>
            ) : pages[page] ? (
              <section>
                <h1>{pages[page][0]}</h1>
                <p className="whitespace-pre-line">
                  {c.policies?.[page] ||
                    "Demonstration content \xB7 " + pages[page][1]}
                </p>
                {page === "contact" && c.email}
              </section>
            ) : (
              <Customer />
            )}
          </motion.main>
        </Suspense>
        <footer>
          {logo}
          <p className="signature">{c.tagline}</p>
          <div className="grid sm:grid-cols-3 gap-8 mt-10">
            <div>
              {menuLinks("Footer")}
              {c.facebook && <a href={c.facebook}>Facebook</a>}{" "}
              {Object.entries(pages).map(([k, v]) => (
                <Link key={k} to={"/" + k}>
                  {v[0]}
                </Link>
              ))}
            </div>
            <div>
              {["track", "wishlist", "finder", "sets", "offers"].map((k) => (
                <Link key={k} to={"/" + k}>
                  {links[k] || k}
                </Link>
              ))}
              {user?.role === "ADMIN" && <Link to="/admin">Admin</Link>}
            </div>
            <div>
              <h3>Letters from {c.name}</h3>
              <Form
                fields={["email"]}
                label="Subscribe"
                submit={async (b) => {
                  await api("news", b);
                  T("Subscribed");
                }}
              />
              {c.email}
            </div>
          </div>
        </footer>
        {c.whatsapp && (
          <a
            aria-label="WhatsApp"
            className="chat"
            href={"https://wa.me/" + c.whatsapp}
          >
            <MessageCircle />
          </a>
        )}
        {toast && (
          <button className="toast" onClick={() => T("")}>
            {toast}
          </button>
        )}
      </div>
    </Context.Provider>
  );
}
export function Cards({ list }) {
  const { wish, setWish, alt } = useShop();
  return (
    <div className="cards">
      {list.map((p) => (
        <article key={p.id}>
          <button
            aria-label="Toggle wishlist"
            onClick={() =>
              setWish(
                wish.includes(p.id)
                  ? wish.filter((x) => x !== p.id)
                  : [...wish, p.id],
              )
            }
          >
            <Heart
              size={19}
              fill={wish.includes(p.id) ? "currentColor" : "none"}
            />
          </button>
          <Link to={"/product/" + p.slug}>
            <div>
              <img
                loading="lazy"
                src={p.images[0]}
                alt={alt?.[p.images[0]] || p.name}
              />
            </div>
            <small>
              {p.brand}
              {p.concentration !== "Unspecified" && " · " + p.concentration}
            </small>
            <h3>{p.name}</h3>
            {first(p).stock
              ? "From " + money(price(first(p)))
              : p.details?.["Full bottle"] || first(p).saleThrough
                ? money(price(first(p))) + " · Enquire"
                : "Sold out"}
            {first(p).stock > 0 && <Instalments total={price(first(p))} />}
          </Link>
        </article>
      ))}
    </div>
  );
}
function Home() {
  const { products: a, banner, c, brands, categories } = useShop(),
    [i, I] = useState(0),
    slides = [
      [
        banner?.title || c.home?.headline || "Discover Luxury,",
        banner?.subtitle || c.home?.subtitle || "One Drop at a Time.",
        "shop",
        banner?.image || c.home?.hero || "/1588405748880-12d1d2a59f75.jpg",
      ],
      [
        "Explore the",
        "latest arrivals.",
        "new",
        a[1]?.images[0] || a[0]?.images[0] || "/1588405748880-12d1d2a59f75.jpg",
      ],
      [
        "Find your",
        "perfect match.",
        "finder",
        a[2]?.images[0] || a[0]?.images[0] || "/1588405748880-12d1d2a59f75.jpg",
      ],
    ];
  const [title, italic, to, img] = slides[i];
  return (
    <>
      <div className="hero">
        <motion.img
          key={img}
          initial={{ opacity: 0.3 }}
          animate={{ opacity: 1 }}
          srcSet={
            !i && !banner && c.home?.mobile
              ? c.home.mobile + " 600w, " + img + " 1400w"
              : undefined
          }
          sizes="100vw"
          src={img}
          alt=""
        />
        <div className="copy" key={i}>
          <small>
            <i /> Fine perfume decants
          </small>
          <h1>
            {title} <br />
            <em>{italic}</em>
          </h1>
          <p>
            {c.home?.heroText ||
              "Explore fine fragrances in 2 to 30 ml decants."}
            <br />
            Delivered across Sri Lanka.
          </p>
          <Link className="btn" to={(!i && c.home?.target) || "/" + to}>
            {i === 2 ? "Take the quiz" : (!i && c.home?.button) || "Shop now"}{" "}
            <ArrowRight size={19} />
          </Link>
        </div>
        <div className="pager">
          0{i + 1}
          <b>
            <i style={{ width: (i + 1) * 33.33 + "%" }} />
          </b>
          03
        </div>
        <div className="arrows">
          {[ChevronLeft, ChevronRight].map((Icon, j) => (
            <button
              key={j}
              aria-label={j ? "Next slide" : "Previous slide"}
              onClick={() => I((i + (j ? 1 : 2)) % 3)}
            >
              <Icon />
            </button>
          ))}
        </div>
      </div>
      {[
        ["best", "Best Sellers"],
        ["fresh", "New Arrivals"],
        ["featured", "Featured Fragrances"],
        ["sets", "Discovery Sets"],
      ]
        .filter(([k]) =>
          a.some((p) =>
            k === "sets" ? p.category === "Discovery sets" : p[k],
          ),
        )
        .filter(([k]) => !c.home || c.home.sections.includes(k))
        .sort(([x], [y]) =>
          c.home ? c.home.sections.indexOf(x) - c.home.sections.indexOf(y) : 0,
        )
        .map(([k, title2], j) => (
          <React.Fragment key={k}>
            <section>
              <small>
                {
                  ["The most loved", "Just in", "Our edit", "Try a collection"][
                    j
                  ]
                }
              </small>
              <div className="row">
                <h2>{title2}</h2>
                <Link
                  to={
                    "/" +
                    {
                      best: "best",
                      fresh: "new",
                      featured: "shop",
                      sets: "sets",
                    }[k]
                  }
                >
                  View all <ArrowRight size={17} />
                </Link>
              </div>
              <Cards
                list={a
                  .filter((p) =>
                    k === "sets" ? p.category === "Discovery sets" : p[k],
                  )
                  .slice(0, 4)}
              />
            </section>
            {j === 0 && c.home?.collections !== false && (
              <section className="band">
                {brands
                  ?.filter((x) => x.featured)
                  .map((x) => (
                    <Link
                      key={x.id}
                      to={"/shop?brand=" + encodeURIComponent(x.name)}
                    >
                      {x.image && <img width="80" src={x.image} />}
                      {x.name}
                    </Link>
                  ))}
                {categories
                  ?.filter((x) => x.navigation)
                  .map((x) => (
                    <Link
                      key={x.id}
                      to={"/shop?category=" + encodeURIComponent(x.name)}
                    >
                      {x.image && <img width="80" src={x.image} />}
                      {x.name}
                    </Link>
                  ))}
                {["brand", "gender", "family"].map((k2) => (
                  <div key={k2}>
                    <small>Shop by {k2}</small>
                    {unique(a.map((p) => p[k2])).map((x) => (
                      <Link
                        key={x}
                        to={"/shop?" + k2 + "=" + encodeURIComponent(x)}
                      >
                        {x}
                      </Link>
                    ))}
                  </div>
                ))}
              </section>
            )}
          </React.Fragment>
        ))}
      {c.home?.education !== false && (
        <section className="band">
          <div>
            <h3>What is a decant?</h3>
            <p>{pages.faq[1].slice(19)}</p>
          </div>
          <div>
            <h3>Why shop with us?</h3>
            <p>
              Choose a travel size and compare fragrances before committing to a
              bottle.
            </p>
          </div>
          <div>
            <h3>Customer reviews</h3>
            {a
              .flatMap((p) => p.reviews)
              .map((r, i2) => (
                <p key={i2}>{r.body}</p>
              ))}
            {!a.some((p) => p.reviews.length) && "No published reviews yet."}
          </div>
        </section>
      )}
      {c.home?.gallery !== false && (
        <section>
          <h2>Instagram</h2>
          {c.instagram ? (
            <a href={c.instagram}>Visit our profile</a>
          ) : (
            "Demonstration gallery"
          )}
          <div className="flex mt-6">
            {a.slice(0, 5).map((p) => (
              <img
                key={p.id}
                className="w-1/5 aspect-square object-cover"
                src={p.images[0]}
                loading="lazy"
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </Provider>,
);
