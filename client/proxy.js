import fs from "node:fs";
const target = new URL(process.env.API_URL);
if (target.protocol !== "https:" || target.origin !== process.env.API_URL)
  throw Error("Set API_URL to the HTTPS API origin, without a trailing slash");
const config = JSON.parse(fs.readFileSync("vercel.json"));
config.rewrites = [
  ...["/api/:path*", "/sitemap.xml"].map((source) => ({
    source,
    destination: target.origin + source,
  })),
  { source: "/(.*)", destination: "/index.html" },
];
fs.writeFileSync("vercel.json", JSON.stringify(config, null, 2) + "\n");
