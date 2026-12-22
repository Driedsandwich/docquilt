# DocQuilt walkthrough

## How this site uses the Open Agentic Web

- `site/agent-manifest.json` lists the `docquilt` network. Its resolved definition is `site/docquilt.network.json` and its HOCON source is `site/docquilt.hocon`.
- The front agent handles source previews, the ledger, the call path and clipboard requests. `compose_answer` searches the dated copies. Each agent lists its own website actions in `tools`.
- Runtime in the page: the vendored runtime under `site/runtime/` is mounted by `site.js`. Its chat window is the **Conversation** section.
- Optional LLM: **AI model settings** in that section take a router, a model and your own key. **Ask** needs none of them.
- Calls out: the page calls Peer Preflight (`check_peer`), the three copy sites (`search_sections`, `read_section`) and the translation network Lingo Bridge. All of these need consent.
- Calls in: `site/bridge/action-bridge.html` lets another website's page run the model-free `find_sections` read.

## Run it on your computer

Use Node.js 22.15 or newer. In a terminal at the repository root, run the three commands below. The first switches the address settings to local ones. The second builds the sites into a new folder, `publication`, which must not exist yet. The third serves the answer site and keeps running; it is working when it prints `Open http://127.0.0.1:8080/`.

```sh
node scripts/set_addresses.mjs --local
node scripts/stage_sites.mjs publication
node scripts/serve_site.mjs publication/site
```

Open `http://127.0.0.1:8080/` in a browser. This and the copy-site address below are the `local` values in [the address configuration](../config/addresses.json).

To try live reads you also need the three document copies. In a second terminal at the repository root, run the copy server. It keeps running and prints `Serving public copies at http://localhost:8081/`.

```sh
node scripts/serve_copies.mjs publication/copies
```

In a third terminal at the repository root, run the checker. It asks the challenge organizer's checker script to call the answer site and each copy. It passes when it prints `Passed 5 of 5 partner checks.` and exits with code 0.

```sh
node scripts/check_local.mjs
```

## Without an API key

1. Try each of the three sample questions. Press **Ask** and inspect the quoted sentences. Expand their badges to check document, section, license, version, copy date and original page. Use **Preview section URL** to see the exact destination before opening it.
2. Enter a short free question such as “Which origin should a credentialed request use?” Try an unrelated term to see an empty result.
3. Check **Call path** for three dated reads and their returned section IDs. **Data sent** stays empty in the default lookup. A question is searched in the bundled public excerpt files. The browser runs no model and the lookup costs nothing.
4. To try live reads against the configured copies, check **Try live copy reads with consent**, then press **Ask**. Review the inspection request and each copy read. Check the call path for the verdict, the inspected URL and the fingerprint prefix (the first 16 characters of the fingerprint code that Peer Preflight returns for the network it checked). Declining an inspection or read leaves the dated lookup available. The public inspector may be unable to reach local addresses such as `localhost`, in which case the page keeps the dated lookup.
5. Press **Copy template** and paste into a local text editor to read the `agent-manifest.json` template. If clipboard permission is unavailable, copy the visible template by hand.
6. Try keyboard navigation. At 390 pixels check wrapping, the stacked call path and absence of horizontal scrolling across the page.

## With your own key

Choose the router (the service that sends your requests to a model) and the model in **AI model settings**, add your key, and send a sample question through the conversation. Check that the **Answer** panel cites the sections retrieved in that turn. A sentence with an unmatched section ID or text carries **No source**. The conversation sends your words and page data it reads to your provider.

To check confirmation, ask the conversation to copy the template. Review the clipboard destination and try declining, pressing Escape and confirming. When the answer consists only of quotations from the copied documents, enter a language and press **Translate quotations**. Inspect the peer check and the exact request in the separate consent windows. Check **Data sent**: the translation row shows the Lingo Bridge address, but your model provider receives the sentences and language name. Also check the original licenses on any returned translated sentences. Language support and the actual peer result format require a live check. After the local session, delete the saved setup and close the tab.

## Files and checks

`app.js` binds the page controls. `page.mjs` owns the operations. `site.js` mounts the conversation and `chat.mjs` binds its per-turn citations. `site-actions.js` wraps page operations. `data/` contains the snapshots and sample selections. The generated manifest names the network file and publishes the bridge at `bridge/action-bridge.html`. The bridge module exposes only its browser-local `find_sections` read. Source HTML, network settings and names are generated from `config/`.

Run `node --test "site/tests/*.test.mjs"` (it passes when it reports `fail 0`) and `node scripts/set_addresses.mjs --check` (it passes when it exits with code 0 and ends with `Checked 4 networks.`) from the repository root. Before staging for public hosting, switch back with `node scripts/set_addresses.mjs --public`.
