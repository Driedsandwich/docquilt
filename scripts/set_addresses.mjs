import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { actionNames, copyDescription, networkSource } from "../config/networks.mjs";

const root = new URL("../", import.meta.url);
const read = file => readFile(new URL(file, root), "utf8");
const json = value => JSON.stringify(value, null, 2) + "\n";
const [flag, ...extra] = process.argv.slice(2);
if (!["--public", "--local", "--check"].includes(flag) || extra.length) {
  throw new Error("Usage: node scripts/set_addresses.mjs --public|--local|--check");
}
const config = JSON.parse(await read("config/addresses.json"));
const check = flag === "--check";
const active = check ? config.active : flag.slice(2);
if (!["local", "public"].includes(active)) throw new Error("Unknown address preset.");
const siteBase = active === "public" ? config.site.public : config.local.site;
const copiesBase = active === "public" ? config.copiesBase : config.local.copies;

function address({ brand, network }, base) {
  if (!/^[a-z][a-z0-9_]*$/.test(network)) throw new Error("Use lowercase letters, digits and underscores for a network name.");
  return { brand, network, base, url: new URL(network, base).href };
}
const copies = Object.fromEntries(Object.entries(config.copies).map(([id, record]) => [
  id, { ...address(record, new URL(id + "/", copiesBase).href), description: copyDescription(config.site.brand) },
]));
const site = { ...address(config.site, siteBase), copies, peers: config.peers };
const templates = "vendor/agentify-website/templates/";
const blankManifest = JSON.parse(await read(templates + "agent-manifest.json"));
const samples = JSON.parse(await read("site/data/samples.json"));
const outputs = new Map();
const buildPaths = [];
const obsolete = [];
const frames = [...new Set([...Object.values(copies), config.peers.preflight].map(peer => new URL(peer.url).origin))];
const localFrames = frames.filter(origin => origin.startsWith("http:"));
outputs.set("site/index.html", (await read("config/site.html"))
  .replace("frame-src 'self'", ["frame-src 'self'", ...frames].join(" "))
  .replace("connect-src 'self' https:", ["connect-src 'self' https:", ...localFrames].join(" ")));
outputs.set("site/sections.mjs", await read("copies/shared/sections.mjs"));

function manifestFor(record, network, isAnswer) {
  const manifest = structuredClone(blankManifest);
  const name = record.network;
  manifest.brand = record.brand;
  manifest.networks = [{
    name, front_man: name, hocon: "./" + name + ".network.json",
    ...network.metadata, tags: ["agentified-website"],
  }];
  manifest.peer_policy.note = isAnswer
    ? "The model has no direct peer tools. Page-owned peer calls use configured destinations, consent and a required inspection."
    : "This network has no outbound peer tools.";
  manifest.linking.protocol = "nsdeploy-link/v1";
  manifest.linking.exports = [{ network: name, front_man: name, aliases: [name], url: name }];
  Object.assign(manifest.agent_mcp, { protocol: "nsdeploy-agent-mcp/v1", network: name, front_man: name });
  manifest.theme.primary = "#51318B";
  manifest.actions.agentTools = isAnswer ? actionNames : ["search_sections", "read_section"];
  return manifest;
}

for (const [folder, record] of [["site", site], ...Object.entries(copies).map(([id, copy]) => ["copies/" + id, copy])]) {
  const isAnswer = folder === "site";
  const network = networkSource(record, isAnswer ? samples.questions : undefined);
  const hocon = folder + "/" + record.network + ".hocon";
  const manifest = folder + "/agent-manifest.json";
  buildPaths.push([hocon, manifest]);
  outputs.set(hocon, "# Generated from config/networks.mjs by scripts/set_addresses.mjs.\n" + json(network));
  outputs.set(manifest, json(manifestFor(record, network, isAnswer)));
  outputs.set(folder + "/links.json", json({ version: 1, networks: { [record.network]: {} } }));
  outputs.set(folder + "/settings.mjs", "export const settings = " + json(record).trimEnd() + ";\n");
  if (!isAnswer) {
    const id = folder.split("/").at(-1);
    const data = await read(folder + "/sections.json");
    for (const section of JSON.parse(data).sections) {
      const digest = createHash("sha256").update(section.excerpt, "utf8").digest("hex");
      if (digest !== section.sha256) throw new Error("Excerpt digest differs: " + section.id);
    }
    outputs.set("site/data/" + id + ".json", data);
    for (const name of ["index.html", "copy.css", "page.js", "sections.mjs", "section-actions.js", "site-actions.js", "bridge-actions.js"]) {
      outputs.set(folder + "/" + (name === "bridge-actions.js" ? "bridge/" : "") + name, await read("copies/shared/" + name));
    }
  }
  for (const filename of await readdir(new URL(folder + "/", root))) {
    const existing = folder + "/" + filename;
    if (existing !== hocon && filename.endsWith(".hocon") && (await read(existing)).startsWith("# Generated from config/networks.mjs")) {
      obsolete.push(existing);
    }
  }
}

if (check) {
  const mismatches = [...obsolete];
  for (const [file, expected] of outputs) {
    if (await read(file).catch(() => null) !== expected) mismatches.push(file);
  }
  if (mismatches.length) throw new Error("Rebuild out-of-date files: " + mismatches.join(", "));
} else {
  for (const [file, data] of outputs) {
    const path = new URL(file, root);
    await mkdir(new URL("./", path), { recursive: true });
    await writeFile(path, data);
  }
}

let sequence = 0;
async function build(flags) {
  const script = "vendor/agentify-website/scripts/build_network.mjs";
  const { argv, exitCode } = process;
  const cwd = process.cwd();
  const log = console.log;
  try {
    process.chdir(fileURLToPath(root));
    for (const [hocon, manifest] of buildPaths) {
      let warned = false;
      console.log = (...args) => {
        warned ||= String(args[0]).startsWith("WARNING:");
        log(...args);
      };
      process.argv = [argv[0], script, hocon, "--manifest", manifest, ...flags];
      process.exitCode = 0;
      await import(new URL(script + "?build=" + ++sequence, root));
      if (process.exitCode !== 0 || warned) throw new Error("Build failed or warned: " + hocon);
    }
  } finally {
    process.chdir(cwd);
    process.argv = argv;
    process.exitCode = exitCode;
    console.log = log;
  }
}
if (!check) {
  await build([]);
  for (const file of obsolete) {
    await unlink(new URL(file, root));
    await unlink(new URL(file.replace(/\.hocon$/, ".network.json"), root)).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  config.active = active;
  await writeFile(new URL("config/addresses.json", root), json(config));
}
await build(["--check"]);
console.log(`Address preset: ${active}. Checked ${buildPaths.length} networks.`);
