"use strict";

/**
 * Social feed aggregation for X, Facebook and Instagram.
 *
 * The browser never talks to a social platform: this module fetches public
 * posts server-side, normalises them to a strict JSON shape and caches the
 * result. If credentials are missing the curated feed in content/social.json
 * is served instead, clearly marked as sample content.
 *
 * Environment:
 *   X_BEARER_TOKEN, X_USER_ID
 *   META_ACCESS_TOKEN, IG_USER_ID, FB_PAGE_ID
 *   IG_ACCESS_TOKEN / FB_PAGE_TOKEN   optional per-platform overrides
 *   SOCIAL_CACHE_SECONDS              default 600
 */

const fs = require("node:fs");
const path = require("node:path");

const CURATED = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "content", "social.json"), "utf8")).posts;
const TTL = Math.max(60, Number(process.env.SOCIAL_CACHE_SECONDS || 600)) * 1000;
const TIMEOUT = 7000;

const ALLOWED_LINK_HOSTS = ["instagram.com", "www.instagram.com", "facebook.com", "www.facebook.com", "x.com", "www.x.com", "twitter.com", "www.twitter.com"];
const ALLOWED_MEDIA_HOSTS = ["scontent.cdninstagram.com", "pbs.twimg.com", "platform-lookaside.fbsbx.com", "scontent.xx.fbcdn.net"];

let cache = { at: 0, mode: "curated", posts: CURATED };
let inflight = null;

function log(level, msg, fields) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

function safeUrl(value, hosts) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    const host = url.hostname.toLowerCase();
    if (hosts.some((allowed) => host === allowed || host.endsWith("." + allowed))) return url.toString();
    return "";
  } catch (error) {
    return "";
  }
}

function cleanText(value, limit = 640) {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim().slice(0, limit);
}

async function fetchJson(url, headers) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function xPosts() {
  const token = process.env.X_BEARER_TOKEN;
  const user = process.env.X_USER_ID;
  if (!token || !user) return [];
  const params = new URLSearchParams({
    max_results: "10",
    "tweet.fields": "created_at,attachments",
    expansions: "attachments.media_keys",
    "media.fields": "url,preview_image_url,alt_text",
  });
  const data = await fetchJson(`https://api.x.com/2/users/${encodeURIComponent(user)}/tweets?${params}`, {
    Authorization: `Bearer ${token}`,
  });
  const media = new Map(((data.includes && data.includes.media) || []).map((item) => [item.media_key, item]));
  return (data.data || []).map((tweet) => {
    const key = tweet.attachments && tweet.attachments.media_keys && tweet.attachments.media_keys[0];
    const asset = key ? media.get(key) : null;
    return {
      id: `x-${tweet.id}`,
      platform: "x",
      handle: "@kokodidthat",
      date: tweet.created_at || new Date().toISOString(),
      text: cleanText(tweet.text),
      url: `https://x.com/i/web/status/${tweet.id}`,
      media: asset ? safeUrl(asset.url || asset.preview_image_url, ALLOWED_MEDIA_HOSTS) : "",
      mediaAlt: asset && asset.alt_text ? cleanText(asset.alt_text, 180) : "",
    };
  });
}

async function instagramPosts() {
  const token = process.env.IG_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN;
  const user = process.env.IG_USER_ID;
  if (!token || !user) return [];
  const params = new URLSearchParams({
    fields: "caption,media_url,thumbnail_url,permalink,timestamp,media_type,alt_text",
    limit: "12",
    access_token: token,
  });
  const data = await fetchJson(`https://graph.facebook.com/v20.0/${encodeURIComponent(user)}/media?${params}`);
  return (data.data || []).map((post) => ({
    id: `ig-${post.id}`,
    platform: "instagram",
    handle: "@kokodidthat",
    date: post.timestamp || new Date().toISOString(),
    text: cleanText(post.caption),
    url: safeUrl(post.permalink, ALLOWED_LINK_HOSTS),
    media: safeUrl(post.media_type === "VIDEO" ? post.thumbnail_url : post.media_url, ALLOWED_MEDIA_HOSTS),
    mediaAlt: post.alt_text ? cleanText(post.alt_text, 180) : "",
  }));
}

async function facebookPosts() {
  const token = process.env.FB_PAGE_TOKEN || process.env.META_ACCESS_TOKEN;
  const page = process.env.FB_PAGE_ID;
  if (!token || !page) return [];
  const params = new URLSearchParams({
    fields: "message,created_time,permalink_url,full_picture",
    limit: "12",
    access_token: token,
  });
  const data = await fetchJson(`https://graph.facebook.com/v20.0/${encodeURIComponent(page)}/posts?${params}`);
  return (data.data || []).map((post) => ({
    id: `fb-${post.id}`,
    platform: "facebook",
    handle: "KOKO DID THAT",
    date: post.created_time || new Date().toISOString(),
    text: cleanText(post.message),
    url: safeUrl(post.permalink_url, ALLOWED_LINK_HOSTS),
    media: safeUrl(post.full_picture, ALLOWED_MEDIA_HOSTS),
    mediaAlt: "",
  }));
}

function configured() {
  return {
    x: Boolean(process.env.X_BEARER_TOKEN && process.env.X_USER_ID),
    instagram: Boolean((process.env.IG_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN) && process.env.IG_USER_ID),
    facebook: Boolean((process.env.FB_PAGE_TOKEN || process.env.META_ACCESS_TOKEN) && process.env.FB_PAGE_ID),
  };
}

async function refresh() {
  const enabled = configured();
  const jobs = [];
  if (enabled.x) jobs.push(xPosts());
  if (enabled.instagram) jobs.push(instagramPosts());
  if (enabled.facebook) jobs.push(facebookPosts());
  if (!jobs.length) {
    cache = { at: Date.now(), mode: "curated", posts: CURATED };
    return cache;
  }

  const settled = await Promise.allSettled(jobs);
  const posts = [];
  let failures = 0;
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") posts.push(...result.value);
    else {
      failures += 1;
      log("warn", "social_platform_failed", { index, error: String(result.reason && result.reason.message) });
    }
  });

  const seen = new Set();
  const unique = posts
    .filter((post) => {
      if (!post.text && !post.media) return false;
      if (seen.has(post.id)) return false;
      seen.add(post.id);
      return true;
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  if (!unique.length) {
    log("warn", "social_empty", { failures });
    return cache;
  }

  cache = { at: Date.now(), mode: "live", posts: unique.slice(0, 24) };
  log("info", "social_refreshed", { posts: cache.posts.length, failures });
  return cache;
}

async function getFeed() {
  const fresh = Date.now() - cache.at < TTL;
  if (fresh) return cache;
  if (!inflight) {
    inflight = refresh()
      .catch((error) => {
        log("error", "social_refresh_failed", { error: String(error.message) });
        return cache;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

module.exports = { getFeed, configured, CURATED };
