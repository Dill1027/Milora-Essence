import React from "react";
import axios from "axios";
import { createContext, useContext, useState, useEffect } from "react";
export const Context = createContext(null),
  useShop = () => useContext(Context),
  money = (n) => "LKR " + Number(n).toLocaleString("en-US"),
  price = (v) => v.sale ?? v.price,
  first = (p) => p.variants.find((v) => v.stock) || p.variants[0],
  unique = (a) => [...new Set(a)];
export const baseURL = import.meta.env.VITE_API_URL || "/api";
export const http = axios.create({ baseURL, withCredentials: true });
export async function api(path, data, key = "") {
  try {
    return (
      await http.request({
        url: path,
        method: data === undefined ? "GET" : "POST",
        headers: { "X-Key": key },
        data,
      })
    ).data;
  } catch (e) {
    throw Error(e.response?.data?.error || e.message);
  }
}
export function cached(key, initial) {
  const [value, set] = useState(
    () => JSON.parse(localStorage.getItem(key) || "null") ?? initial,
  );
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [value]);
  return [value, set];
}
export function Form({
  fields: fields2 = [],
  submit,
  label = "Save",
  children = null,
  values = {},
}) {
  const [busy, set] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        set(true);
        try {
          await submit(Object.fromEntries(new FormData(form)));
        } finally {
          set(false);
        }
      }}
    >
      {fields2.map((f) => (
        <label key={f}>
          {f === "returnReason" ? "Reason for return" : f}
          <input
            name={f}
            defaultValue={values[f]}
            required={f !== "notes" && f !== "tracking"}
            type={
              ["password", "email"].includes(f)
                ? f
                : ["start", "end"].includes(f)
                  ? "date"
                  : "text"
            }
            minLength={f === "password" ? 10 : void 0}
          />
        </label>
      ))}
      {children}
      <button disabled={busy} className="btn">
        {label}
      </button>
    </form>
  );
}
export function Upload({ onFile }) {
  return (
    <input
      aria-label="Upload image"
      type="file"
      accept="image/jpeg,image/png"
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) {
          const r = new FileReader();
          r.onload = () => onFile(r.result);
          r.readAsDataURL(file);
        }
      }}
    />
  );
}
export const fields = [
  "name",
  "mobile",
  "email",
  "address",
  "city",
  "district",
  "postal",
  "notes",
];
