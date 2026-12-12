"use strict";

/**
 * Shared career page discovery core.
 *
 * This is plain CommonJS so the same implementation can run in the Next.js
 * route (local server) and in the Electron main process (packaged app). It is
 * server/main-process only: the renderer never fetches company sites itself.
 *
 * A company homepage is fetched once, its links are scored for career/job
 * signals, and the top candidates are verified. If the homepage does not expose
 * a usable link, robots.txt sitemaps are scanned for a careers page or ATS URL,
 * then a few common paths are tried. Only the pasted company URL (and same-site
 * or known-ATS links found on it) leave this machine.
 */

const { promises: dns } = require("node:dns");
const net = require("node:net");
const { gunzipSync } = require("node:zlib");

const CAREER_DISCOVERY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const FETCH_TIMEOUT_MS = 8_000;
const MAX_HTML_BYTES = 1_000_000;
const MAX_ROBOTS_BYTES = 256_000;
const MAX_SITEMAP_BYTES = 2_000_000;
const MAX_REDIRECTS = 4;
const MAX_VERIFY = 8;
const MAX_RESULTS = 4;
const USER_AGENT = "JobSearchSuite/0.1 (local career page discovery)";

const COMMON_PATHS = ["/careers", "/jobs", "/about/careers"];
const COMMON_SITEMAP_PATHS = ["/sitemap.xml", "/sitemap_index.xml", "/sitemap-index.xml"];

// Keep sitemap probing bounded so a giant or slow sitemap cannot stall a scan.
const MAX_SITEMAPS = 6;
const MAX_SITEMAP_DOCS = 10;
const MAX_SITEMAP_LOCS = 3000;
const MAX_SITEMAP_CANDIDATES = 40;
const SITEMAP_BUDGET_MS = 15_000;

const ATS_HOST =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workdayjobs\.com|myworkdayjobs\.com|smartrecruiters\.com|icims\.com|jobvite\.com|bamboohr\.com|recruitee\.com|teamtailor\.com|applytojob\.com|workable\.com|successfactors\.com|taleo\.net|ultipro\.com|paylocity\.com|breezy\.hr)$/i;

const CAREER_HINT =
  /(career|jobs?|join[-_]?us|work[-_]?with[-_]?us|opportunit|employment|vacanc|hiring)/i;

const SITEMAP_CAREER_HINT =
  /(career|jobs?|position|opening|vacanc|employment|hiring|recruit|opportunit)/i;

const BLOCKED_HOST =
  /(^|\.)(linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|monster\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|tiktok\.com|pinterest\.com|reddit\.com|google\.[a-z.]+|bing\.com|youtube\.com)$/i;

const NOISE_HINT =
  /(blog|news|press|investor|event|product|pricing|customer|case[- ]?stud|about[- ]us|contact|privacy|terms|login|sign[- ]?in|support|help|cart|checkout)/i;

const DEAD_PATH = /(^|\/)(jobnotfound|pagenotfound|not[-_]?found|404|error)(\/|$)/i;

function isPrivateAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const parts = address.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const addr = address.toLowerCase().split("%")[0];
    if (addr === "::" || addr === "::1") return true;
    if (addr.startsWith("fc") || addr.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(addr)) return true;
    if (addr.startsWith("ff")) return true;
    if (addr.startsWith("::ffff:")) {
      const rest = addr.slice("::ffff:".length);
      if (net.isIP(rest) === 4) return isPrivateAddress(rest);
      const hex = rest.split(":");
      if (hex.length === 2) {
        const high = Number.parseInt(hex[0], 16);
        const low = Number.parseInt(hex[1], 16);
        if (Number.isFinite(high) && Number.isFinite(low)) {
          const mapped = `${(high >> 8) & 255}.${high & 255}.${(low >> 8) & 255}.${low & 255}`;
          return isPrivateAddress(mapped);
        }
      }
    }
    return false;
  }
  return true;
}

async function assertPublicHost(url) {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) throw new Error("That link is missing a host.");
  if (
    host === "localhost" ||
    host === "local" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  ) {
    throw new Error("Local and private hosts cannot be scanned.");
  }
  if (url.username || url.password) {
    throw new Error("Links with embedded credentials cannot be scanned.");
  }
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("Local and private hosts cannot be scanned.");
    return;
  }
  if (!host.includes(".")) throw new Error("Use a full website domain, for example acme.com.");

  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error("That domain could not be resolved.");
  }
  if (!addresses.length) throw new Error("That domain could not be resolved.");
  if (addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new Error("That domain resolves to a local or private address.");
  }
}

function parseCompanyUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Paste a company website URL first.");
  if (trimmed.length > 500) throw new Error("That URL is too long.");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error("That doesn't look like a website URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https links can be scanned.");
  }
  url.hash = "";
  return url;
}

function isHtml(contentType) {
  if (!contentType) return true;
  return /text\/html|application\/xhtml\+xml/i.test(contentType);
}

function isGzip(bytes) {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

function decodeBody(bytes) {
  if (isGzip(bytes)) {
    try {
      return gunzipSync(Buffer.from(bytes), { maxOutputLength: MAX_SITEMAP_BYTES * 4 }).toString("utf8");
    } catch {
      return "";
    }
  }
  return new TextDecoder().decode(bytes);
}

async function readCappedBytes(response, maxBytes) {
  const body = response.body;
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      received += value.byteLength;
      if (received >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Already released.
    }
  }

  const length = Math.min(received, maxBytes);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= length) break;
    const take = Math.min(chunk.byteLength, length - offset);
    out.set(chunk.subarray(0, take), offset);
    offset += take;
  }
  return out;
}

async function fetchPage(start, options = {}) {
  const readBody = options.readBody !== false;
  const maxBytes = options.maxBytes ?? MAX_HTML_BYTES;
  const accept = options.accept ?? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5";
  let current = start;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicHost(current);

    let response;
    try {
      response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: accept,
          "Accept-Language": "en-US,en;q=0.8",
        },
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new Error("The site took too long to respond.");
      }
      throw new Error("The site could not be reached.");
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => {});
      if (!location) throw new Error("The site sent an incomplete redirect.");
      let next;
      try {
        next = new URL(location, current);
      } catch {
        throw new Error("The site sent an invalid redirect.");
      }
      if (next.protocol !== "http:" && next.protocol !== "https:") {
        throw new Error("The site redirected to an unsupported address.");
      }
      current = next;
      continue;
    }

    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    if (!readBody) {
      await response.body?.cancel().catch(() => {});
      return { finalUrl: current, status: response.status, contentType, text: "" };
    }
    const bytes = await readCappedBytes(response, maxBytes);
    return { finalUrl: current, status: response.status, contentType, text: decodeBody(bytes) };
  }

  throw new Error("The site redirected too many times.");
}

function safeCodePoint(value) {
  if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) return "";
  try {
    return String.fromCodePoint(value);
  } catch {
    return "";
  }
}

function decodeEntities(value) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(Number.parseInt(dec, 10)));
}

function extractAnchors(html) {
  const anchors = [];
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRe.exec(html)) !== null && anchors.length < 400) {
    const attributes = match[1] ?? "";
    const hrefMatch = attributes.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "").trim();
    if (!href) continue;
    const text = decodeEntities((match[2] ?? "").replace(/<[^>]*>/g, " "))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);
    anchors.push({ href: decodeEntities(href), text });
  }
  return anchors;
}

/**
 * Fallback: pull raw http(s) URLs from HTML/JS text. This catches ATS links
 * embedded in scripts, data attributes, or non-anchor markup that the anchor
 * pass misses. Results are de-duped by the candidate map.
 */
function extractRawUrls(html) {
  const urls = [];
  const re = /https?:\/\/[^\s"'<>\\)\]]+/gi;
  let match;
  while ((match = re.exec(html)) !== null && urls.length < 400) {
    const cleaned = decodeEntities(match[0]).replace(/[),.;]+$/, "");
    if (cleaned) urls.push(cleaned);
  }
  return urls;
}

function toCandidateUrl(href, base) {
  const cleaned = href.trim();
  if (!cleaned || cleaned.startsWith("#") || /^(mailto|tel|sms|javascript|data|blob):/i.test(cleaned)) {
    return null;
  }
  let url;
  try {
    url = new URL(cleaned, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (BLOCKED_HOST.test(url.hostname)) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|gclid$|fbclid$|mc_|ref$|source$)/i.test(key)) url.searchParams.delete(key);
  }
  return url;
}

function sameSite(left, right) {
  const a = left.hostname.replace(/^www\./i, "").toLowerCase();
  const b = right.hostname.replace(/^www\./i, "").toLowerCase();
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

function isAllowedCandidate(url, base) {
  if (BLOCKED_HOST.test(url.hostname)) return false;
  if (DEAD_PATH.test(url.pathname)) return false;
  if (ATS_HOST.test(url.hostname)) return true;
  return sameSite(url, base);
}

function scoreCandidate(url, label, base) {
  const text = label.toLowerCase();
  const path = url.pathname.toLowerCase();
  const host = url.hostname.toLowerCase();
  let score = 0;

  const ats = ATS_HOST.test(host);
  if (ats) score += 60;
  if (ats && (path === "/" || path === "")) score -= 75;
  if (path === "/" || path === "") score -= 25;

  if (/^\/careers?(\/|$)/.test(path)) score += 40;
  else if (/^\/jobs?(\/|$)/.test(path)) score += 32;
  if (/career/.test(path)) score += 18;
  if (/job|opening|opportunit|vacanc|hiring|employment|recruit/.test(path)) score += 12;
  if (/career/.test(text)) score += 30;
  if (/\bjobs?\b/.test(text)) score += 24;
  if (/join (our |the )?team|work (with|for) us|open roles|opportunities|we'?re hiring|we are hiring|vacanc|employment/.test(text)) {
    score += 18;
  }
  if (/apply|hiring/.test(text)) score += 6;

  if (NOISE_HINT.test(text)) score -= 30;
  if (NOISE_HINT.test(path)) score -= 25;
  if (!ats && path.split("/").filter(Boolean).length > 3) score -= 6;
  if (url.search) score -= 4;
  if (sameSite(url, base)) score += 4;

  return score;
}

function atsName(host) {
  if (/greenhouse\.io$/i.test(host)) return "Greenhouse";
  if (/lever\.co$/i.test(host)) return "Lever";
  if (/ashbyhq\.com$/i.test(host)) return "Ashby";
  if (/(my)?workdayjobs\.com$/i.test(host)) return "Workday";
  if (/smartrecruiters\.com$/i.test(host)) return "SmartRecruiters";
  if (/icims\.com$/i.test(host)) return "iCIMS";
  if (/jobvite\.com$/i.test(host)) return "Jobvite";
  if (/bamboohr\.com$/i.test(host)) return "BambooHR";
  if (/recruitee\.com$/i.test(host)) return "Recruitee";
  if (/teamtailor\.com$/i.test(host)) return "Teamtailor";
  if (/workable\.com$/i.test(host)) return "Workable";
  if (/successfactors\.com$/i.test(host)) return "SuccessFactors";
  if (/taleo\.net$/i.test(host)) return "Taleo";
  if (/ultipro\.com$/i.test(host)) return "UKG";
  if (/paylocity\.com$/i.test(host)) return "Paylocity";
  if (/breezy\.hr$/i.test(host)) return "Breezy";
  return null;
}

function labelForPath(path) {
  const clean = path.toLowerCase().replace(/\/+$/, "");
  if (clean === "/careers" || clean === "/career") return "Careers";
  if (clean === "/jobs" || clean === "/job") return "Jobs";
  if (clean === "/about/careers" || clean === "/company/careers") return "About careers";
  return "Careers page";
}

function labelForUrl(url) {
  const ats = atsName(url.hostname);
  if (ats) return `Careers (${ats})`;
  return labelForPath(url.pathname);
}

function isDirectCareerUrl(url) {
  return ATS_HOST.test(url.hostname) || CAREER_HINT.test(url.hostname) || CAREER_HINT.test(url.pathname);
}

function parseRobotsSitemaps(text) {
  const urls = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*sitemap\s*:\s*(\S+)/i.exec(line);
    if (match) urls.push(match[1]);
    if (urls.length >= MAX_SITEMAPS) break;
  }
  return urls;
}

function extractSitemapLocs(xml) {
  const locs = [];
  const locRe = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;
  let match;
  while ((match = locRe.exec(xml)) !== null && locs.length < MAX_SITEMAP_LOCS) {
    let value = match[1] ?? "";
    value = value.replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "");
    value = decodeEntities(value).trim();
    if (value) locs.push(value);
  }
  return locs;
}

function toSitemapUrl(raw, base) {
  let url;
  try {
    url = new URL(raw.trim(), base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (BLOCKED_HOST.test(url.hostname)) return null;
  if (!sameSite(url, base)) return null;
  url.hash = "";
  return url;
}

function isCareerSitemap(url) {
  return SITEMAP_CAREER_HINT.test(url.pathname) || SITEMAP_CAREER_HINT.test(url.search);
}

function isCareerLoc(url) {
  return (
    ATS_HOST.test(url.hostname) ||
    SITEMAP_CAREER_HINT.test(url.pathname) ||
    SITEMAP_CAREER_HINT.test(url.search)
  );
}

async function addSitemapCandidates(base, addCandidate) {
  const deadline = Date.now() + SITEMAP_BUDGET_MS;
  const sitemapRoots = [];
  const pushRoot = (raw, from) => {
    const url = toSitemapUrl(raw, from);
    if (!url) return;
    const key = url.toString();
    if (sitemapRoots.some((entry) => entry.toString() === key)) return;
    if (sitemapRoots.length < MAX_SITEMAPS) sitemapRoots.push(url);
  };

  try {
    const robots = await fetchPage(new URL("/robots.txt", base.origin), {
      maxBytes: MAX_ROBOTS_BYTES,
      accept: "text/plain,*/*;q=0.5",
    });
    if (robots.status >= 200 && robots.status < 300) {
      for (const raw of parseRobotsSitemaps(robots.text)) pushRoot(raw, robots.finalUrl);
    }
  } catch {
    // Robots is optional; fall back to common sitemap paths below.
  }
  for (const path of COMMON_SITEMAP_PATHS) pushRoot(path, base);

  const queue = [...sitemapRoots];
  const visited = new Set();
  let docs = 0;
  let added = 0;

  while (
    queue.length &&
    docs < MAX_SITEMAP_DOCS &&
    added < MAX_SITEMAP_CANDIDATES &&
    Date.now() < deadline
  ) {
    const sitemapUrl = queue.shift();
    if (!sitemapUrl) continue;
    const key = sitemapUrl.toString();
    if (visited.has(key)) continue;
    visited.add(key);
    docs += 1;

    let doc;
    try {
      doc = await fetchPage(sitemapUrl, {
        maxBytes: MAX_SITEMAP_BYTES,
        accept: "application/xml,text/xml,application/gzip,text/plain,*/*;q=0.5",
      });
    } catch {
      continue;
    }
    if (doc.status < 200 || doc.status >= 300 || !doc.text) continue;

    const locs = extractSitemapLocs(doc.text);
    if (!locs.length) continue;

    if (/<sitemapindex[\s>]/i.test(doc.text)) {
      const children = locs
        .map((loc) => toSitemapUrl(loc, doc.finalUrl))
        .filter((url) => Boolean(url));
      children.sort((a, b) => Number(isCareerSitemap(b)) - Number(isCareerSitemap(a)));
      for (const child of children) {
        if (queue.length >= MAX_SITEMAP_DOCS * 2) break;
        if (!visited.has(child.toString())) queue.push(child);
      }
      continue;
    }

    for (const loc of locs) {
      if (added >= MAX_SITEMAP_CANDIDATES) break;
      const url = toCandidateUrl(loc, doc.finalUrl);
      if (!url || !isAllowedCandidate(url, base)) continue;
      if (!isCareerLoc(url)) continue;
      const score = scoreCandidate(url, "", base);
      if (score < 12) continue;
      addCandidate(url, labelForUrl(url), score, "Sitemap");
      added += 1;
    }
    // One sitemap with usable career URLs is enough; verification follows.
    if (added > 0) break;
  }
}

async function verifyCandidate(url, base, allowOffSite = false) {
  try {
    const page = await fetchPage(url, { readBody: false });
    if (page.status < 200 || page.status >= 400) return null;
    if (page.contentType && !isHtml(page.contentType) && !/text\/plain/i.test(page.contentType)) {
      return null;
    }
    const final = page.finalUrl;
    if (BLOCKED_HOST.test(final.hostname)) return null;
    if (!allowOffSite && !isAllowedCandidate(final, base)) return null;
    const finalPath = final.pathname;
    // Redirecting a careers path back to the homepage usually means a soft 404.
    if ((finalPath === "/" || finalPath === "") && url.pathname !== "/" && url.pathname !== "") {
      return null;
    }
    return final;
  } catch {
    return null;
  }
}

async function probe(company) {
  const direct = isDirectCareerUrl(company);
  const directFallback = () => [
    {
      label: "Careers page",
      url: company.toString(),
      source: "Saved link",
      verified: false,
    },
  ];

  let homepage;
  try {
    homepage = await fetchPage(company);
  } catch (error) {
    if (direct) return directFallback();
    throw error;
  }
  if (homepage.status >= 400 && direct) return directFallback();

  const homepageUsable = homepage.status < 400;
  const base = homepage.finalUrl;
  const candidates = new Map();

  const addCandidate = (url, label, score, source) => {
    if (!isAllowedCandidate(url, base)) return;
    const key = url.toString();
    const existing = candidates.get(key);
    if (existing && existing.score >= score) return;
    candidates.set(key, { url, label, score, source });
  };

  if (direct) {
    addCandidate(company, "Careers page", 100, "direct");
    if (base.toString() !== company.toString()) addCandidate(base, "Careers page", 98, "direct");
  }

  if (homepageUsable && isHtml(homepage.contentType)) {
    for (const anchor of extractAnchors(homepage.text)) {
      const url = toCandidateUrl(anchor.href, base);
      if (!url || !isAllowedCandidate(url, base)) continue;
      const score = scoreCandidate(url, anchor.text, base);
      if (score < 12) continue;
      addCandidate(url, labelForUrl(url), score, ATS_HOST.test(url.hostname) ? "ATS link" : "Site link");
    }

    // Catch ATS/career URLs embedded in scripts, data attributes, or plain text.
    for (const raw of extractRawUrls(homepage.text)) {
      const url = toCandidateUrl(raw, base);
      if (!url || !isAllowedCandidate(url, base)) continue;
      const ats = ATS_HOST.test(url.hostname);
      const careerish = isCareerLoc(url);
      if (!ats && !careerish) continue;
      const score = scoreCandidate(url, "", base);
      if (score < 12) continue;
      addCandidate(url, labelForUrl(url), score, ats ? "ATS link" : "Site link");
    }
  }

  const tried = new Set();
  const seen = new Set();
  const verified = [];

  const verifyRanked = async () => {
    const ranked = [...candidates.values()]
      .filter((candidate) => !tried.has(candidate.url.toString()))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_VERIFY);

    for (const candidate of ranked) {
      if (verified.length >= MAX_RESULTS) break;
      tried.add(candidate.url.toString());
      const resolved = await verifyCandidate(candidate.url, base, candidate.source === "direct");
      if (!resolved) continue;
      const key = resolved.toString();
      if (seen.has(key)) continue;
      if (!direct && (key === company.toString() || key === base.toString())) continue;
      seen.add(key);
      verified.push({
        label: candidate.label,
        url: key,
        source: candidate.source,
        verified: true,
      });
    }
  };

  await verifyRanked();

  // Sitemaps often expose the real careers page (or ATS host) when the
  // homepage does not link it directly. Only run this when nothing verified.
  if (verified.length === 0) {
    await addSitemapCandidates(base, addCandidate);
    await verifyRanked();
  }

  // Last resort: try the usual career paths.
  if (verified.length === 0) {
    for (const path of COMMON_PATHS) {
      if (verified.length >= MAX_RESULTS) break;
      const url = new URL(path, company.origin);
      if (tried.has(url.toString())) continue;
      tried.add(url.toString());
      const resolved = await verifyCandidate(url, base);
      if (!resolved) continue;
      const key = resolved.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      verified.push({
        label: labelForPath(path),
        url: key,
        source: "Common path",
        verified: true,
      });
    }
  }

  if (verified.length > 0) return verified;
  if (direct) return directFallback();
  if (!homepageUsable) throw new Error(`The site returned HTTP ${homepage.status}.`);

  throw new Error("No careers page was found. The locally guessed links are still shown.");
}

/** Probe one company site. Throws only for invalid or blocked input. */
async function discoverCareerLinks(rawUrl) {
  const company = parseCompanyUrl(rawUrl);
  // Reject local/private hosts up front so callers can answer with a clear error.
  await assertPublicHost(company);
  const checkedAt = new Date().toISOString();
  try {
    const links = await probe(company);
    return { companyUrl: company.toString(), checkedAt, links };
  } catch (error) {
    return {
      companyUrl: company.toString(),
      checkedAt,
      links: [],
      error: error instanceof Error ? error.message : "Could not scan that site.",
    };
  }
}

module.exports = {
  CAREER_DISCOVERY_TTL_MS,
  discoverCareerLinks,
};
