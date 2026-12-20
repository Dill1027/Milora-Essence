# Milora Essence owner and staff manual

## First sign-in

Follow the [setup and deployment checklist](README.md) to bootstrap the first owner. Open /admin on the store domain. Use your own staff email and password. The local development account is separate from production.

1. Choose **Security**. Enter your current password, choose **Set up authenticator**, scan the QR in your authenticator app, then enter the password and six-digit code to activate. Sign in again with the next code. Keep a protected backup of your authenticator. Never forward the QR.
2. Check **My sessions**. Revoke any unfamiliar device. Staff sessions expire after eight hours. A password change signs you out. Use the /admin/forgot password reset link if necessary. Resetting a password leaves the authenticator requirement in place.
3. Under **Team**, add each staff member with a unique initial password of at least 14 characters. Ask them to change it at first sign-in and enroll an authenticator. Keep a second trusted owner for recovery. An owner can deactivate another staff account. Changes revoke that person's sessions.
4. Review **Audit** for staff, security, product price, fulfilment, stock and publishing changes. Search by action or record ID. Only owners have Team, Settings and Audit access. There is no audit deletion control.

| Role | Default responsibilities |
| --- | --- |
| Owner | All modules, payments, financial reports and staff |
| Manager | Products, inventory, purchases, orders, customers, promotions and delivery |
| Inventory | Stock and purchases |
| Processing | Orders and delivery |
| Content | Pages, banners, homepage, media and product SEO |

Custom module names must match the case shown in Team. A custom list replaces the role defaults. Grant Reports only to staff authorized to see financial and customer sales data. All staff can manage their own security.

## Opening the store

- In **Settings**, check the business identity, invoice logo, favicon, brand colours, bank instructions, phone, public email, WhatsApp digits including country code and social links. Enter whole LKR prices and percentage rates. Tax applies to discounted merchandise. Configure delivery defaults, available methods, estimated gateway rates and staff order alerts. Keep gateway credentials exclusively in server configuration.
- **Delivery** overrides default shipping by district. Review free delivery thresholds, courier, duration, restrictions, COD availability and extra COD fees. Test a checkout in each service area. A COD surcharge can still apply to free shipping.
- In **Content**, upload JPG or PNG media up to 2 MB with Cloudinary configured, assign alt text and categories, or supply an HTTPS URL. Replacing an image can affect multiple placements. Remove live references before archiving. Edit desktop and mobile hero images, section order, navigation destinations and visibility. Use internal paths starting with a slash. Check the storefront on a phone after saving.
- Save page drafts, preview and publish when approved. Draft edits leave the published copy intact. Unpublishing restores the storefront fallback copy. Homepage and settings saves take effect immediately. Schedule promotional banners in Marketing. Turn off demo and maintenance only after checking published pages, stock, payments, taxes and test receipts.

## Catalogue and purchasing

1. Create brands, categories and fragrance families in **Products**. Add a product with a unique slug and SKU. Supply fragrance details, photos, related items and SEO text. The first photo is the main image.
2. Configure sizes, unique variant SKUs, regular and optional lower sale prices, and per-decant atomizer, packaging and handling costs. Review estimated margins against recorded bottle purchases. Preview before publishing. Archive discontinued products to retain order history.
3. For batch editing, first export the catalogue CSV. Keep JSON columns intact. Retain IDs for updates and clear them for new products. Use unique SKUs and slugs. Import at most 100 products per batch. Review the result before publishing.
4. In **Purchases**, register the supplier and create a purchase order for one liquid batch or one supply item. Record the invoice reference, date, total cost and quantity in ml or units. Confirm receipt only when goods arrive. Record supplier payments against the outstanding amount. For immediate bottle intake use **Inventory → Receive bottle**. Avoid recording the same delivery through both paths.
5. Stock the matching atomizer size and packaging box. Add accessories such as labels or caps with the required quantity per decant. Positive accessory usage affects every decant, so stock supplies before enabling usage. For liquid wastage enter a negative adjustment and a reason. Positive corrections reverse recorded wastage. Check movement history.
6. For discovery sets, add existing component sizes and quantities to a bundle variant, then set its selling price and discount. Nested sets are unsupported. Stock availability depends on all components and their packaging. A sale consumes the component stock together.

## Daily workflow

Use Refresh for current figures. Search for a product, order reference, customer or module. Open the bell for alerts and mark them read after review. Tables support local search, sorting and page controls. Clear global search to see all records.

- **Orders** supports telephone, WhatsApp and in-store entry. Add each line, enter the buyer's details, review the server quote and confirm once. COD confirms immediately. Confirm WhatsApp enquiries after agreement. Unconfirmed reservations normally last 30 minutes.
- **Payments** lets you inspect bank receipts. Upload extends the hold by 24 hours. Check the bank account before verification, then confirm the order. Verified holds stay reserved until confirmation or cancellation. PayHere requires a valid server callback. KOKO remains disabled pending merchant documentation, approved assets and credentials.
- Print the invoice and packing slip, then move confirmed orders through Processing, Packed, Shipped and Delivered. Add courier and tracking details. Mark COD or WhatsApp delivered after collection. Keep private instructions in internal notes.
- Cancellation releases an active hold or reverses consumed allocations before shipment. For a shipped or delivered item, resolve the return with the customer. Customers can submit a request from their delivered order. Check the alert, inspect returned items and mark Returned when received. Returned stock requires manual inspection and reconciliation.
- Process refunds through the original payment channel, then record the **cumulative** refunded amount and reason. Enter actual settlement totals, dates and references from statements. These actions record external transactions. They do not transfer funds.
- **Customers** groups guest purchases by the supplied email for reporting. No customer login is required. Keep order links private. A delivered order link allows product reviews and return requests. **Marketing** manages scoped coupons, quantity thresholds, dates, usage limits, subscriber lists and verified-purchase review moderation. Campaign end dates are exclusive.

## Reporting and recovery

Dashboard totals use paid orders by placement date in Asia/Colombo, less refunds. Cancelled and returned orders are excluded. Grouped merchandise reports allocate refunds proportionally and exclude delivery and tax. Estimated profit excludes overhead. Inventory valuation and wastage show current balances. Use CSV or Print / PDF for authorized exports. Restrict access to downloaded files and delete them when no longer required.

1. Enable Atlas snapshots and point-in-time recovery where the plan supports them. Set a retention schedule, test restores and restrict restore privileges. Protect Cloudinary originals and the stable MFA_SECRET separately. CSV files cannot restore a database.
2. During an incident, suspend checkout, stop API writers and reservation workers, preserve current data and record the incident time. Capture provider transactions independently.
3. Restore the chosen snapshot or recovery point into an isolated cluster. Use the original MFA_SECRET and a fresh JWT_SECRET. Keep outbound mail and real gateways disconnected during testing. Check indexes, owner access, audit history, payment references, receipts, supplier balances and bottle and packaging quantities. Account for automatic expiration of overdue reservations on API startup.
4. Reconcile orders and callbacks after the recovery point against bank and provider records. Check for duplicate captures, refunds and stale holds. Switch the protected MONGODB_URI, restart the API, verify health, sign-in, invoice access and checkout, then reopen sales. Keep the old cluster isolated until reconciliation is signed off.
