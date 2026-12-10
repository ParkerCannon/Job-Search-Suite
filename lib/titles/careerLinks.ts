import type { CareerTarget } from "@/lib/types";

export interface CareerLinkOption {
  label: string;
  url: string;
}

export interface CareerShortcut {
  id: string;
  company: string;
  host: string;
  homeUrl: string;
  direct: boolean;
  links: CareerLinkOption[];
  discovered: boolean;
  checkedAt?: string;
  stale: boolean;
}

export const MAX_COMPANY_LINKS = 30;
export const CAREER_DISCOVERY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_URL_LENGTH = 500;
const MAX_NAME_LENGTH = 80;

const ATS_HOST =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workdayjobs\.com|myworkdayjobs\.com|smartrecruiters\.com|icims\.com|jobvite\.com|bamboohr\.com|recruitee\.com|teamtailor\.com|applytojob\.com|workable\.com)$/i;

const CAREER_HINT = /(career|jobs?|join[-_]?us|work[-_]?with[-_]?us|opportunit|employment)/i;

const BLOCKED_HOST =
  /(^|\.)(linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|monster\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|google\.com|bing\.com|youtube\.com)$/i;

function isDirectCareersUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return ATS_HOST.test(host) || CAREER_HINT.test(host) || CAREER_HINT.test(url.pathname);
}

function labelFromUrl(url: URL): string {
  const host = url.hostname.replace(/^www\./, "");
  if (!ATS_HOST.test(url.hostname)) return host;
  const segment = url.pathname.split("/").filter(Boolean)[0];
  return segment ? decodeURIComponent(segment).replace(/[-_]+/g, " ") : host;
}

/** Normalize a pasted company link. Rejects non-http(s), job boards, and social links. */
export function normalizeCompanyUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".") || BLOCKED_HOST.test(url.hostname)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** Best local guess at a careers page. Never fetches or probes the site. */
export function resolveCareerUrl(raw: string): string {
  const normalized = normalizeCompanyUrl(raw);
  if (!normalized) return raw;
  const url = new URL(normalized);
  if (isDirectCareersUrl(url)) return url.toString();
  return `${url.origin}/careers`;
}

/** True when a saved scan is still inside the 7-day display window. */
export function isCareerDiscoveryFresh(value?: string): boolean {
  if (!value) return false;
  const checked = new Date(value).getTime();
  if (Number.isNaN(checked)) return false;
  return Date.now() - checked < CAREER_DISCOVERY_TTL_MS;
}

function safeLinkUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Links saved by a previous scan, or null when this company was never scanned. */
export function discoveredCareerLinks(target: CareerTarget): CareerLinkOption[] | null {
  const saved = Array.isArray(target.careerLinks) ? target.careerLinks : null;
  if (!saved) return null;

  const links: CareerLinkOption[] = [];
  const seen = new Set<string>();
  const push = (url?: string, label?: string) => {
    const safe = url ? safeLinkUrl(url) : null;
    if (!safe || seen.has(safe)) return;
    seen.add(safe);
    links.push({ label: label?.trim() || "Careers", url: safe });
  };

  push(target.careerUrl, saved[0]?.label);
  for (const link of saved) push(link.url, link.label);

  return links.length ? links.slice(0, 6) : null;
}

export function formatCompanyLinks(targets: CareerTarget[] = []): string {
  return targets
    .map((target) => (target.name.trim() ? `${target.name.trim()} | ${target.url}` : target.url))
    .join("\n");
}

/**
 * Merge freshly parsed links with the saved copies so editing or reordering a
 * list does not erase scan results or stable ids.
 */
export function mergeCareerTargets(previous: CareerTarget[] = [], next: CareerTarget[] = []): CareerTarget[] {
  const byUrl = new Map<string, CareerTarget>();
  for (const target of previous) {
    const key = normalizeCompanyUrl(target.url) ?? target.url.trim().toLowerCase();
    if (key && !byUrl.has(key)) byUrl.set(key, target);
  }

  return next.map((target) => {
    const key = normalizeCompanyUrl(target.url) ?? target.url.trim().toLowerCase();
    const existing = byUrl.get(key);
    if (!existing) return target;

    const merged: CareerTarget = { ...target, id: existing.id || target.id };
    if (!merged.name && existing.name) merged.name = existing.name;
    if (merged.careerUrl === undefined && existing.careerUrl !== undefined) {
      merged.careerUrl = existing.careerUrl;
    }
    if (merged.careerLinks === undefined && existing.careerLinks !== undefined) {
      merged.careerLinks = existing.careerLinks;
    }
    if (merged.careerCheckedAt === undefined && existing.careerCheckedAt !== undefined) {
      merged.careerCheckedAt = existing.careerCheckedAt;
    }
    return merged;
  });
}

export interface ParsedCompanyLinks {
  targets: CareerTarget[];
  invalid: string[];
  truncated: number;
}

/**
 * Parse pasted company links, one per line. Each line may be `Company | URL` or
 * just a URL. Cleanup only happens on blur/save so typing stays intact.
 */
export function parseCompanyLinks(value: string): ParsedCompanyLinks {
  const targets: CareerTarget[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let overflow = 0;

  for (const rawLine of value.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const [possibleName, ...rest] = line.includes("|") ? line.split("|") : ["", line];
    const url = normalizeCompanyUrl(rest.join("|"));
    if (!url) {
      invalid.push(line);
      continue;
    }
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (targets.length >= MAX_COMPANY_LINKS) {
      overflow += 1;
      continue;
    }
    targets.push({
      id: `company-${targets.length}-${key}`,
      name: rest.length ? possibleName.trim().slice(0, MAX_NAME_LENGTH) : "",
      url,
    });
  }

  return { targets, invalid, truncated: overflow };
}

export function buildCareerShortcuts(targets: CareerTarget[] = []): CareerShortcut[] {
  const shortcuts: CareerShortcut[] = [];
  const seen = new Set<string>();

  for (const target of targets) {
    const normalized = normalizeCompanyUrl(target.url);
    if (!normalized) continue;
    const url = new URL(normalized);
    const key = `${url.hostname}${url.pathname}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const direct = isDirectCareersUrl(url);
    const discovered = discoveredCareerLinks(target);
    const links: CareerLinkOption[] = discovered ?? (direct
      ? [{ label: "Open careers page", url: url.toString() }]
      : [
          { label: "Careers", url: `${url.origin}/careers` },
          { label: "Jobs", url: `${url.origin}/jobs` },
          { label: "About careers", url: `${url.origin}/about/careers` },
        ]);

    shortcuts.push({
      id: target.id || key,
      company: target.name.trim() || labelFromUrl(url),
      host: url.hostname.replace(/^www\./, ""),
      homeUrl: url.origin,
      direct,
      links,
      discovered: discovered !== null,
      checkedAt: target.careerCheckedAt,
      stale: Boolean(target.careerCheckedAt) && !isCareerDiscoveryFresh(target.careerCheckedAt),
    });

    if (shortcuts.length >= MAX_COMPANY_LINKS) break;
  }

  return shortcuts;
}
