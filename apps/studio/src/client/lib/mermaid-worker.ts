/** The diagram worker: beautiful-mermaid's layout runs here, off the editor's thread. */
import { renderMermaid } from "@blog/document/mermaid";
import { answerRequests } from "./worker-rpc";

/**
 * Sets up ELK (inside beautiful-mermaid) the way it works in Bun. ELK starts a worker of its own
 * when it sees `self`, and takes the first of `window`, `global`, `self` as its global object.
 * beautiful-mermaid deletes `self` to keep ELK in this thread, which works in Bun but not in
 * browsers, where `self` is an accessor on the global's prototype. So for ELK's setup (the first
 * drawing) `self` reads as undefined (and ignores beautiful-mermaid putting it back) and `global`
 * is the global object; both are restored after.
 */
function setUpElk(): void {
  let owner: object | null = Object.getPrototypeOf(globalThis) as object | null;
  while (owner && !Object.getOwnPropertyDescriptor(owner, "self")) {
    owner = Object.getPrototypeOf(owner) as object | null;
  }
  const self = owner && Object.getOwnPropertyDescriptor(owner, "self");
  const hadGlobal = "global" in globalThis;
  if (owner && self?.configurable)
    Object.defineProperty(owner, "self", { ...self, get: () => undefined, set: () => undefined });
  if (!hadGlobal)
    Object.defineProperty(globalThis, "global", { value: globalThis, configurable: true });
  try {
    renderMermaid("graph TD\n  A --> B");
  } finally {
    if (owner && self?.configurable) Object.defineProperty(owner, "self", self);
    if (!hadGlobal) Reflect.deleteProperty(globalThis, "global");
  }
}

setUpElk();
answerRequests(renderMermaid);
