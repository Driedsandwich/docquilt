import { queryLimit, searchSections, terms, validText } from "./sections.mjs";

export const noSource = "No source";

export function publicTerms(copy, query) {
  const vocabulary = new Set(copy.sections.flatMap(section => terms(section.title + " " + section.keywords)));
  return terms(query).filter(word => vocabulary.has(word)).join(" ");
}

export function findRequest(samples, copies, { query, sample }) {
  const selection = sample && samples.questions.find(question => question.id === sample);
  if (sample && !selection) return { ok: false, reason: "Sample question not found." };
  if (!selection && !validText(query, queryLimit)) return { ok: false, reason: "Enter a short question or search term." };
  const searches = Object.entries(copies).map(([id, copy]) => {
    const term = selection?.sections[id] ?? query.trim();
    return { id, term, expected: searchSections(copy, term) };
  });
  return { ok: true, searches, order: selection ? Object.keys(selection.sections) : Object.keys(copies) };
}

function splitSentences(text) {
  return text.split(/(?<=[.!?])\s+(?:(?:\d+\.|-)\s+)?(?=[\p{Lu}`_])/u).filter(Boolean);
}

function quotes(source) {
  // Preserve every source character, including Markdown and line breaks.
  const text = source.excerpt.replace(/^(?:\|[^\n]*\n)+\s*/u, "");
  return splitSentences(text);
}

export function assembleAnswer(result) {
  return result.order.flatMap(id => (result.groups[id] ?? []).flatMap(source =>
    quotes(source).slice(0, 3).map(text => ({ text, source, quote: true }))));
}

export function formatManifest(manifest) {
  return JSON.stringify(manifest, null, 2);
}

export function validateChatAnswer(text, returnedSections) {
  const sections = new Map(returnedSections.map(section => [section.id, section]));
  const lines = String(text ?? "").trim().split(/\r?\n/u).filter(line => line.trim() && !/^```(?:jsonl?|ndjson)?\s*$/iu.test(line.trim()));
  return lines.flatMap(line => {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      entry = { text: line.trim() };
    }
    const message = typeof entry?.text === "string" && entry.text.trim() ? entry.text.trim() : line.trim();
    const source = typeof entry?.sectionId === "string" ? sections.get(entry.sectionId) ?? null : null;
    return splitSentences(message).map(sentence => {
      const matches = source?.excerpt.includes(sentence) === true;
      return { text: sentence, source: matches ? source : null, quote: matches };
    });
  });
}
