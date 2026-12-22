import assert from "node:assert/strict";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { Engine } from "../runtime/engine.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall } from "../runtime/runner.js";
import { registerActions } from "../site-actions.js";
import { AssistantMount } from "../site.js";
import { attachCitations } from "../chat.mjs";
import { Page } from "../page.mjs";
import { settings } from "../settings.mjs";
import { ScriptedModel } from "./scripted_model.mjs";
import { StubDocument } from "./stub_document.mjs";
import { copies, read, samples, siteManifest, siteNetwork } from "./fixtures.mjs";

const scope = { base: settings.base.replace(/\/$/, ""), network: settings.network };
const html = read("../index.html");
const accept = async () => true;
const decline = async () => false;

function setup(steps = []) {
  const document = StubDocument.fromHtml(html, settings.base);
  globalThis.document = document;
  for (const id of ["ask-status", "answer-label", "copy-status", "translation-status", "ledger-empty"]) {
    document.getElementById(id).textContent = "Earlier page content";
  }
  document.activeElement = document.getElementById("question");
  const clipboard = [];
  const page = new Page({ copies: async () => copies, samples: async () => samples, clipboard: async text => clipboard.push(text) });
  page.setCallPath([{ action: "search_sections", mode: "Dated snapshot", sent: false, args: { query: "private browser query" } }]);
  page.policy = { ledger: () => [{ fields: ["url"], network: settings.peers.preflight.url }] };
  const network = new AgentNetwork(siteNetwork, scope.network);
  const engine = new Engine({ originUrl: scope.base });
  const model = new ScriptedModel(steps);
  engine.top = { base: scope.base, network, manifest: siteManifest, llm: model };
  registerActions({ register: definition => engine.actions.register(scope, definition) }, page);
  const ctx = engine._makeCtx({ ...engine.top, isTop: true });
  const snapshot = () => ({ dom: document.snapshot(), page: page.state(), active: document.activeElement });
  return { document, engine, page, model, clipboard, ctx, snapshot };
}

test("the answer network validates, delegates and exposes only each agent's assigned actions", async () => {
  const { engine, ctx } = setup();
  const { network } = engine.top;
  assert.deepEqual(validateNetwork(network).errors, []);
  const withConfirmation = { ...ctx, confirmWebsiteActions: accept };
  for (const [name, tools] of [
    [scope.network, ["compose_answer", "website_open_section", "website_show_ledger", "website_show_call_path", "website_copy_template"]],
    ["compose_answer", ["website_ask_question"]],
  ]) {
    const spec = network.getAgentSpec(name);
    assert.deepEqual(spec.tools, tools);
    const { toolByName } = await buildToolTable(withConfirmation, spec, []);
    assert.deepEqual([...toolByName.keys()], [...tools, "render_cruse"]);
  }
  assert.deepEqual(engine.actions.catalog(scope).map(({ name, availability }) => [name, availability]),
    siteManifest.actions.agentTools.map(name => [name, "local-only"]));
  assert.equal(siteManifest.llm_router.mock, false);
  assert.ok(!Object.hasOwn(siteManifest.llm_router, "publisher_funded"));
  assert.ok(!Object.hasOwn(siteNetwork, "demo_mode"));
});

test("assistant markup is filled in and includes chat slots and the provider notice", () => {
  assert.match(html, /id="agent-app"/);
  for (const slot of ["header", "chat", "agents", "settings"]) assert.ok(html.includes(`data-ns-slot="${slot}"`));
  assert.match(html, /sent to the model provider you select/);
  assert.doesNotMatch(html, /TODO/);
});

test("a scripted front agent delegates to the specialist and records the actual read receipt", async () => {
  const { excerpt: text } = copies["mcp-transports"].sections.find(section => section.id === "mcp-version");
  const lines = [
    JSON.stringify({ text, sectionId: "mcp-version" }),
    JSON.stringify({ text: "Unsupported answer.", sectionId: "cors-wildcard" }),
  ].join("\n");
  const { engine, model } = setup([
    { tool: "compose_answer", arguments: { request: "mcp-version" } },
    { tool: "website_ask_question", arguments: { query: "mcp-version" } },
    { text: lines }, { text: lines }, { text: lines },
  ]);
  const answers = [];
  attachCitations(engine, (sentences, path) => answers.push({ sentences, path }));
  const first = await engine.runTurn("What version header is required?");
  const receipt = model.toolResults(2)[0];
  assert.equal(receipt.status, "succeeded");
  assert.ok(receipt.result.sections.some(section => section.id === "mcp-version"));
  assert.equal(answers[0].sentences[0].source.id, "mcp-version");
  assert.equal(answers[0].sentences[1].source, null);
  assert.equal(answers[0].path.length, 3);
  assert.match(first.text, /No source/);
  await engine.runTurn("What did you say?");
  assert.ok(answers[1].sentences.every(row => row.source === null));
});

for (const { action, cases } of [
  { action: "ask_question", cases: [{ query: "m" }, { query: "x".repeat(160) }, { query: "   " }, { query: "wildcards" }, { query: "OPTIONS" }] },
  { action: "open_section", cases: [{ id: "x" }, { id: "x".repeat(80) }, { id: "cors-origin" }, { id: "mcp-version" }] },
  { action: "show_ledger", cases: [{}] },
  { action: "show_call_path", cases: [{}] },
]) {
  test(`${action} reads while preserving every page element, state and focus`, async () => {
    const { engine, snapshot } = setup();
    const before = snapshot();
    const ref = engine.actions.catalog(scope).find(item => item.name === action).ref;
    const output = [];
    for (const args of cases) {
      const [receipt] = await engine.actions.execute(engine.actions.prepare({ kind: "action", action: ref, arguments: args }), accept, "test");
      assert.equal(receipt.status, "succeeded");
      assert.deepEqual(snapshot(), before);
      output.push(receipt.result);
    }
    if (action === "ask_question") {
      assert.equal(output[1].sections.length, 0);
      assert.equal(output[2].ok, false);
      assert.ok(output[3].sections.some(section => section.id === "cors-wildcard"));
      assert.ok(output[4].sections.some(section => section.id === "cors-preflight"));
      assert.throws(() => engine.actions.prepare({ kind: "action", action: ref, arguments: { query: "x".repeat(161) } }));
    } else if (action === "open_section") {
      assert.deepEqual(output.slice(0, 2).map(item => item.ok), [false, false]);
      assert.notEqual(output[2].url, output[3].url);
      assert.equal(output[2].url, output[2].source.url);
    } else if (action === "show_call_path") {
      assert.ok(!JSON.stringify(output).includes("private browser query"));
    } else {
      assert.deepEqual(output[0].entries[0].fields, ["url"]);
    }
  });
}

test("the copy tool is hidden without confirmation and a decline changes nothing", async () => {
  const { engine, ctx, clipboard, snapshot } = setup();
  const spec = engine.top.network.getAgentSpec(scope.network);
  const unavailable = await buildToolTable({ ...ctx, confirmWebsiteActions: undefined }, spec, []);
  assert.ok(!unavailable.toolByName.has("website_copy_template"));
  const supported = { ...ctx, confirmWebsiteActions: decline };
  const table = await buildToolTable(supported, spec, []);
  const before = snapshot();
  const result = await dispatchToolCall(supported, table.toolByName.get("website_copy_template"), {}, null, []);
  assert.equal(result.status, "cancelled");
  assert.deepEqual(clipboard, []);
  assert.deepEqual(snapshot(), before);
});

test("an approved copy writes the same template as the page button", async () => {
  const { engine, ctx, clipboard, page, snapshot } = setup();
  const spec = engine.top.network.getAgentSpec(scope.network);
  const approved = { ...ctx, confirmWebsiteActions: accept };
  const table = await buildToolTable(approved, spec, []);
  const before = snapshot();
  const result = await dispatchToolCall(approved, table.toolByName.get("website_copy_template"), {}, null, []);
  assert.equal(result.status, "succeeded");
  assert.equal(result.result.ok, true);
  assert.equal((await page.copyTemplate()).ok, true);
  assert.deepEqual(clipboard, [page.template(), page.template()]);
  assert.deepEqual(snapshot(), before);
});

test("a browser clipboard refusal is reported honestly", async () => {
  const page = new Page({ clipboard: async () => { throw new Error("Clipboard access denied."); } });
  assert.deepEqual(await page.copyTemplate(), { ok: false, reason: "Clipboard access was unavailable. Copy the visible template on the page." });
});

test("the copy dialog previews the destination and only confirms on its confirm button", async () => {
  const { document } = setup();
  const qualified = { origin: new URL(scope.base).origin, action: "copy_template", effect: "irreversible", arguments: {} };
  for (const choice of ["confirm", "decline", "escape"]) {
    const pending = AssistantMount.confirm([qualified], qualified.origin, decline);
    const dialog = document.body.children.at(-1);
    assert.equal(dialog.open, true);
    assert.match(dialog.children[1].textContent, /clipboard/);
    const fields = JSON.parse(dialog.children[2].textContent);
    assert.equal(fields.destination, "Your browser clipboard");
    assert.equal(fields.template.actions.agentTools[1], "read_section");
    if (choice === "escape") dialog.pressEscape();
    else dialog.children[choice === "confirm" ? 3 : 4].dispatch("click");
    assert.equal(await pending, choice === "confirm");
  }
  assert.throws(() => AssistantMount.confirm([qualified, qualified], qualified.origin, decline), /on its own/);
  const partner = { ...qualified, origin: "https://clipboard.test" };
  assert.equal(await AssistantMount.confirm([partner], qualified.origin, decline), false);
});

test("a browser chat stream withholds raw deltas and preserves steering", async () => {
  const engine = {
    _makeCtx() {}, runTurn() {},
    streamTurn: () => ({
      steer: input => input === "steer",
      async *[Symbol.asyncIterator]() {
        yield { type: "agent.output.delta", delta: "Unvalidated" };
        yield { type: "turn.completed" };
      },
    }),
  };
  attachCitations(engine, () => {});
  const stream = engine.streamTurn();
  assert.equal(stream.steer("steer"), true);
  const events = [];
  for await (const event of stream) events.push(event);
  assert.deepEqual(events, [{ type: "turn.completed" }]);
});
