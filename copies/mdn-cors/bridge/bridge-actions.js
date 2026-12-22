import { registerSectionActions } from "../section-actions.js";

export function registerActions(actions) {
  registerSectionActions(actions, { availability: "bridge", callerOrigins: ["*"] });
}
