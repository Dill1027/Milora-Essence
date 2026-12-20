import "dotenv/config";
import mongoose from "mongoose";
import "../models/index.js";
mongoose.set("transactionAsyncLocalStorage", true);
let pending;
export function connect() {
  if (!pending)
    pending = open().catch((e) => {
      pending = undefined;
      throw e;
    });
  return pending;
}
async function open() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw Error("Set MONGODB_URI");
  await mongoose.connect(uri, {
    maxPoolSize: 6,
    maxIdleTimeMS: 60000,
    serverSelectionTimeoutMS: 10000,
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw Error("Transactions require a replica set");
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
export const transaction = (fn) =>
  mongoose.connection.transaction(fn, {
    readPreference: "primary",
    writeConcern: { w: "majority" },
  });
export const disconnect = () => {
  pending = undefined;
  return mongoose.disconnect();
};
