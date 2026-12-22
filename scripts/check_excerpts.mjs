import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const [folder, ...extra] = process.argv.slice(2);
if (!folder || extra.length) throw new Error("Usage: node scripts/check_excerpts.mjs <upstream document directory>");
const root = new URL("../", import.meta.url);
const config = JSON.parse(await readFile(new URL("config/addresses.json", root)));
const anchors = JSON.parse(await readFile(new URL("config/source-anchors.json", root)));
const upstream = new Map();
let total = 0;
let passed = 0;

async function original(filename) {
  if (upstream.has(filename)) return upstream.get(filename);
  const primary = path.join(folder, filename);
  let text;
  try {
    text = await readFile(primary, "utf8");
  } catch (error) {
    if (filename !== "worldwide_agentic_web_mvp_spec.md" || error.code !== "ENOENT") throw error;
    text = await readFile(path.join(folder, "..", "docs", filename), "utf8");
  }
  // Normalize only CRLF to LF for source matching. Preserve all other spacing
  // and indentation. Hash the verbatim decoded UTF-8 excerpt as published.
  const normalized = text.replaceAll("\r\n", "\n");
  upstream.set(filename, normalized);
  return normalized;
}

for (const id of Object.keys(config.copies)) {
  const copy = JSON.parse(await readFile(new URL(`copies/${id}/sections.json`, root)));
  let count = 0;
  for (const section of copy.sections) {
    total += 1;
    const page = copy.pages[section.page];
    try {
      const text = await original(page.file);
      const hash = createHash("sha256").update(section.excerpt, "utf8").digest("hex");
      const [url, anchor] = section.url.split("#");
      if (hash !== section.sha256 || !text.includes(section.excerpt) ||
          url !== page.url || (anchor !== undefined && !anchors.pages[url]?.includes(anchor))) {
        throw new Error("excerpt text, digest or source URL differs");
      }
      passed += 1;
      count += 1;
    } catch (error) {
      console.error(`${id}/${section.id}: ${error.message}`);
    }
  }
  console.log(`${id}: ${count}/${copy.sections.length} excerpts matched.`);
}
console.log(`Matched ${passed}/${total} excerpts.`);
process.exitCode = passed === total ? 0 : 1;
