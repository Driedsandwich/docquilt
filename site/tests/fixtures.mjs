import { readFileSync } from "node:fs";
import { settings } from "../settings.mjs";

export const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
export const json = path => JSON.parse(read(path));
export const samples = json("../data/samples.json");
export const copies = Object.fromEntries(Object.keys(settings.copies).map(id => [id, json(`../data/${id}.json`)]));
export const siteManifest = json("../agent-manifest.json");
export const siteNetwork = json(`../${settings.network}.network.json`);
