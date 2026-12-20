import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
mkdirSync(".local", { recursive: true });
const dir = mkdtempSync(".local/vercel-");
for (const path of [
  "package.json",
  "package-lock.json",
  "app.js",
  "controllers",
  "services",
  "models",
  "routes",
  "validators",
  "utils",
  "middleware",
])
  cpSync("server/" + path, dir + "/" + path, { recursive: true });
cpSync("client/dist", dir + "/public", { recursive: true });
cpSync("deployment/vercel.json", dir + "/vercel.json");
mkdirSync(dir + "/api");
writeFileSync(dir + "/api/index.js", 'export {default} from "../app.js";\n');
console.log(dir);
