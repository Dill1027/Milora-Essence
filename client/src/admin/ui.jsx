import React, { useState, useContext, createContext, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Papa from "papaparse";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  X,
} from "lucide-react";
import { api, money } from "../lib";
export const Desk = createContext(null),
  useDesk = () => useContext(Desk);
export const day = (x) =>
  x ? new Date(Date.parse(x) + 19800000).toISOString().slice(0, 10) : "";
export const date = (x) =>
  x ? new Date(x).toLocaleString("en-GB", { timeZone: "Asia/Colombo" }) : "—";
export const cash = (n) => money((n || 0) / 100);
export const words = (x) =>
  x.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
export const options = (rows) => rows.map((x) => [x.id, x.name]);
export const file64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
export function Images({ onAdd, multiple = true }) {
  const [busy, B] = useState(false);
  return (
    <label>
      Upload image{multiple ? "s" : ""}
      <input
        type="file"
        disabled={busy}
        accept="image/jpeg,image/png"
        multiple={multiple}
        onChange={async (e) => {
          const files = [...e.target.files];
          e.target.value = "";
          B(true);
          try {
            const urls = [];
            for (const file of files) {
              if (file.size > 2097152)
                throw Error("Maximum image size is 2 MB");
              urls.push(
                await api("admin", {
                  action: "upload",
                  data: await file64(file),
                }),
              );
            }
            if (urls.length) onAdd(urls);
          } finally {
            B(false);
          }
        }}
      />
      {busy && "Uploading…"}
    </label>
  );
}
export function Fields({
  schema,
  values = {},
  save,
  label = "Save changes",
  children,
}) {
  const shape = {},
    defaults = {};
  const fields = Object.entries(schema).map(([name, s]) => {
    const opt = typeof s === "string" ? { type: s } : s;
    const { type = "text", optional = false } = opt;
    let rule =
      type === "check"
        ? z.boolean()
        : type === "number"
          ? z.coerce
              .number()
              .min(opt.min ?? 0)
              .max(opt.max ?? 100000000)
          : type === "email"
            ? z.email()
            : z.string().trim().min(1);
    if (type === "password") rule = z.string().min(10).max(64);
    shape[name] = optional ? z.union([z.literal(""), rule]).optional() : rule;
    const raw = values[name] ?? opt.default ?? (type === "check" ? false : "");
    defaults[name] = type === "date" && raw ? String(raw).slice(0, 10) : raw;
    return { ...opt, type, name };
  });
  const {
    register,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: defaults,
    resolver: zodResolver(z.object(shape)),
  });
  return (
    <form
      className="fields"
      onSubmit={handleSubmit(async (data) => save(data))}
    >
      {fields.map(
        ({ name, type, label, choices, min, max, step, optional }) => (
          <label key={name} className={type === "textarea" ? "wide" : ""}>
            {type === "check" && <input type="checkbox" {...register(name)} />}{" "}
            {label || words(name)}
            {!optional && type !== "check" ? " *" : ""}
            {choices ? (
              <select {...register(name)}>
                <option value="">Choose…</option>
                {choices.map((c) =>
                  Array.isArray(c) ? (
                    <option key={c[0]} value={c[0]}>
                      {c[1]}
                    </option>
                  ) : (
                    <option key={c}>{c}</option>
                  ),
                )}
              </select>
            ) : type === "textarea" ? (
              <textarea rows="4" {...register(name)} />
            ) : type !== "check" ? (
              <input
                type={type}
                step={step}
                min={min}
                max={max}
                {...register(name)}
              />
            ) : null}
            {errors[name] && <span role="alert">{errors[name].message}</span>}
          </label>
        ),
      )}
      {typeof children === "function" ? children(setValue) : children}
      <div className="wide">
        <button className="primary" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : label}
        </button>
      </div>
    </form>
  );
}
export const optional = { optional: true },
  num = { type: "number", default: 0 },
  pick = (choices, optional = false) => ({ choices, optional });
export function Popup({ title, children, close }) {
  const [dialog, set] = useState(null),
    [error, E] = useState("");
  useEffect(() => {
    const show = (e) => E(e.reason?.message || "Unable to save");
    window.addEventListener("unhandledrejection", show);
    return () => window.removeEventListener("unhandledrejection", show);
  }, []);
  useEffect(() => {
    if (dialog) {
      dialog.showModal();
      return () => dialog.close();
    }
  }, [dialog]);
  return (
    <dialog ref={set} onCancel={close}>
      <div className="bar">
        <h3>{title}</h3>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {children}
    </dialog>
  );
}
export function Add({ label, children }) {
  const [open, S] = useState(false);
  return (
    <>
      <button className="primary" onClick={() => S(true)}>
        {label}
      </button>
      {open && (
        <Popup title={label} close={() => S(false)}>
          {typeof children === "function" ? children(() => S(false)) : children}
        </Popup>
      )}
    </>
  );
}
export function csv(name, rows) {
  const url = URL.createObjectURL(
    new Blob([Papa.unparse(rows, { escapeFormulae: true })], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.download = name + ".csv";
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Table({
  title,
  rows = [],
  columns,
  action,
  filters = [],
  exportable = true,
  children,
}) {
  const { search } = useDesk(),
    [q, Q] = useState(""),
    [filter, F] = useState({}),
    [sort, S] = useState(["", 1]),
    [page, P] = useState(0);
  const keys = Object.keys(columns),
    value = (r, k) =>
      typeof columns[k] === "function" ? columns[k](r) : (r[columns[k]] ?? "");
  const list = rows.filter(
    (r) =>
      [search, q].every(
        (t) =>
          !t ||
          [r.id, ...keys.map((k) => value(r, k))]
            .join(" ")
            .toLowerCase()
            .includes(t.toLowerCase()),
      ) &&
      filters.every((k) => !filter[k] || String(value(r, k)) === filter[k]),
  );
  if (sort[0])
    list.sort(
      (a, b) =>
        sort[1] *
        String(value(a, sort[0])).localeCompare(
          String(value(b, sort[0])),
          undefined,
          { numeric: true },
        ),
    );
  const last = Math.max(0, Math.ceil(list.length / 10) - 1),
    current = Math.min(page, last);
  return (
    <div className="panel tablebox">
      <div className="bar">
        <h3>
          {title} <span>{list.length}</span>
        </h3>
        {children}
      </div>
      <div className="tools">
        <input
          aria-label={"Search " + title}
          placeholder={"Search " + title.toLowerCase()}
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            P(0);
          }}
        />
        {filters.map((k) => (
          <select
            aria-label={k}
            key={k}
            onChange={(e) => {
              F({ ...filter, [k]: e.target.value });
              P(0);
            }}
          >
            <option value="">All · {k}</option>
            {[...new Set(rows.map((r) => value(r, k)))]
              .filter(Boolean)
              .map((x) => (
                <option key={x}>{x}</option>
              ))}
          </select>
        ))}
        {exportable && (
          <button
            disabled={!list.length}
            onClick={() =>
              csv(
                title,
                list.map((r) =>
                  Object.fromEntries(keys.map((k) => [k, value(r, k)])),
                ),
              )
            }
          >
            <Download /> CSV
          </button>
        )}
        <button
          onClick={(e) => {
            const box = e.currentTarget.closest(".tablebox");
            box.classList.add("printing");
            window.print();
            box.classList.remove("printing");
          }}
        >
          <Printer /> Print / PDF
        </button>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {keys.map((k) => (
                <th key={k}>
                  <button onClick={() => S([k, k === sort[0] ? -sort[1] : 1])}>
                    {k}
                    <ArrowUpDown />
                  </button>
                </th>
              ))}
              {action && <th>Manage</th>}
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr
                key={r.id || i}
                className={Math.floor(i / 10) !== current ? "other" : ""}
              >
                {keys.map((k) => (
                  <td key={k}>{String(value(r, k) ?? "—")}</td>
                ))}
                {action && (
                  <td>{Math.floor(i / 10) === current && action(r)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="empty">No matching records</p>}
      <div className="pagerow">
        <button disabled={!current} onClick={() => P(current - 1)}>
          <ChevronLeft />
        </button>
        {current + 1} / {last + 1}
        <button disabled={current === last} onClick={() => P(current + 1)}>
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
