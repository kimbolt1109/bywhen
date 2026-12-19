// ByWhen local prototype server. Zero dependencies; Node 18+.
// Serves app/public plus the shared engine, /api/health, /api/turns and /api/parse.
// No bill text is logged, stored or sent anywhere; parsing happens in memory.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("./engine.js");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, "public");
const MAX_BODY_BYTES = 64 * 1024;
const VERSION = "0.2.0-local";
const STARTED_AT = Date.now();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
};

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(text),
  });
  res.end(text);
}

function sendText(res, status, text) {
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8" });
  res.end(text);
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendText(res, 404, "Not found");
      return;
    }
    const type = MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "content-type": type,
      "cache-control": "no-store",
      "content-length": data.length,
    });
    res.end(data);
  });
}

function safePublicPath(urlPath) {
  const clean = urlPath === "/" ? "/index.html" : urlPath;
  let decoded;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    return null;
  }
  const resolved = path.resolve(PUBLIC_DIR, "." + decoded);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) return null;
  return resolved;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new Error("body too large"), { statusCode: 413 }));
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString("utf-8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error("invalid JSON"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

export function createServer() {
  let turns = 0;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    const route = url.pathname;

    if (req.method === "GET" && route === "/api/health") {
      sendJson(res, 200, {
        status: "ok",
        service: "bywhen-local-prototype",
        version: VERSION,
        uptime_seconds: Math.round((Date.now() - STARTED_AT) / 1000),
        now: new Date().toISOString(),
        stores_bill_text: false,
      });
      return;
    }

    if (req.method === "GET" && route === "/api/turns") {
      sendJson(res, 200, { turns, stores_bill_text: false });
      return;
    }

    if (req.method === "POST" && route === "/api/parse") {
      try {
        const body = await readJsonBody(req);
        const text = typeof body.text === "string" ? body.text : "";
        if (!text.trim() || text.length > 20000) {
          sendJson(res, 400, { error: "text must be a non-empty string of at most 20000 characters" });
          return;
        }
        const lang = ["en", "zh", "vi"].includes(body.lang) ? body.lang : "en";
        const today = typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : engine.todayIso();
        const result = engine.analyzeBill(text, { today, lang });
        turns += 1;
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 500, { error: err.message || "server error" });
      }
      return;
    }

    if (req.method === "GET" && route === "/engine.js") {
      sendFile(res, path.join(HERE, "engine.js"));
      return;
    }

    if (route === "/api/health" || route === "/api/turns" || route === "/api/parse" || route === "/engine.js") {
      sendText(res, 405, "Method not allowed");
      return;
    }

    if (req.method === "GET") {
      const filePath = safePublicPath(route);
      if (!filePath) {
        sendText(res, 404, "Not found");
        return;
      }
      sendFile(res, filePath);
      return;
    }

    sendText(res, 405, "Method not allowed");
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const host = process.env.HOST || "127.0.0.1";
  const port = process.env.PORT === undefined ? 8787 : Number(process.env.PORT);
  const server = createServer();
  server.listen(port, host, () => {
    const address = server.address();
    const shownHost = host === "0.0.0.0" ? "localhost" : host;
    console.log(`ByWhen local prototype listening on http://${shownHost}:${address.port}`);
    console.log("Text-only local demo. No OCR/vision model, no messages sent, nothing stored.");
  });
}
