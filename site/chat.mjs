import { noSource, validateChatAnswer } from "./samples.mjs";
import { readableExcerpt } from "./sections.mjs";

export function attachCitations(engine, present) {
  const makeContext = engine._makeCtx.bind(engine);
  const runTurn = engine.runTurn.bind(engine);
  let current;
  engine._makeCtx = options => {
    const context = makeContext(options);
    const evidence = current;
    if (!options.isTop || !evidence) return context;
    const actions = context.actions;
    context.actions = Object.create(actions);
    context.actions.execute = async (plan, confirm, id) => {
      const receipts = await actions.execute(plan, confirm, id);
      for (const receipt of receipts ?? []) {
        if (receipt.status === "succeeded" && receipt.result?.ok && receipt.action.endsWith("#ask_question")) {
          evidence.sections.push(...receipt.result.sections);
          evidence.path.push(...receipt.result.path);
        }
      }
      return receipts;
    };
    return context;
  };
  engine.runTurn = async (...args) => {
    if (current) throw new Error("Wait for the current conversation turn to finish.");
    const evidence = { sections: [], path: [] };
    current = evidence;
    try {
      const result = await runTurn(...args);
      const sentences = validateChatAnswer(result.text, evidence.sections);
      if (sentences.length) present(sentences, evidence.path);
      // The page shows the checked answer and its source badges. The chat transcript
      // also labels every line so a missing source is clear in either view.
      return { ...result, text: sentences.map(row => row.source
        ? `"${readableExcerpt(row.text)}"\n[${row.source.title} · ${row.source.license}]`
        : `${row.text}\n[${noSource}]`).join("\n\n") };
    } finally {
      current = undefined;
    }
  };

  // Stream progress to the widget while holding back raw model output until
  // the final turn can be checked against the receipts.
  const streamTurn = engine.streamTurn.bind(engine);
  engine.streamTurn = (...args) => {
    const stream = streamTurn(...args);
    return {
      steer: stream.steer,
      async *[Symbol.asyncIterator]() {
        for await (const event of stream) {
          if (event.type !== "agent.output.delta") yield event;
        }
      },
    };
  };
}
