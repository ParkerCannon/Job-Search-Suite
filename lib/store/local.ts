import { aiRecommendations } from "@/lib/ai";
import { analyzeResume, profileToText } from "@/lib/ats/analyze";
import { buildRecommendations as buildAtsRecommendations } from "@/lib/ats/recommend";
import { normalizeJobDiscoverySettings } from "@/lib/jobs/sourceInfo";
import { buildProfileImport } from "@/lib/parse/linkedinBundle";
import { extractTextFromFileBrowser } from "./files.browser";
import { clearLinkedInSnapshot, getLinkedInSnapshot, saveLinkedInSnapshot } from "./linkedinDb";
import { buildLocalTitles } from "./localTitles";
import {
  DEFAULT_APP_SETTINGS,
  emptyProfile,
  normalizeProfile,
  uid,
  type AiSettings,
  type AppSettings,
  type AtsAnalysisRecord,
  type AtsResult,
  type JobDescription,
  type KeywordAnalysis,
  type LinkedInExportSnapshot,
  type Note,
  type Profile,
  type ProfileImportPreview,
  type ProfileLinksSettings,
  type ProfileSource,
  type ResumePreset,
  type StoredProfile,
} from "@/lib/types";
import type { AppSnapshot, AppStore } from "./contract";

const STORAGE_KEY = "job-search-suite:v1";
const PROFILE_SOURCES: ProfileSource[] = ["active", "imported", "resume", "linkedin"];

type LocalState = {
  profiles: Record<string, StoredProfile | null>;
  jobs: JobDescription[];
  analyses: AtsAnalysisRecord[];
  settings: AppSettings;
  titleRefreshedAt: string | null;
  resumePresets: ResumePreset[];
  notes: Note[];
};

type RuntimeSecrets = {
  apiKey: string;
  adzunaApiKey: string;
  usajobsApiKey: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function emptyState(): LocalState {
  return {
    profiles: { active: null, imported: null, resume: null, linkedin: null },
    jobs: [],
    analyses: [],
    settings: DEFAULT_APP_SETTINGS,
    titleRefreshedAt: null,
    resumePresets: [],
    notes: [],
  };
}

function readJobBoards(value: unknown): { id: string; name: string; url: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v, i) => {
      const r = isRecord(v) ? v : {};
      const url = asText(r.url).slice(0, 500);
      if (!url) return null;
      return { id: asText(r.id) || `job-board-${i + 1}`, name: asText(r.name).slice(0, 80), url };
    })
    .filter((v): v is { id: string; name: string; url: string } => Boolean(v))
    .slice(0, 30);
}

function readSettings(value: unknown): AppSettings {
  const input = isRecord(value) ? value : {};
  const ai = isRecord(input.ai) ? input.ai : {};
  const weights = isRecord(input.weights) ? input.weights : {};
  const links = isRecord(input.profileLinks) ? input.profileLinks : {};
  const normalizedWeights: Record<string, number> = { ...DEFAULT_APP_SETTINGS.weights };
  for (const key of Object.keys(normalizedWeights)) {
    const numeric = Number(weights[key]);
    if (Number.isFinite(numeric)) normalizedWeights[key] = numeric;
  }
  return {
    ai: {
      provider: (["none", "ollama", "openai", "anthropic"] as AiSettings["provider"][]).includes(
        ai.provider as AiSettings["provider"],
      )
        ? (ai.provider as AiSettings["provider"])
        : "none",
      baseUrl: asText(ai.baseUrl) || DEFAULT_APP_SETTINGS.ai.baseUrl,
      model: asText(ai.model) || DEFAULT_APP_SETTINGS.ai.model,
      apiKey: asText(ai.apiKey),
    },
    weights: normalizedWeights,
    targetRole: asText(input.targetRole),
    jobDiscovery: normalizeJobDiscoverySettings(input.jobDiscovery),
    profileLinks: { linkedin: asText(links.linkedin), indeed: asText(links.indeed), jobBoards: readJobBoards(links.jobBoards) },
    pdfPageMode: input.pdfPageMode === "multiple" ? "multiple" : "single",
  };
}

function withoutSecrets(settings: AppSettings): AppSettings {
  return {
    ...settings,
    ai: { ...settings.ai, apiKey: "" },
    jobDiscovery: { ...settings.jobDiscovery, adzunaApiKey: "", usajobsApiKey: "" },
  };
}

function withSecrets(settings: AppSettings, secrets: RuntimeSecrets): AppSettings {
  return {
    ...settings,
    ai: { ...settings.ai, apiKey: secrets.apiKey },
    jobDiscovery: {
      ...settings.jobDiscovery,
      adzunaApiKey: secrets.adzunaApiKey,
      usajobsApiKey: secrets.usajobsApiKey,
    },
  };
}

function readSecrets(settings: AppSettings): RuntimeSecrets {
  return {
    apiKey: settings.ai.apiKey,
    adzunaApiKey: settings.jobDiscovery.adzunaApiKey,
    usajobsApiKey: settings.jobDiscovery.usajobsApiKey,
  };
}

function readStoredProfile(value: unknown, source: ProfileSource): StoredProfile | null {
  if (!isRecord(value)) return null;
  return {
    source,
    profile: normalizeProfile(value.profile),
    rawText: asText(value.rawText),
    filename: asText(value.filename),
    updatedAt: asText(value.updatedAt) || new Date().toISOString(),
  };
}

function normalizeState(value: unknown): LocalState {
  const input = isRecord(value) ? value : {};
  const profiles: Record<string, StoredProfile | null> = {};
  const rawProfiles = isRecord(input.profiles) ? input.profiles : {};
  for (const source of PROFILE_SOURCES) {
    profiles[source] = readStoredProfile(rawProfiles[source], source);
  }
  if (!profiles.imported) {
    const legacy = profiles.resume ?? profiles.linkedin ?? profiles.active;
    if (legacy) profiles.imported = { ...legacy, source: "imported" };
  }
  if (!profiles.active && profiles.imported) {
    profiles.active = { ...profiles.imported, source: "active" };
  }
  const jobs = (Array.isArray(input.jobs) ? input.jobs : [])
    .filter(isRecord)
    .map((job) => ({
      id: asText(job.id) || uid(),
      title: asText(job.title) || "Untitled role",
      company: asText(job.company),
      rawText: asText(job.rawText),
      createdAt: asText(job.createdAt) || new Date().toISOString(),
    }))
    .filter((job) => job.rawText.trim());
  const analyses = (Array.isArray(input.analyses) ? input.analyses : [])
    .filter(isRecord)
    .map((record) => ({
      id: asText(record.id) || uid(),
      jobId: asText(record.jobId),
      jobTitle: asText(record.jobTitle),
      result: isRecord(record.result) ? (record.result as unknown as AtsResult) : ({} as AtsResult),
      createdAt: asText(record.createdAt) || new Date().toISOString(),
    }))
    .filter((record) => record.jobId && record.result);
  const resumePresets = (Array.isArray(input.resumePresets) ? input.resumePresets : [])
    .filter(isRecord)
    .map((p) => ({
      id: asText(p.id) || uid(),
      name: asText(p.name) || "Untitled preset",
      profile: normalizeProfile(p.profile),
      createdAt: asText(p.createdAt) || new Date().toISOString(),
      updatedAt: asText(p.updatedAt) || new Date().toISOString(),
    }));
  const notes = (Array.isArray(input.notes) ? input.notes : [])
    .filter(isRecord)
    .map((n) => ({
      id: asText(n.id) || uid(),
      title: asText(n.title) || "Untitled note",
      content: asText(n.content),
      createdAt: asText(n.createdAt) || new Date().toISOString(),
      updatedAt: asText(n.updatedAt) || new Date().toISOString(),
      filePath: asText(n.filePath) || undefined,
    }));
  return {
    profiles,
    jobs,
    analyses,
    settings: withoutSecrets(readSettings(input.settings)),
    titleRefreshedAt: typeof input.titleRefreshedAt === "string" ? input.titleRefreshedAt : null,
    resumePresets,
    notes,
  };
}

class LocalStore implements AppStore {
  readonly mode = "local" as const;
  private state: LocalState | null = null;
  private secrets: RuntimeSecrets = readSecrets(DEFAULT_APP_SETTINGS);

  private load(): LocalState {
    if (this.state) return this.state;
    let stored: unknown = null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) stored = JSON.parse(raw);
    } catch {
      stored = null;
    }
    this.state = normalizeState(stored);
    return this.state;
  }

  private persist(): void {
    const state = this.load();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  private settings(): AppSettings {
    return withSecrets(this.load().settings, this.secrets);
  }

  private profile(source: ProfileSource): StoredProfile | null {
    const state = this.load();
    return state.profiles[source] ?? null;
  }

  private currentProfile(): Profile | null {
    return (
      this.profile("active")?.profile ??
      this.profile("imported")?.profile ??
      this.profile("resume")?.profile ??
      this.profile("linkedin")?.profile ??
      null
    );
  }

  private titles() {
    const state = this.load();
    return buildLocalTitles(state.jobs, this.currentProfile(), this.settings(), state.titleRefreshedAt);
  }

  async loadAll(): Promise<AppSnapshot> {
    const state = this.load();
    const linkedin = await getLinkedInSnapshot().catch(() => null);
    return {
      profiles: state.profiles,
      jobs: state.jobs,
      analyses: state.analyses,
      settings: this.settings(),
      titles: this.titles(),
      linkedin,
      resumePresets: state.resumePresets,
      notes: state.notes,
    };
  }

  async importProfile(files: File[], text: string): Promise<ProfileImportPreview> {
    const preview = await buildProfileImport(files, text, (file) => extractTextFromFileBrowser(file as File));
    const now = new Date().toISOString();
    const state = this.load();
    state.profiles.imported = {
      source: "imported",
      profile: preview.imported,
      rawText: preview.rawText,
      filename: preview.filename,
      updatedAt: now,
    };
    state.profiles.active = {
      source: "active",
      profile: preview.profile,
      rawText: preview.rawText,
      filename: preview.filename,
      updatedAt: now,
    };
    state.titleRefreshedAt = null;
    this.persist();
    await saveLinkedInSnapshot(preview.linkedin);
    return preview;
  }

  async saveActiveProfile(profile: Profile): Promise<void> {
    const state = this.load();
    state.profiles.active = {
      source: "active",
      profile: normalizeProfile(profile),
      rawText: "",
      filename: "Edited in app",
      updatedAt: new Date().toISOString(),
    };
    state.titleRefreshedAt = null;
    this.persist();
  }

  async resetProfile(source: ProfileSource): Promise<void> {
    if (source === "active") throw new Error("Choose a source to reset from.");
    const stored = this.profile(source);
    if (!stored) throw new Error(`No ${source} data imported yet.`);
    const state = this.load();
    state.profiles.active = { ...stored, source: "active" };
    state.titleRefreshedAt = null;
    this.persist();
  }

  async clearLinkedInExport(): Promise<void> {
    await clearLinkedInSnapshot();
  }

  async addJob(title: string, company: string, rawText: string): Promise<JobDescription> {
    if (!rawText.trim()) throw new Error("Paste a job description first.");
    const job: JobDescription = {
      id: uid(),
      title: title.trim() || "Untitled role",
      company: company.trim(),
      rawText: rawText.trim(),
      createdAt: new Date().toISOString(),
    };
    const state = this.load();
    state.jobs.unshift(job);
    this.persist();
    return job;
  }

  async removeJob(id: string): Promise<void> {
    const state = this.load();
    state.jobs = state.jobs.filter((job) => job.id !== id);
    state.analyses = state.analyses.filter((record) => record.jobId !== id);
    this.persist();
  }

  async clearJobs(): Promise<void> {
    const state = this.load();
    state.jobs = [];
    state.analyses = [];
    state.titleRefreshedAt = null;
    this.persist();
  }

  async removeAnalysis(id: string): Promise<void> {
    const state = this.load();
    state.analyses = state.analyses.filter((record) => record.id !== id);
    this.persist();
  }

  async clearAnalyses(): Promise<void> {
    this.load().analyses = [];
    this.persist();
  }

  async refreshTitles() {
    const state = this.load();
    state.titleRefreshedAt = new Date().toISOString();
    this.persist();
    return this.titles();
  }

  async clearTitles() {
    this.load().titleRefreshedAt = null;
    this.persist();
    return this.titles();
  }

  private storedForAnalysis(source: ProfileSource): StoredProfile {
    const stored = this.profile(source);
    if (!stored || !stored.profile.name && !stored.profile.summary && !stored.profile.experience.length) {
      throw new Error(`No ${source} profile data found. Import your profile data first.`);
    }
    return stored;
  }

  private resumeTextFor(source: ProfileSource, stored: StoredProfile): string {
    return source === "resume" && stored.rawText ? stored.rawText : profileToText(stored.profile);
  }

  async runAnalysis(jobId: string, source: ProfileSource): Promise<AtsAnalysisRecord> {
    const state = this.load();
    const job = state.jobs.find((item) => item.id === jobId);
    if (!job) throw new Error("Job description not found.");
    const stored = this.storedForAnalysis(source);
    const result = await analyzeResume({
      job,
      profile: stored.profile,
      source,
      rawText: this.resumeTextFor(source, stored),
      settings: this.settings(),
    });
    const record: AtsAnalysisRecord = {
      id: uid(),
      jobId: job.id,
      jobTitle: job.title,
      result,
      createdAt: new Date().toISOString(),
    };
    state.analyses.unshift(record);
    this.persist();
    return record;
  }

  async analyzeKeywords(rawText: string, source: ProfileSource): Promise<KeywordAnalysis> {
    if (!rawText.trim()) throw new Error("Paste a job description first.");
    const stored = this.storedForAnalysis(source);
    const settings = this.settings();
    const profileText = this.resumeTextFor(source, stored);
    const result = await analyzeResume({
      job: { title: "Pasted job description", rawText: rawText.trim() },
      profile: stored.profile,
      source,
      rawText: profileText,
      settings: { ...settings, ai: { ...settings.ai, provider: "none" } },
    });
    const recommendations = buildAtsRecommendations(result, stored.profile, profileText, rawText);
    const aiRecs = await aiRecommendations(settings.ai, {
      jobText: rawText,
      profileText,
      score: result.overall,
      missing: result.missingKeywords.map((item) => item.term),
    });
    return {
      result,
      recommendations: [...recommendations, ...aiRecs],
      jobTitle: "Pasted job description",
      source,
    };
  }

  async saveSettings(next: AppSettings): Promise<AppSettings> {
    const normalized = readSettings(next);
    this.secrets = readSecrets(normalized);
    this.load().settings = withoutSecrets(normalized);
    this.persist();
    return this.settings();
  }

  async saveProfileLinks(links: Partial<ProfileLinksSettings>): Promise<AppSettings> {
    const state = this.load();
    const merged = { ...state.settings.profileLinks, ...links };
    state.settings = withoutSecrets(
      readSettings({
        ...state.settings,
        profileLinks: {
          linkedin: asText(merged.linkedin).trim(),
          indeed: asText(merged.indeed).trim(),
          jobBoards: Array.isArray(merged.jobBoards) ? merged.jobBoards : state.settings.profileLinks.jobBoards ?? [],
        },
      }),
    );
    this.persist();
    return this.settings();
  }

  async listResumePresets(): Promise<ResumePreset[]> {
    return this.load().resumePresets;
  }

  async saveResumePreset(name: string, profile: Profile, id?: string): Promise<ResumePreset> {
    const state = this.load();
    const now = new Date().toISOString();
    const existing = id ? state.resumePresets.find((p) => p.id === id) : undefined;
    const preset: ResumePreset = {
      id: existing?.id ?? id ?? uid(),
      name: name.trim() || "Untitled preset",
      profile: normalizeProfile(profile),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    state.resumePresets = [preset, ...state.resumePresets.filter((p) => p.id !== preset.id)];
    this.persist();
    return preset;
  }

  async deleteResumePreset(id: string): Promise<void> {
    const state = this.load();
    state.resumePresets = state.resumePresets.filter((p) => p.id !== id);
    this.persist();
  }

  async listNotes(): Promise<Note[]> {
    return this.load().notes;
  }

  async saveNote(note: { id?: string; title: string; content: string }): Promise<Note> {
    const state = this.load();
    const now = new Date().toISOString();
    const existing = note.id ? state.notes.find((n) => n.id === note.id) : undefined;
    const saved: Note = {
      id: existing?.id ?? note.id ?? uid(),
      title: (note.title || "Untitled note").trim() || "Untitled note",
      content: note.content ?? "",
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      filePath: existing?.filePath,
    };
    state.notes = [saved, ...state.notes.filter((n) => n.id !== saved.id)];
    this.persist();
    return saved;
  }

  async deleteNote(id: string): Promise<void> {
    const state = this.load();
    state.notes = state.notes.filter((n) => n.id !== id);
    this.persist();
  }

  async exportBackup(): Promise<string> {
    const state = this.load();
    const linkedin = await getLinkedInSnapshot().catch(() => null);
    return JSON.stringify(
      {
        format: "job-search-suite-backup",
        version: 2,
        exportedAt: new Date().toISOString(),
        note: "Private data. Includes LinkedIn CSV rows when present; API keys are never included.",
        ...state,
        linkedin,
        settings: withoutSecrets(state.settings),
      },
      null,
      2,
    );
  }

  async importBackup(json: string): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error("The selected file is not valid JSON.");
    }
    if (!isRecord(parsed) || (!("format" in parsed) && !("profiles" in parsed))) {
      throw new Error("This is not a Job Search Suite backup file.");
    }
    this.secrets = readSecrets(readSettings(parsed.settings));
    this.state = normalizeState(parsed);
    this.persist();
    const linkedin = (parsed as Record<string, unknown>).linkedin as LinkedInExportSnapshot | null | undefined;
    if (linkedin && isRecord(linkedin)) await saveLinkedInSnapshot(linkedin);
    else await clearLinkedInSnapshot();
  }

  async clearLocalData(): Promise<void> {
    window.localStorage.removeItem(STORAGE_KEY);
    await clearLinkedInSnapshot();
    this.state = emptyState();
    this.secrets = readSecrets(DEFAULT_APP_SETTINGS);
  }
}

export const localStore = new LocalStore();
