import { connect, transaction, disconnect } from "../utils/db.js";
import { User, Pack, Settings } from "../models/index.js";
import { defaults, saveSettings, env } from "../utils/core.js";
import { sizes, email, password } from "../validators/index.js";
import bcrypt from "bcryptjs";
const address = email.parse(env.ADMIN_EMAIL),
  hash = await bcrypt.hash(password.min(14).parse(env.ADMIN_PASSWORD), 12);
await connect();
try {
  await transaction(async () => {
    if (await User.exists({ role: "ADMIN" }))
      throw Error("Admin already exists");
    await User.create({
      email: address,
      password: hash,
      role: "ADMIN",
      verified: true,
    });
    for (const ml of [0, ...sizes])
      await Pack.updateOne(
        { ml },
        { $setOnInsert: { quantity: 0 } },
        { upsert: true },
      );
    if (!(await Settings.exists({ key: "main" }))) await saveSettings(defaults);
  });
} finally {
  await disconnect();
}
