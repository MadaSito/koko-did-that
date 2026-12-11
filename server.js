#!/usr/bin/env node
/**
 * KOKO DID THAT — production server
 *
 * Zero runtime dependencies. Serves the marketing site, a small same-origin
 * API for enquiries, consent records, analytics and the social journal, with
 * hardened headers, structured logging and optional syslog forwarding.
 *
 * Environment:
 *   PORT              default 8080 (a socket path is accepted for Passenger)
 *   HOST              default 0.0.0.0 (ignored when PORT is a socket path)
 *   SITE_ROOT         default ./site
 *   DATA_DIR          default ./data
 *   TRUST_PROXY       "1" behind nginx / a load balancer
 *   ENABLE_HSTS       "1" when served over TLS
 *   LOG_DIR           directory for JSONL logs
 *   RATE_LIMIT        requests per minute per IP (default 240, 0 disables)
 *   IP_HASH_SALT      stable salt for pseudonymising IP addresses
 *   ALLOWED_ORIGIN    extra allowed origin for POSTs (comma separated)
 *   CLARITY_PROJECT_ID  Microsoft Clarity project id (optional)
 *   POSTHOG_KEY         PostHog project API key (optional, public by design)
 *   POSTHOG_HOST        PostHog ingestion origin (default https://us.i.posthog.com)
 */

"use strict";

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");

const logger = require("./lib/logger");
const social = require("./lib/social");

const PORT = process.env.PORT || 8080;
const SOCKET_PATH = typeof PORT === "string" && !/^\d+$/.test(PORT);
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = path.resolve(process.env.SITE_ROOT || path.join(__dirname, "site"));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const ENABLE_HSTS = process.env.ENABLE_HSTS === "1";
const RATE_LIMIT = Number(process.env.RATE_LIMIT ?? 240);
const VERSION = require("./package.json").version;

const IP_SALT = process.env.IP_HASH_SALT || crypto.randomBytes(24).toString("hex");
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGIN || "").split(",").map((value) => value.trim()).filter(Boolean)
);

/* Optional analytics vendors. Both are disabled unless a valid public
   identifier is supplied, and neither is loaded before analytics consent. */
const CLARITY_PROJECT_ID = /^[a-z0-9]{6,24}$/i.test(String(process.env.CLARITY_PROJECT_ID || "").trim())
  ? String(process.env.CLARITY_PROJECT_ID).trim()
  : "";
const POSTHOG_KEY = /^phc_[A-Za-z0-9]{20,}$/.test(String(process.env.POSTHOG_KEY || "").trim())
  ? String(process.env.POSTHOG_KEY).trim()
  : "";

function posthogHost(value) {
  const raw = String(value || "https://us.i.posthog.com").trim();
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") throw new Error("https required");
    return url.origin;
  } catch (error) {
    logger.warn("posthog_host_invalid", { value: raw.slice(0, 120) });
    return "";
  }
}

const POSTHOG_HOST = POSTHOG_KEY ? posthogHost(process.env.POSTHOG_HOST) : "";
if (process.env.CLARITY_PROJECT_ID && !CLARITY_PROJECT_ID) {
  logger.warn("clarity_project_id_invalid", { hint: "expected 6-24 letters or digits" });
}
if (process.env.POSTHOG_KEY && !POSTHOG_KEY) {
  logger.warn("posthog_key_invalid", { hint: "expected a public key beginning phc_" });
}
if (POSTHOG_KEY && !POSTHOG_HOST) {
  logger.warn("posthog_disabled", { reason: "no valid https host" });
}

let DATA_WRITABLE = true;
try {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o750 });
} catch (error) {
  DATA_WRITABLE = false;
  logger.warn("data_dir_unavailable", { dir: DATA_DIR, error: error.message });
}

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
const MAX_BODY = 16 * 1024;

/* --- Helpers -------------------------------------------------------------- */
function clientIp(req) {
  if (TRUST_PROXY) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length) return forwarded.split(",")[0].trim();
    const real = req.headers["x-real-ip"];
    if (typeof real === "string" && real.length) return real;
  }
  return req.socket.remoteAddress || "unknown";
}

function hashIp(ip) {
  return crypto.createHmac("sha256", IP_SALT).update(ip).digest("hex").slice(0, 16);
}

function requestId() {
  return crypto.randomUUID();
}

/* --- Rate limiting -------------------------------------------------------- */
const buckets = new Map();

function limited(ip, name, max, windowMs) {
  if (!RATE_LIMIT) return false;
  const key = `${ip}:${name}`;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.start > windowMs) {
    buckets.set(key, { start: now, count: 1 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > max;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now - bucket.start > 15 * 60_000) buckets.delete(key);
  }
}, 60_000).unref();

/* --- Security headers ----------------------------------------------------- */
function securityHeaders(res, isHtml) {
  const nonce = crypto.randomBytes(16).toString("base64");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=(), browsing-topics=()"
  );
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  if (ENABLE_HSTS) {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  const scriptSrc = ["'self'", `'nonce-${nonce}'`];
  const connectSrc = ["'self'"];
  const imgSrc = ["'self'", "data:", "https://pbs.twimg.com", "https://*.cdninstagram.com", "https://*.fbcdn.net"];
  const workerSrc = ["'self'"];

  if (CLARITY_PROJECT_ID) {
    scriptSrc.push("https://*.clarity.ms");
    connectSrc.push("https://*.clarity.ms", "https://c.bing.com");
    imgSrc.push("https://*.clarity.ms", "https://c.bing.com");
  }

  if (POSTHOG_KEY && POSTHOG_HOST) {
    scriptSrc.push(POSTHOG_HOST);
    connectSrc.push(POSTHOG_HOST);
    imgSrc.push(POSTHOG_HOST);
    workerSrc.push("blob:");
    if (/(^|\.)posthog\.com$/.test(new URL(POSTHOG_HOST).hostname)) {
      scriptSrc.push("https://*.posthog.com");
      connectSrc.push("https://*.posthog.com");
      imgSrc.push("https://*.posthog.com");
    }
  }

  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `img-src ${imgSrc.join(" ")}`,
    "font-src 'self'",
    "style-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    `connect-src ${connectSrc.join(" ")}`,
    `worker-src ${workerSrc.join(" ")}`,
    "manifest-src 'self'",
  ];
  if (ENABLE_HSTS) csp.push("upgrade-insecure-requests");
  res.setHeader("Content-Security-Policy", csp.join("; "));
  if (isHtml) res.setHeader("Cache-Control", "no-cache, must-revalidate");
  return nonce;
}

/* --- Static resolution ---------------------------------------------------- */
async function resolveFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  } catch (error) {
    return { error: 400 };
  }
  if (decoded.includes("\0")) return { error: 400 };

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
    } catch (error) {
      /* try the next candidate */
    }
  }
  return { error: 404 };
}

/* --- Body parsing --------------------------------------------------------- */
function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.headers["content-type"] && !/^application\/json\b/i.test(req.headers["content-type"])) {
      reject(Object.assign(new Error("Unsupported media type"), { status: 415 }));
      return;
    }
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("Payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(Object.assign(new Error("Invalid JSON"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser client; no cookies are used for these APIs
  try {
    const url = new URL(origin);
    if (ALLOWED_ORIGINS.has(origin)) return true;
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    return url.host === host;
  } catch (error) {
    return false;
  }
}

/* --- Validation ----------------------------------------------------------- */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EXPERIENCES = new Set(["braiding", "wigs", "mobile", "bridal", "consultation"]);
const TIMES = new Set(["", "morning", "afternoon", "evening"]);
const LISTS = new Set(["house", "portal"]);

function str(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validateEnquiry(body) {
  const errors = {};
  const data = {
    name: str(body.name, 80),
    email: str(body.email, 160).toLowerCase(),
    phone: str(body.phone, 24),
    experience: str(body.experience, 20),
    date: str(body.date, 10),
    time: str(body.time, 12),
    notes: str(body.notes, 1200),
    marketing: body.marketing === true,
    consent: body.consent === true,
  };
  if (data.name.length < 2) errors.name = "Please tell us your name.";
  if (!EMAIL.test(data.email)) errors.email = "Enter a valid email address.";
  if (data.phone.replace(/[^\d]/g, "").length < 7) errors.phone = "Enter a phone number we can reach you on.";
  if (!EXPERIENCES.has(data.experience)) errors.experience = "Choose an experience.";
  if (data.date && !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) errors.date = "Use a valid date.";
  if (!TIMES.has(data.time)) errors.time = "Choose a valid time.";
  if (!data.consent) errors.consent = "Please confirm we may contact you.";
  return { data, errors };
}

/* --- Persistence ---------------------------------------------------------- */
function appendRecord(file, record) {
  if (!DATA_WRITABLE) return Promise.resolve();
  return fs.promises
    .appendFile(path.join(DATA_DIR, file), JSON.stringify(record) + "\n", { mode: 0o600 })
    .catch((error) => logger.error("record_write_failed", { file, error: error.message }));
}

/* --- API handlers --------------------------------------------------------- */
async function handleApi(req, res, urlPath, ip) {
  const method = req.method;
  const ipHash = hashIp(ip);

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");

  if (urlPath === "/api/config" && (method === "GET" || method === "HEAD")) {
    if (limited(ip, "config", 120, 60_000)) return sendJson(res, 429, { ok: false, message: "Too many requests." });
    res.setHeader("Cache-Control", "public, max-age=300");
    return sendJson(res, 200, {
      ok: true,
      analytics: {
        clarity: CLARITY_PROJECT_ID ? { id: CLARITY_PROJECT_ID } : null,
        posthog: POSTHOG_KEY && POSTHOG_HOST ? { key: POSTHOG_KEY, host: POSTHOG_HOST } : null,
      },
    });
  }

  if (urlPath === "/api/social" && (method === "GET" || method === "HEAD")) {
    if (limited(ip, "social", 90, 60_000)) return sendJson(res, 429, { ok: false, message: "Too many requests." });
    const feed = await social.getFeed();
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    return sendJson(res, 200, {
      ok: true,
      mode: feed.mode,
      updatedAt: new Date(feed.at || Date.now()).toISOString(),
      posts: feed.posts.slice(0, 24),
    });
  }

  if (method !== "POST") {
    res.setHeader("Allow", urlPath === "/api/social" || urlPath === "/api/config" ? "GET, HEAD" : "POST");
    return sendJson(res, 405, { ok: false, message: "Method not allowed." });
  }

  if (!sameOrigin(req)) {
    logger.warn("api_origin_rejected", { path: urlPath, ipHash, origin: String(req.headers.origin || "") });
    return sendJson(res, 403, { ok: false, message: "Request rejected." });
  }

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    return sendJson(res, error.status || 400, { ok: false, message: error.message });
  }

  if (urlPath === "/api/consent") {
    if (limited(ip, "consent", 60, 60_000)) return sendJson(res, 429, { ok: false, message: "Too many requests." });
    const record = {
      id: crypto.randomUUID(),
      ts: new Date().toISOString(),
      version: str(body.version, 12),
      preferences: body.preferences === true,
      analytics: body.analytics === true,
      marketing: body.marketing === true,
      gpc: body.gpc === true,
      source: ["banner", "dialog"].includes(body.source) ? body.source : "unknown",
      ipHash,
      uaHash: crypto.createHash("sha256").update(String(req.headers["user-agent"] || "")).digest("hex").slice(0, 12),
    };
    await appendRecord("consent.jsonl", record);
    logger.info("consent_recorded", {
      consentId: record.id,
      analytics: record.analytics,
      marketing: record.marketing,
      preferences: record.preferences,
      gpc: record.gpc,
      ipHash,
    });
    return sendJson(res, 201, { ok: true });
  }

  if (urlPath === "/api/enquiries") {
    if (limited(ip, "enquiry", 8, 10 * 60_000)) {
      return sendJson(res, 429, { ok: false, message: "Too many requests. Please message us on WhatsApp." });
    }
    const { data, errors } = validateEnquiry(body);
    if (Object.keys(errors).length) {
      logger.info("enquiry_invalid", { ipHash, fields: Object.keys(errors) });
      return sendJson(res, 422, { ok: false, message: "Please check the highlighted fields.", errors });
    }
    if (str(body.company, 40)) {
      logger.warn("enquiry_honeypot", { ipHash });
      return sendJson(res, 201, { ok: true, reference: "KDT-RECEIVED" });
    }
    const reference = `KDT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    await appendRecord("enquiries.jsonl", {
      reference,
      ts: new Date().toISOString(),
      ...data,
      ipHash,
      userAgent: str(req.headers["user-agent"], 180),
    });
    logger.info("enquiry_received", {
      reference,
      experience: data.experience,
      hasDate: Boolean(data.date),
      marketing: data.marketing,
      ipHash,
    });
    return sendJson(res, 201, { ok: true, reference });
  }

  if (urlPath === "/api/subscribe") {
    if (limited(ip, "subscribe", 6, 10 * 60_000)) {
      return sendJson(res, 429, { ok: false, message: "Too many requests." });
    }
    const email = str(body.email, 160).toLowerCase();
    const list = LISTS.has(body.list) ? body.list : "house";
    if (!EMAIL.test(email)) return sendJson(res, 422, { ok: false, message: "Enter a valid email address.", errors: { email: "Enter a valid email address." } });
    if (body.consent !== true) return sendJson(res, 422, { ok: false, message: "Consent is required.", errors: { consent: "Please confirm you agree to be contacted." } });
    if (str(body.company, 40)) return sendJson(res, 201, { ok: true });
    await appendRecord("subscriptions.jsonl", { ts: new Date().toISOString(), email, list, ipHash });
    logger.info("subscription_recorded", { list, ipHash });
    return sendJson(res, 201, { ok: true });
  }

  if (urlPath === "/api/analytics") {
    if (req.headers["x-consent"] !== "analytics") {
      return sendJson(res, 403, { ok: false, message: "Consent required." });
    }
    if (limited(ip, "analytics", 120, 60_000)) return sendJson(res, 429, { ok: false });
    const record = {
      ts: new Date().toISOString(),
      path: str(body.path, 200).startsWith("/") ? str(body.path, 200) : "/",
      referrer: str(body.referrer, 120),
      viewport: ["small", "medium", "large"].includes(body.viewport) ? body.viewport : "unknown",
      ipHash,
    };
    await appendRecord("analytics.jsonl", record);
    return sendJson(res, 202, { ok: true });
  }

  return sendJson(res, 404, { ok: false, message: "Unknown endpoint." });
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": body.length });
  res.end(body);
}

/* --- Server --------------------------------------------------------------- */
const server = http.createServer(async (req, res) => {
  const started = process.hrtime.bigint();
  const ip = clientIp(req);
  const urlPath = (req.url || "/").split("?")[0];
  const rid = requestId();

  res.setHeader("X-Request-Id", rid);

  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    logger.info("request", {
      requestId: rid,
      method: req.method,
      path: urlPath,
      status: res.statusCode,
      ms: Math.round(ms * 10) / 10,
      ipHash: hashIp(ip),
      ua: String(req.headers["user-agent"] || "").slice(0, 160),
      ref: req.headers.referer ? String(req.headers.referer).split("?")[0].slice(0, 200) : "",
    });
  });

  try {
    if (urlPath === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ status: "ok", uptime: Math.round(process.uptime()), version: VERSION }));
      return;
    }

    if (urlPath.startsWith("/api/")) {
      await handleApi(req, res, urlPath, ip);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    if (limited(ip, "global", RATE_LIMIT, 60_000)) {
      res.writeHead(429, { "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" });
      res.end("Too Many Requests");
      return;
    }

    const resolved = await resolveFile(req.url || "/");
    if (resolved.error) {
      const status = resolved.error === 400 ? 400 : resolved.error;
      let body = Buffer.from(status === 403 ? "Forbidden" : status === 400 ? "Bad Request" : "Not Found");
      try {
        body = await fsp.readFile(path.join(ROOT, "404.html"));
      } catch (error) {
        /* fall back to plain text */
      }
      const isHtml = body.length > 64;
      securityHeaders(res, isHtml);
      res.writeHead(status, {
        "Content-Type": isHtml ? "text/html; charset=utf-8" : "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : body);
      return;
    }

    const ext = path.extname(resolved.file).toLowerCase();
    const type = MIME[ext] || "application/octet-stream";
    const isHtml = ext === ".html";
    const nonce = securityHeaders(res, isHtml);

    let buffer = await fsp.readFile(resolved.file);
    if (isHtml) {
      const html = buffer
        .toString("utf8")
        .replace(/<script type="application\/ld\+json">/g, `<script type="application/ld+json" nonce="${nonce}">`);
      buffer = Buffer.from(html, "utf8");
    }

    const etag = `W/"${buffer.length.toString(16)}-${resolved.stat.mtimeMs.toString(16)}"`;
    res.setHeader("ETag", etag);
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ETag: etag });
      res.end();
      return;
    }

    const isAsset = urlPath.startsWith("/assets/");
    const isFont = ext === ".woff2";
    res.setHeader(
      "Cache-Control",
      isFont ? "public, max-age=2592000, immutable" : isAsset ? "public, max-age=3600, must-revalidate" : "no-cache, must-revalidate"
    );

    let body = buffer;
    const accept = req.headers["accept-encoding"] || "";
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
    res.writeHead(200);
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (error) {
    logger.error("request_failed", { requestId: rid, path: urlPath, error: error.message, stack: String(error.stack).split("\n")[1] || "" });
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end("Internal Server Error");
    } else {
      res.end();
    }
  }
});

server.headersTimeout = 20_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 10_000;
server.maxHeadersCount = 80;

function start() {
  if (SOCKET_PATH) {
    try { fs.unlinkSync(PORT); } catch (error) { /* socket may not exist */ }
    server.listen(PORT, () => logger.info("server_started", { socket: PORT, root: ROOT, version: VERSION }));
  } else {
    server.listen(Number(PORT), HOST, () => logger.info("server_started", { port: Number(PORT), host: HOST, root: ROOT, version: VERSION }));
  }
}

start();

function shutdown(signal) {
  logger.info("shutdown", { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => logger.error("unhandled_rejection", { reason: String(reason) }));
process.on("uncaughtException", (error) => {
  logger.error("uncaught_exception", { error: error.message, stack: String(error.stack).split("\n")[1] || "" });
  setTimeout(() => process.exit(1), 250).unref();
});
