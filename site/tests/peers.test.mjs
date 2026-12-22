import assert from "node:assert/strict";
import test from "node:test";
import { AgentNetwork } from "../runtime/kernel.js";
import { Engine } from "../runtime/engine.js";
import { RemoteRegistry } from "../runtime/remote.js";
import { consumeRemoteBudget } from "../runtime/runner.js";
import { retrieve } from "../corpus.mjs";
import { PeerPolicy, preflightDecision, translationSentences } from "../peer-policy.mjs";
import { runTranslation } from "../translation.mjs";
import { searchSections } from "../sections.mjs";
import { settings as publication } from "../settings.mjs";
import { copies, samples, siteManifest, siteNetwork } from "./fixtures.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

// Fake peers for offline tests. They implement only these test responses.
const checker = { brand: "Test inspector", url: "https://inspection.test/app/check" };
const translation = { brand: "Fake translation peer", url: "https://translate.test/test_translation" };
const settings = { peers: { preflight: checker, translation } };
const target = publication.copies["agentic-web-spec"];
const fingerprint = "123456789abcdef000001111";
const fixedTime = "2026-12-03T00:00:00.000Z";
const report = (peer, verdict) => ({
  ok: true, peer: { url: peer.url, name: "test_network", agentCount: 1 }, verdict,
  findings: [], changes: [], fingerprint,
});

for (const [name, data, allowed] of [
  ["Pass", report(target, "Pass"), true],
  ["Caution in a compact result", { ok: true, peer: report(target, "Caution").peer, verdict: "Caution", fingerprint, detail: "Compact" }, true],
  ["Block", report(target, "Block"), false],
  ["a mismatched URL", report({ url: target.url + "/" }, "Pass"), false],
  ["ok false", { ...report(target, "Pass"), ok: false }, false],
  ["lowercase pass", report(target, "pass"), false],
  ["missing fingerprint", { ...report(target, "Pass"), fingerprint: "" }, false],
  ["unreadable data", null, false],
]) {
  test(`the preflight gate treats ${name} as ${allowed ? "allowed" : "closed"}`, async () => {
    const calls = [];
    const args = { query: "agw-mcp-cors" };
    const expected = searchSections(copies["agentic-web-spec"], args.query);
    const policy = new PeerPolicy({
      settings, consent: async () => true, now: () => new Date(fixedTime),
      bridgeRead: async (peer, action, fields, sent) => {
        calls.push([peer.url, action, fields]);
        sent();
        return peer === checker ? data : { ok: true, sections: expected };
      },
    });
    assert.equal(preflightDecision(data, target.url).allowed, allowed);
    const result = await policy.readCopy(target, args, expected);
    assert.equal(result.check.allowed, allowed);
    assert.equal(result.check.url, target.url);
    assert.deepEqual(calls[0], [checker.url, "check_peer", { url: target.url }]);
    assert.equal(calls.length, allowed ? 2 : 1);
    if (allowed) {
      assert.deepEqual(calls[1], [target.url, "search_sections", args]);
      assert.deepEqual(result.sections, expected);
      assert.equal(result.check.fingerprint, fingerprint.slice(0, 16));
      assert.deepEqual(policy.ledger()[1], { network: target.url, action: "search_sections", at: fixedTime, fields: ["query"] });
    } else assert.equal(result.sections, undefined);
  });
}

test("a declined inspection or read never contacts the target", async () => {
  for (const declineChecker of [true, false]) {
    const calls = [];
    const policy = new PeerPolicy({
      settings,
      consent: async ({ peer }) => peer === checker && !declineChecker,
      bridgeRead: async peer => {
        calls.push(peer);
        return report(target, "Pass");
      },
    });
    const result = await policy.readCopy(target, { query: "origin" }, []);
    assert.equal(result.sent, false);
    assert.deepEqual(calls, declineChecker ? [] : [checker]);
  }
});

test("an inspection timeout and a mismatched copy both fall back visibly", async () => {
  const result = await retrieve(samples, copies, { sample: "partner-call" }, {
    live: true,
    policy: new PeerPolicy({
      settings, consent: async () => true,
      bridgeRead: async (peer, action, fields, sent) => {
        sent();
        if (peer === checker && fields.url === target.url) throw new Error("Inspection timed out.");
        if (peer === checker) return report({ url: fields.url }, "Pass");
        return { ok: true, sections: [] };
      },
    }),
  });
  assert.equal(result.path.length, 3);
  assert.ok(result.path.every(step => step.mode === "Dated snapshot" && step.reason));
  assert.match(result.path[0].reason, /timed out/);
  assert.ok(result.sentences.some(row => row.source.mark === "MCP"));
});

test("live free-question calls send only matching public vocabulary and check each target", async () => {
  const calls = [];
  const result = await retrieve(samples, copies, { query: "CORS origin privateword" }, {
    live: true,
    policy: new PeerPolicy({
      settings, consent: async () => true,
      bridgeRead: async (peer, action, fields, sent) => {
        calls.push([peer, action, fields]);
        sent();
        if (peer === checker) return report({ url: fields.url }, "Pass");
        const id = Object.keys(publication.copies).find(id => publication.copies[id].url === peer.url);
        return { ok: true, sections: searchSections(copies[id], fields.query) };
      },
    }),
  });
  assert.equal(calls.length, 6);
  assert.ok(result.path.every(step => step.mode === "Live bridge" && step.sent));
  assert.ok(!JSON.stringify(calls).includes("privateword"));
  for (let i = 0; i < calls.length; i += 2) {
    assert.equal(calls[i][1], "check_peer");
    assert.equal(calls[i][2].url, calls[i + 1][0].url);
  }
});

test("the fake translator receives only public sentences and language after gate and consent", async () => {
  const events = [];
  const policy = new PeerPolicy({
    settings, now: () => new Date(fixedTime),
    consent: async ({ peer, fields }) => {
      events.push(["consent", peer.url, fields]);
      return true;
    },
    bridgeRead: async (peer, action, fields, sent) => {
      events.push([action, peer.url, fields]);
      sent();
      return report(translation, "Caution");
    },
    runTranslation: async (peer, fields, sent) => {
      events.push(["translate", peer.url, fields]);
      sent();
      return { text: '["Translated line"]' };
    },
  });
  const [source] = searchSections(copies["mdn-cors"], "cors-allow-origin");
  const { excerpt: text } = source;
  const result = await policy.translate([{ text, source, quote: true }], "French");
  assert.deepEqual(events, [
    ["consent", checker.url, { url: translation.url }],
    ["check_peer", checker.url, { url: translation.url }],
    ["consent", translation.url, { sentences: [text], language: "French" }],
    ["translate", translation.url, { sentences: [text], language: "French" }],
  ]);
  assert.deepEqual(policy.ledger().map(item => item.fields), [["url"], ["sentences", "language"]]);
  assert.deepEqual(policy.ledger().map(item => item.receiver), [undefined, "your model provider"]);
  assert.equal(result.sentences[0].source.license, "CC-BY-SA 2.5");
  assert.equal(result.sentences[0].source, source);
  assert.equal(result.sentences[0].original, text);
  assert.equal(result.sentences[0].text, "Translated line");
});

test("translation refuses ungrounded text, blocked peers, declines and replies without one line per source", async () => {
  const [source] = searchSections(copies["mdn-cors"], "cors-allow-origin");
  const rows = [{ text: source.excerpt, source, quote: true }];
  for (const [input, language, verdict, agree, calls] of [
    [[{ text: "Other text", source, quote: true }], "French", "Pass", true, 0],
    [rows, "", "Pass", true, 0],
    [rows, "French", "Block", true, 0],
    [rows, "French", "Pass", false, 0],
    [rows, "French", "Pass", true, 1],
  ]) {
    let translations = 0;
    const policy = new PeerPolicy({
      settings, consent: async ({ peer }) => peer === checker || agree,
      bridgeRead: async () => report(translation, verdict),
      runTranslation: async () => { translations += 1; return { text: "A response with no line mapping" }; },
    });
    assert.equal((await policy.translate(input, language)).ok, false);
    assert.equal(translations, calls);
  }
  assert.equal(translationSentences('["Too","many"]', 1), null);
});

test("a fake peer network resolves by exact name with credentialless GET and runs on the caller model", async t => {
  const front = "translate_front";
  const config = {
    metadata: { description: "Fake translation agent for tests." },
    llm_config: { model_name: "fake-peer-model" },
    tools: [{
      name: front, function: { description: "Fake translator." },
      instructions: "Return a translated line.",
      tools: ["https://unapproved.test/another_network"],
    }],
  };
  const { url } = translation;
  const manifest = {
    networks: [{ name: "different", hocon: "wrong.json" }, { name: "test_translation", front_man: front, hocon: "translation.json" }],
    llm_router: { base_url: "https://unused-router.test/v1" },
  };
  const visits = [];
  t.mock.method(globalThis, "fetch", async (resource, options) => {
    const href = String(resource);
    visits.push(href);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers, undefined);
    assert.ok(!href.includes("CANARY-NOT-A-REAL-KEY"));
    if (href === new URL("agent-manifest.json", url).href) return Response.json(manifest);
    if (href === new URL("translation.json", url).href) return new Response(JSON.stringify(config));
    throw new Error("Unexpected destination in fake peer fixture.");
  });

  const engine = new Engine({ originUrl: publication.base, byokKey: "CANARY-NOT-A-REAL-KEY" });
  const model = new ScriptedModel([{ text: '["Translated line"]' }]);
  const llm = { baseUrl: siteManifest.llm_router.base_url, chat(options) {
    assert.equal(options.model, engine.callerModel());
    assert.ok(!JSON.stringify(options.messages).includes("CANARY-NOT-A-REAL-KEY"));
    return model.chat(options);
  } };
  engine.top = { network: new AgentNetwork(siteNetwork, publication.network), manifest: siteManifest, base: engine.originUrl, llm };
  let sends = 0;
  const result = await runTranslation(engine, translation, { sentences: ["Public quotation."], language: "French" }, () => { sends += 1; });
  assert.equal(result.text, '["Translated line"]');
  assert.equal(sends, 1);
  assert.equal(visits.length, 2);
  assert.ok(!model.toolNames(0).includes("another_network"));
  assert.match(model.calls[0].messages.at(-1).content, /Public quotation\./);

  await assert.rejects(runTranslation(engine, { ...translation, url: new URL("unknown_translation", url).href },
    { sentences: ["Public quotation."], language: "French" }), /exact translation network/);

  manifest.networks[1].front_man = "wrong_agent";
  await assert.rejects(runTranslation(engine, translation, { sentences: ["Public quotation."], language: "French" }), /network is invalid/);
});

test("the runtime rejects a composition cycle, exhausted peer budget and denied origin", () => {
  const registry = new RemoteRegistry();
  assert.throws(() => registry.checkCycle(["https://translate.test::test_translation"], "https://translate.test", "test_translation"), /cycle/i);
  const exhausted = consumeRemoteBudget({ deadline: Date.now() + 1000, remoteCalls: 4, maxRemoteCalls: 4 }, translation.url);
  assert.match(exhausted, /limit/i);
  const engine = new Engine({ originUrl: publication.base });
  assert.throws(() => engine._assertAllowedPeer(translation.url, siteManifest), /allow|denied/i);
});

test("live sample lookups send just the section IDs and record those fields", async () => {
  const policy = new PeerPolicy({
    settings, consent: async () => true,
    bridgeRead: async (peer, action, fields, sent) => {
      sent();
      if (peer === checker) return report({ url: fields.url }, "Pass");
      assert.equal(action, "read_section");
      assert.deepEqual(Object.keys(fields), ["id"]);
      const copyId = Object.keys(publication.copies).find(id => publication.copies[id].url === peer.url);
      const [section] = searchSections(copies[copyId], fields.id);
      return { ok: true, section };
    },
  });
  const answer = await retrieve(samples, copies, { sample: "partner-call" }, { live: true, policy });
  assert.ok(answer.path.every(step => step.mode === "Live bridge" && step.action === "read_section"));
  assert.deepEqual(policy.ledger().map(item => item.fields), [["url"], ["id"], ["url"], ["id"], ["url"], ["id"]]);
});
