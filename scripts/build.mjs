// Copies only the public files into dist/, so tests, functions and settings are never served.
import { cpSync, readdirSync, rmSync } from "node:fs";

const PRIVATE = new Set(["dist", "functions", "netlify", "node_modules", "scripts", "tests", "social", "package.json", "package-lock.json", "README.md", "netlify.toml", "wrangler.toml"]);

rmSync("dist", { recursive: true, force: true });
for (const name of readdirSync(".")) {
  if (!name.startsWith(".") && !PRIVATE.has(name)) cpSync(name, `dist/${name}`, { recursive: true });
}
console.log("Built dist/");
