import { readFile } from "node:fs/promises";

const [folder, ...extra] = process.argv.slice(2);
if (!folder || extra.length) throw new Error("Usage: node scripts/serve_site.mjs <staged site directory>");
const config = JSON.parse(await readFile(new URL("../config/addresses.json", import.meta.url)));
const server = new URL("../vendor/agentify-website/scripts/serve_site.mjs", import.meta.url);
process.argv = [process.argv[0], server.pathname, folder, "--port", new URL(config.local.site).port];
await import(server.href);
