"use client";

import { useMemo, useState } from "react";
import { Download, FilePlus2, Save, StickyNote, Trash2, X } from "lucide-react";
import type { Note } from "@/lib/types";
import { Card, SectionHeader } from "./ui";

type Props = {
  notes: Note[];
  busy: string | null;
  onSave: (note: { id?: string; title: string; content: string }) => Promise<Note | null>;
  onDelete: (id: string) => Promise<void>;
  fullPage?: boolean;
};

function downloadMarkdown(note: { title: string; content: string }) {
  const name = (note.title || "note").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "note";
  const blob = new Blob([note.content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function NotesPanel({ notes, busy, onSave, onDelete, fullPage = false }: Props) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { title: string; content: string }>>({});

  const openNotes = useMemo(() => openIds.map((id) => notes.find((n) => n.id === id)).filter(Boolean) as Note[], [openIds, notes]);
  const activeNote = notes.find((n) => n.id === activeId) ?? openNotes[0] ?? null;
  const activeDraft = activeNote ? drafts[activeNote.id] ?? { title: activeNote.title, content: activeNote.content } : null;

  function openNote(id: string) {
    setOpenIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setActiveId(id);
    const note = notes.find((n) => n.id === id);
    if (note) setDrafts((prev) => ({ ...prev, [id]: prev[id] ?? { title: note.title, content: note.content } }));
  }

  function closeTab(id: string) {
    setOpenIds((prev) => prev.filter((x) => x !== id));
    setActiveId((cur) => (cur === id ? null : cur));
  }

  async function createNote() {
    const saved = await onSave({ title: "New note", content: "" });
    if (saved) {
      setDrafts((prev) => ({ ...prev, [saved.id]: { title: saved.title, content: saved.content } }));
      openNote(saved.id);
    }
  }

  async function saveActive() {
    if (!activeNote || !activeDraft) return;
    const saved = await onSave({ id: activeNote.id, title: activeDraft.title, content: activeDraft.content });
    if (saved) {
      setDrafts((prev) => ({ ...prev, [saved.id]: { title: saved.title, content: saved.content } }));
      setActiveId(saved.id);
      if (!openIds.includes(saved.id)) setOpenIds((prev) => [...prev, saved.id]);
    }
  }

  return (
    <div>
      {fullPage && (
        <SectionHeader
          eyebrow="Notes"
          title="Notes"
          description="Markdown notes saved locally on your machine. Open multiple tabs and keep job-search notes in their own workspace."
          action={
            <button className="btn-primary text-xs" onClick={() => void createNote()} disabled={busy === "note"}>
              <FilePlus2 className="h-4 w-4" /> New note
            </button>
          }
        />
      )}
    <Card className={fullPage ? "p-6" : "mt-6 p-6"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {!fullPage && (
            <>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <StickyNote className="h-4 w-4 text-accent-400" /> Notes
              </h3>
              <p className="muted mt-1 text-xs">Markdown notes saved locally. Open multiple tabs and keep job-search notes next to your ATS check.</p>
            </>
          )}
          {fullPage && <p className="muted text-xs">Select a note from the list or create a new one. Save to store locally; use Download for a `.md` file.</p>}
        </div>
        {!fullPage && (
          <button className="btn-ghost text-xs" onClick={() => void createNote()} disabled={busy === "note"}>
            <FilePlus2 className="h-4 w-4" /> New note
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2">
          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">All notes</p>
          <div className="mt-1 max-h-56 space-y-1 overflow-auto">
            {notes.length === 0 && <p className="px-2 py-3 text-xs text-slate-500">No notes yet.</p>}
            {notes.map((note) => (
              <button
                key={note.id}
                onClick={() => openNote(note.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${activeNote?.id === note.id ? "bg-accent-500/10 text-accent-300" : "text-slate-300 hover:bg-white/[0.04]"}`}
              >
                <span className="min-w-0 flex-1 truncate">{note.title || "Untitled note"}</span>
                <span className="text-[10px] text-slate-500">{new Date(note.updatedAt).toLocaleDateString()}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap gap-1 border-b border-white/[0.06] pb-2">
            {openNotes.length === 0 && <span className="px-2 py-1 text-xs text-slate-500">Open a note or create a new one.</span>}
            {openNotes.map((note) => (
              <div key={note.id} className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs ${activeNote?.id === note.id ? "bg-white/[0.06] text-white" : "text-slate-400 hover:bg-white/[0.04]"}`}>
                <button onClick={() => { setActiveId(note.id); openNote(note.id); }} className="max-w-[160px] truncate">{note.title || "Untitled"}</button>
                <button onClick={() => closeTab(note.id)} className="text-slate-500 hover:text-slate-200" title="Close tab"><X className="h-3 w-3" /></button>
              </div>
            ))}
          </div>

          {activeNote && activeDraft ? (
            <div className="mt-3 space-y-3">
              <input
                className="input"
                value={activeDraft.title}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [activeNote.id]: { ...(prev[activeNote.id] ?? activeDraft), title: e.target.value } }))}
                placeholder="Note title"
              />
              <textarea
                className="input min-h-[220px] resize-y font-mono text-xs leading-6"
                value={activeDraft.content}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [activeNote.id]: { ...(prev[activeNote.id] ?? activeDraft), content: e.target.value } }))}
                placeholder={"# Notes\n\n- Follow up with...\n- Tailor resume for..."}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-primary text-xs" onClick={() => void saveActive()} disabled={busy === "note"}>
                  <Save className="h-4 w-4" /> Save note
                </button>
                <button className="btn-ghost text-xs" onClick={() => downloadMarkdown(activeDraft)} title="Download as .md file">
                  <Download className="h-4 w-4" /> Download .md
                </button>
                <button
                  className="btn-ghost text-xs text-rose-300/80 hover:text-rose-300"
                  onClick={() => {
                    if (!window.confirm(`Delete note "${activeNote.title}"?`)) return;
                    closeTab(activeNote.id);
                    void onDelete(activeNote.id);
                  }}
                  disabled={busy === "note"}
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
                {activeNote.filePath && <span className="text-[10px] text-slate-500">Saved to: {activeNote.filePath}</span>}
              </div>
            </div>
          ) : (
            <div className="mt-6 text-xs text-slate-500">Select a note to edit. Notes are stored locally and can be downloaded as Markdown.</div>
          )}
        </div>
      </div>
    </Card>
    </div>
  );
}
