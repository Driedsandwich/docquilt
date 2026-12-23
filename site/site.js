import { App, mountPage } from "./app.js";
import { attachCitations } from "./chat.mjs";
import { review } from "./dialog.mjs";

export class AssistantMount {
  static GREETING = "Ask me about the copied sections on peer calls, MCP transports or CORS. The Answer panel shows what supports each sentence.";

  static async start(present) {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url);
    try {
      const { boot } = await import("./runtime/index.js");
      const { engine } = await boot("#agent-app", {
        originUrl: siteBase.href,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = engine;
      const defaultReview = engine.onActionConfirm;
      engine.onActionConfirm = items => AssistantMount.confirm(items, location.origin, defaultReview);
      attachCitations(engine, present);
      const needsKey = !engine.byokKey || engine.byokKey === "demo";
      status.textContent = needsKey
        ? "Add your provider key in AI model settings to start the conversation. Use a model that can call tools: gpt-5.5 worked here. OpenAI refuses gpt-6-luna and gpt-5.6-luna at their default settings."
        : "The conversation is ready.";
      const greeting = document.querySelector("#ns-msgs .ns-msg.bot");
      if (greeting && !needsKey) greeting.textContent = AssistantMount.GREETING;
    } catch {
      status.textContent = "The conversation could not load. Reload the page to try again. You can still use Ask above.";
    }
  }

  static confirm(items, origin, defaultReview, show = review) {
    const ownCopy = items.find(item => item.origin === origin && item.action === "copy_template");
    if (!ownCopy) return defaultReview(items);
    if (items.length !== 1) throw new Error("Confirm the clipboard action on its own.");
    const preview = App.page.previewTemplate();
    if (!preview.ok) throw new Error(preview.reason);
    return show({
      title: "Copy the manifest template?",
      purpose: "This replaces the contents of your clipboard.",
      fields: { destination: preview.destination, template: JSON.parse(preview.template) },
      confirm: "Copy template", decline: "Keep clipboard",
    });
  }
}

if (typeof window !== "undefined") {
  const page = mountPage(() => AssistantMount.engine);
  AssistantMount.start(page.presentChat);
}
