import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pages = {
  "index.html": "https://staycai.lifestyle/",
  "features.html": "https://staycai.lifestyle/features.html",
  "residents.html": "https://staycai.lifestyle/residents.html",
  "checkpoint.html": "https://staycai.lifestyle/checkpoint.html",
  "exa.html": "https://staycai.lifestyle/exa.html",
  "free-mcp-server.html": "https://staycai.lifestyle/free-mcp-server.html",
  "ai-agent-tools.html": "https://staycai.lifestyle/ai-agent-tools.html",
  "mcp-tools-for-claude.html": "https://staycai.lifestyle/mcp-tools-for-claude.html",
  "arcade.html": "https://staycai.lifestyle/arcade.html",
  "gallery.html": "https://staycai.lifestyle/gallery.html",
  "privacy.html": "https://staycai.lifestyle/privacy.html",
};
const titles = new Set();
for (const [file, url] of Object.entries(pages)) {
  const html = readFileSync(new URL(file, import.meta.url), "utf8");
  const title = html.match(/<title>(.*?)<\/title>/s)?.[1];
  const desc = html.match(/<meta name="description" content="([^"]*)">/)?.[1];
  assert.ok(title && title.length >= 25 && title.length <= 65, `${file} title length`);
  assert.ok(desc && desc.length >= 80 && desc.length <= 160, `${file} description length`);
  assert.ok(!titles.has(title), `${file} unique title`);
  titles.add(title);
  assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${file} canonical`);
  assert.ok(html.includes('name="robots" content="index, follow'), `${file} robots`);
  for (const tag of ["og:title", "og:description", "og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt"]) {
    assert.ok(html.includes(`property="${tag}"`), `${file} ${tag}`);
  }
  for (const tag of ["twitter:card", "twitter:title", "twitter:description", "twitter:image", "twitter:image:alt"]) {
    assert.ok(html.includes(`name="${tag}"`), `${file} ${tag}`);
  }
  assert.equal((html.match(/<h1\b/g) || []).length, 1, `${file} one h1`);
  for (const img of html.match(/<img\b[^>]*>/g) || []) assert.ok(/\balt="/.test(img), `${file} img alt`);
  for (const block of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    const data = JSON.parse(block[1]);
    assert.ok(!JSON.stringify(data).includes("aggregateRating"), `${file} no invented rating`);
  }
  for (const target of ["features.html", "residents.html", "checkpoint.html", "exa.html"]) {
    assert.ok(html.includes(`href="${target}"`), `${file} links ${target}`);
  }
}

const home = readFileSync(new URL("index.html", import.meta.url), "utf8");
const visibleQuestions = [...home.matchAll(/<summary[^>]*>(.*?)<\/summary>/gs)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
const homeGraph = JSON.parse(home.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])["@graph"];
const faq = homeGraph.find((x) => x["@type"] === "FAQPage");
assert.deepEqual(faq.mainEntity.map((q) => q.name), visibleQuestions, "FAQ schema matches visible FAQ");
assert.ok(homeGraph.some((x) => x["@type"] === "WebSite"), "WebSite schema");
assert.ok(homeGraph.some((x) => x["@type"] === "SoftwareApplication"), "SoftwareApplication schema");

const sitemap = readFileSync(new URL("sitemap.xml", import.meta.url), "utf8");
for (const url of Object.values(pages)) assert.ok(sitemap.includes(`<loc>${url}</loc>`), `sitemap ${url}`);
assert.ok(!sitemap.includes("404.html"), "sitemap excludes 404");
const robots = readFileSync(new URL("robots.txt", import.meta.url), "utf8");
assert.ok(robots.includes("Sitemap: https://staycai.lifestyle/sitemap.xml"), "robots sitemap");
const notFound = readFileSync(new URL("404.html", import.meta.url), "utf8");
assert.ok(notFound.includes('content="noindex, follow"'), "404 noindex");
assert.ok(!notFound.includes('rel="canonical"'), "404 no canonical");
console.log("seo: all tests passed");
