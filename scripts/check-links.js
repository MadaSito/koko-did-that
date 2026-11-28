#!/usr/bin/env node
/**
 * Internal link and anchor integrity check.
 * Zero dependencies. Walks site/**\/*.html and verifies every local href/src.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const SITE = path.join(__dirname, "..", "site");
const errors = [];
const warnings = [];
let checked = 0;

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

const pages = walk(SITE);
const idCache = new Map();

function idsOf(file) {
  if (idCache.has(file)) return idCache.get(file);
  const html = fs.readFileSync(file, "utf8");
  const ids = new Set();
  const re = /\sid="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) ids.add(m[1]);
  idCache.set(file, ids);
  return ids;
}

function resolveTarget(fromFile, target) {
  const clean = target.split("#")[0].split("?")[0];
  if (!clean) return { file: fromFile, anchor: target.split("#")[1] || "" };
  const base = clean.startsWith("/") ? path.join(SITE, clean) : path.resolve(path.dirname(fromFile), clean);
  const candidates = [base, `${base}.html`, path.join(base, "index.html")];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return { file: candidate, anchor: target.split("#")[1] || "" };
    }
  }
  return { file: null, anchor: "" };
}

for (const page of pages) {
  const html = fs.readFileSync(page, "utf8");
  const rel = path.relative(SITE, page);
  const attr = /(?:href|src)="([^"]+)"/g;
  let match;
  while ((match = attr.exec(html))) {
    const raw = match[1].trim();
    if (!raw) continue;
    if (/^(?:https?:|mailto:|tel:|data:|javascript:|\/\/)/i.test(raw)) continue;
    checked += 1;

    const { file, anchor } = resolveTarget(page, raw);
    if (!file) {
      errors.push(`${rel}: missing target → ${raw}`);
      continue;
    }
    if (anchor && file.endsWith(".html")) {
      if (!idsOf(file).has(anchor)) {
        errors.push(`${rel}: missing anchor #${anchor} in ${path.relative(SITE, file)}`);
      }
    }
  }

  if (!/<html[^>]*\slang="/i.test(html)) warnings.push(`${rel}: <html> has no lang attribute`);
  if (!/<meta[^>]+name="viewport"/i.test(html)) warnings.push(`${rel}: no viewport meta tag`);
}

console.log(`check-links: ${pages.length} pages, ${checked} internal references`);
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings) console.log(`  ~ ${w}`);
}
if (errors.length) {
  console.error(`\n${errors.length} broken reference(s):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log("check-links: all internal references resolve.");
