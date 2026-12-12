"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BriefcaseBusiness,
  LayoutDashboard,
  Loader2,
  ScanSearch,
  Settings as SettingsIcon,
  Sparkles,
  StickyNote,
  X,
} from "lucide-react";
import type {
  AtsAnalysisRecord,
  AppSettings,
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
import { mergeCareerTargets, normalizeCompanyUrl } from "@/lib/titles/careerLinks";
import { serverStore } from "@/lib/store/server";
import type { AppStore } from "@/lib/store/contract";
import Overview from "./Overview";
import JobManager from "./JobManager";
import AtsPanel from "./AtsPanel";
import SettingsPanel from "./SettingsPanel";
import NotesPanel from "./NotesPanel";

type Section = "overview" | "jobs" | "ats" | "notes" | "settings";

const NAV: { id: Section; label: string; icon: typeof LayoutDashboard; hint: string }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, hint: "Your workspace" },
  { id: "jobs", label: "Edit Resume", icon: BriefcaseBusiness, hint: "make changes fast" },
  { id: "ats", label: "ATS check", icon: ScanSearch, hint: "Score + LinkedIn" },
  { id: "notes", label: "Notes", icon: StickyNote, hint: "Markdown notes" },
  { id: "settings", label: "Settings", icon: SettingsIcon, hint: "AI & sources" },
];

export default function App({ store = serverStore }: { store?: AppStore }) {
  const [section, setSection] = useState<Section>("overview");
  const [profiles, setProfiles] = useState<Record<string, StoredProfile | null>>({});
  const [jobs, setJobs] = useState<JobDescription[]>([]);
  const [analyses, setAnalyses] = useState<AtsAnalysisRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [titles, setTitles] = useState<TitlesPayload | null>(null);
  const [linkedin, setLinkedin] = useState<LinkedInExportSnapshot | null>(null);
  const [resumePresets, setResumePresets] = useState<ResumePreset[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadAll = useCallback(async () => {
    try {
      const snapshot = await store.loadAll();
      setProfiles(snapshot.profiles);
      setJobs(snapshot.jobs);
      setAnalyses(snapshot.analyses);
      setSettings(snapshot.settings);
      setTitles(snapshot.titles);
      setLinkedin(snapshot.linkedin);
      setResumePresets(snapshot.resumePresets ?? []);
      setNotes(snapshot.notes ?? []);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not load local data.", true);
    } finally {
      setLoading(false);
    }
  }, [notify, store]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function importProfile(files: File[], text: string): Promise<ProfileImportPreview | null> {
    setBusy("profile");
    try {
      const preview = await store.importProfile(files, text);
      await loadAll();
      const counts = Object.values(preview.summary.detected).reduce((sum, value) => sum + value, 0);
      notify(`Profile imported. ${counts.toLocaleString()} LinkedIn rows parsed.`);
      return preview;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Import failed.", true);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function clearLinkedInExport() {
    setBusy("linkedin-clear");
    try {
      await store.clearLinkedInExport();
      await loadAll();
      notify("Stored LinkedIn export deleted.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not clear LinkedIn data.", true);
    } finally {
      setBusy(null);
    }
  }

  async function applyIntent(next: AppSettings) {
    await saveAppSettings(next);
  }

  async function saveActiveProfile(profile: Profile) {
    setBusy("profile");
    try {
      await store.saveActiveProfile(profile);
      await loadAll();
      notify("Profile saved.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Save failed.", true);
    } finally {
      setBusy(null);
    }
  }

  async function resetProfile(source: ProfileSource) {
    setBusy("reset");
    try {
      await store.resetProfile(source);
      await loadAll();
      notify(`Working profile reset from ${source}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Reset failed.", true);
    } finally {
      setBusy(null);
    }
  }

  async function addJob(title: string, company: string, rawText: string) {
    setBusy("job");
    try {
      const job = await store.addJob(title, company, rawText);
      await loadAll();
      notify("Job description saved.");
      return job;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save job.", true);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function removeJob(id: string) {
    setBusy("job");
    try {
      await store.removeJob(id);
      await loadAll();
      notify("Job description removed.");
    } finally {
      setBusy(null);
    }
  }

  async function clearJobs() {
    setBusy("job");
    try {
      await store.clearJobs();
      await loadAll();
      notify("All job descriptions and their ATS checks were deleted.");
    } finally {
      setBusy(null);
    }
  }

  async function removeAnalysis(id: string) {
    setBusy("analysis");
    try {
      await store.removeAnalysis(id);
      await loadAll();
      notify("ATS check deleted.");
    } finally {
      setBusy(null);
    }
  }

  async function clearAnalyses() {
    setBusy("analysis");
    try {
      await store.clearAnalyses();
      await loadAll();
      notify("All ATS checks were deleted.");
    } finally {
      setBusy(null);
    }
  }

  async function refreshTitles() {
    setBusy("titles");
    try {
      const data = await store.refreshTitles();
      setTitles(data);
      notify(
        store.mode === "local"
          ? "Title suggestions rebuilt from saved job descriptions."
          : "Job titles refreshed from public sources.",
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not refresh job titles.", true);
    } finally {
      setBusy(null);
    }
  }

  async function clearTitles() {
    setBusy("titles-clear");
    try {
      const data = await store.clearTitles();
      setTitles(data);
      notify("Cached job titles and refresh history deleted.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not clear cached titles.", true);
    } finally {
      setBusy(null);
    }
  }

  async function runAnalysis(jobId: string, source: ProfileSource) {
    setBusy("ats");
    try {
      const record = await store.runAnalysis(jobId, source);
      setAnalyses((prev) => [record, ...prev]);
      notify("ATS analysis complete.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Analysis failed.", true);
    } finally {
      setBusy(null);
    }
  }

  async function analyzeKeywords(rawText: string, source: ProfileSource): Promise<KeywordAnalysis> {
    return store.analyzeKeywords(rawText, source);
  }

  async function saveAppSettings(next: AppSettings): Promise<boolean> {
    setBusy("settings");
    try {
      const saved = await store.saveSettings(next);
      setSettings(saved);
      await loadAll();
      notify("Settings saved.");
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save settings.", true);
      return false;
    } finally {
      setBusy(null);
    }
  }

  const saveProfileLinks = useCallback(
    async (links: Partial<ProfileLinksSettings>): Promise<AppSettings> => {
      const saved = await store.saveProfileLinks(links);
      setSettings(saved);
      return saved;
    },
    [store],
  );

  async function removeCareerTarget(id: string): Promise<boolean> {
    if (!settings) return false;
    const existing = settings.jobDiscovery?.careerTargets ?? [];
    const nextTargets = existing.filter((t) => t.id !== id);
    if (nextTargets.length === existing.length) return false;
    return saveAppSettings({
      ...settings,
      jobDiscovery: {
        ...settings.jobDiscovery,
        careerTargets: nextTargets,
      },
    });
  }

  async function reorderCareerTargets(nextTargets: import("@/lib/types").CareerTarget[]): Promise<boolean> {
    if (!settings) return false;
    return saveAppSettings({
      ...settings,
      jobDiscovery: {
        ...settings.jobDiscovery,
        careerTargets: nextTargets,
      },
    });
  }

  async function addJobBoard(name: string, url: string): Promise<boolean> {
    if (!settings) { notify("Settings are still loading.", true); return false; }
    const raw = url.trim();
    if (!raw) { notify("Enter a job board URL.", true); return false; }
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
    let normalized = "";
    try {
      const u = new URL(withScheme);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad");
      if (!u.hostname.includes(".")) throw new Error("bad");
      u.hash = "";
      normalized = u.toString();
    } catch {
      notify("Enter a valid job board URL (http/https).", true);
      return false;
    }
    const existing = settings.profileLinks.jobBoards ?? [];
    const all = unifiedJobBoards(settings.profileLinks, existing);
    if (all.some((b) => b.url.toLowerCase() === normalized.toLowerCase())) {
      notify("That job board page is already saved.", true);
      return false;
    }
    const next = [...all, { id: `job-board-${Date.now()}`, name: name.trim().slice(0, 80), url: normalized }];
    return saveJobBoards(next);
  }

  function unifiedJobBoards(profileLinks: { linkedin: string; indeed: string; jobBoards?: { id: string; name: string; url: string }[] }, jobBoards: { id: string; name: string; url: string }[]) {
    const items: { id: string; name: string; url: string }[] = [];
    const seen = new Set<string>();
    const push = (item: { id: string; name: string; url: string }) => {
      const key = item.url.trim().toLowerCase();
      if (!item.url.trim() || seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };
    // Preserve existing saved order when present (including builtin ids)
    for (const b of jobBoards) {
      if (b.id === "builtin-linkedin") { if (profileLinks.linkedin.trim()) push({ ...b, name: b.name || "LinkedIn", url: profileLinks.linkedin }); continue; }
      if (b.id === "builtin-indeed") { if (profileLinks.indeed.trim()) push({ ...b, name: b.name || "Indeed", url: profileLinks.indeed }); continue; }
      push(b);
    }
    // Ensure builtins exist if not already in list
    const hasLinkedIn = items.some((b) => b.id === "builtin-linkedin");
    const hasIndeed = items.some((b) => b.id === "builtin-indeed");
    if (!hasLinkedIn && profileLinks.linkedin.trim()) items.unshift({ id: "builtin-linkedin", name: "LinkedIn", url: profileLinks.linkedin });
    if (!hasIndeed && profileLinks.indeed.trim()) items.splice(hasLinkedIn ? 1 : 0, 0, { id: "builtin-indeed", name: "Indeed", url: profileLinks.indeed });
    return items;
  }

  async function saveJobBoards(next: { id: string; name: string; url: string }[]): Promise<boolean> {
    if (!settings) return false;
    // Keep builtin linkedin/indeed fields in sync for compatibility.
    const linkedinFinal = next.some((b) => b.id === "builtin-linkedin")
      ? (next.find((b) => b.id === "builtin-linkedin")?.url ?? settings.profileLinks.linkedin)
      : "";
    const indeedFinal = next.some((b) => b.id === "builtin-indeed")
      ? (next.find((b) => b.id === "builtin-indeed")?.url ?? settings.profileLinks.indeed)
      : "";
    return saveAppSettings({
      ...settings,
      profileLinks: {
        ...settings.profileLinks,
        linkedin: linkedinFinal,
        indeed: indeedFinal,
        jobBoards: next,
      },
    });
  }

  async function removeJobBoard(id: string): Promise<boolean> {
    if (!settings) return false;
    const all = unifiedJobBoards(settings.profileLinks, settings.profileLinks.jobBoards ?? []);
    const next = all.filter((b) => b.id !== id);
    if (next.length === all.length) return false;
    return saveJobBoards(next);
  }

  async function reorderJobBoards(next: { id: string; name: string; url: string }[]): Promise<boolean> {
    if (!settings) return false;
    return saveJobBoards(next);
  }

  async function addCareerTarget(name: string, url: string): Promise<boolean> {
    if (!settings) {
      notify("Settings are still loading.", true);
      return false;
    }
    const normalized = normalizeCompanyUrl(url);
    if (!normalized) {
      notify("Enter a valid company URL (http/https).", true);
      return false;
    }
    const existing = settings.jobDiscovery?.careerTargets ?? [];
    const exists = existing.some((t) => (normalizeCompanyUrl(t.url) ?? t.url.trim().toLowerCase()) === normalized.toLowerCase());
    if (exists) {
      notify("That company career page is already saved.", true);
      return false;
    }

    const nextTarget: import("@/lib/types").CareerTarget = {
      id: `company-${Date.now()}`,
      name: name.trim().slice(0, 80),
      url: normalized,
    };

    // Probe for a careers page (same behavior as the old Find careers flow).
    // If probing fails or is unavailable, keep the homepage URL as fallback.
    try {
      const bridge = typeof window === "undefined" ? undefined : (window as unknown as { jobSearchSuite?: { discoverCareers?: (url: string) => Promise<unknown> } }).jobSearchSuite;
      let payload: { links?: unknown; checkedAt?: unknown; error?: unknown } = {};
      if (bridge?.discoverCareers) {
        const result = await bridge.discoverCareers(normalized);
        payload = result && typeof result === "object" ? (result as typeof payload) : {};
      } else {
        const response = await fetch("/api/careers/discover", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: normalized }),
        });
        payload = (await response.json().catch(() => ({}))) as typeof payload;
        if (!response.ok) {
          // fall back silently to homepage; user action still saves
          payload = {};
        }
      }

      const rawLinks = Array.isArray(payload.links) ? payload.links : [];
      const links: { label: string; url: string; source?: string; verified?: boolean }[] = [];
      for (const link of rawLinks) {
        const obj = link && typeof link === "object" ? (link as Record<string, unknown>) : null;
        const href = typeof obj?.url === "string" ? obj.url : "";
        if (!href) continue;
        links.push({
          label: typeof obj?.label === "string" && obj.label.trim() ? obj.label : "Careers",
          url: href,
          source: typeof obj?.source === "string" ? obj.source : undefined,
          verified: obj?.verified === true,
        });
      }

      if (links.length > 0) {
        nextTarget.careerUrl = links[0].url;
        nextTarget.careerLinks = links.slice(0, 6);
        nextTarget.careerCheckedAt = typeof payload.checkedAt === "string" ? payload.checkedAt : new Date().toISOString();
      }
    } catch {
      // Fallback: keep homepage URL only.
    }

    const nextTargets = mergeCareerTargets(existing, [...existing, nextTarget]);
    return saveAppSettings({
      ...settings,
      jobDiscovery: {
        ...settings.jobDiscovery,
        careerTargets: nextTargets,
      },
    });
  }

  async function saveResumePreset(name: string, profile: Profile, id?: string) {
    setBusy("preset");
    try {
      const saved = await store.saveResumePreset(name, profile, id);
      setResumePresets((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      notify("Resume preset saved.");
      return saved;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save preset.", true);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function deleteResumePreset(id: string) {
    setBusy("preset");
    try {
      await store.deleteResumePreset(id);
      setResumePresets((prev) => prev.filter((p) => p.id !== id));
      notify("Resume preset deleted.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not delete preset.", true);
    } finally {
      setBusy(null);
    }
  }

  async function saveNote(note: { id?: string; title: string; content: string }) {
    setBusy("note");
    try {
      const saved = await store.saveNote(note);
      setNotes((prev) => [saved, ...prev.filter((n) => n.id !== saved.id)]);
      return saved;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save note.", true);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function deleteNote(id: string) {
    setBusy("note");
    try {
      await store.deleteNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      notify("Note deleted.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not delete note.", true);
    } finally {
      setBusy(null);
    }
  }

  async function requestUpdate(): Promise<{ output: string; changed: boolean }> {
    const response = await fetch("/api/update", { method: "POST" });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || "Could not check for updates.");
    }
    return { output: String(data.output ?? ""), changed: Boolean(data.changed) };
  }

  const profileReady = Boolean(profiles.active?.profile?.name || profiles.active?.profile?.experience?.length);

  return (
    <div className="flex min-h-screen bg-ink-950">
      <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col border-r border-white/[0.06] bg-ink-900/70 px-4 py-6 lg:flex">
        <div className="mb-9 flex items-center gap-3 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 text-ink-950 shadow-glow">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight text-white">Job Search Suite</p>
            <p className="text-[11px] text-slate-500">Local workspace</p>
          </div>
        </div>

        <nav className="space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  active
                    ? "bg-accent-500/10 text-accent-400 ring-1 ring-inset ring-accent-500/20"
                    : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
                <span className="flex-1">
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="block text-[11px] opacity-60">{item.hint}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Status</p>
          <div className="mt-2.5 space-y-2 text-xs">
            <StatusRow ok={profileReady} label="Working profile" />
            <StatusRow ok={Boolean(profiles.imported)} label="Imported snapshot" />
            <StatusRow ok={Boolean(linkedin)} label={`LinkedIn CSVs (${linkedin?.tableCount ?? 0})`} />
            <StatusRow ok={jobs.length > 0} label={`Job descriptions (${jobs.length})`} />
            <StatusRow ok={Boolean(titles?.totalListings)} label={`Cached listings (${titles?.totalListings ?? 0})`} />
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="border-b border-white/[0.06] bg-ink-900/40 px-5 py-3 lg:hidden">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-white">Job Search Suite</p>
            {busy && <Loader2 className="h-4 w-4 animate-spin text-accent-400" />}
          </div>
          <div className="mt-3 flex gap-1 overflow-x-auto">
            {NAV.map((item) => (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium ${
                  section === item.id ? "bg-accent-500/15 text-accent-400" : "text-slate-400"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto max-w-[1240px] px-5 py-8 sm:px-8 lg:py-10">
          {loading || !settings ? (
            <div className="flex h-64 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-accent-400" />
            </div>
          ) : (
            <div className="fade-up" key={section}>
              {section === "overview" && (
                <Overview
                  profiles={profiles}
                  jobs={jobs}
                  analyses={analyses}
                  settings={settings}
                  linkedin={linkedin}
                  busy={busy}
                  onImport={async (files, text) => { await importProfile(files, text); }}
                  onNavigate={setSection}
                />
              )}
              {section === "jobs" && (
                <JobManager
                  jobs={jobs}
                  profiles={profiles}
                  busy={busy}
                  onAdd={addJob}
                  onDelete={removeJob}
                  onClearJobs={clearJobs}
                  onSaveProfile={saveActiveProfile}
                  onAnalyzeKeywords={analyzeKeywords}
                  onAnalyze={(jobId) => {
                    setSection("ats");
                    void runAnalysis(jobId, "active");
                  }}
                  pdfPageMode={settings.pdfPageMode}
                  onPdfPageModeChange={(mode) => void saveAppSettings({ ...settings, pdfPageMode: mode })}
                  resumePresets={resumePresets}
                  onSaveResumePreset={saveResumePreset}
                  onDeleteResumePreset={deleteResumePreset}
                />
              )}
              {section === "ats" && (
                <AtsPanel
                  jobs={jobs}
                  analyses={analyses}
                  profiles={profiles}
                  settings={settings}
                  linkedin={linkedin}
                  busy={busy}
                  onAnalyze={runAnalysis}
                  onDeleteAnalysis={removeAnalysis}
                  onClearAnalyses={clearAnalyses}
                  onNavigateJobs={() => setSection("jobs")}
                  onNavigateProfile={() => setSection("overview")}
                  onImportProfile={async (files, text) => { await importProfile(files, text); }}
                  onClearLinkedIn={clearLinkedInExport}
                  onApplyIntent={applyIntent}
                />
              )}
              {section === "notes" && (
                <NotesPanel
                  notes={notes}
                  busy={busy}
                  onSave={saveNote}
                  onDelete={deleteNote}
                  fullPage
                  profileLinks={settings.profileLinks}
                  careerTargets={settings.jobDiscovery?.careerTargets ?? []}
                  onAddCareerTarget={addCareerTarget}
                  onRemoveCareerTarget={removeCareerTarget}
                  onReorderCareerTargets={reorderCareerTargets}
                  jobBoards={unifiedJobBoards(settings.profileLinks, settings.profileLinks.jobBoards ?? [])}
                  onAddJobBoard={addJobBoard}
                  onRemoveJobBoard={removeJobBoard}
                  onReorderJobBoards={reorderJobBoards}
                />
              )}
              {section === "settings" && (
                <SettingsPanel
                  settings={settings}
                  busy={busy}
                  onSave={saveAppSettings}
                  onSaveProfileLinks={saveProfileLinks}
                  staticMode={store.mode === "local"}
                  onUpdate={store.mode === "local" ? undefined : requestUpdate}
                  onExportBackup={
                    store.exportBackup
                      ? async () => {
                          const json = await store.exportBackup!();
                          const blob = new Blob([json], { type: "application/json" });
                          const url = URL.createObjectURL(blob);
                          const link = document.createElement("a");
                          link.href = url;
                          link.download = `job-search-suite-backup-${new Date().toISOString().slice(0, 10)}.json`;
                          link.click();
                          URL.revokeObjectURL(url);
                        }
                      : undefined
                  }
                  onImportBackup={
                    store.importBackup
                      ? async (json) => {
                          await store.importBackup!(json);
                          await loadAll();
                        }
                      : undefined
                  }
                  onClearLocalData={
                    store.clearLocalData
                      ? async () => {
                          await store.clearLocalData!();
                          await loadAll();
                        }
                      : undefined
                  }
                />
              )}
            </div>
          )}
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex max-w-sm items-start gap-3 rounded-xl border border-white/10 bg-ink-800 px-4 py-3 shadow-2xl">
          <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${toast.error ? "bg-rose-400" : "bg-mint-400"}`} />
          <p className="text-sm text-slate-200">{toast.text}</p>
          <button onClick={() => setToast(null)} className="text-slate-500 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function StatusRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-mint-400" : "bg-slate-600"}`} />
      <span className={ok ? "text-slate-300" : "text-slate-500"}>{label}</span>
    </div>
  );
}


