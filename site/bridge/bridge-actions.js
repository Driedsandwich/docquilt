import { findSections, loadCorpus } from "../corpus.mjs";
import { queryLimit, textInput } from "../sections.mjs";

export function registerActions(actions, load = loadCorpus) {
  actions.register({
    name: "find_sections",
    description: "Find public excerpts across the three pinned copies. Runs inside the caller's browser without a model. The query is neither saved nor sent to a server.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: textInput("query", queryLimit),
    async execute({ query }) {
      if (!query.trim()) return { ok: false, reason: "Enter a search term." };
      return findSections(await load(), query);
    },
  });
}
