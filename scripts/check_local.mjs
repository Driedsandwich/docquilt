import { readFile } from "node:fs/promises";

const [mode, folder, ...extra] = process.argv.slice(2);
const staged = mode === "--staged";
if ((mode && !staged) || (staged && !folder) || extra.length) {
  throw new Error("Usage: node scripts/check_local.mjs [--staged <bundle>]");
}
const config = JSON.parse(await readFile(new URL("../config/addresses.json", import.meta.url)));
const { site, copies } = config.local;
const answer = new URL(config.site.network, site).href;
const plan = [
  ["site", answer, new URL(copies).origin],
  ["site", answer],
  ...Object.entries(config.copies).map(([id, copy]) => [
    "copies", new URL(id + "/" + copy.network, copies).href, new URL(site).origin,
  ]),
];
const argv = process.argv;
let failures = 0;
for (const [index, [root, target, origin]] of plan.entries()) {
  process.argv = [argv[0], "scripts/check_partner.mjs", ...(staged ? ["--staged", folder + "/" + root] : []),
    target, ...(origin ? ["--origin", origin] : [])];
  process.exitCode = 0;
  try {
    await import(new URL("./check_partner.mjs?check=" + index, import.meta.url));
    if (process.exitCode !== 0) failures += 1;
  } catch (error) {
    console.error(error.message);
    failures += 1;
  }
}
process.argv = argv;
process.exitCode = failures ? 1 : 0;
console.log(`Passed ${plan.length - failures} of ${plan.length} partner checks.`);
