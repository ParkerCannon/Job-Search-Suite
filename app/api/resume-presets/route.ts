import { NextResponse } from "next/server";
import { listResumePresets, saveResumePreset } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ presets: await listResumePresets() });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { id?: string; name?: string; profile?: unknown };
    if (!body.profile) return NextResponse.json({ error: "A profile is required." }, { status: 400 });
    const preset = await saveResumePreset(body.id ?? null, body.name ?? "Untitled preset", body.profile as any);
    return NextResponse.json({ preset });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save preset." }, { status: 500 });
  }
}
