# Milora Essence

*Discover Luxury, One Drop at a Time.*

React and Express storefront for perfume decants in Sri Lanka. The two applications are independently deployable. See [architecture](ARCHITECTURE.md), [Mongoose collections](server/models/index.js), [API routes](server/routes/api.js) and [integration tests](server/tests/store.js).

**Deployment status** — The [Vercel frontend](https://milora-essence.vercel.app) shows a dated catalogue with WhatsApp enquiries while the API is offline. Local checkout uses a real MongoDB replica set. There is no production database or external payment activation in this workspace.

See the [admin user manual and recovery guide](ADMIN.md) and [architecture](ARCHITECTURE.md).

## Run locally

Use Node.js 22.12 or a newer compatible LTS, npm, Chrome for browser tests, and MongoDB with replica set support. The local helper needs mongod and mongosh on macOS or Linux. Run from the repository root.

```sh
npm ci
npm ci --prefix client
npm ci --prefix server
cp client/.env.example client/.env
cp server/.env.example server/.env
openssl rand -hex 48
```

Skip the copy commands if you already have environment files. Put the generated value in server/.env as JWT_SECRET. Generate another independent secret for MFA_SECRET before enrolling staff. Use the provided loopback URI or a separate development Atlas database ending in _dev. Keep secrets out of the client.

```sh
sh local-db.sh
npm run seed
npm run dev
```

Skip local-db.sh if using Atlas or the local instance is already running. The helper starts a loopback-only single-node replica set on port 27187 under .local/mongo. Stop it with `mongosh --port 27187 --eval 'db.adminCommand({shutdown:1})'`. This local instance is for development only.

Open [the shop](http://localhost:5173). Vite forwards /api and /sitemap.xml to port 4000. The API exposes /health. Use `npm run dev --prefix client` and `npm run dev --prefix server` for separate processes. The seed skips a populated catalogue and refuses production. SCENT10 gives a 10% demo discount. Sample prices, inventory, fragrance notes and photography are illustrative. Photo filenames record Unsplash image IDs. Replace demonstration assets and copy before launch.

## Create the first administrator

Set ADMIN_EMAIL and ADMIN_PASSWORD privately for one command. Use an unused email and a unique password of 14–64 characters within bcrypt's 72-byte limit. Example for zsh

```sh
read 'ADMIN_EMAIL?Administrator email '
read -s 'ADMIN_PASSWORD?Administrator password '
export ADMIN_EMAIL ADMIN_PASSWORD
npm run admin
unset ADMIN_EMAIL ADMIN_PASSWORD
```

The command creates one verified administrator, initializes supply bins and defaults for a fresh database, and refuses a second bootstrap. Sign in at [/admin](http://localhost:5173/admin). Only staff authenticate. The public store supports guest checkout, local carts and wishlists, and private order links. Customer registration and login are disabled. Without SMTP, development email is written to private JSON files under .local/mail or DEV_MAIL_DIR. Keep these outside web roots and delete them after use.

## Verify

```sh
npm run build
npm test
npm audit
npm audit --prefix client
npm audit --prefix server
```

Tests require a loopback MongoDB URI with a database ending in _dev, database creation privileges, Chrome, and free ports 4189 and 5189. Each run creates and drops an isolated database. The suite runs API and browser tests, including a mobile purchase, staff dashboard, simultaneous reservations and checkout retries, payment failures, split-bottle consumption, guest order tracking, signed callbacks, reporting and account authorization. The suite covers staff authenticator replay, scoped access, publishing, returns, refunds and bundle restoration. Signing tests use fixtures and never move money.

## Deployment checklist

1. Create distinct Atlas staging and production databases. Configure a database user with access to the chosen database, restrict network access to trusted API egress addresses and set the server MONGODB_URI to its TLS connection string including the database name. Use a replica set or sharded cluster. Models initialize collections and indexes on startup. Run the bootstrap once against the intended database. Never seed production.
2. Deploy the server directory from the current source revision with [render.yaml](render.yaml) or a Render web service. Build with `npm ci --omit=dev` and start with `npm start`. Configure [server variables](server/.env.example) on the host. Set NODE_ENV=production, ORIGIN=https://milora-essence.vercel.app and API_URL to the public HTTPS API origin, both without trailing slashes. Supply independent JWT_SECRET and MFA_SECRET values of at least 32 characters each, SMTP_URL and MAIL_FROM. Preserve MFA_SECRET across deployments. Set PROXY_HOPS only for the verified trusted proxy topology. Use an always-running instance. Check /health and /api/store.
3. In client, run `API_URL=https://your-api-host node proxy.js` with the actual API hostname. This writes the two same-origin proxy rules into vercel.json. Deploy that directory to the existing milora-essence Vercel project with Vite, `npm run build` and output dist. Keep [VITE_API_URL](client/.env.example) set to /api. Verify login cookies, API origin checks, sitemap, PDF downloads and deep links on the final domain. The current static deployment must be replaced after configuring the proxy.
4. Set CLOUDINARY_URL only on the API for image uploads. Existing HTTPS image URLs also work. Bank receipts are private MongoDB data. Verify SMTP delivery for account links and order status notices.
5. Configure payment methods in admin settings. COD confirms immediately. Set public bank instructions before enabling Bank. Enter an international WhatsApp number using digits only and enable WhatsApp for enquiries. For PayHere, set PAYHERE_ID and PAYHERE_SECRET with sandbox credentials and leave PAYHERE_LIVE=false. Configure the public API_URL for /api/notify. Test successful, failed, replayed, cancelled and late callbacks against the [PayHere checkout specification](https://support.payhere.lk/api-&-mobile-sdk/checkout-api). Only activate live credentials and PAYHERE_LIVE=true after reconciliation testing. No card data is stored.
6. Review prices, shipping zones, policies, assets, permissions, backups and stock. Replace all demo content. Disable demo only when the store is ready to trade. Run a real staging purchase and recovery drill before opening orders.

## Store operations

- Settings holds public branding, policies, bank and delivery information. Never enter secrets there. Policy keys are about, contact, faq, shipping, privacy, terms and returns. Upload a logo for both store and invoices.
- Products use unique slugs and SKUs. Enter top, middle and base notes in that order. Discovery variants reserve the selected components together. Brand, category and supplier names can be renamed.
- Inventory records a purchase per bottle. Enter capacity in ml and purchase cost in LKR. Use negative adjustments for wastage. Positive bottle corrections can reverse recorded losses. Supply size 0 is packaging. Positive sizes are atomizers in ml. Accessory bins have internal negative identifiers. Reports lists low-stock products.
- Unconfirmed stock holds expire after 30 minutes. A valid bank receipt extends the hold by 24 hours. Verify actual bank settlement before marking payment verified. Verified holds remain reserved until confirmation or cancellation. WhatsApp enquiries require manual confirmation. For COD and WhatsApp mark delivered after collection. Refunds, chargebacks and returns require staff reconciliation.
- Marketing supports scheduled banners and coupons, subscriber management and moderation of verified reviews. Start dates are inclusive and end dates exclusive at UTC midnight. Reports use Colombo dates, paid orders by placement date and current inventory. CSV, printing and A4 PDF invoices are available.

## Recovery and remaining limitations

Use Atlas backups and point-in-time recovery where available. Store encrypted database exports separately from Cloudinary backups. Restore to a fresh cluster first. Pause writes, verify indexes and compare balances, active reservations, orders, receipts and payment references with provider records before switching MONGODB_URI. Reconcile missed callbacks before resuming sales.

The catalogue and staff detail lists load in full. Load-test before scaling. Rate limits are per process. Status emails have no durable retry queue. The Instagram section uses a configurable profile link and product gallery. Newsletter collection does not send campaigns. PDF standard fonts have limited Unicode coverage. Metadata is client-rendered. Third-party sandbox and production flows still need verification. Existing records from any previous database have not been imported.

## KOKO readiness

KOKO is disabled. The [official integration FAQ](https://kokolk.freshdesk.com/support/solutions/articles/80001134161-what-plugins-are-available-for-website-integration-) confirms API support. It does not specify the merchant request, redirect or callback verification contract. The [consumer FAQ](https://kokolk.freshdesk.com/support/solutions/articles/80000687034-what-is-koko-) describes the three-instalment plan. Demo mode shows approximate thirds, rounded to cents. These are illustrations, not eligibility or repayment quotes. Checkout includes delivery and coupon adjustments. The disabled option cannot submit an order.

In Admin → KOKO, toggle demo previews and enter a contracted percentage if known. No commission rate is assumed. The internal estimate applies basis points to the full LKR charge and rounds once to the nearest cent. It excludes fixed fees and taxes. When supported, each payment snapshots the rate, commission and estimated net. The KOKO panel totals paid transactions and excludes pending, failed, cancelled and refund-due transactions. Rates and estimates are staff-only.

The [payment service](server/services/koko.js) has no registered provider transport. The internal event schema is a boundary for already verified facts. Never bind it directly to a route or trust browser redirects. No KOKO credentials, HTTP callback path, provider payload, signing rules or merchant logo are included. No environment variable or admin action alone can enable payment.

Before activation obtain the following from KOKO.

1. The current Sri Lankan merchant integration pack, approved assets and written branding permission under the [merchant terms](https://paykoko.com/merchant-terms), section 14. Confirm eligibility limits, rounding, displayed copy and contracted fee basis.
2. The sandbox and production configuration, merchant identity, credentials, signing and key rotation instructions. KOKO_MODE and KOKO_CREDENTIALS in server/.env.example are Milora's internal server-only configuration slots. Keep them off and empty until the verified adapter defines credential handling. Never put secrets into website settings or Vite variables.
3. Implement and register the documented transport. Connect authorized checkout to payment initiation after the order transaction commits. Use the documented idempotency mechanism, enforce approved redirect destinations, and wire the official notification and reconciliation flow. Verify authenticity, merchant, environment, reference, status, amount and currency before settlement. Keep pending holds bounded and flag successful payments arriving after release for refund review.
4. Verify genuine sandbox fixtures including replays, mismatches, concurrent events, failures, cancellation, timeouts, returns and settlement totals. Verify existing payment methods. Configure production separately and require explicit admin enablement.

The automated tests exercise the disabled checkout, browser estimates and internal transactional rules with isolated test data. They do not authenticate any actual KOKO message or transfer funds.

## Facebook catalogue, 21 December 2026

The [Milora Essence page](https://www.facebook.com/people/Milora-Essence/61597226783705/) supplied eight 10 ml decants and a Christmas set. Product images are stored under client/public/catalogue. From server run `node scripts/facebook.js` against a development database. This inserts missing listings, hides the five original demo listings in demo mode and leaves inventory unchanged. Record real stock before taking checkout orders. Full bottles are enquiry only. Use catalogue CSV export for migration, remapping bundle variant IDs to the destination database after importing the individual fragrances.

The temporary Vercel build uses VITE_PUBLIC_CATALOGUE=true and client/src/collection.json for public browsing while the API is offline. This snapshot does not sync with Facebook or the dashboard. Disable it when the production API is connected. Replace the dated Christmas artwork after the promotion. Public prices revert to the regular amount after December 25 in Sri Lanka.

Prices and photo references include [Armaf](https://www.facebook.com/reel/1860672201876580/), [Atralia](https://www.facebook.com/photo/?fbid=122102676615574226), [Rebel](https://www.facebook.com/photo/?fbid=122100862365574226), [Mayar](https://www.facebook.com/photo/?fbid=122100862317574226), [Khamrah](https://www.facebook.com/photo/?fbid=122100862275574226), [Elixir](https://www.facebook.com/photo/?fbid=122096273535574226), [Freeze In Flames](https://www.facebook.com/photo/?fbid=122096273409574226), [Vulcan Bleu](https://www.facebook.com/photo/?fbid=122096273373574226) and the [Christmas set](https://www.facebook.com/photo/?fbid=122109972783574226).

Fragrance notes were also checked against [Armaf](https://armaf.com/products/club-de-nuit-w), [Afnan Rebel](https://afnan.com/products/9-pm-rebel), [Afnan Elixir](https://afnan.com/products/9-pm-elixir), [Lattafa Mayar](https://lattafa.com/product/mayar/), [Lattafa Khamrah](https://lattafa.com/product/khamrah/) and [Freeze In Flames](https://store.shure-cosmetics.co.uk/unisex-fragrances/riiffs-freeze-in-flames-unisex-100ml-edp).
