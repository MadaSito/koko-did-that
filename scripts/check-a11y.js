#!/usr/bin/env node
/**
 * Static accessibility gate.
 * Fast, dependency-free checks that catch the regressions that matter most:
 * missing alt text, unlabelled controls, broken heading structure, inline
 * styles that violate the CSP, and keyboard-hostile markup.
 *
 * This complements — it does not replace — axe-core and manual testing.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const SITE = path.join(__dirname, "..", "site");
const errors = [];
const warnings = [];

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

const stripTags = (s) => s.replace(/<[^>]*>/g, " ").replace(/&[a-z]+;/gi, " ").trim();

for (const page of walk(SITE)) {
  const rel = path.relative(SITE, page);
  const html = fs.readFileSync(page, "utf8");
  const add = (msg) => errors.push(`${rel}: ${msg}`);
  const soft = (msg) => warnings.push(`${rel}: ${msg}`);

  if (!/<html[^>]*\slang="[a-z-]+"/i.test(html)) add("missing lang attribute on <html>");
  if (!/<title>[^<]{3,}<\/title>/i.test(html)) add("missing or empty <title>");
  if (!/<meta[^>]+name="viewport"/i.test(html)) add("missing viewport meta tag");
  if (!/class="skip-link"/.test(html)) soft("no skip link");

  const h1s = html.match(/<h1[\s>]/g) || [];
  if (h1s.length !== 1) add(`expected exactly one <h1>, found ${h1s.length}`);

  // Images must carry an alt attribute (empty is valid for decoration).
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\salt=("|')/.test(tag)) add(`<img> without alt: ${tag.slice(0, 90)}`);
  }

  // Strict CSP forbids inline style attributes.
  for (const [tag] of html.matchAll(/<[a-z][^>]*\sstyle="[^"]*"[^>]*>/gi)) {
    add(`inline style attribute (blocked by CSP): ${tag.slice(0, 90)}`);
  }

  // Positive tabindex breaks natural focus order.
  for (const m of html.matchAll(/tabindex="(\d+)"/g)) {
    if (Number(m[1]) > 0) add(`positive tabindex="${m[1]}"`);
  }

  // Links need an accessible name.
  for (const [anchor] of html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)) {
    const hasLabel = /\saria-label="[^"]+"/.test(anchor) || /\saria-labelledby="/.test(anchor);
    const text = stripTags(anchor.replace(/^<a\b[^>]*>/, ""));
    if (!hasLabel && text.length === 0) add(`link without accessible name: ${anchor.slice(0, 80)}`);
    if (/\shref="#"/.test(anchor)) soft(`placeholder href="#" in: ${anchor.slice(0, 70)}`);
  }

  // Buttons need text or a label.
  for (const [button] of html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)) {
    const hasLabel = /\saria-label="[^"]+"/.test(button);
    const text = stripTags(button.replace(/^<button\b[^>]*>/, ""));
    if (!hasLabel && text.length === 0) add(`button without accessible name: ${button.slice(0, 80)}`);
  }

  // Form controls need a label, aria-label or aria-labelledby.
  const labels = new Set([...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((m) => m[1]));
  for (const [tag] of html.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)) {
    if (/type="(?:hidden|submit|button|reset|image)"/.test(tag)) continue;
    if (/\saria-label="/.test(tag) || /\saria-labelledby="/.test(tag) || /\stitle="/.test(tag)) continue;
    const id = (tag.match(/\sid="([^"]+)"/) || [])[1];
    // An input wrapped by <label> … </label> is implicitly labelled.
    const before = html.slice(0, html.indexOf(tag));
    const wrapped = before.lastIndexOf("<label") > before.lastIndexOf("</label>");
    if (wrapped) continue;
    if (!id || !labels.has(id)) add(`form control without a label: ${tag.slice(0, 90)}`);
  }

  // Click handlers on non-interactive elements.
  for (const [tag] of html.matchAll(/<(?:div|span|li)\b[^>]*\sonclick="[^"]*"[^>]*>/g)) {
    add(`click handler on a non-interactive element: ${tag.slice(0, 80)}`);
  }

  // Duplicate ids break label and anchor resolution.
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  for (const d of new Set(dupes)) add(`duplicate id="${d}"`);
}

console.log(`check-a11y: scanned ${walk(SITE).length} pages`);
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings) console.log(`  ~ ${w}`);
}
if (errors.length) {
  console.error(`\n${errors.length} error(s):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log("check-a11y: no blocking issues found.");
