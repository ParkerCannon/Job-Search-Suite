"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock3,
  Compass,
  DollarSign,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  XCircle,
} from "lucide-react";
import { buildRecommendations, filterJobListings, hasActiveTitleFilters } from "@/lib/titles/rank";
import {
  MAX_COMPANY_LINKS,
  buildCareerShortcuts,
  formatCompanyLinks,
  mergeCareerTargets,
  normalizeCompanyUrl,
  parseCompanyLinks,
} from "@/lib/titles/careerLinks";
import {
  EMPTY_TITLE_FILTERS,
  SENIORITY_LEVELS,
  SENIORITY_LABELS,
  type CareerTarget,
  type CareerTargetLink,
  type JobSourceId,
  type StoredProfile,
  type TitleFilters,
  type TitleRecommendation,
  type TitlesPayload,
} from "@/lib/types";
import { Card, EmptyState, SectionHeader, Stat } from "./ui";

type Props = {
  data: TitlesPayload | null;
  profiles: Record<string, StoredProfile | null>;
  busy: string | null;
  onRefresh: () => Promise<void>;
  onClear: () => Promise<void>;
  onNavigateSettings: () => void;
  onNavigateProfile: () => void;
  onNavigateJobs?: () => void;
  staticMode?: boolean;
  jobBoardSearchEnabled: boolean;
  onToggleJobBoardSearch: (enabled: boolean) => Promise<void> | void;
  careerTargets: CareerTarget[];
  onSaveCareerTargets: (targets: CareerTarget[]) => Promise<boolean | void>;
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatPay(value: number | null): string {
  if (value === null) return "";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function sourceLabel(data: TitlesPayload | null, id: JobSourceId): string {
  return data?.sources.find((source) => source.id === id)?.label ?? id;
}

export default function TitleRecommendations({
  data,
  profiles,
  busy,
  onRefresh,
  onClear,
  onNavigateSettings,
  onNavigateProfile,
  onNavigateJobs,
  staticMode = false,
  jobBoardSearchEnabled,
  onToggleJobBoardSearch,
  careerTargets,
  onSaveCareerTargets,
}: Props) {
  const profileReady = Boolean(
    profiles.active?.profile?.name ||
      profiles.active?.profile?.experience?.length ||
      profiles.active?.profile?.skills?.some((group) => group.items.length),
  );
  const refreshing = busy === "titles";
  const clearing = busy === "titles-clear";
  const usableSources = data?.sources.filter((source) => source.enabled && source.configured) ?? [];
  const failedSources = data?.status.sourceStatuses.filter((status) => !status.ok) ?? [];
  const stale = Boolean(data?.status.stale);

  const [filters, setFilters] = useState<TitleFilters>({ ...EMPTY_TITLE_FILTERS });
  const [electronScan, setElectronScan] = useState(false);
  const canScanCareers = !staticMode || electronScan;
  useEffect(() => {
    if (!staticMode) return;
    if (typeof window !== "undefined" && window.jobSearchSuite?.canDiscoverCareers) {
      setElectronScan(true);
    }
  }, [staticMode]);
  const filteredListings = useMemo(
    () => filterJobListings(data?.listings ?? [], filters),
    [data?.listings, filters],
  );
  const filteredRecommendations = useMemo(
    () => buildRecommendations(filteredListings),
    [filteredListings],
  );
  const filtersActive = hasActiveTitleFilters(filters);
  const resetFilters = () => setFilters({ ...EMPTY_TITLE_FILTERS });
  const setNumberFilter = (key: "minPay" | "maxPay", value: string) =>
    setFilters((current) => ({ ...current, [key]: value.trim() === "" ? null : Number(value) }));

  return (
    <>
      <SectionHeader
        eyebrow="Job titles"
        title="Find titles worth searching for."
        description={staticMode
          ? canScanCareers
            ? "This offline build never contacts a job feed. Save job descriptions and rebuild suggestions from them; company career pages are scanned only when you press Find careers."
            : "This browser-only build never contacts a job feed. Save job descriptions and rebuild suggestions from their titles plus your working profile."
          : jobBoardSearchEnabled
            ? "Compare your working resume against current public job feeds and see the roles that repeat most often for your background. Nothing from your profile text is sent to the keyless feeds."
            : "Job board searching is off. Career leads below are generated locally from your working resume (no feed fetching). Company site scans only run when you press Find careers."}
        action={
          <div className="flex flex-wrap gap-2">
            {!staticMode && (
              <label className="btn-ghost cursor-pointer text-xs">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-sky-400"
                  checked={jobBoardSearchEnabled}
                  onChange={(e) => void onToggleJobBoardSearch(e.target.checked)}
                />
                Job board searching
              </label>
            )}
            <button
              className="btn-ghost text-xs"
              disabled={clearing || !data?.totalListings}
              onClick={() => {
                if (window.confirm("Delete all cached job listings and refresh history? This cannot be undone.")) {
                  void onClear();
                }
              }}
            >
              {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Clear cache
            </button>
            <button
              className="btn-primary text-xs"
              disabled={refreshing || !profileReady || (!staticMode && jobBoardSearchEnabled && usableSources.length === 0)}
              onClick={() => void onRefresh()}
              title={!profileReady ? "Import a resume first" : !staticMode && jobBoardSearchEnabled && usableSources.length === 0 ? "Enable a source in Settings" : staticMode ? "Rebuild from saved jobs" : jobBoardSearchEnabled ? "Fetch current listings" : "Refresh local career leads"}
            >
              {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {refreshing ? "Rebuilding…" : staticMode ? "Rebuild suggestions" : jobBoardSearchEnabled ? "Refresh titles" : "Refresh leads"}
            </button>
          </div>
        }
      />

      {!data ? (
        <Card className="p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-accent-400" /></Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat
              label="Recommended titles"
              value={filteredRecommendations.length}
              hint={filtersActive ? "Matches current filters" : "Grouped from current listings"}
            />
            <Stat
              label="Listings scanned"
              value={filteredListings.length}
              hint={filtersActive ? `of ${data.totalListings} cached listings` : "Compact metadata only"}
            />
            <Stat
              label="Cache"
              value={data.status.lastRefreshedAt ? (stale ? "Stale" : "Fresh") : "Empty"}
              hint={data.status.lastRefreshedAt ? `Updated ${formatDate(data.status.lastRefreshedAt)}` : "Not refreshed yet"}
              tone={stale ? "warn" : "good"}
            />
          </div>

          {stale && (
            <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-xs text-amber-100/80">
              <Clock3 className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="flex-1">{data.status.staleReason}</span>
              {(profileReady && staticMode) || (profileReady && usableSources.length > 0) ? (
                <button className="btn-ghost px-3 py-1.5 text-[11px]" onClick={() => void onRefresh()}>
                  {staticMode ? "Rebuild now" : "Refresh now"}
                </button>
              ) : null}
            </div>
          )}

          {data.status.message && (
            <div className={`mt-3 flex items-start gap-3 rounded-xl border px-4 py-3 text-xs ${
              data.status.state === "error"
                ? "border-rose-500/20 bg-rose-500/[0.06] text-rose-100/80"
                : "border-white/10 bg-white/[0.02] text-slate-400"
            }`}>
              {data.status.state === "error" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint-400" />}
              <span>{data.status.message}</span>
            </div>
          )}

          <Card className="mt-5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <SlidersHorizontal className="h-4 w-4 text-accent-400" /> Filter recommendations
              </h2>
              <button
                className="btn-ghost px-3 py-1.5 text-[11px]"
                disabled={!filtersActive}
                onClick={resetFilters}
              >
                Reset filters
              </button>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div>
                <label className="label">Location</label>
                <input
                  className="input"
                  value={filters.location}
                  onChange={(event) => setFilters((current) => ({ ...current, location: event.target.value }))}
                  placeholder="USA, New York, Remote"
                />
              </div>
              <div>
                <label className="label">Seniority</label>
                <select
                  className="input"
                  style={{ colorScheme: "dark" }}
                  value={filters.seniority}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      seniority: event.target.value as TitleFilters["seniority"],
                    }))
                  }
                >
                  <option value="all">All levels</option>
                  {SENIORITY_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {SENIORITY_LABELS[level]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Minimum pay / year</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step={5000}
                  value={filters.minPay ?? ""}
                  onChange={(event) => setNumberFilter("minPay", event.target.value)}
                  placeholder="No minimum"
                />
              </div>
              <div>
                <label className="label">Maximum pay / year</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step={5000}
                  value={filters.maxPay ?? ""}
                  onChange={(event) => setNumberFilter("maxPay", event.target.value)}
                  placeholder="No maximum"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-[11px] text-slate-400">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-white/20 bg-ink-900 accent-accent-500"
                  checked={filters.includeUnknownPay}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, includeUnknownPay: event.target.checked }))
                  }
                />
                Include listings without pay data
              </label>
              <p className="text-[11px] text-slate-500">
                Hourly, daily, weekly, and monthly pay is annualized for comparison.
              </p>
            </div>

            {filtersActive && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Active</span>
                {filters.location.trim() && (
                  <span className="chip border-accent-500/20 bg-accent-500/[0.07] text-[11px] text-accent-300/90">
                    Location: {filters.location.trim()}
                  </span>
                )}
                {filters.seniority !== "all" && (
                  <span className="chip border-accent-500/20 bg-accent-500/[0.07] text-[11px] text-accent-300/90">
                    {SENIORITY_LABELS[filters.seniority]}
                  </span>
                )}
                {filters.minPay !== null && (
                  <span className="chip border-accent-500/20 bg-accent-500/[0.07] text-[11px] text-accent-300/90">
                    <DollarSign className="h-3 w-3" /> {formatPay(filters.minPay)}+
                  </span>
                )}
                {filters.maxPay !== null && (
                  <span className="chip border-accent-500/20 bg-accent-500/[0.07] text-[11px] text-accent-300/90">
                    <DollarSign className="h-3 w-3" /> Up to {formatPay(filters.maxPay)}
                  </span>
                )}
                {filters.includeUnknownPay && (
                  <span className="chip border-white/10 bg-white/[0.03] text-[11px] text-slate-400">
                    Unknown pay included
                  </span>
                )}
                <span className="ml-auto text-[11px] text-slate-400">
                  {filteredListings.length} of {data.totalListings} listings · {filteredRecommendations.length} recommendations
                </span>
              </div>
            )}
          </Card>

          <CompanyLinksCard
            targets={careerTargets}
            busy={busy}
            canScanCareers={canScanCareers}
            onSave={onSaveCareerTargets}
          />

          <CareerLeadsCard leads={data.careerLeads ?? []} onNavigateSettings={onNavigateSettings} onNavigateProfile={onNavigateProfile} />

          {staticMode ? (
            <Card className="mt-5 p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Compass className="h-4 w-4 text-accent-400" />{" "}
                {canScanCareers ? "Local-first suggestions" : "Local-only suggestions"}
              </h2>
              <p className="muted mt-2 text-xs">
                {canScanCareers
                  ? "No job feed is contacted in this build. Titles come from job descriptions saved here and the profile you edit here. Only a company scan you start with Find careers leaves this machine."
                  : "No network requests are made in this build. Titles come from job descriptions saved in this browser and the profile you edit here. Use Settings to export a private JSON backup."}
              </p>
            </Card>
          ) : (
            <Card className="mt-5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Compass className="h-4 w-4 text-accent-400" /> Sources
                </h2>
                <button className="btn-ghost px-3 py-1.5 text-[11px]" onClick={onNavigateSettings}>
                  Configure sources
                </button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {data.sources.map((source) => {
                  const live = source.enabled && source.configured;
                  const failed = failedSources.some((status) => status.source === source.id && !status.ok);
                  return (
                    <a
                      key={source.id}
                      href={source.attributionUrl}
                      target="_blank"
                      rel="noreferrer"
                      title={source.reason}
                      className={`chip transition hover:border-white/25 ${
                        live
                          ? failed
                            ? "border-amber-500/25 bg-amber-500/[0.06] text-amber-200/80"
                            : "border-mint-500/20 bg-mint-500/[0.06] text-mint-400"
                          : "border-white/[0.07] bg-white/[0.02] text-slate-500"
                      }`}
                    >
                      {source.requiresKey ? <KeyRound className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                      {source.label}
                      <span className="opacity-60">{live ? (failed ? "partial" : "on") : "off"}</span>
                    </a>
                  );
                })}
              </div>
            </Card>
          )}

          {!profileReady ? (
            <div className="mt-6">
              <EmptyState
                icon={<Search className="h-6 w-6" />}
                title="No working resume yet"
                description="Import a resume or edit your working profile first. Titles and keywords from that profile drive the recommendations."
                action={<button className="btn-primary text-xs" onClick={onNavigateProfile}>Open Profile</button>}
              />
            </div>
          ) : !staticMode && jobBoardSearchEnabled && usableSources.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                icon={<KeyRound className="h-6 w-6" />}
                title="No job sources ready"
                description="Enable a public feed or add an API key in Settings, then refresh. Greenhouse and Lever also need at least one company board token. Or turn off job board searching to use resume-based career leads only."
                action={<button className="btn-primary text-xs" onClick={onNavigateSettings}>Open Settings</button>}
              />
            </div>
          ) : staticMode && !data.totalListings ? (
            <div className="mt-6">
              <EmptyState
                icon={<Search className="h-6 w-6" />}
                title="No saved job descriptions"
                description="Paste and save a job description first. This browser-only build derives title suggestions from those saved descriptions."
                action={<button className="btn-primary text-xs" onClick={() => onNavigateJobs?.()}>Open Job descriptions</button>}
              />
            </div>
          ) : filtersActive && filteredRecommendations.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                icon={<SlidersHorizontal className="h-6 w-6" />}
                title="No titles match these filters"
                description="No cached listings match the location, seniority, and pay filters you selected. Reset the filters to see all recommendations."
                action={<button className="btn-primary text-xs" onClick={resetFilters}>Reset filters</button>}
              />
            </div>
          ) : !data.recommendations.length ? (
            <div className="mt-6">
              <EmptyState
                icon={<Search className="h-6 w-6" />}
                title="No matching titles yet"
                description={staticMode
                  ? "Saved jobs were read, but none matched your profile strongly enough. Add more skills to your working profile or save another job description."
                  : data.totalListings
                    ? "Listings were read, but none matched your profile strongly enough. Add more skills to your profile or try another source."
                    : "Refresh to read current public listings, or add a source in Settings."}
                action={
                  <div className="flex gap-2">
                    <button className="btn-primary text-xs" disabled={refreshing || !profileReady} onClick={() => void onRefresh()}>{staticMode ? "Rebuild suggestions" : "Refresh titles"}</button>
                    <button className="btn-ghost text-xs" onClick={staticMode ? () => onNavigateJobs?.() : onNavigateSettings}>{staticMode ? "Job descriptions" : "Settings"}</button>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {filteredRecommendations.map((item, index) => (
                <RecommendationCard key={item.normalizedTitle} item={item} rank={index + 1} data={data} staticMode={staticMode} />
              ))}
            </div>
          )}

          <p className="mt-8 text-[11px] leading-relaxed text-slate-500">
            {staticMode
              ? canScanCareers
                ? "Everything in this build stays on this machine. No job feed is fetched; suggestions are rebuilt from your saved descriptions. Company scans only run when you press Find careers."
                : "Everything in this build stays in this browser. Nothing is fetched from a job source; suggestions are rebuilt from your saved descriptions whenever you ask."
              : "Job data is credited to each source above and linked directly to the original listing. Listings are cached locally for 24 hours and only compact metadata (title, company, location, link, source, date) is stored."}
          </p>
        </>
      )}
    </>
  );
}

function RecommendationCard({ item, rank, data, staticMode = false }: { item: TitleRecommendation; rank: number; data: TitlesPayload; staticMode?: boolean }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-500/10 text-sm font-semibold text-accent-400">
              {rank}
            </span>
            <div>
              <h2 className="text-base font-semibold text-white sm:text-lg">{item.title}</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {item.listingCount} listing{item.listingCount === 1 ? "" : "s"} · {item.sources.map((source) => sourceLabel(data, source)).join(", ")}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">{item.reason}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {item.matchedTerms.map((term) => (
              <span key={term} className="chip border-accent-500/20 bg-accent-500/[0.07] text-[11px] text-accent-300/90">
                {term}
              </span>
            ))}
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Match</p>
          <p className="mt-0.5 text-2xl font-semibold tabular-nums text-white">{item.score.toFixed(1)}</p>
          {item.latestAt && <p className="mt-1 text-[11px] text-slate-500">Newest {formatDate(item.latestAt)}</p>}
        </div>
      </div>

      <div className="mt-5 grid gap-2 border-t border-white/[0.06] pt-4 md:grid-cols-2">
        {item.samples.map((listing) => {
          const content = (
            <>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-200 group-hover:text-white">{listing.title}</p>
                <p className="mt-1 truncate text-[11px] text-slate-500">
                  {listing.company}{listing.location ? ` · ${listing.location}` : ""}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] uppercase tracking-wider text-slate-600">
                  <span>{sourceLabel(data, listing.source)} · {listing.matchScore.toFixed(1)} match</span>
                  {listing.seniority !== "unknown" && (
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-slate-400">
                      {SENIORITY_LABELS[listing.seniority]}
                    </span>
                  )}
                  {listing.salaryText && (
                    <span className="normal-case tracking-normal text-slate-400">{listing.salaryText}</span>
                  )}
                </div>
              </div>
              {!staticMode && <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-600 group-hover:text-accent-400" />}
            </>
          );
          const className = "group flex min-w-0 items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 transition hover:border-accent-500/25 hover:bg-accent-500/[0.04]";
          return staticMode ? (
            <div key={listing.id} className={className}>{content}</div>
          ) : (
            <a key={listing.id} href={listing.url} target="_blank" rel="noreferrer" className={className}>{content}</a>
          );
        })}
      </div>
    </Card>
  );
}

function formatScanDate(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

type DiscoveryPayload = {
  links?: unknown;
  checkedAt?: unknown;
  error?: unknown;
};

/**
 * In the local server build this calls our own API route. In the packaged
 * Electron app the renderer is sandboxed, so the preload bridge hands the
 * request to the main process instead.
 */
async function requestCareerDiscovery(url: string): Promise<DiscoveryPayload> {
  const bridge = typeof window === "undefined" ? undefined : window.jobSearchSuite;
  if (bridge?.discoverCareers) {
    const result = await bridge.discoverCareers(url);
    return result && typeof result === "object" ? (result as DiscoveryPayload) : {};
  }

  const response = await fetch("/api/careers/discover", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const payload = (await response.json().catch(() => ({}))) as DiscoveryPayload;
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : "Could not scan that site.");
  }
  return payload;
}

function CompanyLinksCard({
  targets,
  busy,
  canScanCareers,
  onSave,
}: {
  targets: CareerTarget[];
  busy: string | null;
  canScanCareers: boolean;
  onSave: (targets: CareerTarget[]) => Promise<boolean | void>;
}) {
  const [text, setText] = useState(() => formatCompanyLinks(targets));
  const [status, setStatus] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState<string | null>(null);
  const [scanErrors, setScanErrors] = useState<Record<string, string>>({});
  const shortcuts = useMemo(() => buildCareerShortcuts(targets), [targets]);
  const working = saving || busy === "settings";

  // Keep the textarea in sync when links are added from Settings elsewhere,
  // without overwriting anything the user is currently typing.
  useEffect(() => {
    const activeId = typeof document === "undefined" ? "" : document.activeElement?.id;
    if (activeId === "company-links-input") return;
    setText((current) => {
      const currentUrls = parseCompanyLinks(current).targets.map((target) => target.url);
      const nextUrls = targets.map((target) => normalizeCompanyUrl(target.url) ?? target.url);
      const same = currentUrls.length === nextUrls.length && currentUrls.every((url, index) => url === nextUrls[index]);
      return same ? current : formatCompanyLinks(targets);
    });
  }, [targets]);

  const save = async () => {
    const parsed = parseCompanyLinks(text);
    const merged = mergeCareerTargets(targets, parsed.targets);

    setSaving(true);
    try {
      const ok = await onSave(merged);
      if (ok === false) {
        setStatus({ tone: "error", text: "Could not save these links." });
        return;
      }
      setText(formatCompanyLinks(merged));
      const notes: string[] = [];
      if (merged.length) notes.push(`${merged.length} company link${merged.length === 1 ? "" : "s"} saved.`);
      else notes.push("No company links saved.");
      if (parsed.invalid.length) {
        notes.push(`${parsed.invalid.length} line${parsed.invalid.length === 1 ? " was" : "s were"} skipped (use a company website URL, not a job board or social link).`);
      }
      if (parsed.truncated) notes.push(`Only the first ${MAX_COMPANY_LINKS} links are kept.`);
      setStatus({ tone: parsed.invalid.length || parsed.truncated ? "warn" : "ok", text: notes.join(" ") });
    } catch (error) {
      setStatus({ tone: "error", text: error instanceof Error ? error.message : "Could not save these links." });
    } finally {
      setSaving(false);
    }
  };

  const scan = async (target: CareerTarget) => {
    if (!canScanCareers) return;
    setScanning(target.id);
    setScanErrors((current) => {
      const next = { ...current };
      delete next[target.id];
      return next;
    });
    setStatus(null);

    try {
      const payload = await requestCareerDiscovery(target.url);
      if (typeof payload.error === "string" && !Array.isArray(payload.links)) {
        throw new Error(payload.error);
      }

      const links: CareerTargetLink[] = [];
      if (Array.isArray(payload.links)) {
        for (const raw of payload.links) {
          const row = (raw ?? {}) as Record<string, unknown>;
          if (typeof row.url !== "string" || !/^https?:\/\//i.test(row.url)) continue;
          const link: CareerTargetLink = {
            label: typeof row.label === "string" && row.label.trim() ? row.label.trim().slice(0, 80) : "Careers",
            url: row.url,
            verified: row.verified === true,
          };
          if (typeof row.source === "string" && row.source.trim()) link.source = row.source.trim().slice(0, 60);
          links.push(link);
        }
      }

      const name = target.name || target.url;
      if (!links.length) {
        const message = typeof payload.error === "string" && payload.error ? payload.error : "No careers page found.";
        setScanErrors((current) => ({ ...current, [target.id]: message }));
        setStatus({ tone: "warn", text: `${name}: ${message}` });
        return;
      }

      const checkedAt =
        typeof payload.checkedAt === "string" && !Number.isNaN(new Date(payload.checkedAt).getTime())
          ? payload.checkedAt
          : new Date().toISOString();
      const updated = targets.map((item) =>
        item.id === target.id
          ? { ...item, careerUrl: links[0].url, careerLinks: links, careerCheckedAt: checkedAt }
          : item,
      );

      const ok = await onSave(updated);
      if (ok === false) {
        setStatus({ tone: "error", text: "The scan worked, but the result could not be saved." });
        return;
      }
      setStatus({
        tone: "ok",
        text: `Found ${links.length} careers link${links.length === 1 ? "" : "s"} for ${name}.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not scan that site.";
      setScanErrors((current) => ({ ...current, [target.id]: message }));
      setStatus({ tone: "error", text: `${target.name || target.url}: ${message}` });
    } finally {
      setScanning(null);
    }
  };

  const remove = async (id: string) => {
    const next = targets.filter((target) => target.id !== id);
    setSaving(true);
    try {
      const ok = await onSave(next);
      setStatus(
        ok === false
          ? { tone: "error", text: "Could not remove that link." }
          : { tone: "ok", text: "Company link removed." },
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="mt-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Building2 className="h-4 w-4 text-accent-400" /> Company career pages
        </h2>
        <span className="text-[11px] text-slate-500">
          {targets.length} saved
        </span>
      </div>
      <p className="muted mt-2 text-xs">
        Paste company website links, one per line (optionally <span className="text-slate-300">Company | https://...</span>).
        Up to {MAX_COMPANY_LINKS} links are kept.{" "}
        {canScanCareers ? (
          <>
            Use <span className="text-slate-300">Find careers</span> to scan that company&apos;s homepage,{" "}
            <span className="text-slate-300">robots.txt</span>, and sitemap for a careers page or ATS. Only the company
            URL is sent — no resume or profile data.
          </>
        ) : (
          <>Career links are guessed locally from the domain; this browser-only build never contacts the site.</>
        )}{" "}
        This is the same saved list as Settings → Target company career links.
      </p>

      <div className="mt-3">
        <textarea
          id="company-links-input"
          className="input min-h-[104px] font-mono text-xs leading-5"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setStatus(null);
          }}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              void save();
            }
          }}
          placeholder={"Acme Corp | https://acme.com\nhttps://example.com"}
          spellCheck={false}
          autoComplete="off"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn-primary text-xs" onClick={() => void save()} disabled={working}>
          {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save company links
        </button>
        {targets.length > 0 && (
          <button
            className="btn-ghost text-xs"
            onClick={() => {
              setText(formatCompanyLinks(targets));
              setStatus(null);
            }}
            disabled={working}
          >
            Reset
          </button>
        )}
        <span className="text-[11px] text-slate-500">Ctrl+Enter saves.</span>
      </div>

      {status && (
        <p
          className={`mt-2 text-[11px] ${
            status.tone === "error"
              ? "text-rose-300"
              : status.tone === "warn"
                ? "text-amber-300"
                : "text-emerald-300"
          }`}
        >
          {status.text}
        </p>
      )}

      {shortcuts.length > 0 && (
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {shortcuts.map((shortcut) => {
            const target = targets.find((item) => item.id === shortcut.id);
            const scanError = scanErrors[shortcut.id];
            const isScanning = scanning === shortcut.id;
            return (
              <div
                key={shortcut.id}
                className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-200">{shortcut.company}</p>
                    <a
                      href={shortcut.homeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-0.5 block truncate text-[11px] text-slate-500 hover:text-slate-300"
                    >
                      {shortcut.host}
                    </a>
                  </div>
                  <button
                    className="rounded-md p-1 text-slate-500 hover:bg-white/5 hover:text-rose-300"
                    title={`Remove ${shortcut.company}`}
                    aria-label={`Remove ${shortcut.company}`}
                    onClick={() => void remove(shortcut.id)}
                    disabled={working}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {canScanCareers && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <button
                      className="btn-ghost px-2 py-0.5 text-[10px]"
                      onClick={() => target && void scan(target)}
                      disabled={working || !target || Boolean(scanning)}
                      title={shortcut.discovered ? "Scan this site again" : "Scan this company's site for a careers page"}
                    >
                      {isScanning ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                      {isScanning ? "Scanning" : shortcut.discovered ? "Re-scan" : "Find careers"}
                    </button>
                    {shortcut.discovered && shortcut.checkedAt && (
                      <span className={`text-[10px] ${shortcut.stale ? "text-amber-300/80" : "text-slate-500"}`}>
                        {shortcut.stale
                          ? `Scanned ${formatScanDate(shortcut.checkedAt)} · over a week old`
                          : `Scanned ${formatScanDate(shortcut.checkedAt)}`}
                      </span>
                    )}
                  </div>
                )}

                {scanError && (
                  <p className="mt-1.5 text-[10px] leading-relaxed text-amber-300/90">
                    Couldn&apos;t scan — {shortcut.discovered ? "still showing the last saved scan." : "showing guessed links."}{" "}
                    {scanError}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {shortcut.links.map((link, index) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className={`${index === 0 ? "btn-primary" : "btn-ghost"} px-2.5 py-1 text-[11px]`}
                    >
                      {link.label}
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function CareerLeadsCard({ leads, onNavigateSettings, onNavigateProfile }: { leads: import("@/lib/types").CareerLead[]; onNavigateSettings: () => void; onNavigateProfile: () => void }) {
  return (
    <Card className="mt-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Compass className="h-4 w-4 text-accent-400" /> Career leads (from your resume)
        </h2>
        <div className="flex gap-2">
          <button className="btn-ghost px-3 py-1.5 text-[11px]" onClick={onNavigateProfile}>Edit resume</button>
          <button className="btn-ghost px-3 py-1.5 text-[11px]" onClick={onNavigateSettings}>Target companies</button>
        </div>
      </div>
      <p className="muted mt-2 text-xs">
        Generated locally from your working resume and saved target companies. Target-company links use the last saved
        scan when available; otherwise the app guesses a career path without contacting the site.
      </p>
      {leads.length === 0 ? (
        <p className="mt-4 text-xs text-slate-500">No leads yet. Add a target role, skills, experience, or target company URLs in Settings.</p>
      ) : (
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {leads.map((lead) => (
            <a
              key={lead.id}
              href={lead.url}
              target="_blank"
              rel="noreferrer"
              className="group flex min-w-0 items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 transition hover:border-accent-500/25 hover:bg-accent-500/[0.04]"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-200 group-hover:text-white">{lead.company}</p>
                <p className="mt-1 truncate text-[11px] text-slate-400">{lead.title}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-500">{lead.reason}</p>
              </div>
              <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-600 group-hover:text-accent-400" />
            </a>
          ))}
        </div>
      )}
    </Card>
  );
}
