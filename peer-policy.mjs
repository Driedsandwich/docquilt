export function preflightDecision(report, url) {
  const matches = report?.ok === true && report.peer?.url === url;
  const verdict = matches && ["Pass", "Caution", "Block"].includes(report.verdict) ? report.verdict : "Unavailable";
  const validFingerprint = typeof report?.fingerprint === "string" && Boolean(report.fingerprint.trim());
  return {
    url, verdict,
    fingerprint: matches && validFingerprint ? report.fingerprint.slice(0, 16) : "",
    allowed: matches && validFingerprint && (verdict === "Pass" || verdict === "Caution"),
  };
}

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}

export class PeerPolicy {
  #ledger = [];

  constructor({ settings, bridgeRead, consent, runTranslation, onUpdate = () => {}, now = () => new Date() }) {
    Object.assign(this, { settings, bridgeRead, consent, runTranslation, onUpdate, now });
  }

  #record(peer, action, fields, receiver) {
    this.#ledger.push({ network: peer.url, action, at: this.now().toISOString(), fields, ...(receiver && { receiver }) });
    this.onUpdate();
  }

  ledger() {
    return structuredClone(this.#ledger);
  }

  async preflight(peer) {
    const checker = this.settings.peers.preflight;
    const fields = { url: peer.url };
    let report;
    let reason = "";
    try {
      if (await this.consent({ peer: checker, purpose: "Inspect the target network's public files.", fields })) {
        report = await this.bridgeRead(checker, "check_peer", fields, () => this.#record(checker, "check_peer", ["url"]));
      } else {
        reason = "Inspection declined.";
      }
    } catch {
      reason = "Inspection unavailable or timed out.";
    }
    const decision = preflightDecision(report, peer.url);
    return { ...decision, reason: reason || (decision.allowed ? "" : "Inspection did not authorize this exact network.") };
  }

  async readCopy(peer, args, expected, action = "search_sections") {
    const check = await this.preflight(peer);
    if (!check.allowed) return { check, sent: false, reason: check.reason };
    const purpose = action === "read_section" ? "Read the listed public section ID." : "Search this publisher's public excerpts using the listed terms.";
    if (!await this.consent({ peer, purpose, fields: args })) {
      return { check, sent: false, reason: "Read declined." };
    }
    let sent = false;
    try {
      const result = await this.bridgeRead(peer, action, args, () => {
        sent = true;
        this.#record(peer, action, Object.keys(args));
      });
      const sections = action === "read_section" ? [result?.section] : result?.sections;
      if (result?.ok !== true || JSON.stringify(ordered(sections)) !== JSON.stringify(ordered(expected))) {
        throw new Error("Unexpected excerpt revision or response.");
      }
      return { check, sent, sections };
    } catch {
      return { check, sent, reason: "The read failed or returned data different from the pinned copy." };
    }
  }

  async translate(rows, language, onCheck = () => {}) {
    const peer = this.settings.peers.translation;
    if (!rows.length || rows.some(row => !row.quote || !row.source?.excerpt.includes(row.text))) {
      return { ok: false, reason: "Translation is available for answers made entirely of public quotations." };
    }
    if (!/^[\p{L}][\p{L}\p{M} -]{0,39}$/u.test(language ?? "")) {
      return { ok: false, reason: "Enter a language name of up to 40 letters, spaces or hyphens." };
    }
    const fields = { sentences: rows.map(row => row.text), language };
    const check = await this.preflight(peer);
    onCheck({ peer, check, action: "translation", state: check.allowed ? "Reviewed" : check.reason });
    if (!check.allowed) return { ok: false, reason: check.reason };
    if (!await this.consent({ peer, purpose: "Run this translation network's steps in this browser on your selected model. Your model provider, not the network site, receives the fields below, using your key.", fields })) {
      onCheck({ peer, check, action: "translation", state: "Translation declined." });
      return { ok: false, reason: "Translation declined." };
    }
    try {
      const result = await this.runTranslation(peer, fields, () => {
        this.#record(peer, "front agent", Object.keys(fields), "your model provider");
        onCheck({ peer, check, action: "translation", state: "Translation requested.", args: fields });
      });
      const sentences = translationSentences(result?.text, rows.length);
      if (!sentences) throw new Error("The translation cannot be matched to its original sentences.");
      onCheck({ peer, check, action: "translation", state: "Translation returned.", args: fields, ids: rows.map(row => row.source.id) });
      return { ok: true, sentences: rows.map((row, i) => ({ ...row, text: sentences[i], original: row.text })) };
    } catch {
      onCheck({ peer, check, action: "translation", state: "Translation could not be matched to its sources." });
      return { ok: false, reason: "A usable sentence-by-sentence translation was unavailable." };
    }
  }
}

export function translationSentences(text, count) {
  if (typeof text !== "string") return null;
  try {
    // This is our prompt's requested format. The peer can decline or return another format.
    const result = JSON.parse(text.trim().replace(/^```(?:json)?\s*\n|\n```$/giu, ""));
    return Array.isArray(result) && result.length === count &&
      result.every(line => typeof line === "string" && line.trim() && line.length <= 2000) ? result : null;
  } catch {
    return null;
  }
}
