import { NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/db";
import { normalizeJobDiscoverySettings } from "@/lib/jobs/sourceInfo";
import type { AppSettings } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ settings: await getSettings() });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Partial<AppSettings>;
    const current = await getSettings();
    const settings = await saveSettings({
      ai: { ...current.ai, ...(body.ai ?? {}) },
      weights: { ...current.weights, ...(body.weights ?? {}) },
      targetRole: body.targetRole ?? current.targetRole,
      jobDiscovery: normalizeJobDiscoverySettings({
        ...current.jobDiscovery,
        ...(body.jobDiscovery ?? {}),
      }),
      profileLinks: {
        linkedin: body.profileLinks?.linkedin ?? current.profileLinks.linkedin,
        indeed: body.profileLinks?.indeed ?? current.profileLinks.indeed,
        jobBoards: Array.isArray(body.profileLinks?.jobBoards) ? body.profileLinks!.jobBoards : current.profileLinks.jobBoards ?? [],
      },
      pdfPageMode: body.pdfPageMode === "multiple" ? "multiple" : body.pdfPageMode === "single" ? "single" : current.pdfPageMode,
    });
    return NextResponse.json({ settings });
  } catch {
    return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
  }
}
