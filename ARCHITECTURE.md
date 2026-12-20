# Milora Essence architecture

The monorepo has two independent packages and lockfiles. The root package supplies development and test commands only.

## Client

Vite serves the React application. React Router handles browser navigation. Redux Toolkit holds catalogue, identity, cart and wishlist state. Axios sends requests through /api with cookies. Local storage holds the guest basket, wishlist and guest access keys. Only staff authenticate at /admin. Guest checkout records customer contacts for reporting and issues private order keys. Cart and wishlist data stay on the device. The staff UI is lazy loaded for administrators. Tailwind, Framer Motion, Lucide and Recharts provide styling, transitions, icons and interactive report charts.

## Server

Express routes live in server/routes/api.js. Controllers implement request handling. Middleware checks browser origin, session and role. Validators parse customer and product input. Services encapsulate stock, catalogue, payment, order, invoice and report logic. Utilities handle database lifecycle, email, settings and image processing.

Mongoose models in server/models/index.js explicitly name the core store collections and supporting sessions, families, pages, media, supplyOrders and kokoConfig collections. References use ObjectIds. Products embed image URLs and descriptive attributes. Variants, bottles, suppliers and purchases are separate. Accounts embed addresses. Orders snapshot product, customer, pricing and status history. Payment references are unique and optional. Payment images are excluded from ordinary queries and re-encoded before storage.

## Inventory invariants

- A bottle's physical remaining ml plus consumed ml plus wastage equals its purchase capacity. Available ml equals remaining minus reserved. The same distinction applies to physical and reserved supply counts.
- The API recomputes price, coupon, delivery and aggregate volume demand. The UI accepts whole LKR prices and integer discount percentages. MongoDB stores monetary amounts in integer cents. Discounts are applied to merchandise. Order lines snapshot net cents. Purchase cost per allocation is rounded to the nearest cent using integer arithmetic.
- Mongoose transaction context propagates to all model operations using transactionAsyncLocalStorage. Transactions reserve bottles oldest first, plus one size-specific atomizer and one generic package per decant and the configured accessory quantities. A discovery set expands into its component decants before reservation. Conditional updates require sufficient unreserved stock. Any failed allocation aborts the whole transaction. Conflicts retry from a fresh snapshot. A unique request hash handles repeated identical checkout requests.
- Reservations retain their allocation history. The expiry worker cancels active expired holds on startup and every 30 seconds. Quotes and checkout also run cleanup. Deleting expired holds without releasing allocations would strand volume.
- Confirmation consumes the reserved amounts, records ledger entries and deactivates the hold. Cancellation before confirmation frees reservations. Cancellation after confirmation reverses the exact allocations. Returns require manual inspection. Payment state is independent of fulfilment.
- MongoDB aggregation pipelines join paid orders to payments and group net amounts and quantities by date, customer, brand, product, volume or payment method. Dates use Asia/Colombo. Inventory reports show current available ml. Dashboard profit subtracts refunds, allocated liquid costs, configured atomizer, packaging and handling costs, delivery revenue, tax and gateway fees. It excludes overhead.

## Access boundaries

The API validates JWTs in HTTP-only cookies against active users and session versions. Browser writes require the configured origin. PayHere callbacks use separate signature, merchant, currency, order and amount checks. A guest needs the random access key supplied at checkout. Only a matching guest key or staff with Orders or Payments access may download its invoice. Receipt retrieval requires Payments. Critical admin changes write audit records.

## Administration API

The client loads a role-filtered workspace with GET /api/admin. POST /api/admin accepts an action and data object. The permission map in server/middleware/permissions.js defines module commands. The controller validates access before dispatching to catalogue, merchandising, operations, content or account services. Database mutations and their audit entries share a transaction. Image uploads, mail and gateway communication have independent external lifecycles.

GET /api/admin/metrics and /api/admin/reports accept start and end dates. Reports also accept group. GET /api/admin/audit accepts q, page and sort and returns 20 rows plus a more flag. Other tables filter and paginate the loaded module data in the browser. GET /api/admin/receipt/:id requires Payments access. POST /api/admin/security manages authenticator enrollment, password changes and session revocation. Staff cookies rotate on activity after 15 minutes and expire after eight hours. Development uses JWT_SECRET as an encryption fallback when MFA_SECRET is empty. Changing the encryption key renders existing authenticator enrollments unreadable.
