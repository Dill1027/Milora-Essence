import React, { useState, useEffect } from "react";
import {
  Bell,
  Menu,
  Search,
  ChevronDown,
  LayoutDashboard,
  Package,
  Boxes,
  Truck,
  Users,
  Wallet,
  Settings,
  BookOpen,
  Shield,
  LogOut,
  ChartColumn,
  Tags,
  ShoppingBag,
  Lock,
  ClipboardList,
  HandCoins,
  RefreshCw,
} from "lucide-react";
import { api, useShop } from "./lib";
import { Desk, Fields, Table, date, pick, optional, Add } from "./admin/ui";
import { KokoPanel } from "./Koko";
import { Overview, Reports } from "./admin/analytics";
import { Products, Inventory, Purchases } from "./admin/catalog";
import {
  Orders,
  Payments,
  Customers,
  Delivery,
  Marketing,
} from "./admin/operations";
import { Content, Preferences } from "./admin/content";
import "./admin/style.css";
const tabs = {
  Dashboard: [LayoutDashboard, Overview],
  Orders: [ShoppingBag, Orders],
  Products: [Package, Products],
  Inventory: [Boxes, Inventory],
  Purchases: [ClipboardList, Purchases],
  Customers: [Users, Customers],
  Delivery: [Truck, Delivery],
  Marketing: [Tags, Marketing],
  Content: [BookOpen, Content],
  Payments: [Wallet, Payments],
  KOKO: [HandCoins],
  Reports: [ChartColumn, Reports],
  Settings: [Settings, Preferences],
  Team: [Shield],
  Audit: [ClipboardList],
  Security: [Lock],
};
function Security({ a, load }) {
  const { user, reload } = useShop(),
    [qr, S] = useState("");
  const secure = async (b) => {
    const r = await api("admin/security", b);
    if (r.qr) S(r.qr);
    else {
      await reload();
      if (b.id && b.id !== a.sid) await load();
    }
  };
  return (
    <>
      <div className="panel">
        <h3>Two-factor authentication</h3>
        {qr && (
          <>
            <p>Scan with your authenticator app, then enter a code.</p>
            <img width="200" alt="Enrollment QR" src={qr} />
          </>
        )}
        <Fields
          key={qr}
          schema={{
            password: "password",
            ...(qr || user.otpEnabled ? { code: "text" } : {}),
          }}
          label={
            user.otpEnabled
              ? "Disable two-factor authentication"
              : qr
                ? "Activate and sign out"
                : "Set up authenticator"
          }
          save={(b) =>
            secure({
              ...b,
              action: user.otpEnabled ? "disable" : qr ? "activate" : "enroll",
            })
          }
        />
        <h3>Change password</h3>
        <Fields
          schema={{
            password: "password",
            newPassword: "password",
            ...(user.otpEnabled ? { code: "text" } : {}),
          }}
          label="Update and sign out"
          save={(b) => secure({ ...b, action: "password" })}
        />
      </div>
      <Table
        title="My sessions"
        rows={a.sessions}
        columns={{ Device: "agent", Expires: (r) => date(r.expires) }}
        action={(r) => (
          <button onClick={() => secure({ action: "revoke", id: r.id })}>
            {r.id === a.sid ? "Sign out" : "Revoke"}
          </button>
        )}
      />
    </>
  );
}
function Team({ a, send }) {
  const form = (r = {}) => (
    <Add label={r.id ? "Edit access" : "Add staff"}>
      {(close) => (
        <Fields
          schema={{
            name: "text",
            ...(r.id
              ? {}
              : {
                  email: "email",
                  password: {
                    type: "password",
                    label: "Initial password (14+ characters)",
                  },
                }),
            staffRole: pick(Object.keys(a.roles)),
            active: { type: "check", default: true },
            custom: {
              ...optional,
              label:
                "Custom modules, comma separated. Leave blank for role defaults",
            },
          }}
          values={{
            ...r,
            staffRole: r.id ? r.staffRole || "Owner" : "Processing",
            custom: r.permissions?.join(", "),
          }}
          save={async (b) => {
            await send("staff")({
              ...b,
              id: r.id,
              permissions: b.custom
                ? b.custom.split(",").map((s) => s.trim())
                : undefined,
            });
            close();
          }}
        />
      )}
    </Add>
  );
  return (
    <>
      <div className="panel">
        {Object.entries(a.roles).map(([role, list]) => (
          <p key={role}>
            <b>{role}</b> · {list.join(", ")}
          </p>
        ))}
      </div>
      <Table
        title="Staff"
        rows={a.staff}
        columns={{
          Name: "name",
          Email: "email",
          Role: (r) => r.staffRole || "Owner",
          Active: "active",
          "2FA": (r) => (r.otpEnabled ? "On" : "Off"),
        }}
        action={form}
      >
        {form()}
      </Table>
    </>
  );
}
function Activity() {
  const [page, P] = useState(1),
    [q, Q] = useState(""),
    [sort, S] = useState("newest"),
    [data, D] = useState();
  useEffect(() => {
    let live = true;
    D(null);
    const timer = setTimeout(
      () =>
        api("admin/audit?" + new URLSearchParams({ page, q, sort })).then(
          (r) => live && D(r),
        ),
      200,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [page, q, sort]);
  return (
    <div className="panel">
      <div className="tools">
        <input
          placeholder="Filter activity"
          value={q}
          maxLength={100}
          onChange={(e) => {
            P(1);
            Q(e.target.value);
          }}
        />
        <select
          value={sort}
          onChange={(e) => {
            P(1);
            S(e.target.value);
          }}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>
      {!data
        ? "Loading…"
        : !data.rows.length
          ? "No matching activity"
          : data.rows.map((r) => (
              <p key={r.id} style={{ overflowWrap: "anywhere" }}>
                {date(r.createdAt)} · {r.userId?.email} · {r.action}
              </p>
            ))}
      <div className="pagerow">
        <button disabled={page === 1} onClick={() => P(page - 1)}>
          Previous
        </button>
        {page}
        <button disabled={!data?.more} onClick={() => P(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
export default function Admin() {
  const { c, user, id, nav, reload, T } = useShop();
  const [a, A] = useState(),
    [collapsed, C] = useState(false),
    [popup, M] = useState(""),
    [search, Q] = useState(
      () => new URLSearchParams(location.search).get("q") || "",
    ),
    [error, E] = useState("");
  const load = () =>
    api("admin")
      .then((x) => {
        A(x);
        E("");
      })
      .catch((e) => E(e.message));
  useEffect(() => {
    load();
  }, []);
  const send = (action) => async (data) => {
    if (
      ([
        "staff",
        "adjust",
        "refund",
        "settlement",
        "archiveMedia",
        "receive",
        "bulk",
        "import",
        "user",
        "page",
      ].includes(action) ||
        action.startsWith("remove") ||
        data?.archived ||
        ["Cancelled", "Returned", "Payment Verified"].includes(data?.status)) &&
      !confirm("Confirm this change?")
    )
      throw Error("Change cancelled");
    const result = await api("admin", { action, data });
    await load();
    await reload();
    T("Saved");
    return result;
  };
  if (!a)
    return (
      <div className="p-10 animate-pulse">
        {error ? (
          <button onClick={load}>{error} · Retry</button>
        ) : (
          "Loading workspace…"
        )}
      </div>
    );
  const names = Object.keys(tabs).filter(
      (n) => n === "Security" || a.permissions.includes(n),
    ),
    active = names.find((n) => n.toLowerCase() === id) || names[0],
    View = tabs[active][1];
  const go = (name, q = "") => {
    nav(
      "/admin/" + name.toLowerCase() + (q ? "?q=" + encodeURIComponent(q) : ""),
    );
    M("");
    Q(q);
    if (innerWidth < 900) C(false);
  };
  const results = [
    ...names.map((n) => [n, n, ""]),
    ...a.products.map((p) => [
      p.name + " " + p.sku,
      names.includes("Products") ? "Products" : "Inventory",
      p.name,
    ]),
    ...a.orders.map((o) => [o.customer.name + " " + o.id, "Orders", o.id]),
    ...a.users.map((u) => [u.email, "Customers", u.email]),
  ]
    .filter(
      ([v, n]) =>
        names.includes(n) && v.toLowerCase().includes(search.toLowerCase()),
    )
    .slice(0, 7);
  const props = { a, load, send, search, go };
  return (
    <Desk.Provider value={props}>
      <div className={"desk " + (collapsed ? "fold" : "")}>
        <div className="rail">
          <a href="/" className="mark">
            <img src={c.logo || "/milora.svg"} alt="" />
            <span>{c.name}</span>
          </a>
          {names.map((n) => {
            const Icon = tabs[n][0];
            return (
              <button
                key={n}
                title={n}
                aria-label={n}
                className={active === n ? "current" : ""}
                onClick={() => go(n)}
              >
                <Icon />
                <span>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="work">
          <div className="topbar">
            <button aria-label="Toggle sidebar" onClick={() => C(!collapsed)}>
              <Menu />
            </button>
            <div className="finder">
              <Search />
              <input
                placeholder="Search workspace"
                value={search}
                onChange={(e) => {
                  Q(e.target.value);
                  M("search");
                }}
                onFocus={() => M("search")}
                onKeyDown={(e) => {
                  if (e.key === "Escape") M("");
                  if (e.key === "Enter" && results.length)
                    go(results[0][1], results[0][2]);
                }}
              />
              {popup === "search" && search && (
                <div className="fly">
                  {results.map(([v, n, q], i) => (
                    <button key={i} onClick={() => go(n, q)}>
                      {n} · {v}
                    </button>
                  ))}
                  {!results.length && "No matches"}
                </div>
              )}
            </div>
            <button title="Refresh" onClick={load}>
              <RefreshCw />
            </button>
            <button
              aria-label="Notifications"
              onClick={() => M(popup === "alerts" ? "" : "alerts")}
            >
              <Bell />
              {a.unread || ""}
            </button>
            <button
              aria-label="Profile"
              onClick={() => M(popup === "profile" ? "" : "profile")}
            >
              <b>{user.email[0].toUpperCase()}</b>
              <ChevronDown />
            </button>
            {popup === "alerts" && (
              <div className="fly">
                <button onClick={() => send("read")({})}>Mark all read</button>
                {a.alerts.map((x, i) => (
                  <button key={i} onClick={() => go(x.tab, x.search)}>
                    {x.title} · {date(x.at)}
                  </button>
                ))}
                {!a.alerts.length && "No alerts"}
              </div>
            )}
            {popup === "profile" && (
              <div className="fly">
                {user.email}
                <button onClick={() => go("Security")}>Account security</button>
                <button
                  onClick={async () => {
                    await api("auth/logout", {});
                    await reload();
                    nav("/admin");
                  }}
                >
                  <LogOut />
                  Sign out
                </button>
              </div>
            )}
          </div>
          <div className="surface" onClick={() => M("")}>
            <div className="crumb">
              Administration / {active} {c.demo ? " · Development demo" : ""}
            </div>
            <h2>{active}</h2>
            {error && <p role="alert">{error}</p>}
            {View ? (
              <View key={active} {...props} />
            ) : active === "Team" ? (
              <Team {...props} />
            ) : active === "KOKO" ? (
              <div className="panel">
                <KokoPanel data={a} save={send("koko")} />
              </div>
            ) : active === "Security" ? (
              <Security {...props} />
            ) : (
              <Activity />
            )}
          </div>
        </div>
      </div>
    </Desk.Provider>
  );
}
