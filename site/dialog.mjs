export function review({ title, purpose, fields, confirm, decline }) {
  const dialog = document.createElement("dialog");
  dialog.className = "assistant-review";
  dialog.setAttribute("aria-label", title);
  const heading = document.createElement("h2");
  heading.textContent = title;
  heading.tabIndex = -1;
  heading.autofocus = true;
  const detail = document.createElement("p");
  detail.textContent = purpose;
  const payload = document.createElement("pre");
  payload.textContent = JSON.stringify(fields, null, 2);
  const buttons = [confirm, decline].map((label, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (index) button.className = "assistant-decline";
    button.addEventListener("click", () => dialog.close(index ? "decline" : "allow"));
    return button;
  });
  dialog.append(heading, detail, payload, ...buttons);
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "allow");
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function consent({ peer, purpose, fields }) {
  return review({
    title: `Contact ${peer.brand}?`,
    purpose: `${new URL(peer.url).origin} · ${purpose}`,
    fields, confirm: "Allow this call", decline: "Decline",
  });
}
