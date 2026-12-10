"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { JOB_SOURCE_META } from "@/lib/jobs/sourceInfo";
import { mergeCareerTargets } from "@/lib/titles/careerLinks";
import { DEFAULT_JOB_DISCOVERY_SETTINGS, JOB_SOURCE_IDS } from "@/lib/types";
import type { AiSettings, AppSettings, JobDiscoverySettings, JobSourceId, ProfileLinksSettings } from "@/lib/types";
import { Card, SectionHeader } from "./ui";

type Props = {
  settings: AppSettings;
  busy: string | null;
  onSave: (settings: AppSettings) => Promise<boolean | void>;
  onSaveProfileLinks: (links: Partial<ProfileLinksSettings>) => Promise<AppSettings>;
  staticMode?: boolean;
  onExportBackup?: () => Promise<void>;
  onImportBackup?: (json: string) => Promise<void>;
  onClearLocalData?: () => Promise<void>;
  onUpdate?: () => Promise<{ output: string; changed: boolean }>;
};

const EMPTY_PROFILE_LINKS: ProfileLinksSettings = { linkedin: "", indeed: "" };

function normalizeProfileLink(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  // Keep existing schemes untouched; otherwise add https so the Overview link
  // is clickable even when someone pastes "linkedin.com/in/name".
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function normalizeProfileLinks(links: Partial<ProfileLinksSettings> | null | undefined): ProfileLinksSettings {
  return {
    linkedin: normalizeProfileLink(links?.linkedin ?? ""),
    indeed: normalizeProfileLink(links?.indeed ?? ""),
  };
}

function sameProfileLinks(left: ProfileLinksSettings, right: ProfileLinksSettings): boolean {
  return left.linkedin === right.linkedin && left.indeed === right.indeed;
}

const WEIGHT_LABELS: { key: string; label: string; description: string }[] = [
  { key: "keywords", label: "Keyword coverage", description: "Terms from the job description found in your resume" },
  { key: "skills", label: "Hard-skill match", description: "Recognized tools, technologies, and domain skills" },
  { key: "experience", label: "Experience alignment", description: "Years of experience vs what the role asks for" },
  { key: "structure", label: "ATS structure", description: "Sections, contact details, and parse-friendly layout" },
  { key: "achievements", label: "Quantified impact", description: "Numbers, percentages, and action verbs in bullets" },
];

const LIST_FIELDS = ["searchKeywords", "greenhouseBoards", "leverBoards", "locationTerms"] as const;
type ListFieldKey = (typeof LIST_FIELDS)[number];

const LIST_LIMITS: Record<ListFieldKey, { maxItems: number; maxLength: number }> = {
  searchKeywords: { maxItems: 40, maxLength: 60 },
  greenhouseBoards: { maxItems: 40, maxLength: 60 },
  leverBoards: { maxItems: 40, maxLength: 60 },
  locationTerms: { maxItems: 30, maxLength: 60 },
};

// Keep the raw text while someone types (so spaces and commas are not stripped)
// and only clean it up on blur or save.
const sanitizeList = (value: string, key: ListFieldKey): string[] => {
  const { maxItems, maxLength } = LIST_LIMITS[key];
  const seen = new Set<string>();
  const items: string[] = [];
  for (const raw of value.split(/[,\n]/)) {
    const item = raw.replace(/\s+/g, " ").trim().slice(0, maxLength);
    if (!item) continue;
    const dedupeKey = item.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    items.push(item);
    if (items.length >= maxItems) break;
  }
  return items;
};

const formatList = (items: string[] | undefined): string => (items ?? []).join(", ");

const formatCareerTargets = (targets: { name: string; url: string }[] = []): string =>
  targets.map((t) => (t.name ? `${t.name} | ${t.url}` : t.url)).join("\n");

const parseCareerTargets = (value: string): { id: string; name: string; url: string }[] =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => {
      const [name, ...rest] = line.includes("|") ? line.split("|") : ["", line];
      const url = rest.join("|").trim() || name.trim();
      const company = rest.length ? name.trim() : "";
      return { id: `t-${i}-${url}`, name: company, url };
    });

export default function SettingsPanel({ settings, busy, onSave, onSaveProfileLinks, staticMode = false, onExportBackup, onImportBackup, onClearLocalData, onUpdate }: Props) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [updating, setUpdating] = useState(false);
  const [updateMessage, setUpdateMessage] = useState("");
  const [linkStatus, setLinkStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [linkError, setLinkError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const initialLinks = settings.profileLinks ?? EMPTY_PROFILE_LINKS;
  const linksRef = useRef<ProfileLinksSettings>(normalizeProfileLinks(initialLinks));
  const pendingLinksRef = useRef<ProfileLinksSettings | null>(null);
  const lastRequestedLinksRef = useRef<ProfileLinksSettings>({ ...initialLinks });
  const lastSavedLinksRef = useRef<ProfileLinksSettings>({ ...initialLinks });
  const linkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const mountedRef = useRef(true);
  const saveLinksRef = useRef(onSaveProfileLinks);
  const total = Object.values(draft.weights).reduce((a, b) => a + b, 0);
  const discovery = draft.jobDiscovery ?? DEFAULT_JOB_DISCOVERY_SETTINGS;
  const [careerTargetsText, setCareerTargetsText] = useState(formatCareerTargets(discovery.careerTargets ?? []));
  const [listText, setListText] = useState<Record<ListFieldKey, string>>(() => ({
    searchKeywords: formatList(discovery.searchKeywords),
    greenhouseBoards: formatList(discovery.greenhouseBoards),
    leverBoards: formatList(discovery.leverBoards),
    locationTerms: formatList(discovery.locationTerms),
  }));

  useEffect(() => {
    saveLinksRef.current = onSaveProfileLinks;
  }, [onSaveProfileLinks]);

  // Pick up list/career values set elsewhere (for example keywords filled from
  // the LinkedIn dashboard) without overwriting a field being edited.
  useEffect(() => {
    const incoming = settings.jobDiscovery ?? DEFAULT_JOB_DISCOVERY_SETTINGS;
    const activeId = typeof document === "undefined" ? "" : document.activeElement?.id;

    if (activeId !== "discovery-career-targets") {
      setCareerTargetsText((current) => {
        const formattedIncoming = formatCareerTargets(incoming.careerTargets ?? []);
        return formatCareerTargets(parseCareerTargets(current)) === formattedIncoming ? current : formattedIncoming;
      });
    }

    setListText((current) => {
      let changed = false;
      const next = { ...current };
      for (const key of LIST_FIELDS) {
        if (activeId === `discovery-${key}`) continue;
        const incomingItems = incoming[key] ?? [];
        if (sanitizeList(current[key], key).join("\u0000") === incomingItems.join("\u0000")) continue;
        const formatted = formatList(incomingItems);
        if (formatted !== current[key]) {
          next[key] = formatted;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [settings]);

  const flushLinks = useCallback(() => {
    if (linkTimerRef.current) {
      clearTimeout(linkTimerRef.current);
      linkTimerRef.current = null;
    }
    const pending = pendingLinksRef.current;
    if (!pending) return;
    pendingLinksRef.current = null;
    const next = normalizeProfileLinks(pending);

    if (sameProfileLinks(next, lastSavedLinksRef.current)) {
      if (mountedRef.current) setLinkStatus("saved");
      return;
    }
    if (sameProfileLinks(next, lastRequestedLinksRef.current)) return;

    lastRequestedLinksRef.current = next;
    if (mountedRef.current) {
      setLinkStatus("saving");
      setLinkError("");
    }
    saveChainRef.current = saveChainRef.current
      .catch(() => {})
      .then(async () => {
        try {
          await saveLinksRef.current(next);
          lastSavedLinksRef.current = next;
          if (mountedRef.current) setLinkStatus("saved");
        } catch (error) {
          lastRequestedLinksRef.current = lastSavedLinksRef.current;
          if (mountedRef.current) {
            setLinkStatus("error");
            setLinkError(error instanceof Error ? error.message : "Could not save these links.");
          }
        }
      });
  }, []);

  const scheduleLinksSave = useCallback(
    (links: ProfileLinksSettings) => {
      pendingLinksRef.current = normalizeProfileLinks(links);
      if (mountedRef.current) {
        setLinkStatus("idle");
        setLinkError("");
      }
      if (linkTimerRef.current) clearTimeout(linkTimerRef.current);
      linkTimerRef.current = setTimeout(() => {
        linkTimerRef.current = null;
        flushLinks();
      }, 700);
    },
    [flushLinks],
  );

  useEffect(() => {
    const raw = settings.profileLinks ?? EMPTY_PROFILE_LINKS;
    const next = normalizeProfileLinks(raw);
    const activeId = typeof document === "undefined" ? "" : document.activeElement?.id;
    if (activeId === "profile-link-linkedin" || activeId === "profile-link-indeed") return;
    linksRef.current = next;
    setDraft((current) =>
      sameProfileLinks(current.profileLinks ?? EMPTY_PROFILE_LINKS, next)
        ? current
        : { ...current, profileLinks: next },
    );
    if (!sameProfileLinks(next, raw)) scheduleLinksSave(next);
  }, [scheduleLinksSave, settings.profileLinks]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (linkTimerRef.current) {
        clearTimeout(linkTimerRef.current);
        linkTimerRef.current = null;
      }
      const pending = pendingLinksRef.current;
      pendingLinksRef.current = null;
      if (!pending) return;
      const next = normalizeProfileLinks(pending);
      if (sameProfileLinks(next, lastSavedLinksRef.current)) return;
      lastRequestedLinksRef.current = next;
      // Finish the save even when the user leaves Settings immediately.
      void saveLinksRef.current(next).catch(() => {});
    };
  }, []);

  const setAi = (patch: Partial<AiSettings>) => setDraft((d) => ({ ...d, ai: { ...d.ai, ...patch } }));
  const setDiscovery = (patch: Partial<JobDiscoverySettings>) =>
    setDraft((d) => ({ ...d, jobDiscovery: { ...(d.jobDiscovery ?? DEFAULT_JOB_DISCOVERY_SETTINGS), ...patch } }));
  const setProfileLink = (key: "linkedin" | "indeed", value: string) => {
    const nextLinks = { ...linksRef.current, [key]: value };
    linksRef.current = nextLinks;
    setDraft((current) => ({ ...current, profileLinks: nextLinks }));
    scheduleLinksSave(nextLinks);
  };
  const commitProfileLink = (key: "linkedin" | "indeed") => {
    const nextLinks = normalizeProfileLinks(linksRef.current);
    linksRef.current = nextLinks;
    setDraft((current) => ({ ...current, profileLinks: nextLinks }));
    pendingLinksRef.current = nextLinks;
    flushLinks();
  };
  const setListRaw = (key: ListFieldKey, value: string) =>
    setListText((current) => ({ ...current, [key]: value }));
  const commitList = (key: ListFieldKey) => {
    const sanitized = sanitizeList(listText[key], key);
    setListText((current) => ({ ...current, [key]: formatList(sanitized) }));
    setDiscovery({ [key]: sanitized } as Partial<JobDiscoverySettings>);
  };
  async function saveAll() {
    if (linkTimerRef.current) {
      clearTimeout(linkTimerRef.current);
      linkTimerRef.current = null;
    }
    const normalizedLinks = normalizeProfileLinks(linksRef.current);
    const savedCareerTargets = (settings.jobDiscovery ?? DEFAULT_JOB_DISCOVERY_SETTINGS).careerTargets ?? [];
    const parsedCareerTargets = mergeCareerTargets(savedCareerTargets, parseCareerTargets(careerTargetsText));
    const parsedLists = LIST_FIELDS.reduce(
      (acc, key) => ({ ...acc, [key]: sanitizeList(listText[key], key) }),
      {} as Record<ListFieldKey, string[]>,
    );
    const next = {
      ...draft,
      profileLinks: normalizedLinks,
      jobDiscovery: {
        ...(draft.jobDiscovery ?? DEFAULT_JOB_DISCOVERY_SETTINGS),
        ...parsedLists,
        careerTargets: parsedCareerTargets,
      },
    };
    linksRef.current = normalizedLinks;
    pendingLinksRef.current = null;
    setDraft(next);
    setCareerTargetsText(formatCareerTargets(parsedCareerTargets));
    setListText({
      searchKeywords: formatList(parsedLists.searchKeywords),
      greenhouseBoards: formatList(parsedLists.greenhouseBoards),
      leverBoards: formatList(parsedLists.leverBoards),
      locationTerms: formatList(parsedLists.locationTerms),
    });
    await saveChainRef.current.catch(() => {});
    const saved = await onSave(next);
    if (saved === false) {
      setLinkStatus("error");
      setLinkError("Could not save settings.");
      return;
    }
    lastSavedLinksRef.current = normalizedLinks;
    lastRequestedLinksRef.current = normalizedLinks;
    setLinkStatus("saved");
    if (!sameProfileLinks(normalizeProfileLinks(linksRef.current), normalizedLinks)) {
      // Keep edits made while the full save was running.
      scheduleLinksSave(linksRef.current);
    }
  }
  const toggleSource = (id: JobSourceId) =>
    setDraft((d) => {
      const current = d.jobDiscovery ?? DEFAULT_JOB_DISCOVERY_SETTINGS;
      const enabled = current.enabledSources.includes(id)
        ? current.enabledSources.filter((source) => source !== id)
        : [...current.enabledSources, id];
      return { ...d, jobDiscovery: { ...current, enabledSources: enabled } };
    });

  async function restoreBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !onImportBackup) return;
    setBackupBusy(true);
    setBackupMessage("");
    try {
      await onImportBackup(await file.text());
      setBackupMessage("Backup restored. Your settings have been refreshed.");
    } catch (error) {
      setBackupMessage(error instanceof Error ? error.message : "Could not restore this backup.");
    } finally {
      event.target.value = "";
      setBackupBusy(false);
    }
  }

  return (
    <>
      <SectionHeader
        eyebrow="Preferences"
        title="Settings"
        description={staticMode
          ? "Browser-only mode: settings and workspace data live in this browser. API keys stay in memory for this session and are never written to a backup."
          : "Configure optional AI assistance, tune the ATS score, and choose public job feeds for title discovery. Settings are stored locally."}
        action={
          <button className="btn-primary" disabled={busy === "settings"} onClick={() => void saveAll()}>
            {busy === "settings" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save settings
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="h-fit p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Sparkles className="h-4 w-4 text-accent-400" /> AI assistance (optional)</h2>
          <p className="muted mt-1.5 text-xs">Scoring works fully offline. AI only adds a short, tailored assessment after the deterministic score is computed.</p>

          <div className="mt-5 space-y-4">
            <div>
              <label className="label">Provider</label>
              <select className="input" value={draft.ai.provider} onChange={(e) => setAi({ provider: e.target.value as AiSettings["provider"] })}>
                <option value="none">None — deterministic scoring only</option>
                <option value="ollama">Ollama (local, private)</option>
                <option value="openai">OpenAI-compatible API</option>
                <option value="anthropic">Anthropic API</option>
              </select>
            </div>

            {draft.ai.provider !== "none" && (
              <>
                <div>
                  <label className="label">Base URL</label>
                  <input className="input" value={draft.ai.baseUrl} onChange={(e) => setAi({ baseUrl: e.target.value })} placeholder={draft.ai.provider === "ollama" ? "http://localhost:11434" : "https://api.openai.com/v1"} />
                  <p className="mt-1 text-[11px] text-slate-500">For OpenAI-compatible services, point this at any compatible endpoint.</p>
                </div>
                <div>
                  <label className="label">Model</label>
                  <input className="input" value={draft.ai.model} onChange={(e) => setAi({ model: e.target.value })} placeholder={draft.ai.provider === "ollama" ? "llama3.1" : "gpt-4o-mini"} />
                </div>
                {draft.ai.provider !== "ollama" && (
                  <div>
                    <label className="label">API key</label>
                    <input type="password" className="input" value={draft.ai.apiKey} onChange={(e) => setAi({ apiKey: e.target.value })} placeholder="sk-…" />
                  </div>
                )}
              </>
            )}
          </div>

          <div className="mt-5 flex gap-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p className="text-[11px] leading-relaxed text-amber-100/70">
              With a cloud provider selected, job descriptions and resume text are sent to that service when you run an analysis. Ollama keeps everything on this machine.
            </p>
          </div>
          {staticMode && (
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              AI is off by default. In this browser-only build, any key you enter is used for the current session only; close the page and it is gone.
            </p>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><SlidersHorizontal className="h-4 w-4 text-accent-400" /> Score weights</h2>
          <p className="muted mt-1.5 text-xs">Weights are normalized automatically, so they do not need to total 100.</p>

          <div className="mt-5 space-y-5">
            {WEIGHT_LABELS.map((w) => (
              <div key={w.key}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-200">{w.label}</p>
                    <p className="text-[11px] text-slate-500">{w.description}</p>
                  </div>
                  <span className="w-10 text-right text-sm font-semibold tabular-nums text-accent-400">{draft.weights[w.key]}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={70}
                  value={draft.weights[w.key] ?? 0}
                  onChange={(e) => setDraft((d) => ({ ...d, weights: { ...d.weights, [w.key]: Number(e.target.value) } }))}
                  className="mt-2 w-full accent-sky-400"
                />
              </div>
            ))}
          </div>

          <div className={`mt-5 flex items-center gap-2 rounded-xl border p-3.5 text-xs ${total === 100 ? "border-mint-500/20 bg-mint-500/[0.06] text-mint-400" : "border-white/10 bg-white/[0.02] text-slate-400"}`}>
            {total === 100 ? <ShieldCheck className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            Total weight: {total} {total === 100 ? "— clean 100%" : "— normalized at scoring time"}
          </div>
        </Card>
      </div>

      <Card className="mt-6 p-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Link2 className="h-4 w-4 text-accent-400" /> Profile shortcuts</h2>
        <p className="muted mt-1.5 text-xs">Add your profile URLs to show direct links on the Overview tab. These two links save automatically on this computer and open in a new tab.</p>
        <div className="mt-5 max-w-xl">
          <label className="label">Target role for title discovery (optional)</label>
          <input
            className="input"
            value={draft.targetRole}
            onChange={(e) => setDraft((d) => ({ ...d, targetRole: e.target.value }))}
            placeholder="Target role"
          />
          <p className="mt-1 text-[11px] text-slate-500">A target role gives the title ranking a strong signal, even if your resume uses different wording.</p>
        </div>
        <div className="mt-5 max-w-xl">
          <label className="label" htmlFor="discovery-searchKeywords">Search keywords for title discovery (optional)</label>
          <input
            id="discovery-searchKeywords"
            className="input"
            value={listText.searchKeywords}
            onChange={(e) => setListRaw("searchKeywords", e.target.value)}
            onBlur={() => commitList("searchKeywords")}
            placeholder="production, coordinator, print, operator"
            autoComplete="off"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Separate terms with commas. {sanitizeList(listText.searchKeywords, "searchKeywords").length}/{LIST_LIMITS.searchKeywords.maxItems} used.
            The LinkedIn Dashboard can fill this from your search history. These terms are only sent to public feeds when you enable a keyword-based source.
          </p>
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div>
            <label className="label" htmlFor="profile-link-linkedin">LinkedIn profile URL</label>
            <input
              id="profile-link-linkedin"
              className="input"
              type="url"
              value={draft.profileLinks?.linkedin ?? ""}
              onChange={(e) => setProfileLink("linkedin", e.target.value)}
              onBlur={() => commitProfileLink("linkedin")}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              placeholder="https://www.linkedin.com/in/your-name/"
            />
          </div>
          <div>
            <label className="label" htmlFor="profile-link-indeed">Indeed profile URL</label>
            <input
              id="profile-link-indeed"
              className="input"
              type="url"
              value={draft.profileLinks?.indeed ?? ""}
              onChange={(e) => setProfileLink("indeed", e.target.value)}
              onBlur={() => commitProfileLink("indeed")}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              placeholder="https://www.indeed.com/profile/…"
            />
          </div>
        </div>
        <div className="mt-3 flex min-h-4 items-center gap-1.5 text-[11px]" aria-live="polite">
          {linkStatus === "saving" && (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-accent-400" />
              <span className="text-slate-400">Saving profile links…</span>
            </>
          )}
          {linkStatus === "saved" && (
            <>
              <CheckCircle2 className="h-3 w-3 text-mint-400" />
              <span className="text-mint-400">Profile links saved on this computer.</span>
            </>
          )}
          {linkStatus === "error" && (
            <>
              <AlertCircle className="h-3 w-3 shrink-0 text-rose-400" />
              <span className="text-rose-300">Could not save profile links: {linkError}</span>
            </>
          )}
          {linkStatus === "idle" && <span className="text-slate-500">Profile links save automatically as you type.</span>}
        </div>
        <p className="mt-1 text-[11px] text-slate-500">A bare address like linkedin.com/in/your-name is saved with https://. If no LinkedIn URL is entered here, the app uses one found in an imported LinkedIn profile when available.</p>
      </Card>

      {!staticMode && onUpdate && (
        <Card className="mt-6 p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><RefreshCw className="h-4 w-4 text-accent-400" /> Software updates</h2>
          <p className="muted mt-1.5 text-xs">
            Pull the latest version from this project's Git remote, or from the published source when this folder was installed from a ZIP. Dependencies are synchronized on every check, so packages are current on any device. Git updates are fast-forward only and are skipped when you have uncommitted changes or local commits. Private data and local settings are never sent or replaced.
          </p>
          <div className="mt-5">
            <button
              className="btn-ghost text-xs"
              disabled={updating}
              onClick={async () => {
                setUpdating(true);
                setUpdateMessage("");
                try {
                  const result = await onUpdate();
                  setUpdateMessage(result.output || "Update check finished.");
                  if (result.changed) window.setTimeout(() => window.location.reload(), 1200);
                } catch (error) {
                  setUpdateMessage(error instanceof Error ? error.message : "Could not check for updates.");
                } finally {
                  setUpdating(false);
                }
              }}
            >
              {updating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Pull latest version
            </button>
          </div>
          {updateMessage && <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-ink-950/60 p-3 text-[11px] text-slate-400">{updateMessage}</pre>}
          <p className="mt-3 text-[11px] text-slate-500">When files change, the page reloads automatically. Restart the launcher only if a dependency was replaced.</p>
        </Card>
      )}

      <Card className="mt-6 p-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Search className="h-4 w-4 text-accent-400" /> Job title discovery</h2>
        <p className="muted mt-1.5 text-xs">
          {staticMode
            ? "Public feeds are unavailable in the browser-only build. These settings are kept for a future server build; the Job titles tab derives suggestions from your saved descriptions instead."
            : <>Enable public feeds, then use the <span className="text-slate-200">Job titles</span> tab to refresh. Fetches are manual and cached for 24 hours. Only compact listing metadata is stored.</>}
        </p>

        {!staticMode && (
          <label className="mt-4 flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={discovery.jobBoardSearchEnabled !== false}
              onChange={(e) => setDiscovery({ jobBoardSearchEnabled: e.target.checked })}
              className="h-4 w-4 accent-sky-400"
            />
            Enable job board searching (public feeds). Turn off to use resume-based career leads only.
          </label>
        )}

        <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {JOB_SOURCE_IDS.map((id) => {
            const meta = JOB_SOURCE_META[id];
            const enabled = discovery.enabledSources.includes(id);
            return (
              <label
                key={id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  enabled ? "border-accent-500/25 bg-accent-500/[0.05]" : "border-white/[0.07] bg-white/[0.02] hover:border-white/15"
                }`}
              >
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={() => toggleSource(id)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-sky-400"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-100">
                    {meta.label}
                    {meta.requiresKey && <KeyRound className="h-3 w-3 text-amber-400" />}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">{meta.description}</span>
                </span>
              </label>
            );
          })}
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-3">
          <div>
            <label className="label" htmlFor="discovery-greenhouseBoards">Greenhouse board tokens</label>
            <input
              id="discovery-greenhouseBoards"
              className="input"
              value={listText.greenhouseBoards}
              onChange={(e) => setListRaw("greenhouseBoards", e.target.value)}
              onBlur={() => commitList("greenhouseBoards")}
              placeholder="stripe, figma"
              autoComplete="off"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              The subdomain in a Greenhouse careers URL. {sanitizeList(listText.greenhouseBoards, "greenhouseBoards").length}/{LIST_LIMITS.greenhouseBoards.maxItems} used.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="discovery-leverBoards">Lever board tokens</label>
            <input
              id="discovery-leverBoards"
              className="input"
              value={listText.leverBoards}
              onChange={(e) => setListRaw("leverBoards", e.target.value)}
              onBlur={() => commitList("leverBoards")}
              placeholder="company-name"
              autoComplete="off"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              The company slug in a Lever careers URL. {sanitizeList(listText.leverBoards, "leverBoards").length}/{LIST_LIMITS.leverBoards.maxItems} used.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="discovery-locationTerms">Location terms (optional)</label>
            <input
              id="discovery-locationTerms"
              className="input"
              value={listText.locationTerms}
              onChange={(e) => setListRaw("locationTerms", e.target.value)}
              onBlur={() => commitList("locationTerms")}
              placeholder="remote, new york, us"
              autoComplete="off"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Only listings matching these terms are ranked. {sanitizeList(listText.locationTerms, "locationTerms").length}/{LIST_LIMITS.locationTerms.maxItems} used.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-4">
          <div>
            <label className="label">Max listings per source</label>
            <input
              className="input"
              type="number"
              min={20}
              max={200}
              value={discovery.maxJobsPerSource}
              onChange={(e) => setDiscovery({ maxJobsPerSource: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label">Adzuna app ID</label>
            <input className="input" value={discovery.adzunaAppId} onChange={(e) => setDiscovery({ adzunaAppId: e.target.value })} placeholder="optional" />
          </div>
          <div>
            <label className="label">Adzuna API key</label>
            <input type="password" className="input" value={discovery.adzunaApiKey} onChange={(e) => setDiscovery({ adzunaApiKey: e.target.value })} placeholder="optional" />
          </div>
          <div>
            <label className="label">Adzuna country</label>
            <input className="input uppercase" maxLength={2} value={discovery.adzunaCountry} onChange={(e) => setDiscovery({ adzunaCountry: e.target.value })} placeholder="us" />
          </div>
        </div>

        <div className="mt-5 max-w-xl">
          <label className="label">USAJOBS API key</label>
          <input type="password" className="input" value={discovery.usajobsApiKey} onChange={(e) => setDiscovery({ usajobsApiKey: e.target.value })} placeholder="optional" />
        </div>

        <div className="mt-5">
          <label className="label" htmlFor="discovery-career-targets">Target company career links (optional)</label>
          <textarea
            id="discovery-career-targets"
            className="input min-h-[110px] font-mono text-xs leading-5"
            value={careerTargetsText}
            onChange={(e) => setCareerTargetsText(e.target.value)}
            onBlur={() =>
              setDiscovery({
                careerTargets: mergeCareerTargets(
                  (settings.jobDiscovery ?? DEFAULT_JOB_DISCOVERY_SETTINGS).careerTargets ?? [],
                  parseCareerTargets(careerTargetsText),
                ),
              })
            }
            placeholder={"Acme Corp | https://acme.com/careers\nhttps://boards.greenhouse.io/example"}
          />
          <p className="mt-1 text-[11px] text-slate-500">One per line: <span className="text-slate-400">Company Name | https://...</span>. Saved locally and shown as redirect links in Job titles. Use the Find careers button there to scan a site&apos;s homepage, robots.txt, and sitemap; this field itself never probes.</p>
        </div>

        <div className="mt-5 flex gap-3 rounded-xl border border-mint-500/20 bg-mint-500/[0.05] p-3.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint-400" />
          <p className="text-[11px] leading-relaxed text-mint-100/70">
            Your name, email, phone, and full resume text are never sent to job sources. Key-based APIs receive only short resume-derived search keywords (for example, “role keyword tool keyword”). Public feeds receive no profile data at all.
          </p>
        </div>
      </Card>

      {staticMode && (onExportBackup || onImportBackup || onClearLocalData) && (
        <Card className="mt-6 p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Download className="h-4 w-4 text-accent-400" /> Local workspace backup</h2>
          <p className="muted mt-1.5 text-xs">
            Export profiles, jobs, ATS checks, and settings as JSON. The file contains private resume text, so store it somewhere safe. API keys are never included.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {onExportBackup && (
              <button
                className="btn-primary text-xs"
                disabled={backupBusy}
                onClick={async () => {
                  setBackupBusy(true);
                  try { await onExportBackup(); setBackupMessage("Backup downloaded."); }
                  catch (error) { setBackupMessage(error instanceof Error ? error.message : "Could not export backup."); }
                  finally { setBackupBusy(false); }
                }}
              >
                <Download className="h-4 w-4" /> Export JSON
              </button>
            )}
            {onImportBackup && (
              <>
                <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" onChange={(event) => void restoreBackup(event)} />
                <button className="btn-ghost text-xs" disabled={backupBusy} onClick={() => fileInput.current?.click()}>
                  {backupBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Restore JSON
                </button>
              </>
            )}
            {onClearLocalData && (
              <button
                className="btn-ghost text-xs text-rose-300/80 hover:text-rose-300"
                disabled={backupBusy}
                onClick={() => {
                  if (window.confirm("Delete all data stored in this browser? Export a backup first if you want to keep it.")) {
                    void onClearLocalData().then(() => setBackupMessage("Local data deleted."));
                  }
                }}
              >
                <Trash2 className="h-4 w-4" /> Delete local data
              </button>
            )}
          </div>
          {backupMessage && <p className="mt-3 text-[11px] text-slate-400">{backupMessage}</p>}
        </Card>
      )}
    </>
  );
}
