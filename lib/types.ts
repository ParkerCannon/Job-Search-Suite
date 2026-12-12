export type ProfileSource = "active" | "imported" | "resume" | "linkedin";

export const WORKING_PROFILE_SOURCES: ProfileSource[] = ["active", "imported"];

export interface LinkItem {
  label: string;
  url: string;
  hiddenInPdf?: boolean;
}

export interface BulletItem {
  id: string;
  text: string;
  hiddenInPdf?: boolean;
}

export interface Experience {
  id: string;
  title: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  description: string;
  bullets?: BulletItem[];
  hiddenInPdf?: boolean;
}

export interface Education {
  id: string;
  school: string;
  degree: string;
  field: string;
  startDate: string;
  endDate: string;
  details: string;
  bullets?: BulletItem[];
  hiddenInPdf?: boolean;
}

export interface Certification {
  id: string;
  name: string;
  issuer: string;
  date: string;
  credentialId: string;
  hiddenInPdf?: boolean;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  link: string;
  bullets?: BulletItem[];
  hiddenInPdf?: boolean;
}

export const CORE_SKILL_GROUP_ID = "core";
export const CORE_SKILL_GROUP_NAME = "Core";

export interface SkillItem {
  id: string;
  text: string;
  hiddenInPdf?: boolean;
}

export interface SkillGroup {
  id: string;
  group: string;
  items: SkillItem[];
  locked?: boolean;
  hiddenInPdf?: boolean;
}

export function makeCoreSkillGroup(): SkillGroup {
  return {
    id: CORE_SKILL_GROUP_ID,
    group: CORE_SKILL_GROUP_NAME,
    items: [],
    locked: true,
  };
}

export function makeSkillItem(text = ""): SkillItem {
  return { id: uid(), text };
}

export function makeBulletItem(text = ""): BulletItem {
  return { id: uid(), text };
}

export function flattenSkillGroups(
  groups: SkillGroup[],
  options: { includeHidden?: boolean } = {},
): string[] {
  const includeHidden = options.includeHidden ?? true;
  return groups.flatMap((group) => {
    if (!includeHidden && group.hiddenInPdf) return [];
    return group.items
      .filter((item) => includeHidden || !item.hiddenInPdf)
      .map((item) => item.text)
      .filter(Boolean);
  });
}

export type ResumeSectionId =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "certifications"
  | "projects";

export const RESUME_SECTION_IDS: ResumeSectionId[] = [
  "summary",
  "experience",
  "education",
  "skills",
  "certifications",
  "projects",
];

export const DEFAULT_RESUME_SECTION_ORDER: ResumeSectionId[] = [...RESUME_SECTION_IDS];

export function normalizeResumeSectionOrder(value: unknown): ResumeSectionId[] {
  const result: ResumeSectionId[] = [];
  const seen = new Set<ResumeSectionId>();

  if (Array.isArray(value)) {
    for (const item of value) {
      if (RESUME_SECTION_IDS.includes(item as ResumeSectionId) && !seen.has(item as ResumeSectionId)) {
        result.push(item as ResumeSectionId);
        seen.add(item as ResumeSectionId);
      }
    }
  }

  for (const id of DEFAULT_RESUME_SECTION_ORDER) {
    if (!seen.has(id)) result.push(id);
  }

  return result;
}

export interface ProfilePdfHidden {
  headline?: boolean;
  email?: boolean;
  phone?: boolean;
  location?: boolean;
  summary?: boolean;
  sections?: Partial<Record<ResumeSectionId, boolean>>;
}

export interface Profile {
  name: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  links: LinkItem[];
  summary: string;
  experience: Experience[];
  education: Education[];
  skills: SkillGroup[];
  certifications: Certification[];
  projects: Project[];
  sectionOrder: ResumeSectionId[];
  pdfHidden?: ProfilePdfHidden;
}

export interface StoredProfile {
  source: ProfileSource;
  profile: Profile;
  rawText: string;
  filename: string;
  updatedAt: string;
}

export type LinkedInDataCategory =
  | "profile"
  | "career"
  | "intent"
  | "network"
  | "learning"
  | "applications"
  | "activity"
  | "private";

export interface LinkedInCsvTable {
  id: string;
  name: string;
  label: string;
  category: LinkedInDataCategory;
  rowCount: number;
  columns: string[];
  rows: Array<Record<string, string>>;
  warnings: string[];
}

export interface LinkedInWeightedTerm {
  term: string;
  count: number;
  recentCount: number;
  weight: number;
}

export interface LinkedInRoleSignal {
  label: string;
  count: number;
  evidence: string[];
}

export interface LinkedInLocationSignal {
  label: string;
  count: number;
}

export interface SearchIntentInsights {
  generatedAt: string;
  queryCount: number;
  distinctQueries: number;
  topTerms: LinkedInWeightedTerm[];
  roleFamilies: LinkedInRoleSignal[];
  locations: LinkedInLocationSignal[];
  workplaceTypes: string[];
  alertKeywords: string[];
  suggestedTargetRole: string;
  searchKeywords: string[];
  locationTerms: string[];
  confidence: "low" | "medium" | "high";
  evidenceFiles: string[];
}

export interface LinkedInExportSnapshot {
  id: string;
  importedAt: string;
  fileCount: number;
  tableCount: number;
  rowCount: number;
  tables: LinkedInCsvTable[];
  insights: SearchIntentInsights;
  warnings: string[];
}

export interface ProfileImportSummary {
  resumeFilename: string;
  linkedinFileCount: number;
  detected: Record<string, number>;
  conflicts: string[];
  warnings: string[];
}

export interface ProfileImportPreview {
  profile: Profile;
  imported: Profile;
  summary: ProfileImportSummary;
  linkedin: LinkedInExportSnapshot;
  rawText: string;
  filename: string;
}

export interface ProfileImportResult {
  preview: ProfileImportPreview;
  applied: boolean;
}

export interface JobDescription {
  id: string;
  title: string;
  company: string;
  rawText: string;
  createdAt: string;
}

export interface KeywordHit {
  term: string;
  importance: number;
  found: boolean;
  context: string;
}

export interface ScoreCategory {
  key: string;
  label: string;
  score: number;
  weight: number;
  detail: string;
}

export interface AtsFlag {
  severity: "high" | "medium" | "low";
  title: string;
  detail: string;
  fix: string;
}

export interface AtsView {
  wordCount: number;
  detectedSections: string[];
  missingSections: string[];
  contact: { email: boolean; phone: boolean; links: boolean; location: boolean };
  dateFormats: string[];
  bulletLines: number;
  numericAchievements: number;
  likelyColumnsOrTables: boolean;
  estimatedYears: number | null;
  extractedName: string;
}

export interface AtsResult {
  overall: number;
  categories: ScoreCategory[];
  matchedKeywords: KeywordHit[];
  missingKeywords: KeywordHit[];
  flags: AtsFlag[];
  atsView: AtsView;
  aiSummary: string | null;
  source: ProfileSource;
  jobTitle: string;
  weights: Record<string, number>;
  createdAt: string;
}

export interface AtsAnalysisRecord {
  id: string;
  jobId: string;
  jobTitle: string;
  result: AtsResult;
  createdAt: string;
}

export interface Recommendation {
  id: string;
  type: "keyword" | "skill" | "format" | "experience" | "achievement" | "headline" | "ai";
  priority: "high" | "medium" | "low";
  title: string;
  detail: string;
  suggestion: string;
  location: string;
}

export interface KeywordAnalysis {
  result: AtsResult;
  recommendations: Recommendation[];
  jobTitle: string;
  source: ProfileSource;
}

export interface AiSettings {
  provider: "none" | "ollama" | "openai" | "anthropic";
  baseUrl: string;
  model: string;
  apiKey: string;
}

export type JobSourceId =
  | "greenhouse"
  | "lever"
  | "remotive"
  | "remoteok"
  | "jobicy"
  | "adzuna"
  | "usajobs";

export interface CareerTargetLink {
  label: string;
  url: string;
  source?: string;
  verified?: boolean;
}

export interface CareerTarget {
  id: string;
  name: string;
  url: string;
  careerUrl?: string;
  careerLinks?: CareerTargetLink[];
  careerCheckedAt?: string;
}

export interface JobDiscoverySettings {
  enabledSources: JobSourceId[];
  greenhouseBoards: string[];
  leverBoards: string[];
  locationTerms: string[];
  searchKeywords: string[];
  maxJobsPerSource: number;
  adzunaAppId: string;
  adzunaApiKey: string;
  adzunaCountry: string;
  usajobsApiKey: string;
  jobBoardSearchEnabled: boolean;
  careerTargets: CareerTarget[];
}

export const DEFAULT_JOB_DISCOVERY_SETTINGS: JobDiscoverySettings = {
  enabledSources: ["remotive", "remoteok", "jobicy"],
  greenhouseBoards: [],
  leverBoards: [],
  locationTerms: [],
  searchKeywords: [],
  maxJobsPerSource: 100,
  adzunaAppId: "",
  adzunaApiKey: "",
  adzunaCountry: "us",
  usajobsApiKey: "",
  jobBoardSearchEnabled: true,
  careerTargets: [],
};

export interface JobBoardLink {
  id: string;
  name: string;
  url: string;
}

export interface ProfileLinksSettings {
  linkedin: string;
  indeed: string;
  jobBoards?: JobBoardLink[];
}

export const JOB_SOURCE_IDS: JobSourceId[] = [
  "greenhouse",
  "lever",
  "remotive",
  "remoteok",
  "jobicy",
  "adzuna",
  "usajobs",
];

export type PdfPageMode = "single" | "multiple";

/** Legacy presets kept for compatibility; the export dialog uses the finer range below. */
export const PDF_FONT_SIZES = [9, 9.5, 10, 11, 12] as const;
export const PDF_FONT_SIZE_RANGE = {
  min: 9,
  max: 12,
  step: 0.25,
  default: 11,
} as const;
export type PdfFontSize = number;

export const PDF_MARGIN_INCHES = {
  min: 0.5,
  max: 1,
  step: 0.05,
  default: 0.75,
} as const;

export interface AppSettings {
  ai: AiSettings;
  weights: Record<string, number>;
  targetRole: string;
  jobDiscovery: JobDiscoverySettings;
  profileLinks: ProfileLinksSettings;
  pdfPageMode: PdfPageMode;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  ai: { provider: "none", baseUrl: "http://localhost:11434", model: "llama3.1", apiKey: "" },
  weights: { keywords: 40, skills: 25, experience: 15, structure: 10, achievements: 10 },
  targetRole: "",
  jobDiscovery: { ...DEFAULT_JOB_DISCOVERY_SETTINGS },
  profileLinks: { linkedin: "", indeed: "" },
  pdfPageMode: "single",
};

export interface JobSourceInfo {
  id: JobSourceId;
  label: string;
  description: string;
  attributionUrl: string;
  requiresKey: boolean;
  enabled: boolean;
  configured: boolean;
  reason: string;
}

export type SeniorityLevel =
  | "unknown"
  | "internship"
  | "entry"
  | "mid"
  | "senior"
  | "lead"
  | "manager"
  | "director"
  | "executive";

export type SalaryPeriod = "unknown" | "year" | "month" | "week" | "day" | "hour";

export const SENIORITY_LEVELS: SeniorityLevel[] = [
  "unknown",
  "internship",
  "entry",
  "mid",
  "senior",
  "lead",
  "manager",
  "director",
  "executive",
];

export const SENIORITY_LABELS: Record<SeniorityLevel, string> = {
  unknown: "Unknown",
  internship: "Internship",
  entry: "Entry level",
  mid: "Mid level",
  senior: "Senior",
  lead: "Lead / Staff",
  manager: "Manager",
  director: "Director",
  executive: "Executive",
};

export interface JobListing {
  id: string;
  source: JobSourceId;
  sourceJobId: string;
  title: string;
  company: string;
  location: string;
  url: string;
  attributionUrl: string;
  publishedAt: string | null;
  tags: string[];
  seniority: SeniorityLevel;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryPeriod: SalaryPeriod;
  salaryText: string;
  matchedTerms: string[];
  matchScore: number;
}

export interface TitleFilters {
  location: string;
  seniority: SeniorityLevel | "all";
  minPay: number | null;
  maxPay: number | null;
  includeUnknownPay: boolean;
}

export const EMPTY_TITLE_FILTERS: TitleFilters = {
  location: "",
  seniority: "all",
  minPay: null,
  maxPay: null,
  includeUnknownPay: false,
};

export interface TitleRecommendation {
  title: string;
  normalizedTitle: string;
  score: number;
  reason: string;
  matchedTerms: string[];
  listingCount: number;
  sources: JobSourceId[];
  latestAt: string | null;
  samples: JobListing[];
}

export interface SourceStatus {
  source: JobSourceId;
  ok: boolean;
  count: number;
  message: string;
}

export interface TitleRefreshStatus {
  lastRefreshedAt: string | null;
  nextRefreshAt: string | null;
  stale: boolean;
  staleReason: string;
  state: "empty" | "ok" | "partial" | "error";
  message: string;
  profileFingerprint: string;
  sourceStatuses: SourceStatus[];
}

export interface CareerLead {
  id: string;
  title: string;
  company: string;
  url: string;
  source: string;
  reason: string;
  matchedTerms: string[];
}

export interface TitlesPayload {
  generatedAt: string;
  recommendations: TitleRecommendation[];
  listings: JobListing[];
  totalListings: number;
  sources: JobSourceInfo[];
  status: TitleRefreshStatus;
  careerLeads: CareerLead[];
}

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  filePath?: string;
}

export interface ResumePreset {
  id: string;
  name: string;
  profile: Profile;
  createdAt: string;
  updatedAt: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

export function normalizeBulletText(text: string): string[] {
  return cleanBulletSource(text)
    .split(/\n/)
    .map((line) => line.replace(/^[-•*]\s+/, "").trim())
    .filter(Boolean);
}

function cleanBulletSource(value: string): string {
  return (value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00A0/g, " ")
    .trim();
}

function normalizeBulletItem(value: unknown, fallbackText = ""): BulletItem | null {
  if (typeof value === "string") {
    const text = value.replace(/^[-•*]\s+/, "").trim();
    return text ? { id: uid(), text } : null;
  }
  if (!isObject(value)) {
    const text = fallbackText.replace(/^[-•*]\s+/, "").trim();
    return text ? { id: uid(), text } : null;
  }
  const text = asText(value.text ?? value.description ?? value.value).replace(/^[-•*]\s+/, "").trim() || fallbackText;
  if (!text) return null;
  const hiddenInPdf = asBoolean(value.hiddenInPdf);
  return {
    id: asText(value.id) || uid(),
    text,
    ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
  };
}

function normalizeBulletItems(value: unknown, fallbackDescription = ""): BulletItem[] {
  const items: BulletItem[] = [];
  if (Array.isArray(value)) {
    for (const entry of value) {
      const normalized = normalizeBulletItem(entry);
      if (normalized) items.push(normalized);
    }
    return items;
  }
  if (fallbackDescription.trim()) {
    for (const text of normalizeBulletText(fallbackDescription)) {
      items.push({ id: uid(), text });
    }
  }
  return items;
}

export function bulletItemsToDescription(items: BulletItem[] | undefined, fallback = ""): string {
  if (items && items.length > 0) return items.map((item) => item.text).filter(Boolean).join("\n");
  return cleanBulletSource(fallback);
}

export function visibleBulletItems(items: BulletItem[] | undefined, fallback = "", includeHidden = true): BulletItem[] {
  const normalized = normalizeBulletItems(items, fallback);
  return includeHidden ? normalized : normalized.filter((item) => !item.hiddenInPdf);
}

function normalizeLink(value: unknown): LinkItem {
  const item = isObject(value) ? value : {};
  const hiddenInPdf = asBoolean(item.hiddenInPdf);
  return {
    label: asText(item.label),
    url: asText(item.url),
    ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
  };
}

function normalizeExperience(value: unknown): Experience {
  const item = isObject(value) ? value : {};
  const description = asText(item.description);
  const bullets = normalizeBulletItems(item.bullets, description);
  const hiddenInPdf = asBoolean(item.hiddenInPdf);
  return {
    id: asText(item.id) || uid(),
    title: asText(item.title),
    company: asText(item.company),
    location: asText(item.location),
    startDate: asText(item.startDate),
    endDate: asText(item.endDate),
    current: item.current === true,
    description: bulletItemsToDescription(bullets, description),
    bullets,
    ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
  };
}

function normalizeEducation(value: unknown): Education {
  const item = isObject(value) ? value : {};
  const details = asText(item.details);
  const bullets = normalizeBulletItems(item.bullets, details);
  const hiddenInPdf = asBoolean(item.hiddenInPdf);
  return {
    id: asText(item.id) || uid(),
    school: asText(item.school),
    degree: asText(item.degree),
    field: asText(item.field),
    startDate: asText(item.startDate),
    endDate: asText(item.endDate),
    details: bulletItemsToDescription(bullets, details),
    bullets,
    ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
  };
}

function normalizeCertification(value: unknown): Certification {
  const item = isObject(value) ? value : {};
  const hiddenInPdf = asBoolean(item.hiddenInPdf);
  return {
    id: asText(item.id) || uid(),
    name: asText(item.name),
    issuer: asText(item.issuer),
    date: asText(item.date),
    credentialId:
      asText(item.credentialId) ||
      asText(item.certificationId) ||
      asText(item.licenseNumber) ||
      asText(item.idNumber),
    ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
  };
}

function normalizeProject(value: unknown): Project {
  const item = isObject(value) ? value : {};
  const description = asText(item.description);
  const bullets = normalizeBulletItems(item.bullets, description);
  const hiddenInPdf = asBoolean(item.hiddenInPdf);
  return {
    id: asText(item.id) || uid(),
    name: asText(item.name),
    description: bulletItemsToDescription(bullets, description),
    link: asText(item.link),
    bullets,
    ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
  };
}

function normalizeSkillItem(value: unknown): SkillItem | null {
  if (typeof value === "string") {
    const text = value.trim();
    return text ? { id: uid(), text } : null;
  }
  if (!isObject(value)) return null;
  const text = asText(value.text ?? value.name ?? value.value).trim();
  if (!text) return null;
  const hiddenInPdf = asBoolean(value.hiddenInPdf);
  return {
    id: asText(value.id) || uid(),
    text,
    ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
  };
}

function normalizeSkillItems(value: unknown): SkillItem[] {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeSkillItem).filter((item): item is SkillItem => Boolean(item));
}

/**
 * Normalizes both the legacy flat string list and the grouped format.
 * The Core group always exists, is always first, and absorbs any legacy or
 * reserved-name items so skill data is never lost during migration.
 */
function normalizeSkillGroups(value: unknown): SkillGroup[] {
  const core = makeCoreSkillGroup();
  const groups: SkillGroup[] = [];

  function addCoreItems(items: SkillItem[]) {
    core.items.push(...items);
  }

  function addGroup(name: string, items: SkillItem[], id?: string, hiddenInPdf?: boolean) {
    const key = name.toLowerCase();
    const existing = groups.find((group) => group.group.toLowerCase() === key);
    if (existing) {
      existing.items.push(...items);
      if (hiddenInPdf) existing.hiddenInPdf = true;
      return;
    }
    groups.push({
      id: id || uid(),
      group: name,
      items,
      locked: false,
      ...(hiddenInPdf ? { hiddenInPdf: true } : {}),
    });
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === "string") {
        const item = normalizeSkillItem(entry);
        if (item) addCoreItems([item]);
        continue;
      }
      if (!isObject(entry)) continue;
      const name = asText(entry.group ?? entry.name).trim();
      const items = normalizeSkillItems(entry.items);
      const hiddenInPdf = asBoolean(entry.hiddenInPdf);
      if (!name || name.toLowerCase() === CORE_SKILL_GROUP_NAME.toLowerCase()) {
        addCoreItems(items);
        if (hiddenInPdf) core.hiddenInPdf = true;
        continue;
      }
      addGroup(name, items, asText(entry.id) || undefined, hiddenInPdf);
    }
  }

  return [core, ...groups];
}

function normalizePdfHidden(value: unknown): ProfilePdfHidden | undefined {
  if (!isObject(value)) return undefined;
  const sectionsRaw = isObject(value.sections) ? value.sections : undefined;
  const sections: Partial<Record<ResumeSectionId, boolean>> = {};
  if (sectionsRaw) {
    for (const id of RESUME_SECTION_IDS) {
      if (sectionsRaw[id] === true) sections[id] = true;
    }
  }
  const hidden: ProfilePdfHidden = {
    ...(value.headline === true ? { headline: true } : {}),
    ...(value.email === true ? { email: true } : {}),
    ...(value.phone === true ? { phone: true } : {}),
    ...(value.location === true ? { location: true } : {}),
    ...(value.summary === true ? { summary: true } : {}),
    ...(Object.keys(sections).length ? { sections } : {}),
  };
  return Object.keys(hidden).length ? hidden : undefined;
}

/** Ensures stored or imported profile data always has the fields the UI expects. */
export function normalizeProfile(value: unknown): Profile {
  const input = isObject(value) ? value : {};
  const pdfHidden = normalizePdfHidden(input.pdfHidden);
  return {
    name: asText(input.name),
    headline: asText(input.headline),
    email: asText(input.email),
    phone: asText(input.phone),
    location: asText(input.location),
    links: Array.isArray(input.links) ? input.links.map(normalizeLink).filter((link) => link.label || link.url) : [],
    summary: asText(input.summary),
    experience: Array.isArray(input.experience) ? input.experience.map(normalizeExperience) : [],
    education: Array.isArray(input.education) ? input.education.map(normalizeEducation) : [],
    skills: normalizeSkillGroups(input.skills),
    certifications: Array.isArray(input.certifications) ? input.certifications.map(normalizeCertification) : [],
    projects: Array.isArray(input.projects) ? input.projects.map(normalizeProject) : [],
    sectionOrder: normalizeResumeSectionOrder(input.sectionOrder),
    ...(pdfHidden ? { pdfHidden } : {}),
  };
}

export function emptyProfile(): Profile {
  return normalizeProfile(null);
}

export function uid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}
