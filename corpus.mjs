import { loadPublicJson, readSection, searchSections } from "./sections.mjs";
import { assembleAnswer, findRequest, publicTerms } from "./samples.mjs";
import { settings } from "./settings.mjs";

let corpus;
export function loadCorpus() {
  corpus ??= Promise.all(Object.keys(settings.copies).map(async id =>
    [id, await loadPublicJson(new URL(`./data/${id}.json`, import.meta.url))]))
    .then(entries => Object.fromEntries(entries))
    .catch(error => { corpus = undefined; throw error; });
  return corpus;
}

export function lookupSection(copies, id) {
  for (const copy of Object.values(copies)) {
    const source = readSection(copy, id);
    if (source) return source;
  }
  return null;
}

export async function retrieve(samples, copies, input, { live, policy } = {}) {
  const request = findRequest(samples, copies, input);
  if (!request.ok) return request;
  const groups = {};
  const path = [];
  for (const { id, term, expected } of request.searches) {
    const copy = copies[id];
    const peer = settings.copies[id];
    const liveTerm = input.sample ? term : publicTerms(copy, term);
    const action = input.sample ? "read_section" : "search_sections";
    const args = input.sample ? { id: liveTerm } : { query: liveTerm };
    const snapshotArgs = input.sample ? args : { query: term };
    const attempt = live && liveTerm ? await policy.readCopy(peer, args, searchSections(copy, liveTerm), action) : null;
    const sections = attempt?.sections ?? expected;
    groups[id] = sections;
    path.push({
      peer, action, args: attempt?.sent ? args : snapshotArgs,
      sent: attempt?.sent ?? false, check: attempt?.check ?? null,
      ...(attempt?.sent && !attempt.sections && !input.sample ? { snapshotArgs } : {}),
      mode: attempt?.sections ? "Live bridge" : "Dated snapshot",
      copiedAt: copy.copiedAt, ids: sections.map(section => section.id),
      sections: sections.map(section => section.title), reason: attempt?.reason ?? "",
    });
  }
  return { ok: true, sections: Object.values(groups).flat(), sentences: assembleAnswer({ groups, order: request.order }), path };
}

export async function findSections(copies, query) {
  return { ok: true, sections: Object.values(copies).flatMap(copy => searchSections(copy, query)) };
}
