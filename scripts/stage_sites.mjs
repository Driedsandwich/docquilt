import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hostingPaths } from "./hosting.mjs";

const [output, ...extra] = process.argv.slice(2);
if (!output || extra.length) throw new Error("Usage: node scripts/stage_sites.mjs <new bundle directory>");
const root = fileURLToPath(new URL("../", import.meta.url));
const destination = path.resolve(output);
const config = JSON.parse(await readFile(path.join(root, "config/addresses.json"), "utf8"));
const names = Object.keys(config.copies);
await mkdir(destination);
for (const folder of ["site", ...names.map(id => "copies/" + id)]) {
  const source = path.join(root, folder);
  const target = path.join(destination, folder);
  await mkdir(target, { recursive: true });
  for (const filename of await readdir(source)) {
    if (["runtime", "tests", "README.md"].includes(filename) || filename.endsWith(".hocon")) continue;
    await cp(path.join(source, filename), path.join(target, filename), { recursive: true });
  }
  await cp(path.join(root, "LICENSE"), path.join(target, "LICENSE"));
  await cp(path.join(root, "runtime"), path.join(target, "runtime"), {
    recursive: true,
    filter: item => !item.endsWith(".txt") || path.basename(item) === "LICENSE.txt",
  });
}
const answerHeaders = hostingPaths("/", config.site.network);
const copyHeaders = names.flatMap(id => hostingPaths("/" + id + "/", config.copies[id].network, true));
for (const [folder, paths] of [["site", answerHeaders], ["copies", copyHeaders]]) {
  const headers = paths.map(([source, fields]) => ({
    source, headers: Object.entries(fields).map(([key, value]) => ({ key, value })),
  }));
  const text = paths.map(([file, fields]) => file + "\n" + Object.entries(fields)
    .map(([key, value]) => `  ${key}: ${value}`).join("\n")).join("\n");
  await writeFile(path.join(destination, folder, "vercel.json"), JSON.stringify({ headers }, null, 2) + "\n");
  await writeFile(path.join(destination, folder, "_headers"), text + "\n");
}
await writeFile(path.join(destination, "site", ".nojekyll"), "");
console.log(`Staged the answer site and ${names.length} document copies (${config.active} preset).`);
