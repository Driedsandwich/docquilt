import { settings } from "./settings.mjs";
import { attributionLine, loadPublicJson, readableExcerpt, sectionRecord } from "./sections.mjs";

const byId = id => document.getElementById(id);
function element(tag, text) {
  const result = document.createElement(tag);
  result.textContent = text;
  return result;
}
function link(text, url) {
  const result = element("a", text);
  result.href = url;
  return result;
}

document.title = byId("brand").textContent = settings.brand;
byId("publisher").textContent = settings.description;
byId("network").href = settings.url;
try {
  const copy = await loadPublicJson(new URL("./sections.json", import.meta.url));
  for (const page of Object.values(copy.pages)) {
    const item = document.createElement("li");
    item.append(link(page.title, page.url));
    byId("originals").append(item);
  }
  byId("revision").textContent = `By ${copy.attribution} · ${copy.version} · Commit ${copy.commit} · Copied ${copy.copiedAt}`;
  byId("license").textContent = copy.license;
  byId("license").href = copy.licenseUrl;
  for (const item of copy.sections) {
    const source = sectionRecord(copy, item);
    const article = document.createElement("article");
    article.id = source.id;
    const heading = element("h3", "");
    heading.append(link(source.title, source.url));
    const excerpt = element("blockquote", readableExcerpt(source.excerpt));
    const attribution = element("p", attributionLine(source) + " · ");
    attribution.append(link(source.license, source.licenseUrl));
    const digest = element("small", `SHA-256 ${source.sha256}`);
    article.append(heading, excerpt, attribution, digest);
    byId("sections").append(article);
  }
} catch {
  byId("status").textContent = "The excerpt data could not be loaded.";
}
