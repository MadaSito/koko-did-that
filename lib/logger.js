"use strict";

/**
 * Structured JSON logging with optional RFC 5424 syslog forwarding.
 *
 * Every entry is a single JSON line on stdout and, if LOG_DIR is set, in
 * <LOG_DIR>/app.log. If SYSLOG_HOST is set, the same entry is forwarded over
 * UDP, TCP or TLS to a SIEM or syslog collector.
 *
 * Environment:
 *   LOG_DIR            directory for JSONL logs (optional)
 *   LOG_LEVEL          debug | info | warn | error (default info)
 *   SYSLOG_HOST        collector hostname (optional)
 *   SYSLOG_PORT        default 514 (udp/tcp) or 6514 (tls)
 *   SYSLOG_PROTO       udp | tcp | tls (default udp)
 *   SYSLOG_TLS_REJECT  "0" to accept self-signed certificates (default reject)
 *   SYSLOG_FACILITY    default 13 (log audit)
 */

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const net = require("node:net");
const tls = require("node:tls");

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const LEVEL = process.env.LOG_LEVEL || "info";
const LOG_DIR = process.env.LOG_DIR || "";
const HOSTNAME = os.hostname();
const APP = "koko-did-that";
const PID = process.pid;

let stream = null;
if (LOG_DIR) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true, mode: 0o750 });
    stream = fs.createWriteStream(path.join(LOG_DIR, "app.log"), { flags: "a", mode: 0o640 });
    stream.on("error", (error) => {
      console.error(JSON.stringify({ level: "error", msg: "log_stream_failed", error: error.message }));
      stream = null;
    });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", msg: "log_stream_failed", error: error.message }));
  }
}

/* --- Syslog --------------------------------------------------------------- */
const SYSLOG_HOST = process.env.SYSLOG_HOST || "";
const SYSLOG_PROTO = (process.env.SYSLOG_PROTO || "udp").toLowerCase();
const SYSLOG_PORT = Number(process.env.SYSLOG_PORT || (SYSLOG_PROTO === "tls" ? 6514 : 514));
const SYSLOG_FACILITY = Number(process.env.SYSLOG_FACILITY || 13);
const SYSLOG_TLS_REJECT = process.env.SYSLOG_TLS_REJECT !== "0";

let socket = null;
let queue = [];
let connected = false;

function connectSyslog() {
  if (!SYSLOG_HOST) return;
  if (SYSLOG_PROTO === "udp") {
    socket = require("node:dgram").createSocket("udp4");
    socket.unref();
    socket.on("error", (error) => {
      console.error(JSON.stringify({ level: "error", msg: "syslog_error", error: error.message }));
    });
    connected = true;
    return;
  }

  const options = { host: SYSLOG_HOST, port: SYSLOG_PORT };
  if (SYSLOG_PROTO === "tls") options.rejectUnauthorized = SYSLOG_TLS_REJECT;
  socket = SYSLOG_PROTO === "tls" ? tls.connect(options) : net.connect(options);
  socket.setKeepAlive(true, 30000);
  socket.unref();
  socket.on("connect", () => {
    connected = true;
    const pending = queue;
    queue = [];
    pending.forEach(writeSocket);
  });
  socket.on("secureConnect", () => {
    connected = true;
    const pending = queue;
    queue = [];
    pending.forEach(writeSocket);
  });
  socket.on("error", (error) => {
    connected = false;
    console.error(JSON.stringify({ level: "error", msg: "syslog_error", error: error.message }));
    setTimeout(connectSyslog, 15000).unref();
  });
  socket.on("close", () => {
    connected = false;
  });
}

function writeSocket(line) {
  if (!socket) return;
  try {
    if (SYSLOG_PROTO === "udp") socket.send(line);
    else if (socket.writable) socket.write(line + "\n");
  } catch (error) {
    /* never let logging break a request */
  }
}

function syslog(entry) {
  if (!SYSLOG_HOST) return;
  const severity = entry.level === "error" ? 3 : entry.level === "warn" ? 4 : 6;
  const pri = SYSLOG_FACILITY * 8 + severity;
  const line = `<${pri}>1 ${entry.ts} ${HOSTNAME} ${APP} ${PID} ${entry.msg} - ${JSON.stringify(entry)}`;
  if (!socket) {
    if (queue.length < 500) queue.push(line);
    return;
  }
  if (SYSLOG_PROTO !== "udp" && !connected) {
    if (queue.length < 500) queue.push(line);
    return;
  }
  writeSocket(line);
}

connectSyslog();

/* --- API ------------------------------------------------------------------ */
function write(level, msg, fields) {
  if (LEVELS[level] < LEVELS[LEVEL]) return;
  const entry = { ts: new Date().toISOString(), level, msg, ...fields };
  const line = JSON.stringify(entry);
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
  if (stream) stream.write(line + "\n");
  syslog(entry);
}

module.exports = {
  debug: (msg, fields) => write("debug", msg, fields),
  info: (msg, fields) => write("info", msg, fields),
  warn: (msg, fields) => write("warn", msg, fields),
  error: (msg, fields) => write("error", msg, fields),
  child: (base) => ({
    debug: (msg, fields) => write("debug", msg, { ...base, ...fields }),
    info: (msg, fields) => write("info", msg, { ...base, ...fields }),
    warn: (msg, fields) => write("warn", msg, { ...base, ...fields }),
    error: (msg, fields) => write("error", msg, { ...base, ...fields }),
  }),
};
