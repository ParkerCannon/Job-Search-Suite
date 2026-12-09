import { NextResponse } from "next/server";
import { deleteNote, getNote } from "@/lib/db";
import fs from "node:fs";

export const runtime = "nodejs";

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await getNote(id);
  await deleteNote(id);
  if (existing?.filePath && fs.existsSync(existing.filePath)) {
    try { fs.unlinkSync(existing.filePath); } catch {}
  }
  return NextResponse.json({ ok: true });
}
