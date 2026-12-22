import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { hostingPaths } from "./hosting.mjs";

const [folder, ...extra] = process.argv.slice(2);
if (!folder || extra.length) throw new Error("Usage: node scripts/serve_copies.mjs <staged copies directory>");
const config = JSON.parse(await readFile(new URL("../config/addresses.json", import.meta.url)));
const root = path.resolve(folder);
const origin = new URL(config.local.copies);
const headersByPath = new Map(Object.entries(config.copies).flatMap(([id, copy]) =>
  hostingPaths("/" + id + "/", copy.network, true)));
const types = new Map([
  [".html", "text/html"], [".js", "text/javascript"], [".mjs", "text/javascript"],
  [".json", "application/json"], [".css", "text/css"], [".md", "text/plain"],
]);

const server = createServer(async (request, response) => {
  if (!["GET", "HEAD"].includes(request.method)) {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  try {
    const { pathname } = new URL(request.url, origin);
    const [id, ...parts] = pathname.slice(1).split("/");
    if (!Object.hasOwn(config.copies, id) || !parts.every(part => /^[a-z0-9_.-]*$/iu.test(part) && ![".", ".."].includes(part))) {
      response.writeHead(404).end();
      return;
    }
    if (!parts.length) {
      response.writeHead(308, { Location: pathname + "/" }).end();
      return;
    }
    const filename = pathname.endsWith("/") ? pathname + "index.html" : pathname;
    const bytes = await readFile(path.join(root, filename));
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": (types.get(path.extname(filename)) ?? "application/octet-stream") + "; charset=utf-8",
      ...headersByPath.get(filename),
    }).end(request.method === "HEAD" ? undefined : bytes);
  } catch {
    response.writeHead(404).end();
  }
});

server.once("error", error => {
  console.error("The loopback copy server could not listen: " + error.message);
  process.exitCode = 2;
});
server.listen(Number(origin.port), "127.0.0.1", () => console.log("Serving public copies at " + origin.href));
