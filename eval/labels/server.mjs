// Serves the labelling page and saves labels. Node built-ins only.
// Run with `npm run label`.

import { createServer } from "node:http";
import { readFile, writeFile, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const prdPath = path.resolve(here, "..", "..", "PRD.md");
const labelsPath = path.join(here, "labels.json");
const HOST = "127.0.0.1";
const FIRST_PORT = 4317;
const LAST_PORT = FIRST_PORT + 100;
const MAX_BODY = 1_000_000;

// PRD sections shown on the page, copied from PRD.md at request time so the text is never retyped.
const PRD_HEADINGS = [
  "## What good looks like",
  "## My red lines: which clauses, how severely, and why",
];

async function prdSections() {
  const raw = (await readFile(prdPath, "utf8")).replace(/\r\n/g, "\n");
  return PRD_HEADINGS.map((heading) => {
    const start = raw.indexOf("\n" + heading + "\n");
    if (start === -1) return { heading, text: "(section not found in PRD.md)" };
    const bodyStart = start + 1;
    const next = raw.indexOf("\n## ", bodyStart + heading.length);
    return { heading, text: raw.slice(bodyStart, next === -1 ? raw.length : next).trimEnd() };
  });
}

const emptyState = () => ({ version: 1, updatedAt: null, labels: {}, judgingChange: "" });

async function readLabels() {
  try {
    return JSON.parse(await readFile(labelsPath, "utf8"));
  } catch (err) {
    if (err && err.code === "ENOENT") return emptyState();
    throw err;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("body too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}
const sendJson = (res, status, value) => send(res, status, "application/json; charset=utf-8", JSON.stringify(value));

function makeHandler(getPort) {
  return async (req, res) => {
    try {
      // Refuse requests that name another host or come from another site.
      const port = getPort();
      const okHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!okHosts.includes(req.headers.host || "")) return sendJson(res, 403, { error: "bad host" });
      if (req.headers.origin && !okHosts.map((h) => "http://" + h).includes(req.headers.origin)) {
        return sendJson(res, 403, { error: "bad origin" });
      }

      const url = new URL(req.url, "http://x");
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        return send(res, 200, "text/html; charset=utf-8", await readFile(path.join(here, "index.html")));
      }
      if (req.method === "GET" && url.pathname === "/flags.json") {
        return send(res, 200, "application/json; charset=utf-8", await readFile(path.join(here, "flags.json")));
      }
      if (req.method === "GET" && url.pathname === "/prd.json") {
        return sendJson(res, 200, await prdSections());
      }
      if (req.method === "GET" && url.pathname === "/labels.json") {
        return sendJson(res, 200, await readLabels());
      }
      if (req.method === "PUT" && url.pathname === "/labels.json") {
        if (!/^application\/json/.test(req.headers["content-type"] || "")) {
          return sendJson(res, 415, { error: "send application/json" });
        }
        let state;
        try {
          state = JSON.parse(await readBody(req));
        } catch (err) {
          if (err.status) throw err;
          return sendJson(res, 400, { error: "not valid JSON" });
        }
        if (typeof state !== "object" || state === null || Array.isArray(state) ||
            typeof state.labels !== "object" || state.labels === null) {
          return sendJson(res, 400, { error: "expected an object with a labels object" });
        }
        const tmp = labelsPath + ".tmp";
        await writeFile(tmp, JSON.stringify(state, null, 2) + "\n", "utf8");
        await rename(tmp, labelsPath);
        return sendJson(res, 200, { saved: true });
      }
      return sendJson(res, 404, { error: "not found" });
    } catch (err) {
      return sendJson(res, err && err.status ? err.status : 500, { error: String((err && err.message) || err) });
    }
  };
}

function listen(port) {
  return new Promise((resolve, reject) => {
    let actual = port;
    const server = createServer(makeHandler(() => actual));
    server.once("error", reject);
    server.listen(port, HOST, () => {
      actual = server.address().port;
      resolve({ server, port: actual });
    });
  });
}

for (let port = FIRST_PORT; port <= LAST_PORT; port++) {
  try {
    const { port: bound } = await listen(port);
    console.log(`Labelling page: http://${HOST}:${bound}/`);
    console.log("Labels save to eval/labels/labels.json. Press Ctrl+C to stop.");
    break;
  } catch (err) {
    if (err && err.code === "EADDRINUSE" && port < LAST_PORT) continue;
    console.error("Could not start the server:", err && err.message ? err.message : err);
    process.exit(1);
  }
}
