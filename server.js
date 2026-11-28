#!/usr/bin/env node
/**
 * KOKO DID THAT — production static server
 *
 * Zero runtime dependencies. Serves the marketing site with hardened headers,
 * structured request logging, compression and a small rate limiter.
 *
 * Environment:
 *   PORT            default 8080
 *   HOST            default 0.0.0.0
 *   SITE_ROOT       default ./site
 *   TRUST_PROXY     "1" when behind nginx / a load balancer
 *   ENABLE_HSTS     "1" when served over TLS
 *   LOG_DIR         optional directory for JSON access logs
 *   RATE_LIMIT      requests per minute per IP (default 300, 0 disables)
 */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = path.resolve(process.env.SITE_ROOT || path.join(__dirname, "site"));
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const ENABLE_HSTS = process.env.ENABLE_HSTS === "1";
const LOG_DIR = process.env.LOG_DIR || "";
const RATE_LIMIT = Number(process.env.RATE_LIMIT ?? 300);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".pdf": "application/pdf",
};

const COMPRESSIBLE = /^(text\/|application\/(json|xml|javascript)|image\/svg)/;

/* --- Structured logging --------------------------------------------------- */
let logStream = null;
if (LOG_DIR) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    logStream = fs.createWriteStream(path.join(LOG_DIR, "access.log"), { flags: "a" });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", msg: "log_stream_failed", error: error.message }));
  }
}

function log(level, msg, fields = {}) {
  const entry = { ts: new Date().toISOString(), level, msg, ...fields };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else console.log(line);
  if (logStream) logStream.write(line + "\n");
}

/* --- Rate limiting -------------------------------------------------------- */
const buckets = new Map();
function rateLimited(ip) {
  if (!RATE_LIMIT) return false;
  const now = Date.now();
  const windowMs = 60_000;
  const bucket = buckets.get(ip);
  if (!bucket || now - bucket.start > windowMs) {
    buckets.set(ip, { start: now, count: 1 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of buckets) {
    if (now - bucket.start > 120_000) buckets.delete(ip);
  }
}, 60_000).unref();

/* --- Helpers -------------------------------------------------------------- */
function clientIp(req) {
  if (TRUST_PROXY) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length) return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

function securityHeaders(req, res, isHtml) {
  const nonce = crypto.randomBytes(16).toString("base64");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  if (ENABLE_HSTS) {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "style-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "connect-src 'self'",
    "manifest-src 'self'",
  ];
  if (ENABLE_HSTS) csp.push("upgrade-insecure-requests");
  const policy = csp.join("; ");
  res.setHeader("Content-Security-Policy", policy);
  if (isHtml) res.setHeader("Cache-Control", "no-cache, must-revalidate");
  return nonce;
}

async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  let target = path.normalize(path.join(ROOT, decoded));
  if (!target.startsWith(ROOT)) return { error: 403 };

  const candidates = [];
  if (decoded.endsWith("/")) candidates.push(path.join(target, "index.html"));
  else {
    candidates.push(target);
    if (!path.extname(target)) candidates.push(target + ".html", path.join(target, "index.html"));
  }
  for (const candidate of candidates) {
    if (!candidate.startsWith(ROOT)) return { error: 403 };
    try {
      const stat = await fsp.stat(candidate);
      if (stat.isFile()) return { file: candidate, stat };
    } catch {
      /* try next */
    }
  }
  return { error: 404 };
}

/* --- Server --------------------------------------------------------------- */
const server = http.createServer(async (req, res) => {
  const started = process.hrtime.bigint();
  const ip = clientIp(req);
  const url = req.url || "/";

  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    log("info", "request", {
      method: req.method,
      path: url,
      status: res.statusCode,
      ms: Math.round(ms * 10) / 10,
      ip,
      ua: req.headers["user-agent"] || "",
      ref: req.headers.referer || "",
      requestId: res.getHeader("X-Request-Id"),
    });
  });

  res.setHeader("X-Request-Id", crypto.randomUUID());

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end("Method Not Allowed");
    return;
  }

  if (url === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ status: "ok", uptime: Math.round(process.uptime()) }));
    return;
  }

  if (rateLimited(ip)) {
    res.writeHead(429, { "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" });
    res.end("Too Many Requests");
    return;
  }

  const resolved = await resolveFile(url);
  if (resolved.error) {
    const status = resolved.error;
    const page = path.join(ROOT, "404.html");
    try {
      const body = await fsp.readFile(page);
      res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(status === 403 ? "Forbidden" : "Not Found");
    }
    return;
  }

  const ext = path.extname(resolved.file).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const isHtml = ext === ".html";
  const nonce = securityHeaders(req, res, isHtml);

  if (isHtml) {
    // Inject the per-response nonce into any inline data script.
    let html = await fsp.readFile(resolved.file, "utf8");
    html = html.replace(/<script type="application\/ld\+json">/g, `<script type="application/ld+json" nonce="${nonce}">`);
    const buffer = Buffer.from(html, "utf8");
    sendBuffer(req, res, buffer, type, resolved, true);
    return;
  }

  const buffer = await fsp.readFile(resolved.file);
  const isAsset = url.startsWith("/assets/");
  res.setHeader("Cache-Control", isAsset ? "public, max-age=3600, must-revalidate" : "public, max-age=600, must-revalidate");
  sendBuffer(req, res, buffer, type, resolved, false);
});

function sendBuffer(req, res, buffer, type, resolved, isHtml) {
  const accept = req.headers["accept-encoding"] || "";
  let body = buffer;
  if (COMPRESSIBLE.test(type) && buffer.length > 1024) {
    if (/\bbr\b/.test(accept)) {
      body = zlib.brotliCompressSync(buffer, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buffer.length },
      });
      res.setHeader("Content-Encoding", "br");
    } else if (/\bgzip\b/.test(accept)) {
      body = zlib.gzipSync(buffer, { level: 6 });
      res.setHeader("Content-Encoding", "gzip");
    }
  }
  res.setHeader("Content-Type", type);
  res.setHeader("Vary", "Accept-Encoding");
  res.setHeader("ETag", `W/"${buffer.length.toString(16)}-${resolved.stat.mtimeMs.toString(16)}"`);
  if (isHtml) res.setHeader("Cache-Control", "no-cache, must-revalidate");
  res.writeHead(200);
  if (req.method === "HEAD") res.end();
  else res.end(body);
}

server.listen(PORT, HOST, () => {
  log("info", "server_started", { port: PORT, host: HOST, root: ROOT });
});

function shutdown(signal) {
  log("info", "shutdown", { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => log("error", "unhandled_rejection", { reason: String(reason) }));
