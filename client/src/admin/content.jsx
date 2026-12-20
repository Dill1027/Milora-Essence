import { Upload } from "../lib";
import React, { useState, useRef } from "react";
import DOMPurify from "dompurify";
import { Fields, Images, Table, Add, optional, num, pick } from "./ui";
import { BannerManager } from "./operations";
function Sortable({ rows, set, render }) {
  const drag = useRef();
  const move = (i, j) => {
    if (j < 0 || j >= rows.length) return;
    const copy = rows.slice(),
      [v] = copy.splice(i, 1);
    copy.splice(j, 0, v);
    set(copy);
  };
  return rows.map((r, i) => (
    <div
      className="tools"
      key={i}
      draggable
      onDragStart={() => (drag.current = i)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={() => move(drag.current, i)}
    >
      {render(r, i)}
      <button type="button" aria-label="Move up" onClick={() => move(i, i - 1)}>
        ↑
      </button>
      <button
        type="button"
        aria-label="Move down"
        onClick={() => move(i, i + 1)}
      >
        ↓
      </button>
    </div>
  ));
}
function Pages({ a, send }) {
  const [slug, S] = useState("about"),
    [preview, P] = useState(""),
    ref = useRef(),
    title = useRef();
  const page = a.pages.find((p) => p.slug === slug);
  const save = (publish, unpublish) =>
    send("page")({
      slug,
      title: title.current.value,
      draft: ref.current.innerHTML,
      publish,
      unpublish,
    });
  return (
    <div className="panel">
      <h3>Website pages</h3>
      <select
        value={slug}
        onChange={(e) => {
          S(e.target.value);
          P("");
        }}
      >
        {[
          "about",
          "contact",
          "faq",
          "shipping",
          "privacy",
          "terms",
          "returns",
          "guide",
        ].map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <div key={slug}>
        <input
          aria-label="Page title"
          ref={title}
          defaultValue={page?.title || slug.toUpperCase()}
        />
        <div className="tools">
          {["bold", "italic", "insertUnorderedList", "undo"].map((x) => (
            <button
              key={x}
              onMouseDown={(e) => {
                e.preventDefault();
                ref.current.focus();
                document.execCommand(x);
              }}
            >
              {x}
            </button>
          ))}
        </div>
        <div
          className="editarea"
          contentEditable
          suppressContentEditableWarning
          ref={ref}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand(
              "insertText",
              false,
              e.clipboardData.getData("text/plain"),
            );
          }}
          onDrop={(e) => e.preventDefault()}
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(page?.draft || ""),
          }}
        />
      </div>
      <div className="tools">
        <button onClick={() => P(DOMPurify.sanitize(ref.current.innerHTML))}>
          Preview
        </button>
        <button onClick={() => save(false, false)}>Save draft</button>
        <button className="primary" onClick={() => save(true, false)}>
          Publish
        </button>
        {page?.published && (
          <button onClick={() => save(false, true)}>Unpublish</button>
        )}
      </div>
      {preview && (
        <div className="rich" dangerouslySetInnerHTML={{ __html: preview }} />
      )}
    </div>
  );
}
export function Content({ a, send }) {
  const h = a.config.home || {};
  const [sections, S] = useState(
      h.sections || ["best", "fresh", "featured", "sets"],
    ),
    [links, L] = useState(h.links || []);
  const change = (i, k, v) =>
    L(links.map((l, j) => (i === j ? { ...l, [k]: v } : l)));
  return (
    <>
      <div className="panel">
        <h3>Homepage and navigation</h3>
        <Fields
          values={{
            collections: true,
            education: true,
            gallery: true,
            announcement: a.config.announcement,
            ...h,
          }}
          schema={{
            announcement: optional,
            headline: optional,
            subtitle: optional,
            heroText: optional,
            hero: { ...optional, label: "Desktop image URL" },
            mobile: { ...optional, label: "Mobile image URL" },
            button: optional,
            target: { ...optional, label: "Button path e.g. /shop" },
            collections: "check",
            education: "check",
            gallery: "check",
          }}
          label="Publish homepage"
          save={(b) => send("homepage")({ ...b, links, sections })}
        >
          <div className="wide">
            <h4>Product sections</h4>
            <Sortable
              rows={sections}
              set={S}
              render={(k) => (
                <button
                  type="button"
                  onClick={() => S(sections.filter((x) => x !== k))}
                >
                  {k} · Hide
                </button>
              )}
            />
            {["best", "fresh", "featured", "sets"]
              .filter((k) => !sections.includes(k))
              .map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => S([...sections, k])}
                >
                  Show {k}
                </button>
              ))}
            <h4>Navigation</h4>
            <Sortable
              rows={links}
              set={L}
              render={(l, i) => (
                <>
                  <input
                    placeholder="Label"
                    value={l.label}
                    onChange={(e) => change(i, "label", e.target.value)}
                  />
                  <input
                    value={l.path}
                    onChange={(e) => change(i, "path", e.target.value)}
                  />
                  <select
                    value={l.place}
                    onChange={(e) => change(i, "place", e.target.value)}
                  >
                    {["Header", "Shop", "Footer"].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <label>
                    <input
                      type="checkbox"
                      checked={l.hidden}
                      onChange={(e) => change(i, "hidden", e.target.checked)}
                    />{" "}
                    Hide
                  </label>
                  <button
                    type="button"
                    onClick={() => L(links.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </>
              )}
            />
            <button
              type="button"
              onClick={() =>
                L([
                  ...links,
                  { label: "", path: "/shop", place: "Header", hidden: false },
                ])
              }
            >
              Add link
            </button>
          </div>
        </Fields>
      </div>
      <Pages {...{ a, send }} />
      <BannerManager {...{ a, send }} />
      <Table
        title="Media library"
        rows={a.media}
        columns={{ Alt: "alt", Category: "category", URL: "url" }}
        filters={["Category"]}
        action={(r) => (
          <>
            <img className="thumb" src={r.url} alt={r.alt} />
            <button onClick={() => navigator.clipboard.writeText(r.url)}>
              Copy URL
            </button>
            <Media send={send} item={r} />
            <button onClick={() => send("archiveMedia")({ id: r.id })}>
              Archive
            </button>
          </>
        )}
      >
        <Media send={send} />
      </Table>
      <Table
        title="Product SEO"
        rows={a.products}
        columns={{ Name: "name", Title: (p) => p.details.seoTitle }}
        action={(p) => (
          <Add label="Edit SEO">
            {(close) => (
              <Fields
                values={{
                  title: p.details.seoTitle || p.name,
                  description: p.details.seoDescription || p.description,
                }}
                schema={{ title: "text", description: "textarea" }}
                save={async (b) => {
                  await send("seo")({ ...b, id: p.id });
                  close();
                }}
              />
            )}
          </Add>
        )}
      />
    </>
  );
}
function Media({ item = {}, send }) {
  const [url, U] = useState("");
  return (
    <Add label={item.id ? "Replace" : "Add media"}>
      {(close) => (
        <>
          <Images multiple={false} onAdd={(x) => U(x[0])} />
          {url && <img width="180" src={url} />}
          <Fields
            key={url}
            schema={{ url: "text", alt: "text", category: "text" }}
            values={{ ...item, url: url || item.url }}
            save={async (b) => {
              await send("media")({ ...b, id: item.id });
              U("");
              close();
            }}
          />
        </>
      )}
    </Add>
  );
}
export function Preferences({ a, send }) {
  const c = a.config,
    methods = ["COD", "Bank", "PayHere", "WhatsApp"];
  const rate = { type: "number", min: 0, max: 100, step: 0.01, default: 0 };
  const values = {
    ...c,
    currency: "LKR",
    tax: (c.taxBps || 0) / 100,
    ...Object.fromEntries(
      methods.flatMap((k) => [
        [k, c.methods.includes(k)],
        [k + "Rate", (c.fees?.[k] || 0) / 100],
      ]),
    ),
  };
  return (
    <div className="panel">
      <h3>Business and invoice identity</h3>
      <Upload onFile={send("logo")} />
      <Fields
        values={values}
        schema={{
          name: "text",
          tagline: optional,
          address: optional,
          phone: optional,
          email: { type: "email", optional: true },
          whatsapp: optional,
          instagram: optional,
          facebook: optional,
          favicon: optional,
          ink: "color",
          paper: "color",
          mocha: "color",
          gold: "color",
          seoTitle: optional,
          description: optional,
          bank: { type: "textarea", optional: true },
          currency: pick(["LKR"]),
          delivery: num,
          freeAt: num,
          tax: { ...rate, label: "Tax % on discounted products" },
          ...Object.fromEntries(
            methods.flatMap((k) => [
              [k, { type: "check", label: k }],
              [k + "Rate", { ...rate, label: k + " fee %" }],
            ]),
          ),
          maintenance: "check",
          orderAlerts: "check",
          demo: "check",
        }}
        save={(b) =>
          send("settings")({
            ...c,
            ...b,
            methods: methods.filter((k) => b[k]),
            fees: Object.fromEntries(
              methods.map((k) => [k, Math.round(b[k + "Rate"] * 100)]),
            ),
            taxBps: Math.round(b.tax * 100),
          })
        }
      />
    </div>
  );
}
