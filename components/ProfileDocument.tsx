"use client";

import { Fragment } from "react";
import { EyeOff, Link2, Mail, MapPin, Phone } from "lucide-react";
import {
  bulletItemsToDescription,
  normalizeResumeSectionOrder,
  visibleBulletItems,
  type Profile,
  type ResumeSectionId,
} from "@/lib/types";
import { Card } from "./ui";

function HiddenBadge() {
  return (
    <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-amber-300">
      <EyeOff className="h-3 w-3" /> Hidden in PDF
    </span>
  );
}

function isSectionHidden(profile: Profile, id: ResumeSectionId): boolean {
  return profile.pdfHidden?.sections?.[id] === true;
}

export default function ProfileDocument({
  profile,
  compact = false,
}: {
  profile: Profile;
  compact?: boolean;
}) {
  const sectionOrder = normalizeResumeSectionOrder(profile.sectionOrder);

  function renderSection(id: ResumeSectionId) {
    const sectionHidden = isSectionHidden(profile, id);
    switch (id) {
      case "summary": {
        const hidden = sectionHidden || profile.pdfHidden?.summary === true;
        return profile.summary ? (
          <DocSection title="Summary" hidden={hidden}>
            <p className={`text-sm leading-7 ${hidden ? "text-slate-500" : "text-slate-300"}`}>{profile.summary}</p>
          </DocSection>
        ) : null;
      }
      case "experience":
        return profile.experience.length > 0 ? (
          <DocSection title="Experience" hidden={sectionHidden}>
            <div className="space-y-6">
              {profile.experience.map((e) => {
                const hidden = sectionHidden || e.hiddenInPdf === true;
                const bullets = visibleBulletItems(e.bullets, e.description, true);
                return (
                  <div key={e.id} className={hidden ? "opacity-55" : ""}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-white">
                        {e.title || "Role"}
                        {e.company && <span className="font-normal text-slate-400"> · {e.company}</span>}
                        {e.hiddenInPdf && <HiddenBadge />}
                      </p>
                      <p className="text-xs text-slate-500">
                        {[e.startDate, e.endDate || (e.current ? "Present" : "")].filter(Boolean).join(" – ")}
                      </p>
                    </div>
                    {e.location && <p className="mt-0.5 text-xs text-slate-500">{e.location}</p>}
                    {bullets.length > 0 && (
                      <ul className="mt-2 space-y-1 text-sm leading-6 text-slate-300">
                        {bullets.map((bullet) => (
                          <li key={bullet.id} className={`flex gap-2 ${bullet.hiddenInPdf ? "text-slate-500 line-through decoration-slate-600" : ""}`}>
                            <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-slate-500" />
                            <span>{bullet.text}{bullet.hiddenInPdf && <span className="ml-2 no-underline text-[10px] text-amber-400/80">(hidden in PDF)</span>}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </DocSection>
        ) : null;
      case "education":
        return profile.education.length > 0 ? (
          <DocSection title="Education" hidden={sectionHidden}>
            <div className="space-y-3">
              {profile.education.map((e) => {
                const hidden = sectionHidden || e.hiddenInPdf === true;
                const bullets = visibleBulletItems(e.bullets, e.details, true);
                return (
                  <div key={e.id} className={`flex flex-wrap justify-between gap-2 ${hidden ? "opacity-55" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white">{e.school}{e.hiddenInPdf && <HiddenBadge />}</p>
                      <p className="text-xs text-slate-400">{[e.degree, e.field].filter(Boolean).join(" · ")}</p>
                      {bullets.length > 0 && (
                        <ul className="mt-1 space-y-1 text-xs text-slate-500">
                          {bullets.map((bullet) => (
                            <li key={bullet.id} className={bullet.hiddenInPdf ? "line-through decoration-slate-600" : ""}>
                              {bullet.text}{bullet.hiddenInPdf && <span className="ml-2 no-underline text-[10px] text-amber-400/80">(hidden in PDF)</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{[e.startDate, e.endDate].filter(Boolean).join(" – ")}</p>
                  </div>
                );
              })}
            </div>
          </DocSection>
        ) : null;
      case "skills":
        return profile.skills.some((group) => group.items.length > 0) ? (
          <DocSection title="Skills" hidden={sectionHidden}>
            <div className="space-y-2">
              {profile.skills
                .filter((group) => group.items.length > 0)
                .map((group) => {
                  const hidden = sectionHidden || group.hiddenInPdf === true;
                  return (
                    <p key={group.id} className={`text-sm leading-6 ${hidden ? "text-slate-500 opacity-55" : "text-slate-300"}`}>
                      <span className="font-semibold text-white">{group.group}:</span>{" "}
                      {group.items.map((item, idx) => (
                        <span key={item.id} className={item.hiddenInPdf ? "text-slate-500 line-through decoration-slate-600" : ""}>
                          {item.text}
                          {idx < group.items.length - 1 ? ", " : ""}
                        </span>
                      ))}
                      {group.hiddenInPdf && <HiddenBadge />}
                    </p>
                  );
                })}
            </div>
          </DocSection>
        ) : null;
      case "certifications":
        return profile.certifications.length > 0 ? (
          <DocSection title="Certifications" hidden={sectionHidden}>
            {profile.certifications.map((c) => {
              const hidden = sectionHidden || c.hiddenInPdf === true;
              return (
                <p key={c.id} className={`mb-1.5 text-sm ${hidden ? "text-slate-500 opacity-55" : "text-slate-300"}`}>
                  {[c.name, c.issuer].filter(Boolean).join(" — ")}
                  {c.date && <span className="text-slate-500"> · {c.date}</span>}
                  {c.credentialId && <span className="text-slate-500"> · ID {c.credentialId}</span>}
                  {c.hiddenInPdf && <HiddenBadge />}
                </p>
              );
            })}
          </DocSection>
        ) : null;
      case "projects":
        return profile.projects.length > 0 ? (
          <DocSection title="Projects" hidden={sectionHidden}>
            {profile.projects.map((p) => {
              const hidden = sectionHidden || p.hiddenInPdf === true;
              const bullets = visibleBulletItems(p.bullets, p.description, true);
              return (
                <div key={p.id} className={`mb-3 ${hidden ? "opacity-55" : ""}`}>
                  <p className="text-sm font-semibold text-white">
                    {p.name}
                    {p.link && <span className="ml-2 text-xs font-normal text-accent-400">{p.link}</span>}
                    {p.hiddenInPdf && <HiddenBadge />}
                  </p>
                  {bullets.length > 0 && (
                    <ul className="space-y-1 text-sm text-slate-300">
                      {bullets.map((bullet) => (
                        <li key={bullet.id} className={bullet.hiddenInPdf ? "text-slate-500 line-through decoration-slate-600" : ""}>
                          {bullet.text}{bullet.hiddenInPdf && <span className="ml-2 no-underline text-[10px] text-amber-400/80">(hidden in PDF)</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </DocSection>
        ) : null;
    }
  }

  const contactHidden = {
    email: profile.pdfHidden?.email === true,
    phone: profile.pdfHidden?.phone === true,
    location: profile.pdfHidden?.location === true,
  };

  return (
    <Card className={compact ? "p-5 sm:p-6" : "p-7 sm:p-10"}>
      <div className="border-b border-white/[0.08] pb-6">
        <h2 className={`font-semibold tracking-tight text-white ${compact ? "text-2xl" : "text-3xl"}`}>
          {profile.name || "Your name"}
        </h2>
        <p className={`mt-1.5 text-sm text-accent-400 ${profile.pdfHidden?.headline ? "opacity-50" : ""}`}>
          {profile.headline}
          {profile.pdfHidden?.headline && <HiddenBadge />}
        </p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-400">
          {profile.email && <span className={`flex items-center gap-1.5 ${contactHidden.email ? "opacity-50" : ""}`}><Mail className="h-3.5 w-3.5" />{profile.email}{contactHidden.email && <EyeOff className="h-3 w-3 text-amber-400" />}</span>}
          {profile.phone && <span className={`flex items-center gap-1.5 ${contactHidden.phone ? "opacity-50" : ""}`}><Phone className="h-3.5 w-3.5" />{profile.phone}{contactHidden.phone && <EyeOff className="h-3 w-3 text-amber-400" />}</span>}
          {profile.location && <span className={`flex items-center gap-1.5 ${contactHidden.location ? "opacity-50" : ""}`}><MapPin className="h-3.5 w-3.5" />{profile.location}{contactHidden.location && <EyeOff className="h-3 w-3 text-amber-400" />}</span>}
          {profile.links.filter((link) => link.label || link.url).map((link, i) =>
            link.url ? (
              <a
                key={`${link.url}-${i}`}
                href={link.url}
                target="_blank"
                rel="noreferrer"
                className={`flex items-center gap-1.5 text-accent-400 hover:underline ${link.hiddenInPdf ? "opacity-50" : ""}`}
              >
                <Link2 className="h-3.5 w-3.5" />
                {link.label || link.url}
                {link.hiddenInPdf && <EyeOff className="h-3 w-3 text-amber-400" />}
              </a>
            ) : (
              <span key={`${link.label}-${i}`} className={`flex items-center gap-1.5 ${link.hiddenInPdf ? "opacity-50" : ""}`}>
                <Link2 className="h-3.5 w-3.5" />
                {link.label}
                {link.hiddenInPdf && <EyeOff className="h-3 w-3 text-amber-400" />}
              </span>
            ),
          )}
        </div>
      </div>

      {sectionOrder.map((id) => (
        <Fragment key={id}>{renderSection(id)}</Fragment>
      ))}
    </Card>
  );
}

function DocSection({ title, children, hidden }: { title: string; children: React.ReactNode; hidden?: boolean }) {
  return (
    <section className={`mt-8 ${hidden ? "opacity-60" : ""}`}>
      <h3 className="mb-4 flex items-center text-[11px] font-bold uppercase tracking-[0.2em] text-accent-400">
        {title}
        {hidden && <HiddenBadge />}
      </h3>
      {children}
    </section>
  );
}
