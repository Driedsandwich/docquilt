import assert from "node:assert/strict";
import test from "node:test";
import { retrieve } from "../corpus.mjs";
import { ownerManifest } from "../owner-template.mjs";
import { formatManifest } from "../samples.mjs";
import { samples, copies } from "./fixtures.mjs";

const path = ["agentic-web-spec", "mcp-transports", "mdn-cors"];
const answer = (sample, data = copies) => retrieve(samples, data, { sample });

test("the picker offers three distinct questions and starts with the specified example", () => {
  assert.equal(samples.questions.length, 3);
  assert.equal(new Set(samples.questions.map(({ id }) => id)).size, 3);
  assert.equal(new Set(samples.questions.map(({ prompt }) => prompt)).size, 3);
  assert.equal(samples.questions[0].prompt,
    "A partner network runs in my visitor's browser. What does my MCP endpoint need so that the partner can call it?");
});

const sourceOrderByQuestion = {
  "partner-call": ["AGW", "MDN", "MCP"],
  "caller-origin": ["AGW", "MDN", "MCP"],
  "preflight": ["MDN", "AGW", "MCP"],
};

for (const [id, sourceOrder] of Object.entries(sourceOrderByQuestion)) {
  test(`${id} assembles quoted sentences with their sections and a fixed call path`, async () => {
    const result = await answer(id);
    assert.deepEqual([...new Set(result.sentences.map(({ source }) => source.mark))], sourceOrder);
    assert.deepEqual(result.path.map(({ peer }) => new URL(peer.base).pathname.split("/").at(-2)), path);
    for (const { text, source, quote } of result.sentences) {
      assert.match(text, /\S[\s\S]*\.$/);
      assert.ok(quote && source.excerpt.includes(text));
      assert.ok(source.title && source.license && source.copiedAt);
      assert.ok(result.sections.includes(source));
    }
  });
}

test("assembling answers is repeatable and leaves the sample data intact", async () => {
  const snapshot = structuredClone({ samples, copies });
  const first = await answer("partner-call");
  const second = await answer("caller-origin");
  assert.notDeepEqual(first.sentences, second.sentences);
  assert.deepEqual(await answer("partner-call"), first);
  assert.deepEqual({ samples, copies }, snapshot);
});

test("each copy has a distinct source mark and upstream license", () => {
  assert.deepEqual(Object.values(copies).map(copy => [copy.mark, copy.license]), [
    ["AGW", "Apache-2.0"],
    ["MCP", "Apache-2.0 (some older contributions MIT)"],
    ["MDN", "CC-BY-SA 2.5"],
  ]);
});

test("the manifest template is parseable and points to a callable network", () => {
  const template = JSON.parse(formatManifest(ownerManifest));
  assert.equal(template.networks[0].name, template.linking.exports[0].url);
  assert.ok(template.actions.agentTools.includes("read_section"));
  assert.deepEqual(template, ownerManifest);
});

test("there is no answer for an unlisted sample", async () => {
  assert.deepEqual(await answer("unknown"), { ok: false, reason: "Sample question not found." });
});

test("a missing copy cannot produce an uncited answer", async () => {
  const incomplete = structuredClone(copies);
  delete incomplete["mcp-transports"];
  assert.ok((await answer("partner-call", incomplete)).sentences.every(({ source }) => source.mark !== "MCP"));
});

test("an incomplete section cannot produce a quotation for that section", async () => {
  const incomplete = structuredClone(copies);
  const copy = incomplete["mcp-transports"];
  copy.sections = copy.sections.filter(section => section.id !== "mcp-post");
  assert.ok((await answer("partner-call", incomplete)).sentences.every(({ source }) => source.id !== "mcp-post"));
});
