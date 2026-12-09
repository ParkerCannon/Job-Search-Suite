import { NextResponse } from "next/server";
import { listNotes, saveNote, getNote } from "@/lib/db";
import fs from "node:fs";
import path from "node:path";

export const runtime = "nodejs";

function notesDir() {
  const dir = path.join(process.cwd(), "data", "notes");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "note";
}

export async function GET() {
  return NextResponse.json({ notes: await listNotes() });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { id?: string; title?: string; content?: string };
    const saved = await saveNote({ id: body.id, title: body.title ?? "Untitled note", content: body.content ?? "" });
    const dir = notesDir();
    const file = path.join(dir, `${slugify(saved.title)}-${saved.id.slice(0, 8)}.md`);
    const existing = await getNote(saved.id);
    // clean up old file name if title changed
    if (existing?.filePath && existing.filePath !== file && fs.existsSync(existing.filePath)) {
      try { fs.unlinkSync(existing.filePath); } catch {}
    }
    fs.writeFileSync(file, saved.content, "utf8");
    const final = await saveNote({ id: saved.id, title: saved.title, content: saved.content, filePath: file });
    return NextResponse.json({ note: final });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save note." }, { status: 500 });
  }
}
