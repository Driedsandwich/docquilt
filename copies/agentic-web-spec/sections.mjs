export const queryLimit = 160;
export const sectionIdLimit = 80;

export function textInput(key, maxLength) {
  return {
    type: "object",
    properties: { [key]: { type: "string", minLength: 1, maxLength } },
    required: [key],
    additionalProperties: false,
  };
}

export function validText(value, maxLength) {
  return typeof value === "string" && value.length <= maxLength && Boolean(value.trim());
}

const stopWords = new Set("a about an and are as at be by can could do does for from how i in is it me my of on or should so than that the their this to use visitor what when where which who will with would you your".split(" "));

export function terms(text) {
  return [...new Set((text.toLowerCase().match(/[a-z0-9][a-z0-9+/-]*/g) ?? [])
    .map(word => word.replace(/[/+-]+$/, ""))
    .filter(word => word.length > 1 && !stopWords.has(word)))];
}

export function sectionRecord(copy, section) {
  const { document, version, commit, copiedAt, license, licenseUrl, attribution, mark } = copy;
  const page = copy.pages[section.page];
  const { id, title, url, excerpt, sha256 } = section;
  return { id, title, url, excerpt, license, licenseUrl, version, commit, copiedAt,
    attribution, document, mark, page: page.title, sourceUrl: page.url, sha256 };
}

export function searchSections(copy, query) {
  if (!validText(query, queryLimit)) return [];
  const exact = copy.sections.find(section => section.id === query.trim().toLowerCase());
  if (exact) return [sectionRecord(copy, exact)];
  const words = terms(query);
  const matches = copy.sections.map(section => {
    const title = new Set(terms(section.title));
    const keywords = new Set(terms(section.keywords));
    const excerpt = new Set(terms(section.excerpt));
    const score = words.reduce((sum, word) => sum + (title.has(word) ? 5 : keywords.has(word) ? 3 : excerpt.has(word) ? 1 : 0), 0);
    return { section, score };
  });
  return matches.filter(({ score }) => score > 0).sort((a, b) => b.score - a.score)
    .slice(0, 3).map(({ section }) => sectionRecord(copy, section));
}

export function readSection(copy, id) {
  const section = copy.sections.find(section => section.id === id);
  return section ? sectionRecord(copy, section) : null;
}

export function loadPublicJson(url) {
  return fetch(url, { credentials: "omit", redirect: "error" }).then(response => {
    if (!response.ok) throw new Error("The public copy could not be read.");
    return response.json();
  });
}

export function attributionLine(source) {
  if (source.mark === "MDN") return `${source.title} in ${source.document} by ${source.attribution}`;
  return `${source.document}, ${source.mark === "MCP" ? source.page + " / " : ""}${source.title}, ${source.attribution}`;
}

// Decode the excerpt's inline source markup for display. The public data,
// quote matching and digests use the original Markdown and MDX bytes.
export function readableExcerpt(text) {
  return text
    .replace(/\{\{(?:HTTPHeader|HTTPMethod|Glossary)\("([^"]+)"\)\}\}/gu, "$1")
    .replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/gu, "$1")
    .replace(/\*\*([^*]+)\*\*|`([^`]+)`|\b_([^_]+)_|(?<=\s)_([^_]+)_/gu, (_, ...groups) =>
      groups.slice(0, 4).find(value => value !== undefined));
}
