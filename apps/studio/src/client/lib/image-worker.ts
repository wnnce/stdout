/** The image worker: decoding, scaling and encoding run here, off the editor's thread. */
import { prepareImage } from "./image-prepare";
import { answerRequests } from "./worker-rpc";

answerRequests(prepareImage);
