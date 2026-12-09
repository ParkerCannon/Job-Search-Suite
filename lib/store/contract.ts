import type {
  AppSettings,
  AtsAnalysisRecord,
  JobDescription,
  KeywordAnalysis,
  LinkedInExportSnapshot,
  Note,
  Profile,
  ProfileImportPreview,
  ProfileLinksSettings,
  ProfileSource,
  ResumePreset,
  StoredProfile,
  TitlesPayload,
} from "@/lib/types";

export type AppSnapshot = {
  profiles: Record<string, StoredProfile | null>;
  jobs: JobDescription[];
  analyses: AtsAnalysisRecord[];
  settings: AppSettings;
  titles: TitlesPayload;
  linkedin: LinkedInExportSnapshot | null;
  resumePresets: ResumePreset[];
  notes: Note[];
};

export interface AppStore {
  readonly mode: "server" | "local";
  loadAll(): Promise<AppSnapshot>;
  importProfile(files: File[], text: string): Promise<ProfileImportPreview>;
  saveActiveProfile(profile: Profile): Promise<void>;
  resetProfile(source: ProfileSource): Promise<void>;
  clearLinkedInExport(): Promise<void>;
  addJob(title: string, company: string, rawText: string): Promise<JobDescription>;
  removeJob(id: string): Promise<void>;
  clearJobs(): Promise<void>;
  removeAnalysis(id: string): Promise<void>;
  clearAnalyses(): Promise<void>;
  refreshTitles(): Promise<TitlesPayload>;
  clearTitles(): Promise<TitlesPayload>;
  runAnalysis(jobId: string, source: ProfileSource): Promise<AtsAnalysisRecord>;
  analyzeKeywords(rawText: string, source: ProfileSource): Promise<KeywordAnalysis>;
  saveSettings(next: AppSettings): Promise<AppSettings>;
  saveProfileLinks(links: Partial<ProfileLinksSettings>): Promise<AppSettings>;
  listResumePresets(): Promise<ResumePreset[]>;
  saveResumePreset(name: string, profile: Profile, id?: string): Promise<ResumePreset>;
  deleteResumePreset(id: string): Promise<void>;
  listNotes(): Promise<Note[]>;
  saveNote(note: { id?: string; title: string; content: string }): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  exportBackup?(): Promise<string> | string;
  importBackup?(json: string): Promise<void>;
  clearLocalData?(): Promise<void>;
}
