/** The diagram worker: beautiful-mermaid's layout runs here, off the editor's thread. */
import { renderMermaid } from "@blog/document/mermaid";
import { answerRequests } from "./worker-rpc";

answerRequests(renderMermaid);
