"use client";

import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Bold,
  Code,
  Download,
  Eye,
  FilePlus2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pencil,
  Quote,
  Save,
  SquareCode,
  StickyNote,
  Strikethrough,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Note } from "@/lib/types";
import { Card, SectionHeader } from "./ui";

type Props = {
  notes: Note[];
  busy: string | null;
  onSave: (note: { id?: string; title: string; content: string }) => Promise<Note | null>;
  onDelete: (id: string) => Promise<void>;
  fullPage?: boolean;
};

type Selection = { start: number; end: number };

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

function ToolbarButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      title={label}
      aria-label={label}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px self-center bg-white/10" aria-hidden="true" />;
}

const TABLE_SNIPPET = "| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |";

export default function NotesPanel({ notes, busy, onSave, onDelete, fullPage = false }: Props) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { title: string; content: string }>>({});
  const [previewNotes, setPreviewNotes] = useState<Record<string, boolean>>({});
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingSelection = useRef<{ id: string } & Selection | null>(null);

  const openNotes = useMemo(() => openIds.map((id) => notes.find((n) => n.id === id)).filter(Boolean) as Note[], [openIds, notes]);
  const activeNote = notes.find((n) => n.id === activeId) ?? openNotes[0] ?? null;
  const activeDraft = activeNote ? drafts[activeNote.id] ?? { title: activeNote.title, content: activeNote.content } : null;
  const previewing = activeNote ? previewNotes[activeNote.id] ?? false : false;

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

  function setPreview(id: string, value: boolean) {
    setPreviewNotes((prev) => ({ ...prev, [id]: value }));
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

  function updateDraft(id: string, patch: Partial<{ title: string; content: string }>) {
    const note = notes.find((n) => n.id === id);
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? { title: note?.title ?? "", content: note?.content ?? "" }), ...patch },
    }));
  }

  function commitContent(next: string, selection?: Selection) {
    if (!activeNote) return;
    const id = activeNote.id;
    updateDraft(id, { content: next });
    if (!selection) return;
    pendingSelection.current = { id, ...selection };
    window.setTimeout(() => {
      const el = textareaRef.current;
      const pending = pendingSelection.current;
      if (!el || !pending || pending.id !== id) return;
      el.focus();
      el.setSelectionRange(pending.start, pending.end);
    }, 0);
  }

  function getSelection() {
    const el = textareaRef.current;
    const value = activeDraft?.content ?? "";
    return {
      value,
      start: el?.selectionStart ?? value.length,
      end: el?.selectionEnd ?? value.length,
    };
  }

  function wrapInline(prefix: string, suffix: string, placeholder: string) {
    const { value, start, end } = getSelection();
    const selected = value.slice(start, end);
    const text = selected || placeholder;
    const next = value.slice(0, start) + prefix + text + suffix + value.slice(end);
    const selStart = start + prefix.length;
    commitContent(next, { start: selStart, end: selStart + text.length });
  }

  function mapSelectedLines(transform: (line: string, index: number) => string) {
    const { value, start, end } = getSelection();
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = value.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    const nextBlock = block
      .split("\n")
      .map((line, index) => transform(line, index))
      .join("\n");
    const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
    commitContent(next, { start: lineStart, end: lineStart + nextBlock.length });
  }

  function toggleLines(
    matches: (line: string) => boolean,
    add: (line: string, ordinal: number) => string,
    remove: (line: string) => string,
  ) {
    const { value, start, end } = getSelection();
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = value.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    const lines = block.split("\n");
    const meaningful = lines.filter((line) => line.trim().length > 0);
    const removeAll = meaningful.length > 0 && meaningful.every(matches);
    let ordinal = 0;
    const nextBlock = lines
      .map((line) => {
        if (!line.trim()) return line;
        if (removeAll) return remove(line);
        ordinal += 1;
        return add(line, ordinal);
      })
      .join("\n");
    const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
    commitContent(next, { start: lineStart, end: lineStart + nextBlock.length });
  }

  function setHeading(level: 1 | 2 | 3) {
    mapSelectedLines((line) => (line.trim() ? `${"#".repeat(level)} ${line.replace(/^#{1,6}\s+/, "").trimStart()}` : line));
  }

  function toggleBulletList() {
    toggleLines(
      (line) => /^\s*[-*+]\s+/.test(line),
      (line) => `- ${line.replace(/^\s*/, "")}`,
      (line) => line.replace(/^\s*[-*+]\s+/, ""),
    );
  }

  function toggleOrderedList() {
    toggleLines(
      (line) => /^\s*\d+\.\s+/.test(line),
      (line, ordinal) => `${ordinal}. ${line.replace(/^\s*/, "")}`,
      (line) => line.replace(/^\s*\d+\.\s+/, ""),
    );
  }

  function toggleTaskList() {
    toggleLines(
      (line) => /^\s*[-*+]\s+\[[ xX]\]\s+/.test(line),
      (line) => `- [ ] ${line.replace(/^\s*[-*+]\s+/, "").replace(/^\[[ xX]\]\s+/, "")}`,
      (line) => line.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, ""),
    );
  }

  function toggleQuote() {
    toggleLines(
      (line) => /^\s*>\s?/.test(line),
      (line) => `> ${line.replace(/^\s*/, "")}`,
      (line) => line.replace(/^\s*>\s?/, ""),
    );
  }

  function toggleCodeBlock() {
    const { value, start, end } = getSelection();
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = value.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    const trimmed = block.trim();
    const fenced = /^```[^\n]*\n?([\s\S]*?)\n?```$/.exec(trimmed);
    const nextBlock = fenced ? fenced[1] : `\`\`\`\n${block}\n\`\`\``;
    const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
    commitContent(next, { start: lineStart, end: lineStart + nextBlock.length });
  }

  function insertBlock(snippet: string) {
    const { value, start, end } = getSelection();
    const before = value.slice(0, start);
    const after = value.slice(end);
    const lead = before.length === 0 || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const trail = after.length === 0 || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    const insertion = `${lead}${snippet}${trail}`;
    const next = before + insertion + after;
    const caret = start + lead.length + snippet.length;
    commitContent(next, { start: caret, end: caret });
  }

  function insertLink() {
    const { value, start, end } = getSelection();
    const label = value.slice(start, end) || "link text";
    const next = value.slice(0, start) + `[${label}](url)` + value.slice(end);
    const urlStart = start + label.length + 3;
    commitContent(next, { start: urlStart, end: urlStart + 3 });
  }

  function handleEditorKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === "b") {
      event.preventDefault();
      wrapInline("**", "**", "bold text");
    } else if (key === "i") {
      event.preventDefault();
      wrapInline("_", "_", "italic text");
    } else if (key === "k") {
      event.preventDefault();
      insertLink();
    }
  }

  return (
    <div>
      {fullPage && (
        <SectionHeader
          eyebrow="Notes"
          title="Notes"
          description="Markdown notes saved locally on your machine. Format with the toolbar, preview the result, and keep job-search notes in their own workspace."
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
                  onChange={(e) => updateDraft(activeNote.id, { title: e.target.value })}
                  placeholder="Note title"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-white/10 bg-ink-900/70 p-0.5" role="tablist" aria-label="Note view">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={!previewing}
                      onClick={() => setPreview(activeNote.id, false)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition ${!previewing ? "bg-white/[0.08] text-white" : "text-slate-400 hover:text-slate-200"}`}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Write
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewing}
                      onClick={() => setPreview(activeNote.id, true)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition ${previewing ? "bg-white/[0.08] text-white" : "text-slate-400 hover:text-slate-200"}`}
                    >
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </button>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">Markdown</span>
                </div>

                {!previewing && (
                  <div className="flex flex-wrap items-center gap-0.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-1.5">
                    <ToolbarButton label="Bold (Ctrl+B)" onClick={() => wrapInline("**", "**", "bold text")}>
                      <Bold className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Italic (Ctrl+I)" onClick={() => wrapInline("_", "_", "italic text")}>
                      <Italic className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Strikethrough" onClick={() => wrapInline("~~", "~~", "strikethrough")}>
                      <Strikethrough className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Inline code" onClick={() => wrapInline("`", "`", "code")}>
                      <Code className="h-4 w-4" />
                    </ToolbarButton>
                    <Divider />
                    <ToolbarButton label="Heading 1" onClick={() => setHeading(1)}>
                      <Heading1 className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Heading 2" onClick={() => setHeading(2)}>
                      <Heading2 className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Heading 3" onClick={() => setHeading(3)}>
                      <Heading3 className="h-4 w-4" />
                    </ToolbarButton>
                    <Divider />
                    <ToolbarButton label="Bullet list" onClick={toggleBulletList}>
                      <List className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Numbered list" onClick={toggleOrderedList}>
                      <ListOrdered className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Task list" onClick={toggleTaskList}>
                      <ListChecks className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Blockquote" onClick={toggleQuote}>
                      <Quote className="h-4 w-4" />
                    </ToolbarButton>
                    <Divider />
                    <ToolbarButton label="Link (Ctrl+K)" onClick={insertLink}>
                      <Link2 className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Code block" onClick={toggleCodeBlock}>
                      <SquareCode className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Table" onClick={() => insertBlock(TABLE_SNIPPET)}>
                      <Table2 className="h-4 w-4" />
                    </ToolbarButton>
                    <ToolbarButton label="Horizontal rule" onClick={() => insertBlock("---")}>
                      <Minus className="h-4 w-4" />
                    </ToolbarButton>
                  </div>
                )}

                {previewing ? (
                  <div className="markdown-body min-h-[220px] rounded-xl border border-white/10 bg-ink-900/60 p-4">
                    {activeDraft.content.trim() ? (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          a: ({ children, node: _node, ...props }) => (
                            <a {...props} target="_blank" rel="noreferrer noopener">
                              {children}
                            </a>
                          ),
                        }}
                      >
                        {activeDraft.content}
                      </ReactMarkdown>
                    ) : (
                      <p className="text-xs text-slate-500">Nothing to preview yet. Switch to Write and start typing.</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    ref={textareaRef}
                    className="input min-h-[220px] resize-y font-mono text-xs leading-6"
                    value={activeDraft.content}
                    onChange={(e) => updateDraft(activeNote.id, { content: e.target.value })}
                    onKeyDown={handleEditorKeyDown}
                    placeholder={"# Notes\n\n- Follow up with...\n- Tailor resume for...\n\nUse the toolbar above for formatting."}
                  />
                )}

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
