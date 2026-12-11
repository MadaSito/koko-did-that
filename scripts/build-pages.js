#!/usr/bin/env node
/**
 * KOKO DID THAT — page generator
 *
 * Composes the production pages from src/partials and src/pages into site/.
 * Zero dependencies. Deterministic: running it twice produces identical output.
 *
 * Front matter (JSON) at the top of every page:
 *   ---
 *   {
 *     "title": "Work — KOKO DID THAT",
 *     "description": "...",
 *     "canonical": "/work.html",
 *     "bodyClass": "page-work",
 *     "nav": "work",
 *     "jsonld": { ... }            // optional
 *   }
 *   ---
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const OUT = path.join(ROOT, "site");
const ORIGIN = "https://kokodidthat.com";
const YEAR = new Date().getUTCFullYear();
const BUILD_DATE = new Date().toISOString().slice(0, 10);
const OG_IMAGE = `${ORIGIN}/assets/img/og-koko.jpg`;
const ORG_ID = `${ORIGIN}/#organization`;
const SITE_ID = `${ORIGIN}/#website`;

const BUSINESS = {
  "@type": ["HairSalon", "LocalBusiness"],
  "@id": ORG_ID,
  name: "KOKO DID THAT",
  alternateName: "KOKO",
  url: `${ORIGIN}/`,
  logo: `${ORIGIN}/assets/img/brand/icon-512.png`,
  image: OG_IMAGE,
  description:
    "A Dubai hair atelier founded by Charles Chinenye in 2019. Signature braiding, protective styling, wig construction, editorial and bridal work, and a mobile atelier for private homes and hotel suites.",
  founder: { "@id": `${ORIGIN}/about.html#charles` },
  foundingDate: "2019",
  priceRange: "AED 450–1,500+",
  currenciesAccepted: "AED",
  paymentAccepted: "Cash, credit card, bank transfer",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Al Quoz Creative Zone",
    addressLocality: "Dubai",
    addressRegion: "Dubai",
    addressCountry: "AE",
  },
  geo: { "@type": "GeoCoordinates", latitude: 25.1372, longitude: 55.2289 },
  areaServed: [
    { "@type": "City", name: "Dubai" },
    { "@type": "Country", name: "United Arab Emirates" },
  ],
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      opens: "09:00",
      closes: "20:00",
    },
  ],
  sameAs: [
    "https://www.instagram.com/kokodidthat",
    "https://x.com/kokodidthat",
    "https://www.facebook.com/kokodidthat",
    "https://www.tiktok.com/@kokodidthat",
  ],
  hasOfferCatalog: { "@id": `${ORIGIN}/experiences.html#services` },
  potentialAction: {
    "@type": "ReserveAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${ORIGIN}/book.html`,
      inLanguage: "en-AE",
      actionPlatform: [
        "http://schema.org/DesktopWebPlatform",
        "http://schema.org/MobileWebPlatform",
      ],
    },
    result: { "@type": "Reservation", name: "Appointment request" },
  },
};

const WEBSITE = {
  "@type": "WebSite",
  "@id": SITE_ID,
  url: `${ORIGIN}/`,
  name: "KOKO DID THAT",
  description: "Luxury hair atelier in Dubai — braiding, wigs, bridal and mobile appointments.",
  publisher: { "@id": ORG_ID },
  inLanguage: "en-AE",
};

const PARTIALS = {};
for (const name of ["head", "header", "footer", "consent", "scripts"]) {
  PARTIALS[name] = fs.readFileSync(path.join(SRC, "partials", `${name}.html`), "utf8");
}

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.name.endsWith(".html")) files.push(full);
  }
  return files;
}

function parseFrontMatter(raw, file) {
  if (!raw.startsWith("---\n")) throw new Error(`${file}: missing front matter`);
  const end = raw.indexOf("\n---\n", 4);
  if (end === -1) throw new Error(`${file}: unterminated front matter`);
  const json = raw.slice(4, end);
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new Error(`${file}: invalid front matter JSON — ${error.message}`);
  }
  return { data, body: raw.slice(end + 5) };
}

function render(template, vars) {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
}

function indent(html, spaces) {
  const pad = " ".repeat(spaces);
  return html
    .split("\n")
    .map((line) => (line.trim() ? pad + line : line))
    .join("\n");
}

function crumbLabel(data) {
  if (data.crumb) return data.crumb;
  return String(data.title).replace(/\s+—\s+KOKO DID THAT$/, "");
}

function breadcrumbFor(canonical, data) {
  if (canonical === "/" || canonical === "/index.html") return null;
  const parts = canonical.replace(/^\//, "").replace(/\.html$/, "").split("/");
  const items = [{ "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` }];
  if (parts[0] === "legal") {
    items.push({ "@type": "ListItem", position: 2, name: "Legal" });
  }
  items.push({
    "@type": "ListItem",
    position: items.length + 1,
    name: crumbLabel(data),
    item: ORIGIN + canonical,
  });
  return {
    "@type": "BreadcrumbList",
    "@id": `${ORIGIN}${canonical}#breadcrumb`,
    itemListElement: items,
  };
}

function structuredData(data, canonical) {
  const url = `${ORIGIN}${canonical}`;
  const graph = [BUSINESS, WEBSITE];
  const page = {
    "@type": data.schemaType || "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: data.title,
    description: data.description,
    isPartOf: { "@id": SITE_ID },
    about: { "@id": ORG_ID },
    inLanguage: "en-AE",
    primaryImageOfPage: { "@type": "ImageObject", url: OG_IMAGE },
  };
  const crumbs = breadcrumbFor(canonical, data);
  if (crumbs) {
    page.breadcrumb = { "@id": crumbs["@id"] };
    graph.push(crumbs);
  }
  graph.push(page);
  if (data.jsonld) {
    graph.push(...(Array.isArray(data.jsonld) ? data.jsonld : [data.jsonld]));
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

const pages = walk(path.join(SRC, "pages")).sort();
const written = [];

for (const file of pages) {
  const rel = path.relative(path.join(SRC, "pages"), file);
  const raw = fs.readFileSync(file, "utf8");
  const { data, body } = parseFrontMatter(raw, rel);

  const depth = rel.split(path.sep).length - 1;
  const root = depth ? "../".repeat(depth) : "";
  const canonical = data.canonical || "/" + rel.split(path.sep).join("/");
  const jsonld = `<script type="application/ld+json">\n${JSON.stringify(
    structuredData(data, canonical),
    null,
    2
  )}\n  </script>`;
  const robots = data.noindex
    ? "noindex, follow"
    : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

  const vars = {
    ROOT: root,
    TITLE: data.title,
    DESCRIPTION: data.description,
    CANONICAL: ORIGIN + canonical,
    OG_TYPE: data.ogType || "website",
    BODY_CLASS: data.bodyClass || "",
    NAV: data.nav || "",
    JSONLD: jsonld,
    ROBOTS: robots,
    YEAR,
  };

  const head = render(PARTIALS.head, vars);
  const header = render(PARTIALS.header, vars);
  const footer = render(PARTIALS.footer, vars);
  const consent = render(PARTIALS.consent, vars);
  const scripts = render(PARTIALS.scripts, vars);

  const html = [
    "<!doctype html>",
    '<html lang="en" dir="ltr">',
    "<head>",
    indent(head.trim(), 2),
    "</head>",
    `<body class="site ${vars.BODY_CLASS}" data-nav="${vars.NAV}">`,
    '  <a class="skip-link" href="#main">Skip to content</a>',
    '  <div class="page-veil" aria-hidden="true"></div>',
    indent(header.trim(), 2),
    '  <main id="main" tabindex="-1">',
    indent(body.trim(), 4),
    "  </main>",
    indent(footer.trim(), 2),
    indent(consent.trim(), 2),
    indent(scripts.trim(), 2),
    "</body>",
    "</html>",
    "",
  ].join("\n");

  const target = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
  written.push({ rel, canonical, title: data.title });
}

/* --- Sitemap -------------------------------------------------------------- */
const PRIORITY = {
  "/index.html": "1.0",
  "/experiences.html": "0.9",
  "/work.html": "0.9",
  "/about.html": "0.9",
  "/book.html": "0.9",
  "/house.html": "0.8",
  "/vision.html": "0.8",
  "/journal.html": "0.8",
  "/shop.html": "0.8",
  "/portal.html": "0.6",
};
const CHANGE = { "/journal.html": "weekly", "/work.html": "weekly" };

const urls = written
  .filter((page) => !page.rel.startsWith("404"))
  .map((page) => {
    const loc = ORIGIN + (page.canonical === "/index.html" ? "/" : page.canonical);
    const priority = PRIORITY[page.canonical] || "0.3";
    const changefreq = CHANGE[page.canonical] || "monthly";
    const alternates = ["en-AE", "en", "x-default"]
      .map((hreflang) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${loc}" />`)
      .join("\n");
    return [
      "  <url>",
      `    <loc>${loc}</loc>`,
      `    <lastmod>${BUILD_DATE}</lastmod>`,
      `    <changefreq>${changefreq}</changefreq>`,
      `    <priority>${priority}</priority>`,
      alternates,
      "  </url>",
    ].join("\n");
  })
  .join("\n");

fs.writeFileSync(
  path.join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`
);

console.log(`build-pages: wrote ${written.length} pages + sitemap`);
for (const page of written) console.log(`  ${page.canonical.padEnd(26)} ${page.title}`);
