import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { registerActions as registerFind } from "../bridge/bridge-actions.js";
import { registerSectionActions } from "../../copies/shared/section-actions.js";
import { retrieve } from "../corpus.mjs";
import { settings } from "../settings.mjs";
import { copies, json, samples, siteNetwork } from "./fixtures.mjs";

const anchors = json("../../config/source-anchors.json");

test("all 23 excerpt bytes match their digests and the packaged snapshots match the published copies", () => {
  const ids = new Set();
  for (const [id, copy] of Object.entries(copies)) {
    assert.deepEqual(copy, json(`../../copies/${id}/sections.json`));
    for (const section of copy.sections) {
      assert.ok(!ids.has(section.id));
      ids.add(section.id);
      assert.ok(section.excerpt.split(/\s+/u).length <= 150);
      assert.equal(createHash("sha256").update(section.excerpt, "utf8").digest("hex"), section.sha256);
    }
  }
  assert.equal(ids.size, 23);
});

test("each source link uses a checked anchor or the exact upstream page", () => {
  for (const copy of Object.values(copies)) {
    for (const section of copy.sections) {
      const [page, hash, extra] = section.url.split("#");
      assert.equal(extra, undefined);
      assert.equal(page, copy.pages[section.page].url);
      assert.ok(hash === undefined || anchors.pages[page].includes(hash), section.id);
    }
  }
});

test("all bridge records expose the correct license and MDN attribution", async () => {
  for (const [id, copy] of Object.entries(copies)) {
    const registry = bridgeRegistry(settings.copies[id]);
    registerSectionActions(registry.wrapper, { availability: "bridge", callerOrigins: ["*"] }, async () => copy);
    for (const section of copy.sections) {
      const { result } = await registry.call("read_section", { id: section.id });
      const source = result.section;
      assert.equal(source.sourceUrl, copy.pages[section.page].url);
      assert.equal(source.commit, copy.commit);
      assert.equal(source.copiedAt, "2026-12-03");
      assert.ok(source.version);
      if (id === "mdn-cors") {
        assert.equal(source.license, "CC-BY-SA 2.5");
        assert.equal(source.attribution, "Mozilla Contributors");
        assert.equal(source.licenseUrl, "https://creativecommons.org/licenses/by-sa/2.5/");
      } else assert.match(source.license, /^Apache-2\.0/);
    }
  }
});

test("the expanded instructions in all four networks exclude excerpt text and fit the limit", () => {
  const networks = [[settings.network, siteNetwork], ...Object.entries(settings.copies).map(([id, peer]) =>
    [peer.network, json(`../../copies/${id}/${peer.network}.network.json`)])];
  for (const [name, config] of networks) {
    const network = new AgentNetwork(config, name);
    assert.deepEqual(validateNetwork(network).errors, []);
    for (const { name: agent } of config.tools) {
      const { kind, spec: { instructions } } = network.classifyTool(agent);
      if (kind === "toolbox") {
        assert.equal(instructions, undefined, agent);
        continue;
      }
      assert.equal(typeof instructions, "string", agent);
      assert.ok(instructions.length <= 5000, agent);
      for (const copy of Object.values(copies)) {
        for (const { excerpt } of copy.sections) {
          assert.ok(!instructions.includes(excerpt));
          for (const line of excerpt.split(/(?<=[.!?])\s+/u).filter(line => line.length > 40)) {
            assert.ok(!instructions.replace(/\s+/gu, " ").includes(line.replace(/\s+/gu, " ")));
          }
        }
      }
    }
  }
});

function bridgeRegistry(peer) {
  const scope = { base: peer.base, network: peer.network };
  const registry = new ActionRegistry();
  const wrapper = { register: definition => registry.register(scope, definition) };
  const entry = name => [...registry.entries.values()].find(item => item.name === name);
  const prepare = (name, args) => registry.prepare({ kind: "action", action: entry(name).ref, arguments: args });
  const call = async (name, args) => (await registry.execute(prepare(name, args), Boolean, "bridge-test"))[0];
  return { wrapper, entry, prepare, call };
}

test("the answer find bridge accepts only a short query and returns relevant citations", async () => {
  const registry = bridgeRegistry(settings);
  registerFind(registry.wrapper, async () => copies);
  const entry = registry.entry("find_sections");
  assert.deepEqual(entry.callerOrigins, ["*"]);
  assert.equal(entry.effect, "read");
  assert.equal(entry.availability, "bridge");
  assert.equal(entry.inputSchema.additionalProperties, false);
  assert.throws(() => registry.prepare("find_sections", { query: "CORS", extra: true }));
  for (const query of ["m", "x".repeat(160), "cors wildcard"]) {
    const { result } = await registry.call("find_sections", { query });
    assert.equal(result.ok, true);
    assert.ok(result.sections.every(section => section.excerpt && section.license && section.url));
    if (query === "cors wildcard") assert.ok(result.sections.some(section => section.id === "cors-wildcard"));
  }
});

test("each copy search and read rejects surplus arguments and uses the requested filter", async () => {
  for (const [id, peer] of Object.entries(settings.copies)) {
    const registry = bridgeRegistry(peer);
    const copy = copies[id];
    registerSectionActions(registry.wrapper, { availability: "bridge", callerOrigins: ["*"] }, async () => copy);
    const search = registry.entry("search_sections");
    assert.deepEqual(search.callerOrigins, ["*"]);
    assert.equal(search.effect, "read");
    assert.equal(search.availability, "bridge");
    assert.equal(search.inputSchema.additionalProperties, false);
    assert.throws(() => registry.prepare("search_sections", { query: "origin", id: "extra" }));
    assert.throws(() => registry.prepare("read_section", { id: "anything", query: "extra" }));
    for (const query of ["o", "z".repeat(160)]) {
      assert.equal((await registry.call("search_sections", { query })).result.ok, true);
    }
    const [first, second] = copy.sections;
    assert.equal((await registry.call("search_sections", { query: first.id })).result.sections[0].id, first.id);
    assert.equal((await registry.call("search_sections", { query: second.id })).result.sections[0].id, second.id);
    assert.equal((await registry.call("read_section", { id: "x".repeat(80) })).result.ok, false);
  }
});

test("free queries assemble only exact sourced sentences, without a model or live bridge", async () => {
  for (const query of ["OPTIONS preflight", "credentials and wildcard", "Mcp-Name", "peer consent", "qzqzxxy unknownzz"]) {
    const result = await retrieve(samples, copies, { query });
    assert.ok(result.path.every(step => step.mode === "Dated snapshot" && !step.sent && step.check === null));
    assert.equal(result.sentences.length > 0, !query.startsWith("qz"));
    for (const sentence of result.sentences) {
      assert.ok(sentence.quote && sentence.source.excerpt.includes(sentence.text));
      assert.ok(sentence.source.license && sentence.source.attribution && sentence.source.copiedAt);
    }
  }
});
