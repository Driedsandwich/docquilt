import { App } from "./app.js";
import { queryLimit, sectionIdLimit, textInput } from "./sections.mjs";

export function registerActions(actions, page = App.page) {
  const empty = { type: "object", properties: {}, additionalProperties: false };
  actions.register({
    name: "ask_question",
    description: "Search three dated public copies using a short documentation question or keywords. Returns the sections actually found, with exact excerpts and license metadata.",
    effect: "read",
    inputSchema: textInput("query", queryLimit),
    async execute(args) {
      const result = await page.askQuestion(args);
      if (!result.ok) return result;
      return { ok: true, sections: result.sections, path: result.path };
    },
  });
  actions.register({
    name: "open_section",
    description: "Preview the upstream title and destination URL of a section ID. Return the link to the visitor for them to open.",
    effect: "read",
    inputSchema: textInput("id", sectionIdLimit),
    execute: args => page.openSection(args),
  });
  actions.register({
    name: "copy_template",
    description: "Copy the independent document-network manifest template to the clipboard after confirmation.",
    effect: "irreversible",
    inputSchema: empty,
    execute: () => page.copyTemplate(),
  });
  actions.register({
    name: "show_ledger",
    description: "Read the tab's record of fields sent during peer checks, reads and translation.",
    effect: "read",
    inputSchema: empty,
    execute: () => ({ ok: true, entries: page.showLedger() }),
  });
  actions.register({
    name: "show_call_path",
    description: "Read the current answer's copy networks, reads, public arguments sent, section IDs and preflight status.",
    effect: "read",
    inputSchema: empty,
    execute: () => ({ ok: true, path: page.showCallPath() }),
  });
}
