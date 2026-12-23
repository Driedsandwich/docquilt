# DocQuilt

Ask one question about the boundaries between the Agentic Web profile, MCP transports and browser CORS. The answer page presents a source and license with each quotation. Open a badge for the original page, section destination, pinned revision and copy date. Conversation answers show a **No source** badge on sentences whose evidence cannot be checked against the sections returned in that turn.

This tool is for people building agentic sites and for document owners who want to publish their own callable public excerpts. The tool's publisher operates the answer site and all three document copy sites. The source projects own their respective documents, and this independent project is unaffiliated with them.

## One-minute demo, no model key

1. Keep the sample question, “A partner network runs in my visitor's browser. What does my MCP endpoint need so that the partner can call it?”, and press **Ask**. Five original sentences come back from three separately owned documents: the Agentic Web specification, the MCP specification and MDN's CORS guide.
2. Open the badge under the MDN sentence. It shows the license, the pinned revision, the copy date and a SHA-256 hash.
3. Select **Original document** to compare the sentence with its source page.

The lookup uses dated copies bundled in the page and contacts no other site until you open a source link.

## Try it

Use Node.js 22.15 or newer. The build and tests use the checked-in organizer tools and the Node standard library. In a terminal at the repository root, the first command below switches the address settings to local ones and the second builds the sites into a new folder. Both finish without errors and the second prints `Staged the answer site and 3 document copies (local preset).`

```sh
node scripts/set_addresses.mjs --local
node scripts/stage_sites.mjs publication
```

The `publication` folder must not exist yet. Then start two servers, each in its own terminal at the repository root. They keep running. The first prints `Open http://127.0.0.1:8080/` and the second prints `Serving public copies at http://localhost:8081/`.

```sh
node scripts/serve_site.mjs publication/site
node scripts/serve_copies.mjs publication/copies
```

Open `http://127.0.0.1:8080/` (the answer site, `local.site` in [the address configuration](config/addresses.json); the copies are at `http://localhost:8081/`). Choose each of the three samples, press **Ask**, and try a question such as “Which headers apply to a CORS preflight?” Check the quotation, badge, and call path. The dated lookup works with the answer server alone. It uses copies of the public data bundled at build time, runs no model, costs nothing and keeps the question in the browser. **Try live copy reads** adds opt-in browser bridge reads after inspection and consent. The public inspector can refuse or be unable to reach a loopback copy, in which case the page uses its dated data. See the [manual walkthrough](site/README.md).

For the conversation, open **AI model settings** and select the router, model and key, then start the chat. Use a model that handles tool calls and can preserve a short structured response with section IDs. A small tool-calling model with room for several excerpts is a reasonable starting point. The default model is the one named in the generated network. On December 23, 2026, one question on the public site returned quoted, source-checked answers with `gpt-5.5` and with `qwen3.8-27b`. The default model, smaller models, and quality across a wider set of questions are unverified. The browser sends the conversation and any page data it reads to the selected provider. The provider must allow browser CORS. Use different loopback host names for the answer and copies. After trying a key locally, delete the saved setup and close the tab. The runtime can mirror saved setups in a host-scoped cookie on loopback.

**Where your key is kept.** **Save and start** saves the key in this browser's `localStorage`, which every page on the same origin shares, and in the tab's `sessionStorage`. On the public site that origin is `driedsandwich.github.io`: scripts on any page there can read the key, including pages outside this project, and our other agentic pages there will use the saved setup. Do not enter a key on a shared computer. To remove it, open **AI model settings** and **Advanced settings**, choose the setup, select **Delete setup**, and close every tab where you entered it. A copy hosted elsewhere shares the key with the pages of its own origin in the same way. The one-minute demo needs no key.

**Which model.** Chat needs a model that can call tools. `gpt-5.5` worked on the public page on December 23, 2026. OpenAI refused `gpt-6-luna` and `gpt-5.6-luna` in our tests: their default reasoning setting does not accept tools through Chat Completions, which this runtime uses. The organizer's default model was not tested.

## Networks and reads

The published addresses and network names come from [the address configuration](config/addresses.json). A network's callable URL is the folder holding its `agent-manifest.json` followed by the exact `networks[].name`. The `docquilt` front agent previews section destinations, shows the ledger and call path, and requests clipboard confirmation. Its `compose_answer` specialist searches the dated copies. Each copy has one agent that searches its sections and reads exact section IDs. Each agent lists the website actions it can call in `tools`.

All four sites offer origin-checked browser action bridges. The following tools are model-free reads and have a wildcard caller-origin policy. They take only the listed arguments.

| Network | Read | Input | Output |
| --- | --- | --- | --- |
| Any document copy | `search_sections` | `{"query":"origin"}` | `{"ok":true,"sections":[...]}` |
| Any document copy | `read_section` | `{"id":"cors-origin"}` at the CORS copy | `{"ok":true,"section":{...}}` or `{"ok":false,"reason":"Section ID not found."}` |
| Answer site | `find_sections` | `{"query":"access-control-allow-origin"}` | `{"ok":true,"sections":[...]}` across all three dated copies |

A successful search can return an empty array. Each returned section includes `id`, `title`, `url`, `excerpt`, `license`, `licenseUrl`, `version`, `commit`, `copiedAt`, `attribution`, `document`, `page`, `sourceUrl`, `mark` and `sha256`. For example, `read_section` at the CORS copy returns the following section (selected fields shown):

```json
{
  "ok": true,
  "section": {
    "id": "cors-origin",
    "title": "Origin",
    "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS#origin",
    "license": "CC-BY-SA 2.5",
    "attribution": "Mozilla Contributors",
    "commit": "7a7d0af85d7ae05b27fff6f5903dfae9fd0a1c51",
    "copiedAt": "2026-12-03"
  }
}
```

In the calling browser, obtain consent under your site's peer policy. Fetch the manifest from the derived site base with credentials omitted, require an exact network name, and resolve `actions.bridge` on that origin. Use your local runtime's `ActionBridgeClient` from `runtime/action-transport.js` to connect. Request `catalog`, check that the entry has `availability: "bridge"` and `effect: "read"`, validate the arguments with the catalog schema, then request `execute`. For example, once `bridge` is the approved same-origin bridge URL, paste this into your page's browser developer console. If the read works, it logs an object that starts with `ok: true` and holds the `cors-origin` section.

```js
const client = new ActionBridgeClient(bridge, manifest.brand);
try {
  await client.connect();
  const entry = (await client.request("catalog")).find(item => item.name === "read_section");
  if (entry?.availability !== "bridge" || entry.effect !== "read") throw new Error("Read unavailable");
  const args = { id: "cors-origin" };
  validateData(entry.inputSchema, args);
  const result = await client.request("execute", { name: entry.name, args, requestId: crypto.randomUUID() });
  console.log(result);
} finally {
  client.dispose();
}
```

Import `validateData` from your caller's `runtime/actions.js`. The `find_sections` adapter runs inside the caller's browser, in an answer-origin frame. It fetches fixed public snapshot files and uses the query in memory. It neither stores the query nor sends it to a server. The answer network's page actions remain local. A peer running the agents can use the model-free bridge separately or direct its visitors to the answer page.

## Outbound calls

The destination list is in `config/addresses.json`. Before a live copy read or translation, the page asks permission to send the exact target network URL to the configured peer inspector's public `check_peer` bridge read. The check carries only that URL and a random request ID that the bridge protocol adds to every read. The target needs a matching `peer.url`, `ok: true`, a fingerprint and a case-sensitive `Pass` or `Caution`. The page then offers separate consent before contacting that target. A refused, unavailable or timed-out check leads to the dated lookup for a copy. The call path reports the mode, reads, arguments, returned sections, inspected URL, verdict and fingerprint prefix (the first 16 characters of the fingerprint code that Peer Preflight returned for the network it checked). The tab-only ledger reports when a call dispatched and the field names it included. A translation row names the Lingo Bridge address, but its fields go to your selected model provider.

The translation button uses the one configured external translation peer. It is optional and works on answers made entirely of public quotations. After the check and consent, the answer page loads the exact named translation graph and runs it inside the visitor's browser on their selected router and model. Its request includes the displayed source sentences and the language name. Citation metadata, key, private context and chat history are excluded from the peer request. The page asks for one translated string per source sentence, then displays a result only if it can reattach the source badges in order. The peer's supported languages and live response format are unverified. The page labels translations unverified and carries over the original passage licenses, including CC-BY-SA 2.5 for MDN.

## Sources

All excerpt data was copied on **2026-12-03**. Short passages retain the spelling and wording of the pinned Markdown or MDX. The UI renders inline markup for reading. Excerpt files carry their upstream licenses and the project code is under [Apache-2.0](LICENSE).

| Document | Pinned revision | Excerpts | Upstream |
| --- | --- | --- | --- |
| Worldwide Agentic Web MVP specification | MVP Profile 0.3, tag 0.2.2, commit `3130406592209a6bd8116d10abedbbd9578fbe98` | Apache-2.0 | [Specification](https://github.com/cognizant-ai-labs/agentic-web/blob/0.2.2/docs/worldwide_agentic_web_mvp_spec.md) |
| Model Context Protocol specification 2026-07-28 | Commit `a9a45238191648195b4ebff61afe88d9dfdc0a8b` | Apache-2.0 (some older contributions MIT) | [Transports](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports), [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) |
| Cross-Origin Resource Sharing (CORS) by Mozilla Contributors | Commit `7a7d0af85d7ae05b27fff6f5903dfae9fd0a1c51` | CC-BY-SA 2.5 | [MDN CORS guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS), [license](https://creativecommons.org/licenses/by-sa/2.5/) |

The authoring and verification tools and browser runtime come from tag 0.2.3 of the organizer's agentic-web repository. For agent network authoring, see the Neuro SAN HOCON documentation. [Agentic Web](https://github.com/cognizant-ai-labs/agentic-web/tree/0.2.3) · [Neuro SAN HOCON](https://github.com/cognizant-ai-lab/neuro-san/blob/main/docs/agent_hocon_reference.md)

### Reproduce the excerpt check

Run these commands from the repository root if you need to retrieve the originals. If you have the four pinned files already, put them in one upstream document directory using the filenames below. The last command passes when it ends with `Matched N/N excerpts.` (the same number twice) and exits with code 0.

```sh
mkdir -p upstream-sources
git clone --filter=blob:none --no-checkout https://github.com/cognizant-ai-labs/agentic-web.git upstream-sources/agentic-web
git clone --filter=blob:none --no-checkout https://github.com/modelcontextprotocol/modelcontextprotocol.git upstream-sources/mcp
git clone --filter=blob:none --no-checkout https://github.com/mdn/content.git upstream-sources/mdn
git -C upstream-sources/agentic-web show 3130406592209a6bd8116d10abedbbd9578fbe98:docs/worldwide_agentic_web_mvp_spec.md > upstream-sources/worldwide_agentic_web_mvp_spec.md
git -C upstream-sources/mcp show a9a45238191648195b4ebff61afe88d9dfdc0a8b:docs/specification/2026-07-28/basic/transports/index.mdx > upstream-sources/mcp_2026-07-28_transports-index.mdx
git -C upstream-sources/mcp show a9a45238191648195b4ebff61afe88d9dfdc0a8b:docs/specification/2026-07-28/basic/transports/streamable-http.mdx > upstream-sources/mcp_2026-07-28_streamable-http.mdx
git -C upstream-sources/mdn show 7a7d0af85d7ae05b27fff6f5903dfae9fd0a1c51:files/en-us/web/http/guides/cors/index.md > upstream-sources/mdn_http_guides_cors.md
node scripts/check_excerpts.mjs upstream-sources
```

The verifier normalizes CRLF to LF in the original documents and otherwise requires an exact substring. It hashes the actual published UTF-8 excerpt. It also checks section fragments against the dated list in `config/source-anchors.json`.

## Add your document network

The page's **Copy template** button gives you a starting manifest. Use one of the directories under [copies](copies/) as the example layout.

1. Pick a brand and a network name you control. Use the same network name in the HOCON basename, resolved definition file, manifest entry, public link map and published URL.
2. Create a `sections.json` with the document name, a short badge mark, upstream page URLs, version, commit, copy date, license, license URL and attribution. Give each short excerpt a distinct ID, its original heading, a checked section URL or the document URL, search keywords and a SHA-256 digest of the excerpt text. Publish your notice for the excerpt license.
3. Use the copy's `sections.mjs`, `section-actions.js`, `site-actions.js` and `bridge/bridge-actions.js` as adapters. Keep excerpt text in data. The front agent calls the local reads and peer callers use the two shared reads.
4. Build the resolved graph, discovery files and bridge HTML from your network and manifest. Serve the artifacts over HTTPS with the headers below. Update the source registry, samples and address configuration if you want to include your document in a fork of this answer site.

## Verification and publication

Run these checks from the repository root. The address checker runs the organizer's `build_network.mjs --check` on all four networks and rejects warnings. The first ends with `Checked 4 networks.`, the second reports `fail 0`, and the last two end with `Passed N of N partner checks.` (the last needs the two servers from the local run above, in separate terminals). Each exits with code 0 when it passes.

```sh
node scripts/set_addresses.mjs --check
node --test "site/tests/*.test.mjs"
node scripts/check_local.mjs --staged publication
node scripts/check_local.mjs
```

The staged check reads the bundle through a fixture using the staged header rules. The final command uses the two running loopback servers. The translation tests deliberately use a fake peer. Live compatibility uses the actual published peer and a visitor-selected key.

Set the final brand and addresses in `config/addresses.json`, run `node scripts/set_addresses.mjs --public`, and run `node scripts/stage_sites.mjs <new-publication-directory>`. Publish the resulting `site/` and `copies/` directories separately, with all three copy subfolders in the same publication. Each bundle includes its runtime and a hosting configuration for Vercel or compatible `_headers` hosts. The answer bundle includes `.nojekyll` for GitHub Pages.

Serve `agent-manifest.json`, each manifest's named `*.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json` and `.well-known/nsdeploy-agent.json` with `Access-Control-Allow-Origin: *`. The copy config applies this header to `sections.json` as well. The generated configs set the runtime worker's restrictive CSP. Serve `bridge/action-bridge.html` with cross-origin framing permitted so callers can open the hidden frame. After hosting, check the real HTTP headers at the published URLs. The organizer accepts listings through its [agentic websites list](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md).

The answer site and the inspector currently share a hosting origin. They share that origin's browser storage boundary. The inspector and the separate-origin translation and copy calls receive no credential fields from the page. The manifest declares a default hosted Otari router and model with visitor-funded inference (the visitor brings their own key). A credential is needed to run that inference path.

## Related work

- **Brief Desk**, according to its listing, finds passages in published knowledge sites, checks each against its published SHA-256 digest and keeps a brief of citations that shows later which passages changed. DocQuilt publishes a SHA-256 digest per excerpt and joins three technical documents from different owners in one answer, with a license, pinned revision and copy date on each quoted sentence. [Brief Desk](https://agenticsystemcore.com/desk/)
- **Ankommen**, according to its listing, puts official guidance for newcomers to Germany on one peer site per office and has an arrival desk ask each after a consent card. DocQuilt uses one copy site per source document and an answer site that reads them. Its sources are public technical specifications and a guide, quoted verbatim from pinned revisions. [Ankommen](https://ankommen-desk.pages.dev/)

## Limits

The three copies cover a small part of their source documents and can become outdated. The answer is limited to sections returned by the lookup. A citation match verifies that the text came from a returned section. Judging its relevance to a real deployment still requires reading the original context. The static sites expose browser action bridges. The optional public MCP facade is unavailable. On the public site, a run in Chrome with no key read all three copies after consent and returned five quoted sentences. Human usability testing has not been done.

## License

Project code is [Apache-2.0](LICENSE). The agent network runs in the page on the challenge organizer's browser runtime, release 0.2.3, copied unchanged with its [license](runtime/LICENSE.txt). The organizer's scripts and templates are also unchanged copies; their [source](vendor/agentify-website/SOURCE.md) and [license](vendor/agentify-website/LICENSE) are in the same folder. The document excerpts keep their own licenses, shown with each quotation.
