import {
  PDF_FONT_SIZE_RANGE,
  PDF_MARGIN_INCHES,
  type BulletItem,
  type PdfFontSize,
  type PdfPageMode,
  type Profile,
  type ResumeSectionId,
  visibleBulletItems,
} from "../types";

const PAGE_WIDTH = 612; // US Letter, points
const PAGE_HEIGHT = 792;
const POINTS_PER_INCH = 72;
const BASE_BODY_SIZE = PDF_FONT_SIZE_RANGE.default;
const MIN_BODY_SIZE = PDF_FONT_SIZE_RANGE.min;
const BULLET_TEXT_INDENT = 14;
const BULLET_GLYPH_INDENT = 3;

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function descendingSteps(min: number, max: number, step: number, decimals: number): number[] {
  const count = Math.round((max - min) / step);
  return Array.from({ length: count + 1 }, (_, index) => roundTo(max - index * step, decimals));
}

const FONT_STEPS_DESC = descendingSteps(
  PDF_FONT_SIZE_RANGE.min,
  PDF_FONT_SIZE_RANGE.max,
  PDF_FONT_SIZE_RANGE.step,
  2,
);
const MARGIN_STEPS_DESC = descendingSteps(
  PDF_MARGIN_INCHES.min,
  PDF_MARGIN_INCHES.max,
  PDF_MARGIN_INCHES.step,
  2,
);

function clampFontSize(value: number): number {
  return Math.min(PDF_FONT_SIZE_RANGE.max, Math.max(PDF_FONT_SIZE_RANGE.min, value));
}

function clampMarginPoints(value: number): number {
  const inches = Math.min(PDF_MARGIN_INCHES.max, Math.max(PDF_MARGIN_INCHES.min, value));
  return Math.round(inches * POINTS_PER_INCH * 10) / 10;
}

function scaleSize(value: number): number {
  return Math.round(value * 10) / 10;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Rgb = [number, number, number];
type JsPdf = InstanceType<(typeof import("jspdf"))["jsPDF"]>;
type JsPdfConstructor = (typeof import("jspdf"))["jsPDF"];
type Margins = { x: number; y: number };
type RenderOptions = { margins: Margins; bodySize: number };

const ACCENT: Rgb = [31, 58, 95]; // #1F3A5F
const BODY: Rgb = [17, 17, 17]; // #111111
const MUTED: Rgb = [68, 68, 68]; // #444444

/** Keeps real text intact, including `ü`, `•`, and `+`, while removing control characters. */
function cleanText(value: string): string {
  return (value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\t/g, " ")
    .trim();
}

function safeFilename(name: string): string {
  const base = cleanText(name)
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "resume"}-resume.pdf`;
}

function displayUrl(value: string): string {
  return cleanText(value)
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "");
}

function normalizeMonthYear(value: string): string {
  const text = cleanText(value).replace(/\s+/g, " ");
  if (!text) return "";
  if (/^(present|current|now)$/i.test(text)) return "Present";
  if (/^(?:19|20)\d{2}$/.test(text)) return text;

  const named = text.match(/^([A-Za-z]{3,})\.?\s+((?:19|20)\d{2})$/);
  if (named) {
    const month = MONTHS.find((candidate) => candidate.toLowerCase() === named[1].slice(0, 3).toLowerCase());
    if (month) return `${month} ${named[2]}`;
  }

  const numeric = text.match(/^(\d{1,2})\s*\/\s*((?:19|20)\d{2})$/);
  if (numeric) {
    const monthIndex = Number(numeric[1]) - 1;
    if (monthIndex >= 0 && monthIndex < MONTHS.length) return `${MONTHS[monthIndex]} ${numeric[2]}`;
  }

  return "";
}

function dateRange(start: string, end: string, current: boolean): string {
  const startDate = normalizeMonthYear(start);
  const endDate = current ? "Present" : normalizeMonthYear(end);
  return [startDate, endDate].filter(Boolean).join(" - ");
}

function visibleBullets(items: BulletItem[] | undefined, fallback: string): string[] {
  return visibleBulletItems(items, fallback, false)
    .map((item) => cleanText(item.text))
    .filter(Boolean);
}

export function filterProfileForPdf(profile: Profile): Profile {
  const hidden = profile.pdfHidden ?? {};
  const hiddenSections = hidden.sections ?? {};
  const isSectionHidden = (id: ResumeSectionId) => hiddenSections[id] === true;

  return {
    ...profile,
    headline: hidden.headline ? "" : profile.headline,
    email: hidden.email ? "" : profile.email,
    phone: hidden.phone ? "" : profile.phone,
    location: hidden.location ? "" : profile.location,
    links: profile.links.filter((link) => !link.hiddenInPdf),
    summary: hidden.summary || isSectionHidden("summary") ? "" : profile.summary,
    experience: isSectionHidden("experience")
      ? []
      : profile.experience
          .filter((entry) => !entry.hiddenInPdf)
          .map((entry) => ({ ...entry, bullets: visibleBulletItems(entry.bullets, entry.description, false) })),
    education: isSectionHidden("education")
      ? []
      : profile.education
          .filter((entry) => !entry.hiddenInPdf)
          .map((entry) => ({ ...entry, bullets: visibleBulletItems(entry.bullets, entry.details, false) })),
    skills: isSectionHidden("skills")
      ? []
      : profile.skills
          .filter((group) => !group.hiddenInPdf)
          .map((group) => ({ ...group, items: group.items.filter((item) => !item.hiddenInPdf) }))
          .filter((group) => group.items.length > 0),
    certifications: isSectionHidden("certifications")
      ? []
      : profile.certifications.filter((entry) => !entry.hiddenInPdf),
    projects: isSectionHidden("projects")
      ? []
      : profile.projects
          .filter((entry) => !entry.hiddenInPdf)
          .map((entry) => ({ ...entry, bullets: visibleBulletItems(entry.bullets, entry.description, false) })),
  };
}

function renderCandidate(jsPDF: JsPdfConstructor, sourceProfile: Profile, options: RenderOptions): JsPdf {
  const profile = filterProfileForPdf(sourceProfile);
  const doc: JsPdf = new jsPDF({ unit: "pt", format: "letter", compress: true });
  const { x: marginX, y: marginY } = options.margins;
  const contentWidth = PAGE_WIDTH - marginX * 2;
  const top = marginY + 20;
  const bottom = PAGE_HEIGHT - marginY;
  const leading = options.bodySize + 3;
  const nameSize = scaleSize(options.bodySize * 2);
  const nameLeading = scaleSize(nameSize * 0.75);
  const headingSize = scaleSize(Math.max(10, options.bodySize + 1));
  const headingLeading = headingSize + 4;
  const contactSize = scaleSize(Math.max(8.5, options.bodySize - 1));
  const contactLeading = contactSize + 2;
  const metaSize = contactSize;
  let y = top;

  doc.setProperties({
    title: `${cleanText(profile.name) || "Resume"} - Resume`,
    author: cleanText(profile.name) || "Resume",
    subject: "Resume",
    creator: "Job Search Suite",
  });

  function ensureSpace(height: number) {
    if (y + height > bottom) {
      doc.addPage();
      y = top;
    }
  }

  function write(
    text: string,
    width: number,
    size: number,
    lineHeight: number,
    style: "normal" | "bold" = "normal",
    color: Rgb = BODY,
    startX: number = marginX,
  ) {
    const value = cleanText(text);
    if (!value) return;
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(value, width) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight);
      doc.text(line, startX, y);
      y += lineHeight;
    }
  }

  function writeCentered(
    text: string,
    width: number,
    size: number,
    lineHeight: number,
    style: "normal" | "bold" = "normal",
    color: Rgb = BODY,
  ) {
    const value = cleanText(text);
    if (!value) return;
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(value, width) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight);
      doc.text(line, PAGE_WIDTH / 2, y, { align: "center" });
      y += lineHeight;
    }
  }

  function section(title: string) {
    ensureSpace(headingSize + 26);
    y += 9;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(headingSize);
    doc.setTextColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.text(title, marginX, y);
    y += 5;
    doc.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.setLineWidth(0.75);
    doc.line(marginX, y, PAGE_WIDTH - marginX, y);
    y += headingSize + 2;
  }

  function writeBullet(text: string) {
    const value = cleanText(text);
    if (!value) return;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(options.bodySize);
    const lines = doc.splitTextToSize(value, contentWidth - BULLET_TEXT_INDENT - 3) as string[];
    ensureSpace(lines.length * leading + 1);
    y += 1;
    doc.setTextColor(BODY[0], BODY[1], BODY[2]);
    doc.text("•", marginX + BULLET_GLYPH_INDENT, y);
    doc.text(lines[0] ?? "", marginX + BULLET_TEXT_INDENT, y);
    y += leading;
    for (const line of lines.slice(1)) {
      ensureSpace(leading);
      doc.text(line, marginX + BULLET_TEXT_INDENT, y);
      y += leading;
    }
  }

  function writeSkillGroup(label: string, items: string[]) {
    const values = items.filter(Boolean).join(", ");
    if (!label.trim() || !values) return;
    const heading = `${cleanText(label).trim()}:`;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(options.bodySize);
    const labelWidth = doc.getTextWidth(`${heading} `);
    const lines = doc.splitTextToSize(values, Math.max(80, contentWidth - labelWidth)) as string[];
    ensureSpace(lines.length * leading + 2);
    y += 2;
    doc.setTextColor(BODY[0], BODY[1], BODY[2]);
    doc.setFont("helvetica", "bold");
    doc.text(heading, marginX, y);
    doc.setFont("helvetica", "normal");
    doc.text(lines[0] ?? "", marginX + labelWidth, y);
    y += leading;
    for (const line of lines.slice(1)) {
      ensureSpace(leading);
      doc.text(line, marginX, y);
      y += leading;
    }
  }

  function writeEntry(title: string, meta: string, bullets: string[]) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(options.bodySize);
    const firstBulletLines = bullets.length
      ? (doc.splitTextToSize(cleanText(bullets[0]), contentWidth - BULLET_TEXT_INDENT - 3) as string[]).length
      : 0;
    ensureSpace(leading * (2 + Math.min(firstBulletLines, 2)) + (bullets.length ? 12 : 0));
    write(title, contentWidth, options.bodySize, leading, "bold", BODY);
    if (meta) write(meta, contentWidth, metaSize, leading - 1, "normal", MUTED);
    for (const bullet of bullets) writeBullet(bullet);
    y += 5;
  }

  // Header: centered name, target title, and two plain-text contact lines.
  writeCentered(profile.name || "Your Name", contentWidth, nameSize, nameLeading, "bold", ACCENT);
  writeCentered(profile.headline, contentWidth, headingSize, headingLeading, "normal", BODY);

  const lineOne = [profile.location, profile.phone, profile.email]
    .map((value) => cleanText(value))
    .filter(Boolean)
    .join(" | ");
  writeCentered(lineOne, contentWidth, contactSize, contactLeading, "normal", MUTED);

  const links = profile.links
    .map((link) => displayUrl(link.url))
    .filter(Boolean);
  const lineTwo = links.join(" | ");
  writeCentered(lineTwo, contentWidth, contactSize, contactLeading, "normal", MUTED);

  const sectionRenderers: Record<ResumeSectionId, () => void> = {
    summary: () => {
      const summary = cleanText(profile.summary).replace(/\s+/g, " ");
      if (!summary) return;
      section("PROFESSIONAL SUMMARY");
      write(summary, contentWidth, options.bodySize, leading, "normal", BODY);
    },
    experience: () => {
      if (!profile.experience.length) return;
      section("EXPERIENCE");
      for (const role of profile.experience) {
        const title = [role.title, role.company].map((value) => cleanText(value)).filter(Boolean).join(", ");
        const meta = dateRange(role.startDate, role.endDate, role.current);
        const withLocation = [meta, cleanText(role.location)].filter(Boolean).join(" | ");
        writeEntry(title, withLocation, visibleBullets(role.bullets, role.description));
      }
    },
    education: () => {
      if (!profile.education.length) return;
      section("EDUCATION");
      for (const edu of profile.education) {
        const title = [edu.degree, edu.field, edu.school]
          .map((value) => cleanText(value))
          .filter(Boolean)
          .join(", ");
        writeEntry(title, dateRange(edu.startDate, edu.endDate, false), visibleBullets(edu.bullets, edu.details));
      }
    },
    skills: () => {
      const skillGroups = profile.skills.filter((group) => group.items.length > 0);
      if (!skillGroups.length) return;
      section("SKILLS");
      for (const group of skillGroups) {
        writeSkillGroup(group.group, group.items.map((item) => item.text));
      }
    },
    certifications: () => {
      if (!profile.certifications.length) return;
      section("CERTIFICATIONS");
      for (const cert of profile.certifications) {
        const credential = cleanText(cert.credentialId);
        const value = [
          cert.name,
          cert.issuer,
          normalizeMonthYear(cert.date),
          credential ? `ID ${credential}` : "",
        ]
          .map((item) => cleanText(item))
          .filter(Boolean)
          .join(" | ");
        writeBullet(value);
      }
    },
    projects: () => {
      if (!profile.projects.length) return;
      section("PROJECTS");
      for (const project of profile.projects) {
        const title = [project.name, displayUrl(project.link)]
          .map((value) => cleanText(value))
          .filter(Boolean)
          .join(", ");
        writeEntry(title, "", visibleBullets(project.bullets, project.description));
      }
    },
  };

  for (const sectionId of profile.sectionOrder) {
    sectionRenderers[sectionId]?.();
  }

  return doc;
}

type BuildResumeOptions = {
  pageMode?: PdfPageMode;
  fontSize: number;
  marginInches: number;
};

export function buildResumeDocument(
  jsPDF: JsPdfConstructor,
  profile: Profile,
  options: BuildResumeOptions,
): JsPdf {
  const chosenSize = clampFontSize(options.fontSize);
  const marginPoints = clampMarginPoints(options.marginInches);
  const margins: Margins = { x: marginPoints, y: marginPoints };
  return renderCandidate(jsPDF, profile, { margins, bodySize: chosenSize });
}

export type OnePageFit = { fontSize: number; marginInches: number };

/**
 * Finds the largest ATS-safe body size that fits one page, then the largest
 * margin that still fits at that size. Uses the same renderer as export.
 */
export async function findBestOnePageFit(profile: Profile): Promise<OnePageFit | null> {
  const { jsPDF } = await import("jspdf");

  for (const fontSize of FONT_STEPS_DESC) {
    let low = 0;
    let high = MARGIN_STEPS_DESC.length - 1;
    let bestMargin: number | null = null;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const marginInches = MARGIN_STEPS_DESC[mid];
      const doc = buildResumeDocument(jsPDF, profile, {
        pageMode: "single",
        fontSize,
        marginInches,
      });
      if (doc.getNumberOfPages() === 1) {
        bestMargin = marginInches;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }

    if (bestMargin !== null) return { fontSize, marginInches: bestMargin };
  }

  return null;
}

export async function exportProfilePdf(
  profile: Profile,
  options: { pageMode?: PdfPageMode; fontSize?: PdfFontSize; marginInches?: number } = {},
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const explicitSize = typeof options.fontSize === "number";
  const fontSize = options.fontSize ?? BASE_BODY_SIZE;
  const marginInches = options.marginInches ?? PDF_MARGIN_INCHES.default;
  const pageMode = options.pageMode ?? "single";

  let doc = buildResumeDocument(jsPDF, profile, { pageMode, fontSize, marginInches });

  // Preserve an explicitly chosen size and margin. Default single-page export may
  // shrink to the minimum ATS-safe size, but it must never drop content.
  if (pageMode === "single" && doc.getNumberOfPages() > 1 && !explicitSize) {
    doc = buildResumeDocument(jsPDF, profile, {
      pageMode: "single",
      fontSize: MIN_BODY_SIZE,
      marginInches,
    });
  }

  doc.save(safeFilename(profile.name));
}
