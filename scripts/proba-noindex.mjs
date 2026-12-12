// Preloaded into the server process by scripts/start.mjs only while the trial app is on
// (AHIBIZZ_PROBA=1, see scripts/proba-mode.mjs). Every answer of the server, a page, an interface
// or a file, then carries X-Robots-Tag, so no search engine lists the trial app.
import http from "node:http";
import { probaMode } from "./proba-mode.mjs";

if (probaMode()) {
  const writeHead = http.ServerResponse.prototype.writeHead;
  http.ServerResponse.prototype.writeHead = function probaWriteHead(...args) {
    try {
      if (!this.headersSent) this.setHeader("X-Robots-Tag", "noindex, nofollow");
    } catch {
      // The answer goes out as it was; a header must never break a response.
    }
    return writeHead.apply(this, args);
  };
}
