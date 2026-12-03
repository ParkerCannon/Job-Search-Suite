"use client";

import {
  Briefcase,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Info,
  Link2,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  bulletItemsToDescription,
  makeBulletItem,
  makeSkillItem,
  normalizeResumeSectionOrder,
  uid,
  type BulletItem,
  type Profile,
  type ProfilePdfHidden,
  type ProfileSource,
  type ResumeSectionId,
  type SkillItem,
  type StoredProfile,
} from "@/lib/types";
import {
  DragHandle,
  GroupedDragHandle,
  GroupedSortableZone,
  SortableZone,
  moveItem,
  useDragReorder,
  useGroupedDragReorder,
  type DragReorderController,
  type GroupedDragReorderController,
} from "./DragHandle";
import { Card } from "./ui";

type Props = {
  profile: Profile;
  onChange: (profile: Profile) => void;
  onReset?: (source: ProfileSource) => Promise<void>;
  profiles?: Record<string, StoredProfile | null>;
  busy?: string | null;
};

type Updater = <K extends keyof Profile>(key: K, value: Profile[K]) => void;
type GuideSection = ResumeSectionId | "basics";

const SECTION_GUIDES: Record<GuideSection, { title: string; tips: string[] }> = {
  basics: {
    title: "Basics",
    tips: [
      "Use your real name and a clear target headline that matches the role you want.",
      "Keep email, phone, and city/state professional, accurate, and consistent across applications.",
      "Add only relevant links, such as LinkedIn, portfolio, or GitHub, and make sure they work.",
    ],
  },
  summary: {
    title: "Summary",
    tips: [
      "Write 2–4 lines tailored to the target role instead of a generic objective.",
      "Lead with your role, years of experience, or key strength, then include important skills naturally.",
      "State the value you bring and the kind of problems you solve.",
    ],
  },
  experience: {
    title: "Experience",
    tips: [
      "List roles in reverse chronological order and keep titles, companies, and dates clear.",
      "Start bullets with strong action verbs and focus on results, not just responsibilities.",
      "Quantify impact where possible (%, $, time saved, scale) and prioritize bullets relevant to the job.",
    ],
  },
  education: {
    title: "Education",
    tips: [
      "Include school, degree, field of study, and dates in a clear, consistent format.",
      "Add coursework, honors, or activities only when they support the target role or early-career experience.",
      "Keep details concise and avoid repeating information already covered elsewhere.",
    ],
  },
  skills: {
    title: "Skills",
    tips: [
      "Group related skills so recruiters can scan them quickly.",
      "Prioritize job-description keywords you can honestly support with experience.",
      "Use standard skill names and avoid cluttering the section with outdated or irrelevant tools.",
    ],
  },
  certifications: {
    title: "Certifications",
    tips: [
      "Include certification name, issuer, and date; add a credential ID when it helps verify the credential.",
      "List certifications that are relevant, current, or required for the target role.",
      "If a certification expires or is in progress, make its status clear.",
    ],
  },
  projects: {
    title: "Projects",
    tips: [
      "Describe what you built, your role, and the tools or technologies you used.",
      "Highlight the outcome, impact, or problem solved, not just the project title.",
      "Include a link when it adds credibility, such as a live demo, case study, or repository.",
    ],
  },
};

function isSectionHidden(profile: Profile, id: ResumeSectionId): boolean {
  return profile.pdfHidden?.sections?.[id] === true;
}

function setSectionHidden(profile: Profile, id: ResumeSectionId, hidden: boolean, update: Updater) {
  const pdfHidden: ProfilePdfHidden = { ...(profile.pdfHidden ?? {}) };
  const sections = { ...(pdfHidden.sections ?? {}) };
  if (hidden) sections[id] = true;
  else delete sections[id];
  pdfHidden.sections = Object.keys(sections).length ? sections : undefined;
  const next = { ...pdfHidden };
  if (!next.sections) delete next.sections;
  update("pdfHidden", Object.keys(next).length ? next : undefined);
}

function setPdfFieldHidden(profile: Profile, field: keyof Omit<ProfilePdfHidden, "sections">, hidden: boolean, update: Updater) {
  const pdfHidden: ProfilePdfHidden = { ...(profile.pdfHidden ?? {}) };
  if (hidden) pdfHidden[field] = true;
  else delete pdfHidden[field];
  if (pdfHidden.sections && !Object.keys(pdfHidden.sections).length) delete pdfHidden.sections;
  update("pdfHidden", Object.keys(pdfHidden).length ? pdfHidden : undefined);
}

export default function ResumeEditor({ profile, onChange, onReset, profiles, busy }: Props) {
  const update: Updater = (key, value) => onChange({ ...profile, [key]: value });
  const sectionOrder = normalizeResumeSectionOrder(profile.sectionOrder);
  const sectionReorder = useDragReorder((from, to) =>
    update("sectionOrder", moveItem(sectionOrder, from, to)),
  );
  const linkReorder = useDragReorder((from, to) =>
    update("links", moveItem(profile.links, from, to)),
  );
  const [openGuide, setOpenGuide] = useState<GuideSection | null>(null);
  const guideRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openGuide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenGuide(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (guideRef.current && !guideRef.current.contains(event.target as Node)) {
        setOpenGuide(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [openGuide]);

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-white">Basics</h2>
            <SectionGuide
              section="basics"
              openGuide={openGuide}
              onToggle={(section) => setOpenGuide((current) => (current === section ? null : section))}
              containerRef={guideRef}
            />
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-500">
              Pinned at top
            </span>
          </div>
          {onReset && profiles && (
            <div className="flex flex-wrap gap-2">
              {profiles.imported && (
                <button className="btn-ghost text-[11px]" disabled={busy === "reset"} onClick={() => void onReset("imported")}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset from imported snapshot
                </button>
              )}
            </div>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" value={profile.name} onChange={(v) => update("name", v)} hint="Always visible in PDF" />
          <Field
            label="Headline"
            value={profile.headline}
            onChange={(v) => update("headline", v)}
            placeholder="Your headline"
            visibility={{
              hidden: profile.pdfHidden?.headline === true,
              onToggle: () => setPdfFieldHidden(profile, "headline", profile.pdfHidden?.headline !== true, update),
              label: "headline",
            }}
          />
          <Field
            label="Email"
            value={profile.email}
            onChange={(v) => update("email", v)}
            visibility={{
              hidden: profile.pdfHidden?.email === true,
              onToggle: () => setPdfFieldHidden(profile, "email", profile.pdfHidden?.email !== true, update),
              label: "email",
            }}
          />
          <Field
            label="Phone"
            value={profile.phone}
            onChange={(v) => update("phone", v)}
            visibility={{
              hidden: profile.pdfHidden?.phone === true,
              onToggle: () => setPdfFieldHidden(profile, "phone", profile.pdfHidden?.phone !== true, update),
              label: "phone",
            }}
          />
          <Field
            label="Location"
            value={profile.location}
            onChange={(v) => update("location", v)}
            visibility={{
              hidden: profile.pdfHidden?.location === true,
              onToggle: () => setPdfFieldHidden(profile, "location", profile.pdfHidden?.location !== true, update),
              label: "location",
            }}
          />
        </div>

        <div className="mt-5 border-t border-white/[0.07] pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Link2 className="h-4 w-4 text-accent-400" /> Links
              <span className="text-[10px] font-normal text-slate-500">Part of your contact details</span>
            </h3>
            <button
              className="btn-ghost text-xs"
              onClick={() => update("links", [...profile.links, { label: "", url: "" }])}
            >
              <Plus className="h-3.5 w-3.5" /> Add link
            </button>
          </div>
          {profile.links.length === 0 && <p className="muted text-xs">No links yet.</p>}
          <div className="space-y-2">
            {profile.links.map((link, i) => (
              <SortableZone key={`link-${i}`} controller={linkReorder} index={i} className="flex items-center gap-2">
                <DragHandle controller={linkReorder} index={i} count={profile.links.length} label="link" />
                <VisibilityToggle
                  hidden={link.hiddenInPdf === true}
                  onToggle={() => setLink(profile, i, { hiddenInPdf: link.hiddenInPdf ? undefined : true }, update)}
                  label={`link ${link.label || link.url || i + 1}`}
                />
                <input
                  className={`input min-w-0 flex-1 ${link.hiddenInPdf ? "opacity-50" : ""}`}
                  value={link.label}
                  onChange={(e) => setLink(profile, i, { label: e.target.value }, update)}
                  placeholder="LinkedIn"
                />
                <input
                  className={`input min-w-0 flex-[2] ${link.hiddenInPdf ? "opacity-50" : ""}`}
                  value={link.url}
                  onChange={(e) => setLink(profile, i, { url: e.target.value }, update)}
                  onBlur={(e) => setLink(profile, i, { url: normalizeUrl(e.target.value) }, update)}
                  placeholder="https://linkedin.com/in/you"
                />
                <RemoveIconButton onClick={() => update("links", profile.links.filter((_, idx) => idx !== i))} />
              </SortableZone>
            ))}
          </div>
        </div>
      </Card>

      {sectionOrder.map((sectionId, index) => (
        <SortableZone key={sectionId} controller={sectionReorder} index={index}>
          <SectionCard
            id={sectionId}
            index={index}
            count={sectionOrder.length}
            profile={profile}
            update={update}
            controller={sectionReorder}
            openGuide={openGuide}
            onToggleGuide={(section) => setOpenGuide((current) => (current === section ? null : section))}
            guideRef={guideRef}
          />
        </SortableZone>
      ))}
    </div>
  );
}

function SectionCard({
  id,
  index,
  count,
  profile,
  update,
  controller,
  openGuide,
  onToggleGuide,
  guideRef,
}: {
  id: ResumeSectionId;
  index: number;
  count: number;
  profile: Profile;
  update: Updater;
  controller: DragReorderController;
  openGuide: GuideSection | null;
  onToggleGuide: (section: GuideSection) => void;
  guideRef: React.RefObject<HTMLDivElement | null>;
}) {
  const guideProps = { openGuide, onToggleGuide, guideRef };
  switch (id) {
    case "summary":
      return (
        <Card className={`p-6 ${isSectionHidden(profile, "summary") ? "opacity-80" : ""}`}>
          <SectionHeading
            title="Summary"
            icon={<FileText className="h-4 w-4" />}
            controller={controller}
            index={index}
            count={count}
            guide="summary"
            visibility={{
              hidden: isSectionHidden(profile, "summary") || profile.pdfHidden?.summary === true,
              onToggle: () => {
                const hidden = !(isSectionHidden(profile, "summary") || profile.pdfHidden?.summary === true);
                setSectionHidden(profile, "summary", hidden, update);
                setPdfFieldHidden(profile, "summary", hidden, update);
              },
              label: "summary section",
            }}
            {...guideProps}
          />
          <TextArea
            label="Professional summary"
            value={profile.summary}
            onChange={(v) => update("summary", v)}
            rows={4}
            placeholder="A short, keyword-rich summary…"
            dimmed={isSectionHidden(profile, "summary") || profile.pdfHidden?.summary === true}
          />
        </Card>
      );
    case "experience":
      return <ExperienceSection profile={profile} update={update} controller={controller} index={index} count={count} {...guideProps} />;
    case "education":
      return <EducationSection profile={profile} update={update} controller={controller} index={index} count={count} {...guideProps} />;
    case "skills":
      return <SkillsSection profile={profile} update={update} controller={controller} index={index} count={count} {...guideProps} />;
    case "certifications":
      return <CertificationsSection profile={profile} update={update} controller={controller} index={index} count={count} {...guideProps} />;
    case "projects":
      return <ProjectsSection profile={profile} update={update} controller={controller} index={index} count={count} {...guideProps} />;
    default:
      return null;
  }
}

function SectionHeading({
  title,
  icon,
  action,
  controller,
  index,
  count,
  guide,
  openGuide,
  onToggleGuide,
  guideRef,
  visibility,
}: {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  controller: DragReorderController;
  index: number;
  count: number;
  guide: GuideSection;
  openGuide: GuideSection | null;
  onToggleGuide: (section: GuideSection) => void;
  guideRef: React.RefObject<HTMLDivElement | null>;
  visibility?: { hidden: boolean; onToggle: () => void; label: string };
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <DragHandle controller={controller} index={index} count={count} label="resume section" />
        <h2 className={`flex min-w-0 items-center gap-2 text-sm font-semibold ${visibility?.hidden ? "text-slate-400" : "text-white"}`}>
          <span className="text-accent-400">{icon}</span>
          {title}
          {visibility?.hidden && <span className="text-[10px] font-normal text-amber-400/80">(hidden in PDF)</span>}
        </h2>
        <SectionGuide section={guide} openGuide={openGuide} onToggle={onToggleGuide} containerRef={guideRef} />
        {visibility && <VisibilityToggle hidden={visibility.hidden} onToggle={visibility.onToggle} label={visibility.label} />}
      </div>
      {action}
    </div>
  );
}

type SectionComponentProps = {
  profile: Profile;
  update: Updater;
  controller: DragReorderController;
  index: number;
  count: number;
  openGuide: GuideSection | null;
  onToggleGuide: (section: GuideSection) => void;
  guideRef: React.RefObject<HTMLDivElement | null>;
};

function ExperienceSection({ profile, update, controller, index, count, openGuide, onToggleGuide, guideRef }: SectionComponentProps) {
  const reorder = useDragReorder((from, to) => update("experience", moveItem(profile.experience, from, to)));
  const hidden = isSectionHidden(profile, "experience");
  return (
    <Card className={`p-6 ${hidden ? "opacity-80" : ""}`}>
      <SectionHeading
        title="Experience"
        icon={<Briefcase className="h-4 w-4" />}
        action={
          <button
            className="btn-ghost text-xs"
            onClick={() => update("experience", [...profile.experience, { id: uid(), title: "", company: "", location: "", startDate: "", endDate: "", current: false, description: "", bullets: [makeBulletItem("")] }])}
          >
            <Plus className="h-3.5 w-3.5" /> Add role
          </button>
        }
        controller={controller}
        index={index}
        count={count}
        guide="experience"
        openGuide={openGuide}
        onToggleGuide={onToggleGuide}
        guideRef={guideRef}
        visibility={{ hidden, onToggle: () => setSectionHidden(profile, "experience", !hidden, update), label: "experience section" }}
      />
      {profile.experience.length === 0 && <p className="muted text-xs">No roles yet.</p>}
      <div className="space-y-4">
        {profile.experience.map((exp, i) => (
          <SortableZone key={exp.id} controller={reorder} index={i} className={`rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 ${exp.hiddenInPdf ? "opacity-70" : ""}`}>
            <ItemToolbar
              controller={reorder}
              index={i}
              count={profile.experience.length}
              label="experience entry"
              hidden={exp.hiddenInPdf === true}
              onToggleHidden={() => setExperience(profile, i, { hiddenInPdf: exp.hiddenInPdf ? undefined : true }, update)}
              onRemove={() => update("experience", profile.experience.filter((_, idx) => idx !== i))}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Title" value={exp.title} onChange={(v) => setExperience(profile, i, { title: v }, update)} />
              <Field label="Company" value={exp.company} onChange={(v) => setExperience(profile, i, { company: v }, update)} />
              <Field label="Location" value={exp.location} onChange={(v) => setExperience(profile, i, { location: v }, update)} />
              <Field label="Start date" value={exp.startDate} onChange={(v) => setExperience(profile, i, { startDate: v }, update)} placeholder="Mon YYYY" />
              <Field label="End date" value={exp.endDate} onChange={(v) => setExperience(profile, i, { endDate: v }, update)} placeholder="Present" />
              <label className="flex items-end gap-2 pb-2 text-xs text-slate-300">
                <input type="checkbox" checked={exp.current} onChange={(e) => setExperience(profile, i, { current: e.target.checked }, update)} className="h-4 w-4 rounded border-white/20 bg-transparent accent-accent-500" />
                Currently employed
              </label>
            </div>
            <div className="mt-3">
              <BulletItemsEditor
                label="Description / bullets"
                bullets={exp.bullets ?? []}
                onChange={(bullets) => setExperience(profile, i, { bullets, description: bulletItemsToDescription(bullets) }, update)}
              />
            </div>
          </SortableZone>
        ))}
      </div>
    </Card>
  );
}

function EducationSection({ profile, update, controller, index, count, openGuide, onToggleGuide, guideRef }: SectionComponentProps) {
  const reorder = useDragReorder((from, to) => update("education", moveItem(profile.education, from, to)));
  const hidden = isSectionHidden(profile, "education");
  return (
    <Card className={`p-6 ${hidden ? "opacity-80" : ""}`}>
      <SectionHeading
        title="Education"
        icon={<GraduationCap className="h-4 w-4" />}
        action={
          <button className="btn-ghost text-xs" onClick={() => update("education", [...profile.education, { id: uid(), school: "", degree: "", field: "", startDate: "", endDate: "", details: "", bullets: [] }])}>
            <Plus className="h-3.5 w-3.5" /> Add education
          </button>
        }
        controller={controller}
        index={index}
        count={count}
        guide="education"
        openGuide={openGuide}
        onToggleGuide={onToggleGuide}
        guideRef={guideRef}
        visibility={{ hidden, onToggle: () => setSectionHidden(profile, "education", !hidden, update), label: "education section" }}
      />
      {profile.education.length === 0 && <p className="muted text-xs">No education entries yet.</p>}
      <div className="space-y-4">
        {profile.education.map((edu, i) => (
          <SortableZone key={edu.id} controller={reorder} index={i} className={`rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 ${edu.hiddenInPdf ? "opacity-70" : ""}`}>
            <ItemToolbar
              controller={reorder}
              index={i}
              count={profile.education.length}
              label="education entry"
              hidden={edu.hiddenInPdf === true}
              onToggleHidden={() => setEducation(profile, i, { hiddenInPdf: edu.hiddenInPdf ? undefined : true }, update)}
              onRemove={() => update("education", profile.education.filter((_, idx) => idx !== i))}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="School" value={edu.school} onChange={(v) => setEducation(profile, i, { school: v }, update)} />
              <Field label="Degree" value={edu.degree} onChange={(v) => setEducation(profile, i, { degree: v }, update)} />
              <Field label="Field of study" value={edu.field} onChange={(v) => setEducation(profile, i, { field: v }, update)} />
              <Field label="Start date" value={edu.startDate} onChange={(v) => setEducation(profile, i, { startDate: v }, update)} />
              <Field label="End date" value={edu.endDate} onChange={(v) => setEducation(profile, i, { endDate: v }, update)} />
            </div>
            <div className="mt-3">
              <BulletItemsEditor
                label="Details"
                bullets={edu.bullets ?? []}
                onChange={(bullets) => setEducation(profile, i, { bullets, details: bulletItemsToDescription(bullets) }, update)}
              />
            </div>
          </SortableZone>
        ))}
      </div>
    </Card>
  );
}

function SkillsSection({ profile, update, controller, index, count, openGuide, onToggleGuide, guideRef }: SectionComponentProps) {
  const hidden = isSectionHidden(profile, "skills");
  const groupReorder = useDragReorder((from, to) => {
    const [core, ...custom] = profile.skills;
    update("skills", [core, ...moveItem(custom, from, to)]);
  });

  const skillItemReorder = useGroupedDragReorder(
    (from, to) => {
      const groups = structuredClone(profile.skills);
      const source = groups[from.group];
      const target = groups[to.group];
      if (!source || !target) return;
      const [moved] = source.items.splice(from.index, 1);
      if (!moved) return;
      target.items.splice(to.index, 0, moved);
      update("skills", groups);
    },
    profile.skills.map((group) => group.items.length),
  );

  function addGroup() {
    const used = new Set(profile.skills.map((group) => group.group.trim().toLowerCase()));
    let name = "Custom group";
    let suffix = 2;
    while (used.has(name.toLowerCase())) name = `Custom group ${suffix++}`;
    update("skills", [...profile.skills, { id: uid(), group: name, items: [] }]);
  }

  return (
    <Card className={`p-6 ${hidden ? "opacity-80" : ""}`}>
      <SectionHeading
        title="Skills"
        icon={<Sparkles className="h-4 w-4" />}
        action={
          <button className="btn-ghost text-xs" onClick={addGroup}>
            <Plus className="h-3.5 w-3.5" /> Add group
          </button>
        }
        controller={controller}
        index={index}
        count={count}
        guide="skills"
        openGuide={openGuide}
        onToggleGuide={onToggleGuide}
        guideRef={guideRef}
        visibility={{ hidden, onToggle: () => setSectionHidden(profile, "skills", !hidden, update), label: "skills section" }}
      />
      <p className="muted mb-4 text-xs">
        Core is required and always first. Use the eye icons to hide a group or individual skill from the PDF without removing it from your working profile.
      </p>
      <div className="space-y-4">
        {profile.skills.map((group, groupIndex) => (
          <SkillGroupCard
            key={group.id}
            profile={profile}
            update={update}
            groupIndex={groupIndex}
            groupCount={profile.skills.length}
            groupReorder={groupReorder}
            itemReorder={skillItemReorder}
          />
        ))}
      </div>
    </Card>
  );
}

function SkillGroupCard({
  profile,
  update,
  groupIndex,
  groupCount,
  groupReorder,
  itemReorder,
}: {
  profile: Profile;
  update: Updater;
  groupIndex: number;
  groupCount: number;
  groupReorder: DragReorderController;
  itemReorder: GroupedDragReorderController;
}) {
  const group = profile.skills[groupIndex];
  const isCore = groupIndex === 0 || group.locked === true;
  const customIndex = groupIndex - 1;

  function addSkill() {
    const groups = structuredClone(profile.skills);
    groups[groupIndex].items.push(makeSkillItem(""));
    update("skills", groups);
  }

  function removeGroup() {
    if (group.items.some((item) => item.text.trim()) && !window.confirm(`Remove "${group.group}" and its skills?`)) return;
    update("skills", profile.skills.filter((_, i) => i !== groupIndex));
  }

  const card = (
    <Card className={`p-4 ${group.hiddenInPdf ? "opacity-70" : ""}`}>
      <div className="mb-3 flex items-center gap-2">
        {isCore ? (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center text-slate-500" title="Required group">
            <Lock className="h-3.5 w-3.5" />
          </span>
        ) : (
          <DragHandle controller={groupReorder} index={customIndex} count={Math.max(0, groupCount - 1)} label="skill group" />
        )}
        <VisibilityToggle
          hidden={group.hiddenInPdf === true}
          onToggle={() => setSkillGroup(profile, groupIndex, { hiddenInPdf: group.hiddenInPdf ? undefined : true }, update)}
          label={`skill group ${group.group}`}
        />
        {isCore ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-100">Core</span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-500">Required</span>
          </div>
        ) : (
          <input
            className="input min-w-0 flex-1 py-1.5 text-xs"
            value={group.group}
            onChange={(e) => setSkillGroupName(profile, groupIndex, e.target.value, update)}
            onBlur={() => commitSkillGroupName(profile, groupIndex, update)}
            placeholder="Group name"
            aria-label="Skill group name"
          />
        )}
        {!isCore && <RemoveIconButton onClick={removeGroup} />}
      </div>
      <div className="space-y-2">
        {group.items.map((skill, i) => (
          <GroupedSortableZone key={skill.id} controller={itemReorder} groupIndex={groupIndex} index={i} className="flex items-center gap-2">
            <GroupedDragHandle controller={itemReorder} groupIndex={groupIndex} index={i} label="skill" />
            <VisibilityToggle
              hidden={skill.hiddenInPdf === true}
              onToggle={() => setSkillGroupItem(profile, groupIndex, i, { hiddenInPdf: skill.hiddenInPdf ? undefined : true }, update)}
              label={`skill ${skill.text || i + 1}`}
            />
            <input
              className={`input min-w-0 flex-1 ${skill.hiddenInPdf ? "opacity-50" : ""}`}
              value={skill.text}
              onChange={(e) => setSkillGroupItem(profile, groupIndex, i, { text: e.target.value }, update)}
              placeholder={isCore ? "Core skill" : "Custom skill"}
            />
            <RemoveIconButton
              onClick={() => {
                const groups = structuredClone(profile.skills);
                groups[groupIndex].items = groups[groupIndex].items.filter((_, idx) => idx !== i);
                update("skills", groups);
              }}
            />
          </GroupedSortableZone>
        ))}
        <GroupedSortableZone
          controller={itemReorder}
          groupIndex={groupIndex}
          index={group.items.length}
          className={group.items.length === 0 ? "rounded-md border border-dashed border-white/10 px-3 py-2" : "h-4 rounded-md"}
        >
          {group.items.length === 0 && <p className="muted text-xs">{itemReorder.dragging ? "Drop a skill here" : "No skills in this group yet."}</p>}
        </GroupedSortableZone>
      </div>
      <button className="btn-ghost mt-3 text-xs" onClick={addSkill}>
        <Plus className="h-3.5 w-3.5" /> Add skill
      </button>
    </Card>
  );

  return isCore ? card : <SortableZone controller={groupReorder} index={customIndex}>{card}</SortableZone>;
}

function CertificationsSection({ profile, update, controller, index, count, openGuide, onToggleGuide, guideRef }: SectionComponentProps) {
  const reorder = useDragReorder((from, to) => update("certifications", moveItem(profile.certifications, from, to)));
  const hidden = isSectionHidden(profile, "certifications");
  return (
    <Card className={`p-6 ${hidden ? "opacity-80" : ""}`}>
      <SectionHeading
        title="Certifications"
        icon={<Sparkles className="h-4 w-4" />}
        action={
          <button className="btn-ghost text-xs" onClick={() => update("certifications", [...profile.certifications, { id: uid(), name: "", issuer: "", date: "", credentialId: "" }])}>
            <Plus className="h-3.5 w-3.5" /> Add certification
          </button>
        }
        controller={controller}
        index={index}
        count={count}
        guide="certifications"
        openGuide={openGuide}
        onToggleGuide={onToggleGuide}
        guideRef={guideRef}
        visibility={{ hidden, onToggle: () => setSectionHidden(profile, "certifications", !hidden, update), label: "certifications section" }}
      />
      {profile.certifications.length === 0 && <p className="muted text-xs">No certifications yet.</p>}
      <div className="space-y-4">
        {profile.certifications.map((cert, i) => (
          <SortableZone key={cert.id} controller={reorder} index={i} className={`rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 ${cert.hiddenInPdf ? "opacity-70" : ""}`}>
            <ItemToolbar
              controller={reorder}
              index={i}
              count={profile.certifications.length}
              label="certification"
              hidden={cert.hiddenInPdf === true}
              onToggleHidden={() => setCert(profile, i, { hiddenInPdf: cert.hiddenInPdf ? undefined : true }, update)}
              onRemove={() => update("certifications", profile.certifications.filter((_, idx) => idx !== i))}
            />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Name" value={cert.name} onChange={(v) => setCert(profile, i, { name: v }, update)} />
              <Field label="Issuer" value={cert.issuer} onChange={(v) => setCert(profile, i, { issuer: v }, update)} />
              <Field label="Date" value={cert.date} onChange={(v) => setCert(profile, i, { date: v }, update)} />
              <Field label="ID / License #" value={cert.credentialId} onChange={(v) => setCert(profile, i, { credentialId: v }, update)} />
            </div>
          </SortableZone>
        ))}
      </div>
    </Card>
  );
}

function ProjectsSection({ profile, update, controller, index, count, openGuide, onToggleGuide, guideRef }: SectionComponentProps) {
  const reorder = useDragReorder((from, to) => update("projects", moveItem(profile.projects, from, to)));
  const hidden = isSectionHidden(profile, "projects");
  return (
    <Card className={`p-6 ${hidden ? "opacity-80" : ""}`}>
      <SectionHeading
        title="Projects"
        icon={<Link2 className="h-4 w-4" />}
        action={
          <button className="btn-ghost text-xs" onClick={() => update("projects", [...profile.projects, { id: uid(), name: "", description: "", link: "", bullets: [makeBulletItem("")] }])}>
            <Plus className="h-3.5 w-3.5" /> Add project
          </button>
        }
        controller={controller}
        index={index}
        count={count}
        guide="projects"
        openGuide={openGuide}
        onToggleGuide={onToggleGuide}
        guideRef={guideRef}
        visibility={{ hidden, onToggle: () => setSectionHidden(profile, "projects", !hidden, update), label: "projects section" }}
      />
      {profile.projects.length === 0 && <p className="muted text-xs">No projects yet.</p>}
      <div className="space-y-4">
        {profile.projects.map((project, i) => (
          <SortableZone key={project.id} controller={reorder} index={i} className={`rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 ${project.hiddenInPdf ? "opacity-70" : ""}`}>
            <ItemToolbar
              controller={reorder}
              index={i}
              count={profile.projects.length}
              label="project"
              hidden={project.hiddenInPdf === true}
              onToggleHidden={() => setProject(profile, i, { hiddenInPdf: project.hiddenInPdf ? undefined : true }, update)}
              onRemove={() => update("projects", profile.projects.filter((_, idx) => idx !== i))}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" value={project.name} onChange={(v) => setProject(profile, i, { name: v }, update)} />
              <Field label="Link" value={project.link} onChange={(v) => setProject(profile, i, { link: v }, update)} />
            </div>
            <div className="mt-3">
              <BulletItemsEditor
                label="Description"
                bullets={project.bullets ?? []}
                onChange={(bullets) => setProject(profile, i, { bullets, description: bulletItemsToDescription(bullets) }, update)}
              />
            </div>
          </SortableZone>
        ))}
      </div>
    </Card>
  );
}

function VisibilityToggle({ hidden, onToggle, label }: { hidden: boolean; onToggle: () => void; label: string }) {
  const Icon = hidden ? EyeOff : Eye;
  return (
    <button
      type="button"
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition ${hidden ? "border-amber-400/30 bg-amber-400/10 text-amber-300" : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"}`}
      title={hidden ? `Show ${label} in PDF` : `Hide ${label} from PDF`}
      aria-label={hidden ? `Show ${label} in PDF` : `Hide ${label} from PDF`}
      aria-pressed={hidden}
      onClick={onToggle}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

function SectionGuide({
  section,
  openGuide,
  onToggle,
  containerRef,
}: {
  section: GuideSection;
  openGuide: GuideSection | null;
  onToggle: (section: GuideSection) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const open = openGuide === section;
  const guide = SECTION_GUIDES[section];
  const popoverId = `section-guide-${section}`;

  return (
    <div className="relative shrink-0" ref={open ? containerRef : undefined}>
      <button
        type="button"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-slate-400 transition hover:border-accent-400/40 hover:text-accent-300"
        aria-label={`Guidelines for ${guide.title}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        title={`${guide.title} guidelines`}
        onClick={() => onToggle(section)}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={`${guide.title} guidelines`}
          className="card absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] p-4 shadow-2xl sm:left-full sm:top-1/2 sm:mt-0 sm:ml-2 sm:-translate-y-1/2"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-400">Resume guidelines</p>
          <h3 className="mt-1 text-sm font-semibold text-white">{guide.title}</h3>
          <ul className="mt-3 space-y-2 text-xs leading-5 text-slate-300">
            {guide.tips.map((tip) => (
              <li key={tip} className="flex gap-2">
                <span aria-hidden="true" className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-400/80" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ItemToolbar({
  controller,
  index,
  count,
  label,
  onRemove,
  hidden,
  onToggleHidden,
}: {
  controller: DragReorderController;
  index: number;
  count: number;
  label: string;
  onRemove: () => void;
  hidden?: boolean;
  onToggleHidden?: () => void;
}) {
  return (
    <div className="mb-2 flex items-center justify-end gap-2">
      {hidden && <span className="mr-auto text-[10px] font-medium uppercase tracking-wider text-amber-400/80">Hidden in PDF</span>}
      {onToggleHidden && <VisibilityToggle hidden={hidden === true} onToggle={onToggleHidden} label={label} />}
      <DragHandle controller={controller} index={index} count={count} label={label} />
      <RemoveIconButton onClick={onRemove} />
    </div>
  );
}

function RemoveIconButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="text-slate-500 hover:text-rose-400" onClick={onClick} title="Remove" aria-label="Remove">
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  visibility,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  visibility?: { hidden: boolean; onToggle: () => void; label: string };
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label className="label mb-0">{label}</label>
        <div className="flex items-center gap-2">
          {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
          {visibility && <VisibilityToggle hidden={visibility.hidden} onToggle={visibility.onToggle} label={visibility.label} />}
        </div>
      </div>
      <input className={`input mt-1.5 ${visibility?.hidden ? "opacity-50" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

function TextArea({
  label,
  hint,
  value,
  onChange,
  rows,
  placeholder,
  dimmed,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  rows: number;
  placeholder?: string;
  dimmed?: boolean;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label className="label">{label}</label>
        {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
      </div>
      <textarea className={`input resize-y ${dimmed ? "opacity-50" : ""}`} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

function BulletItemsEditor({
  label,
  bullets,
  onChange,
}: {
  label: string;
  bullets: BulletItem[];
  onChange: (bullets: BulletItem[]) => void;
}) {
  const fallbackRef = useRef<BulletItem>(makeBulletItem(""));
  const items = bullets.length ? bullets : [fallbackRef.current];
  const inputs = useRef<Array<HTMLTextAreaElement | null>>([]);
  const reorder = useDragReorder((from, to) => onChange(moveItem(items, from, to)));

  useEffect(() => {
    for (const element of inputs.current) {
      if (!element) continue;
      element.style.height = "auto";
      const style = window.getComputedStyle(element);
      const borders = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
      element.style.height = `${element.scrollHeight + borders}px`;
    }
  }, [items]);

  function write(next: BulletItem[]) {
    onChange(next.length ? next : [makeBulletItem("")]);
  }

  function addBullet(afterIndex: number) {
    const next = [...items];
    const insertAt = afterIndex + 1;
    next.splice(insertAt, 0, makeBulletItem(""));
    write(next);
    setTimeout(() => inputs.current[insertAt]?.focus(), 0);
  }

  function removeBullet(index: number) {
    const next = items.filter((_, i) => i !== index);
    write(next.length ? next : [makeBulletItem("")]);
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label className="label">{label}</label>
        <span className="text-[10px] text-slate-500">Drag to reorder • eye hides from PDF</span>
      </div>
      <div className="space-y-2">
        {items.map((bullet, i) => (
          <SortableZone key={bullet.id} controller={reorder} index={i} className="flex items-start gap-2">
            <DragHandle controller={reorder} index={i} count={items.length} label="bullet" />
            <VisibilityToggle
              hidden={bullet.hiddenInPdf === true}
              onToggle={() => {
                const next = [...items];
                next[i] = { ...bullet, hiddenInPdf: bullet.hiddenInPdf ? undefined : true };
                write(next);
              }}
              label={`bullet ${i + 1}`}
            />
            <span aria-hidden="true" className="mt-2 text-xs text-slate-500">•</span>
            <textarea
              ref={(element) => {
                inputs.current[i] = element;
              }}
              rows={1}
              className={`input min-w-0 flex-1 resize-none overflow-hidden leading-5 ${bullet.hiddenInPdf ? "opacity-50" : ""}`}
              value={bullet.text}
              onChange={(event) => {
                const next = [...items];
                next[i] = { ...bullet, text: event.target.value };
                write(next);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  addBullet(i);
                }
              }}
              placeholder="Describe an achievement or responsibility"
              aria-label={`${label} ${i + 1}`}
            />
            <RemoveIconButton onClick={() => removeBullet(i)} />
          </SortableZone>
        ))}
      </div>
      <button className="btn-ghost mt-2 text-xs" onClick={() => addBullet(items.length - 1)}>
        <Plus className="h-3.5 w-3.5" /> Add bullet
      </button>
    </div>
  );
}

function setExperience(profile: Profile, index: number, patch: Partial<Profile["experience"][number]>, update: Updater) {
  const list = structuredClone(profile.experience);
  list[index] = { ...list[index], ...patch };
  if (patch.bullets) list[index].description = bulletItemsToDescription(patch.bullets, list[index].description);
  update("experience", list);
}
function setEducation(profile: Profile, index: number, patch: Partial<Profile["education"][number]>, update: Updater) {
  const list = structuredClone(profile.education);
  list[index] = { ...list[index], ...patch };
  if (patch.bullets) list[index].details = bulletItemsToDescription(patch.bullets, list[index].details);
  update("education", list);
}
function setCert(profile: Profile, index: number, patch: Partial<Profile["certifications"][number]>, update: Updater) {
  const list = structuredClone(profile.certifications);
  list[index] = { ...list[index], ...patch };
  update("certifications", list);
}
function setProject(profile: Profile, index: number, patch: Partial<Profile["projects"][number]>, update: Updater) {
  const list = structuredClone(profile.projects);
  list[index] = { ...list[index], ...patch };
  if (patch.bullets) list[index].description = bulletItemsToDescription(patch.bullets, list[index].description);
  update("projects", list);
}
function setSkillGroup(profile: Profile, groupIndex: number, patch: Partial<Profile["skills"][number]>, update: Updater) {
  const groups = structuredClone(profile.skills);
  groups[groupIndex] = { ...groups[groupIndex], ...patch };
  update("skills", groups);
}
function setSkillGroupItem(profile: Profile, groupIndex: number, itemIndex: number, patch: Partial<SkillItem>, update: Updater) {
  const groups = structuredClone(profile.skills);
  groups[groupIndex].items[itemIndex] = { ...groups[groupIndex].items[itemIndex], ...patch };
  update("skills", groups);
}

function skillGroupNameConflict(profile: Profile, groupIndex: number, value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return normalized === "core" || profile.skills.some((group, i) => i !== groupIndex && group.group.trim().toLowerCase() === normalized);
}

function setSkillGroupName(profile: Profile, groupIndex: number, value: string, update: Updater) {
  if (value.trim() && skillGroupNameConflict(profile, groupIndex, value)) return;
  const groups = structuredClone(profile.skills);
  groups[groupIndex].group = value;
  update("skills", groups);
}

function commitSkillGroupName(profile: Profile, groupIndex: number, update: Updater) {
  const groups = structuredClone(profile.skills);
  let name = groups[groupIndex].group.trim();
  if (!name || skillGroupNameConflict(profile, groupIndex, name)) {
    name = `Custom group ${groupIndex + 1}`;
  }
  groups[groupIndex].group = name;
  update("skills", groups);
}
function setLink(profile: Profile, index: number, patch: Partial<Profile["links"][number]>, update: Updater) {
  const list = structuredClone(profile.links);
  list[index] = { ...list[index], ...patch };
  update("links", list);
}

function normalizeUrl(url: string): string {
  const value = url.trim();
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}
