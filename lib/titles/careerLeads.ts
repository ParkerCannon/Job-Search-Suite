import { normalize } from "@/lib/ats/keywords";
import { buildProfileSignals } from "./signals";
import { resolveCareerUrl } from "./careerLinks";
import type { AppSettings, CareerLead, CareerTarget, Profile } from "@/lib/types";

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function uniq<T>(items: T[]): T[] {
  return [...new Set(items)];
}

export function buildCareerLeads(profile: Profile | null, settings: AppSettings): CareerLead[] {
  const signals = buildProfileSignals(profile ?? { name: "", headline: "", email: "", phone: "", location: "", links: [], summary: "", experience: [], education: [], skills: [], certifications: [], projects: [], sectionOrder: ["summary","experience","education","skills","certifications","projects"] } as Profile, settings.targetRole, settings.jobDiscovery.searchKeywords);
  const titles = uniq([settings.targetRole.trim(), ...signals.titles.map((t) => t.replace(/\s+/g, " ").trim())].filter(Boolean)).slice(0, 6);
  const query = titles[0] || signals.terms.slice(0, 3).map((t) => t.term).join(" ");
  const leads: CareerLead[] = [];
  const seen = new Set<string>();

  const push = (lead: Omit<CareerLead, "id">) => {
    const url = safeUrl(lead.url);
    if (!url) return;
    const key = `${normalize(lead.company)}|${url.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    leads.push({ id: key, ...lead, url });
  };

  for (const token of settings.jobDiscovery.greenhouseBoards) {
    const slug = token.trim();
    if (!slug) continue;
    push({
      title: titles[0] || "Open roles",
      company: slug,
      url: `https://boards.greenhouse.io/${encodeURIComponent(slug)}`,
      source: "Greenhouse board",
      reason: "Configured Greenhouse board token. Open the board and search for your target title.",
      matchedTerms: titles.slice(0, 3),
    });
  }

  for (const token of settings.jobDiscovery.leverBoards) {
    const slug = token.trim();
    if (!slug) continue;
    push({
      title: titles[0] || "Open roles",
      company: slug,
      url: `https://jobs.lever.co/${encodeURIComponent(slug)}`,
      source: "Lever board",
      reason: "Configured Lever board token. Open the board and search for your target title.",
      matchedTerms: titles.slice(0, 3),
    });
  }

  for (const target of settings.jobDiscovery.careerTargets as CareerTarget[]) {
    const discovered = target.careerUrl || target.careerLinks?.[0]?.url || "";
    const url = safeUrl(discovered || resolveCareerUrl(target.url));
    if (!url) continue;
    push({
      title: titles[0] || "Career page",
      company: target.name.trim() || hostLabel(url),
      url,
      source: "Target company",
      reason: discovered
        ? "Saved company link. Opens the careers page found by the last scan."
        : "Saved company link. Opens the locally guessed career page (no fetching or probing).",
      matchedTerms: titles.slice(0, 3),
    });
  }

  // Resume-based search links (no fetching; user opens them).
  if (query) {
    const q = encodeURIComponent(query);
    push({
      title: query,
      company: "Google Jobs search",
      url: `https://www.google.com/search?q=${q}+jobs`,
      source: "Search link",
      reason: "Generated locally from your target role/resume keywords. No profile data was sent by the app.",
      matchedTerms: titles.slice(0, 3),
    });
    push({
      title: query,
      company: "Indeed job search",
      url: `https://www.indeed.com/jobs?q=${q}`,
      source: "Search link",
      reason: "Generated locally from your target role/resume keywords. Opens Indeed search results in your browser.",
      matchedTerms: titles.slice(0, 3),
    });
    push({
      title: query,
      company: "LinkedIn job search",
      url: `https://www.linkedin.com/jobs/search/?keywords=${q}`,
      source: "Search link",
      reason: "Generated locally from your target role/resume keywords. Opens LinkedIn search results in your browser.",
      matchedTerms: titles.slice(0, 3),
    });
  }

  // Company hints from resume experience (links only, no fetching).
  const companies = uniq((profile?.experience ?? []).map((e) => e.company.trim()).filter(Boolean)).slice(0, 5);
  for (const company of companies) {
    const q = encodeURIComponent(`${company} careers ${titles[0] || ""}`.trim());
    push({
      title: titles[0] || "Careers",
      company,
      url: `https://www.google.com/search?q=${q}`,
      source: "Resume company",
      reason: "Company found in your resume. This is a search link (no site probing/fetching).",
      matchedTerms: titles.slice(0, 2),
    });
  }

  return leads.slice(0, 40);
}
