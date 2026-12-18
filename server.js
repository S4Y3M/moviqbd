import express from "express";

const app = express();
const PORT = process.env.PORT || 3000;
const BASE = new URL(process.env.MOVIELINKBD_BASE_URL || "https://fpsw72.movielinkbd.cx/");
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

if (BASE.protocol !== "https:" || !["fpsw72.movielinkbd.cx"].includes(BASE.hostname)) {
  throw new Error("MOVIELINKBD_BASE_URL must use the approved MovieLinkBD host over HTTPS.");
}

function decodeEntities(value = "") {
  return value
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}
function stripTags(value = "") {
  return decodeEntities(value.replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();
}
function attr(tag, name) {
  const re = new RegExp(name + String.raw`\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = tag.match(re);
  return decodeEntities(m ? (m[1] || m[2] || m[3] || "") : "");
}
function toAllowedUrl(raw) {
  try {
    const u = new URL(raw, BASE);
    if (u.protocol !== "https:" || u.hostname !== BASE.hostname) return null;
    return u;
  } catch { return null; }
}
function parseCatalog(html, pageUrl) {
  const items = new Map();
  const anchorRe = /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(html)) !== null) {
    const href = decodeEntities(m[1] || m[2] || m[3] || "");
    const url = toAllowedUrl(href);
    if (!url || !/^\/movie\/[^/?#]+\/?$/i.test(url.pathname)) continue;
    const inner = m[4] || "";
    const imgTag = inner.match(/<img\b[^>]*>/i)?.[0] || "";
    const title = attr(imgTag, "alt") || attr(imgTag, "title") ||
      attr(m[0].slice(0, m[0].indexOf(">") + 1), "title") || stripTags(inner);
    if (!title) continue;
    const posterRaw = attr(imgTag, "data-src") || attr(imgTag, "data-lazy-src") ||
      attr(imgTag, "src") || attr(imgTag, "srcset").split(",")[0]?.trim().split(" ")[0];
    const posterUrl = posterRaw ? toAllowedUrl(posterRaw) : null;
    items.set(url.href, { title, url: url.href, poster: posterUrl?.href || null });
  }
  const nextLinks = [];
  const linkRe = /<(?:a|link)\b[^>]*(?:href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))[^>]*>/gi;
  while ((m = linkRe.exec(html)) !== null) {
    const tag = m[0];
    const href = decodeEntities(m[1] || m[2] || m[3] || "");
    const url = toAllowedUrl(href);
    const label = (attr(tag, "aria-label") + " " + attr(tag, "rel") + " " + stripTags(tag)).toLowerCase();
    if (url && (/next|older|পরের|»|›/.test(label) || /rel=["']next["']/i.test(tag))) nextLinks.push(url.href);
  }
  const uniqueNext = [...new Set(nextLinks)].filter(u => u !== pageUrl);
  return { items: [...items.values()], next: uniqueNext[0] || null };
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "moviqbd-api" }));
app.get("/api/mlbd/catalog", async (req, res) => {
  const requested = req.query.url ? toAllowedUrl(String(req.query.url)) : BASE;
  if (!requested) return res.status(400).json({ error: "Only public pages on the configured MovieLinkBD host are allowed." });
  const cacheKey = requested.href;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.time < CACHE_MS) return res.json({ ...hit.data, cached: true });
  try {
    const response = await fetch(requested, {
      headers: { "user-agent": "MoviQBD-Catalog/1.0 (public catalogue metadata; contact site owner for integration)" },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) return res.status(502).json({ error: "MovieLinkBD returned HTTP " + response.status });
    const type = response.headers.get("content-type") || "";
    if (!type.includes("text/html")) return res.status(502).json({ error: "MovieLinkBD page did not return HTML." });
    const html = await response.text();
    const parsed = parseCatalog(html, requested.href);
    if (!parsed.items.length) return res.status(422).json({
      error: "Catalogue markup could not be identified safely. No data was imported.",
      hint: "The site owner can provide a catalogue feed/API or documented HTML selectors."
    });
    const data = { source: "MovieLinkBD", page: requested.href, count: parsed.items.length, items: parsed.items, next: parsed.next };
    cache.set(cacheKey, { time: Date.now(), data });
    res.set("Cache-Control", "public, max-age=60").json(data);
  } catch (error) {
    res.status(502).json({ error: "Could not read the public MovieLinkBD catalogue.", detail: error.name === "TimeoutError" ? "Request timed out." : "Upstream request failed." });
  }
});
app.listen(PORT, () => console.log("MoviQBD API listening on " + PORT));
