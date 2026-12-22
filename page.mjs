import { loadCorpus, lookupSection, retrieve } from "./corpus.mjs";
import { ownerManifest } from "./owner-template.mjs";
import { formatManifest } from "./samples.mjs";
import { loadPublicJson } from "./sections.mjs";

export class Page {
  #path = [];

  constructor({ policy, copies = loadCorpus, samples = () => loadPublicJson(new URL("./data/samples.json", import.meta.url)),
    clipboard = text => navigator.clipboard.writeText(text) } = {}) {
    Object.assign(this, { policy, copies, samples, clipboard });
  }

  async askQuestion(input, { live = false } = {}) {
    const [samples, copies] = await Promise.all([this.samples(), this.copies()]);
    return retrieve(samples, copies, input, { live, policy: this.policy });
  }

  async openSection({ id }) {
    const source = lookupSection(await this.copies(), id);
    return source ? { ok: true, title: source.title, url: source.url, source } : { ok: false, reason: "Section ID not found." };
  }

  template() {
    return formatManifest(ownerManifest);
  }

  previewTemplate() {
    return { ok: true, template: this.template(), destination: "Your browser clipboard" };
  }

  async copyTemplate() {
    const preview = this.previewTemplate();
    if (!preview.ok) return preview;
    try {
      await this.clipboard(preview.template);
      return { ok: true };
    } catch {
      return { ok: false, reason: "Clipboard access was unavailable. Copy the visible template on the page." };
    }
  }

  setCallPath(path) {
    this.#path = structuredClone(path);
  }

  showCallPath() {
    return structuredClone(this.#path).map(step => {
      if (!step.sent && step.mode === "Dated snapshot") delete step.args;
      delete step.snapshotArgs;
      return step;
    });
  }

  showLedger() {
    return this.policy?.ledger() ?? [];
  }

  state() {
    return { callPath: this.showCallPath(), ledger: this.showLedger() };
  }
}
