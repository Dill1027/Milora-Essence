import app from "./app.js";
import { connect } from "./utils/db.js";
import { env } from "./utils/core.js";
import { expire } from "./services/orders.js";
await connect();
await expire();
setInterval(
  () => expire().catch(() => console.warn("Reservation expiry failed")),
  30000,
).unref();
app.listen(Number(env.PORT || 4000));
