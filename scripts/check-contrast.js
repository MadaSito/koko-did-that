#!/usr/bin/env node
/**
 * WCAG 2.1 contrast audit of the design tokens.
 * Parses tokens.css, then tests every foreground/background pairing used in
 * the layouts. Fails the build if a text pair drops below its threshold.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const tokensCss = fs.readFileSync(path.join(__dirname, "..", "site", "assets", "css", "tokens.css"), "utf8");
const tokens = {};
for (const m of tokensCss.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
  tokens[m[1]] = m[2];
}

function hexToRgb(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// [foreground token, background token, minimum ratio, usage]
const pairs = [
  ["c-ivory", "c-obsidian", 4.5, "body text on obsidian"],
  ["c-ivory", "c-obsidian-2", 4.5, "body text on raised surface"],
  ["c-muted-dark", "c-obsidian", 4.5, "secondary text on obsidian"],
  ["c-muted-dark", "c-obsidian-2", 4.5, "secondary text on raised surface"],
  ["c-gold", "c-obsidian", 4.5, "gold links and labels on obsidian"],
  ["c-gold", "c-obsidian-2", 4.5, "gold links on raised surface"],
  ["c-charcoal", "c-ivory", 4.5, "body text on ivory"],
  ["c-charcoal", "c-champagne", 4.5, "body text on champagne"],
  ["c-charcoal", "c-sand", 4.5, "body text on sand"],
  ["c-muted-light", "c-ivory", 4.5, "secondary text on ivory"],
  ["c-muted-light", "c-champagne", 4.5, "secondary text on champagne"],
  ["c-gold-deep", "c-ivory", 4.5, "accessible gold text on ivory"],
  ["c-gold-deep", "c-champagne", 4.5, "accessible gold text on champagne"],
  ["c-obsidian", "c-gold", 4.5, "text on gold buttons"],
  ["c-obsidian", "c-champagne", 7.0, "display text on champagne"],
];

const missing = [];
const failures = [];
const rows = [];

for (const [fg, bg, min, usage] of pairs) {
  if (!tokens[fg] || !tokens[bg]) {
    missing.push(`${fg} or ${bg} not found in tokens.css`);
    continue;
  }
  const r = ratio(tokens[fg], tokens[bg]);
  const pass = r >= min;
  rows.push({ usage, fg: tokens[fg], bg: tokens[bg], r, min, pass });
  if (!pass) failures.push(`${usage}: ${fg} on ${bg} = ${r.toFixed(2)}:1 (needs ${min}:1)`);
}

console.log("check-contrast: WCAG 2.1 AA audit\n");
for (const row of rows) {
  const mark = row.pass ? "✓" : "✗";
  console.log(
    `  ${mark} ${row.r.toFixed(2).padStart(5)}:1  ${row.fg} on ${row.bg}  — ${row.usage}`
  );
}

if (missing.length) {
  console.error("\nMissing tokens:");
  for (const m of missing) console.error(`  ! ${m}`);
}
if (failures.length) {
  console.error(`\n${failures.length} contrast failure(s):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`\ncheck-contrast: ${rows.length} pairings pass.`);
