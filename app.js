import { Page } from "./page.mjs";
import { queryLimit, readableExcerpt } from "./sections.mjs";
import { noSource } from "./samples.mjs";
import { bridgeRead } from "./peer-browser.mjs";
import { PeerPolicy } from "./peer-policy.mjs";
import { runTranslation } from "./translation.mjs";
import { consent } from "./dialog.mjs";
import { settings } from "./settings.mjs";
import { ownerNetwork } from "./owner-template.mjs";

export class App {
  static page = new Page();
}

const get = id => document.getElementById(id);
function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function link(label, href) {
  const node = element("a", label);
  node.href = href;
  node.rel = "noreferrer";
  return node;
}
function status(id, text) {
  get(id).textContent = text;
}

// Break long owner/repo names after the slash instead of in the middle of a word.
const softSlash = text => text.replace(/\//g, "/\u200b");
const detailLine = source => softSlash(source.mark === "MDN" ? `by ${source.attribution}` : source.attribution);
const knownSources = new Map();
const markNames = { AGW: "Agentic Web spec", MCP: "MCP spec", MDN: "MDN CORS guide" };

function renderPath(path) {
  const nodes = path.map(step => {
    const card = get("path-step-template").content.cloneNode(true);
    if (!step.mode) card.querySelector(".path-step").classList.add("path-translation");
    card.querySelector("h3").textContent = step.peer.brand;
    card.querySelector(".sample-host").textContent = step.peer.url;
    const source = step.ids?.map(id => knownSources.get(id)).find(Boolean);
    if (source) {
      const mark = card.querySelector(".source-mark");
      mark.dataset.mark = mark.textContent = source.mark;
      mark.hidden = false;
      const built = card.querySelector(".path-built");
      built.textContent = `Built from ${source.document} · ${source.license} · not affiliated with its owner`;
      built.hidden = false;
    }
    const checked = step.check
      ? `${step.check.verdict}${step.check.fingerprint ? " · " + step.check.fingerprint : ""} · ${step.check.url}`
      : "No live inspection for this copy.";
    card.querySelector(".preflight-result").textContent = checked;
    const result = step.mode
      ? `${step.mode} · Copied ${step.copiedAt}`
      : step.state;
    card.querySelector(".path-result").textContent = result;
    card.querySelector(".call-arguments").textContent = step.args
      ? `${step.action} ${JSON.stringify(step.args)}${step.mode && !step.sent ? " · browser only" : ""}`
      : step.action;
    if (step.snapshotArgs) card.querySelector(".call-arguments").append(
      " · Snapshot query " + JSON.stringify(step.snapshotArgs));
    card.querySelector(".returned-section").textContent = step.ids?.length
      ? "Returns: " + step.ids.map((id, i) => step.sections?.[i] ? `${step.sections[i]} (${id})` : id).join(" · ")
      : "No sections returned.";
    card.querySelector(".path-reason").textContent = step.reason ?? "";
    return card;
  });
  const list = get("call-path");
  list.replaceChildren(get("path-start"), ...nodes);
}

function renderLedger(entries) {
  const list = get("ledger-entries");
  list.replaceChildren(...entries.map(({ network, action, at, fields, receiver }) =>
    element("li", receiver
      ? `${at} · ${network} · ${action} · ${settings.peers.translation.brand} steps, run in this browser — ${receiver} receives: ${fields.join(", ")}`
      : `${at} · ${network} · ${action} · Fields: ${fields.join(", ")}`)));
  get("ledger-empty").hidden = entries.length > 0;
}

function renderRows(target, rows, page) {
  const seen = new Set();
  target.replaceChildren(...rows.map(({ text, source, quote, original }) => {
    const row = get("answer-row-template").content.cloneNode(true);
    const sentence = row.querySelector(".answer-sentence");
    sentence.textContent = quote && !original ? `“${readableExcerpt(text)}”` : text;
    if (!source) {
      row.querySelector(".citation").remove();
      row.querySelector(".no-source").textContent = noSource;
      row.querySelector(".no-source").hidden = false;
      return row;
    }
    const mark = row.querySelector(".source-mark");
    mark.dataset.mark = mark.textContent = source.mark;
    row.querySelector(".citation-title").textContent = `${source.document} · ${source.title} · ${source.license}`;
    // A later quotation from a document already shown keeps its title line and license; the owner line is not repeated.
    if (seen.has(source.document)) row.querySelector(".attribution").remove();
    else row.querySelector(".attribution").textContent = detailLine(source);
    seen.add(source.document);
    row.querySelector(".excerpt").textContent = readableExcerpt(original || source.excerpt);
    row.querySelector(".origin").append(link("Original document", source.sourceUrl), " · ", link(source.license, source.licenseUrl));
    row.querySelector(".version").textContent = `${source.version} · Commit ${source.commit} · Copied ${source.copiedAt}`;
    row.querySelector(".digest").textContent = `SHA-256 ${source.sha256}`;
    const preview = row.querySelector(".destination");
    row.querySelector(".preview").addEventListener("click", async () => {
      try {
        const destination = await page.openSection({ id: source.id });
        if (!destination.ok) throw new Error();
        preview.replaceChildren(link(destination.url, destination.url));
      } catch {
        preview.textContent = "The destination could not be loaded.";
      }
    });
    return row;
  }));
}

export function mountPage(getEngine) {
  const page = App.page;
  page.policy = new PeerPolicy({
    settings, bridgeRead, consent,
    runTranslation: (peer, fields, onSend) => runTranslation(getEngine(), peer, fields, onSend),
    onUpdate: () => renderLedger(page.showLedger()),
  });
  const ask = get("ask-button");
  const picker = get("question-picker");
  const field = get("question");
  const language = get("language");
  let selected;
  let answer = [];
  let callPath = [];
  let answering = false;
  let translating = false;

  function present(rows, path, label) {
    answer = rows;
    callPath = path;
    page.setCallPath(path);
    knownSources.clear();
    for (const row of rows) if (row.source) knownSources.set(row.source.id, row.source);
    renderPath(path);
    const marks = path.filter(step => step.mode).map(step =>
      step.ids?.map(id => knownSources.get(id)).find(Boolean)?.mark ?? step.peer.brand);
    get("path-summary").textContent = ["Question", ...marks.map(mark => markNames[mark] ?? mark)].join(" → ");
    get("answer-links").hidden = !path.length;
    get("call-path").hidden = !path.length;
    get("path-preview").hidden = Boolean(path.length);
    get("translate-panel").hidden = !rows.length;
    renderRows(get("answer-rows"), rows, page);
    get("answer-rows").hidden = !rows.length;
    status("answer-label", label);
    get("answer-empty").hidden = Boolean(rows.length);
    get("answer-empty").textContent = "No matching sentences in the copied sections.";
    get("translation-result").hidden = true;
    status("translation-status", "");
    get("translate-button").disabled = !rows.length || rows.some(row => !row.quote);
  }

  document.title = get("site-name").textContent = settings.brand;
  get("translation-name").textContent = settings.peers.translation.brand;
  get("ledger-checker").textContent = settings.peers.preflight.brand;
  get("manifest-template").textContent = page.template();
  const callable = get("callable-url");
  callable.textContent = settings.copies[Object.keys(settings.copies)[0]].url;
  get("template-network").textContent = ownerNetwork;
  for (const peer of Object.values(settings.copies)) {
    const item = element("li");
    item.append(link(peer.brand, peer.base));
    get("copy-sites").append(item);
  }
  renderPath([]);
  renderLedger([]);
  field.maxLength = queryLimit;
  const fit = () => {
    field.style.height = "auto";
    field.style.height = field.scrollHeight + 2 + "px";
  };
  field.addEventListener("input", fit);
  field.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      get("question-form").requestSubmit();
    }
  });
  window.addEventListener("resize", fit);
  const toggle = get("manifest-toggle");
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    get("manifest-pre").classList.toggle("expanded", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Show less" : "Show full manifest";
  });

  get("question-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (answering || translating) return;
    answering = true;
    ask.disabled = true;
    picker.open = false;
    status("ask-status", "Searching the three copies…");
    try {
      const input = selected && selected.prompt === field.value ? { sample: selected.id } : { query: field.value };
      const result = await page.askQuestion(input, { live: get("live").checked });
      if (!result.ok) {
        status("ask-status", result.reason);
      } else {
        const snapshotDates = [...new Set(result.path.filter(step => step.mode === "Dated snapshot").map(step => step.copiedAt))];
        const label = snapshotDates.length ? `Original quotations · Snapshot copied ${snapshotDates.join(", ")}` : "Original quotations · Live bridge reads";
        present(result.sentences, result.path, label);
        status("ask-status", `${result.sentences.length} quoted ${result.sentences.length === 1 ? "sentence" : "sentences"} found.`);
      }
    } catch {
      status("ask-status", "The public excerpt data could not be loaded.");
    } finally {
      answering = ask.disabled = false;
    }
  });

  get("copy-button").addEventListener("click", async () => {
    const result = await page.copyTemplate();
    status("copy-status", result.ok ? "Template copied." : result.reason);
  });

  get("translation-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (answering || translating) return;
    if (!getEngine()?.byokKey || getEngine().byokKey === "demo") {
      status("translation-status", "Choose a model and add your provider key in AI model settings first.");
      return;
    }
    const rows = answer;
    const path = callPath;
    const requestedLanguage = language.value.trim();
    get("translation-result").hidden = true;
    translating = true;
    get("translate-button").disabled = true;
    status("translation-status", "Checking the translation network…");
    try {
      const result = await page.policy.translate(rows, requestedLanguage, step => {
        if (answer !== rows) return;
        const updated = [...path, step];
        page.setCallPath(updated);
        renderPath(updated);
      });
      if (answer !== rows) return;
      status("translation-status", result.ok ? "" : result.reason);
      if (result.ok) {
        renderRows(get("translation-rows"), result.sentences, page);
        status("translated-language", requestedLanguage);
        get("translation-result").hidden = false;
      }
    } finally {
      translating = false;
      get("translate-button").disabled = !answer.length || answer.some(row => !row.quote);
    }
  });

  page.samples().then(samples => {
    const options = get("question-options");
    const choose = question => {
      selected = question;
      field.value = question.prompt;
      fit();
      for (const button of options.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button.textContent === question.prompt));
      }
    };
    for (const question of samples.questions) {
      const item = element("li");
      const button = element("button", question.prompt);
      button.type = "button";
      button.addEventListener("click", () => {
        choose(question);
        picker.open = false;
        field.focus();
      });
      item.append(button);
      options.append(item);
    }
    if (!field.value) choose(samples.questions[0]);
    picker.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !picker.open) return;
      picker.open = false;
      picker.querySelector("summary").focus();
    });
  }).catch(() => status("ask-status", "Sample questions could not be loaded."));

  return { presentChat: (rows, path) => present(rows, path, "Conversation answer · Sources checked against this turn") };
}
