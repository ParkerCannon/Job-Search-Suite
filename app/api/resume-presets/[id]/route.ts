import { NextResponse } from "next/server";
import { deleteResumePreset } from "@/lib/db";

export const runtime = "nodejs";

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await deleteResumePreset(id);
  return NextResponse.json({ ok: true });
}
