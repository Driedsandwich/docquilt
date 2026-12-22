import { loadPublicJson, queryLimit, readSection, searchSections, sectionIdLimit, textInput } from "./sections.mjs";

export function registerSectionActions(actions, options = {}, load = () => loadPublicJson(new URL("./sections.json", import.meta.url))) {
  actions.register({
    name: "search_sections",
    description: "Find matching sections in this independent public excerpt copy. Returns {ok, sections} with exact excerpts, source URLs, licenses, versions and copy dates.",
    effect: "read",
    ...options,
    inputSchema: textInput("query", queryLimit),
    async execute({ query }) {
      if (!query.trim()) return { ok: false, reason: "Enter a search term." };
      return { ok: true, sections: searchSections(await load(), query) };
    },
  });
  actions.register({
    name: "read_section",
    description: "Read a section by the exact ID returned by search_sections. Returns {ok, section} with the excerpt and its attribution.",
    effect: "read",
    ...options,
    inputSchema: textInput("id", sectionIdLimit),
    async execute({ id }) {
      const section = readSection(await load(), id);
      return section ? { ok: true, section } : { ok: false, reason: "Section ID not found." };
    },
  });
}
