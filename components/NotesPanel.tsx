"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Bold,
  ChevronDown,
  ChevronRight,
  Code,
  Download,
  Eye,
  FolderDown,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Quote,
  Save,
  SquareCode,
  Strikethrough,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Note } from "@/lib/types";

type Props = {
  notes: Note[];
  busy: string | null;
  onSave: (note: { id?: string; title: string; content: string }) => Promise<Note | null>;
  onDelete: (id: string) => Promise<void>;
  fullPage?: boolean;
};

type Selection = { start: number; end: number };

function noteFileName(note: { title: string }, used: Set<string>) {
  const base =
    (note.title || "note")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "note";
  let name = `${base}.md`;
  let n = 2;
  while (used.has(name.toLowerCase())) {
    name = `${base}-${n}.md`;
    n += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function downloadMarkdown(note: { title: string; content: string }) {
  const name = noteFileName(note, new Set());
  const blob = new Blob([note.content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

async function saveAllNotesToFolder(notes: Array<{ title: string; content: string }>) {
  if (notes.length === 0) {
    window.alert("No notes to save.");
    return;
  }

  const used = new Set<string>();
  const files = notes.map((note) => ({ name: noteFileName(note, used), content: note.content ?? "" }));

  // Prefer a real folder picker when available (Chromium/Electron).
  const picker = (window as unknown as { showDirectoryPicker?: () => Promise<{ getFileHandle: (name: string, opts: { create: boolean }) => Promise<{ createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }> }> }> }).showDirectoryPicker;
  if (typeof picker === "function") {
    const dir = await picker();
    for (const file of files) {
      const handle = await dir.getFileHandle(file.name, { create: true });
      const writable = await handle.createWritable();
      await writable.write(new Blob([file.content], { type: "text/markdown;charset=utf-8" }));
      await writable.close();
    }
    return;
  }

  // Fallback: download a ZIP containing all notes.
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const file of files) zip.file(file.name, file.content);
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `job-search-suite-notes-${new Date().toISOString().slice(0, 10)}.zip`;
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
      className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-0.5 h-4 w-px self-center bg-white/10" aria-hidden="true" />;
}

const TABLE_SNIPPET = "| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |";

export default function NotesPanel({ notes, busy, onSave, onDelete, fullPage = false }: Props) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { title: string; content: string }>>({});
  const [previewMode, setPreviewMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingSelection = useRef<{ id: string } & Selection | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const openNotes = useMemo(() => openIds.map((id) => notes.find((n) => n.id === id)).filter(Boolean) as Note[], [openIds, notes]);
  const activeNote = notes.find((n) => n.id === activeId) ?? openNotes[0] ?? null;
  const activeDraft = activeNote ? drafts[activeNote.id] ?? { title: activeNote.title, content: activeNote.content } : null;
  const previewing = previewMode;

  useEffect(() => {
    if (!renamingId) return;
    const t = window.setTimeout(() => renameInputRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [renamingId]);

  function resizeEditor() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    const min = Math.floor(window.innerHeight * 0.66);
    el.style.height = `${Math.max(el.scrollHeight, min)}px`;
  }

  useEffect(() => {
    if (!activeNote || previewing) return;
    const t = window.setTimeout(resizeEditor, 0);
    return () => window.clearTimeout(t);
  }, [activeNote?.id, previewing, activeDraft?.content]);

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

  function setPreview(_id: string, value: boolean) {
    setPreviewMode(value);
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

  async function handleSaveAll() {
    try {
      await saveAllNotesToFolder(
        notes.map((n) => ({
          title: drafts[n.id]?.title ?? n.title,
          content: drafts[n.id]?.content ?? n.content,
        })),
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      window.alert(error instanceof Error ? error.message : "Could not save notes.");
    }
  }

  function updateDraft(id: string, patch: Partial<{ title: string; content: string }>) {
    const note = notes.find((n) => n.id === id);
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? { title: note?.title ?? "", content: note?.content ?? "" }), ...patch },
    }));
  }

  function startRename(id: string) {
    const note = notes.find((n) => n.id === id);
    const draft = drafts[id];
    setRenamingId(id);
    setRenameValue(draft?.title ?? note?.title ?? "");
  }

  async function commitRename(id: string) {
    const nextTitle = renameValue.trim() || "Untitled note";
    const note = notes.find((n) => n.id === id);
    const current = drafts[id] ?? (note ? { title: note.title, content: note.content } : null);
    setRenamingId(null);
    if (!note || !current) return;
    if ((current.title || "").trim() === nextTitle) {
      updateDraft(id, { title: nextTitle });
      return;
    }
    updateDraft(id, { title: nextTitle });
    const saved = await onSave({ id, title: nextTitle, content: current.content });
    if (saved) {
      setDrafts((prev) => ({ ...prev, [saved.id]: { title: saved.title, content: saved.content } }));
    }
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
      resizeEditor();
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
    toggleLines((line) => /^\s*[-*+]\s+/.test(line), (line) => `- ${line.replace(/^\s*/, "")}`, (line) => line.replace(/^\s*[-*+]\s+/, ""));
  }

  function toggleOrderedList() {
    toggleLines((line) => /^\s*\d+\.\s+/.test(line), (line, ordinal) => `${ordinal}. ${line.replace(/^\s*/, "")}`, (line) => line.replace(/^\s*\d+\.\s+/, ""));
  }

  function toggleTaskList() {
    toggleLines(
      (line) => /^\s*[-*+]\s+\[[ xX]\]\s+/.test(line),
      (line) => `- [ ] ${line.replace(/^\s*[-*+]\s+/, "").replace(/^\[[ xX]\]\s+/, "")}`,
      (line) => line.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, ""),
    );
  }

  function toggleQuote() {
    toggleLines((line) => /^\s*>\s?/.test(line), (line) => `> ${line.replace(/^\s*/, "")}`, (line) => line.replace(/^\s*>\s?/, ""));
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
    <div className={fullPage ? "flex min-h-[calc(100vh-6rem)] flex-col" : undefined}>
      <div className={fullPage ? "flex min-h-[calc(100vh-6rem)] flex-1 flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/20" : "mt-6 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/20"}>
        <div className={`flex flex-1 ${sidebarOpen ? "flex-col lg:flex-row" : "flex-col"}`}>
          {sidebarOpen ? (
            <aside className="flex w-full shrink-0 flex-col border-b border-white/[0.06] bg-ink-900/30 lg:w-60 lg:border-b-0 lg:border-r">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-400">Notes</span>
                  <span className="text-[10px] text-slate-600">{notes.length}</span>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => void handleSaveAll()}
                    disabled={notes.length === 0}
                    title="Save all notes to folder"
                    aria-label="Save all notes to folder"
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
                  >
                    <FolderDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void createNote()}
                    disabled={busy === "note"}
                    title="New note"
                    aria-label="New note"
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition hover:bg-white/[0.08] hover:text-accent-300 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    title="Collapse notes list"
                    aria-label="Collapse notes list"
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
                  >
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
                {notes.length === 0 && <p className="px-2 py-4 text-[11px] text-slate-500">No notes yet.</p>}
                {notes.map((note) => {
                  const isActive = activeNote?.id === note.id;
                  const isRenaming = renamingId === note.id;
                  const label = drafts[note.id]?.title ?? note.title ?? "Untitled note";
                  return (
                    <div
                      key={note.id}
                      className={`group flex items-center rounded-md px-2 py-1.5 text-[12px] ${isActive ? "bg-accent-500/10 text-accent-200" : "text-slate-300 hover:bg-white/[0.04]"}`}
                    >
                      {isRenaming ? (
                        <input
                          ref={renameInputRef}
                          className="min-w-0 flex-1 rounded border border-accent-500/40 bg-ink-900/90 px-1.5 py-0.5 text-[12px] text-slate-100 outline-none"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => void commitRename(note.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void commitRename(note.id);
                            }
                            if (e.key === "Escape") {
                              e.preventDefault();
                              setRenamingId(null);
                            }
                          }}
                        />
                      ) : (
                        <button
                          onClick={() => openNote(note.id)}
                          onDoubleClick={() => startRename(note.id)}
                          className="min-w-0 flex-1 truncate text-left"
                          title="Double-click to rename"
                        >
                          {label || "Untitled note"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </aside>
          ) : (
            <div className="flex items-center gap-1 border-b border-white/[0.06] px-3 py-2">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[11px] text-slate-400 hover:bg-white/[0.06] hover:text-white"
                title="Show notes list"
              >
                <PanelLeftOpen className="h-3.5 w-3.5" /> Notes
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAll()}
                disabled={notes.length === 0}
                className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[11px] text-slate-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
                title="Save all notes to folder"
              >
                <FolderDown className="h-3.5 w-3.5" /> Save all
              </button>
              <button
                type="button"
                onClick={() => void createNote()}
                disabled={busy === "note"}
                className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[11px] text-slate-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
                title="New note"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex min-w-0 flex-1 flex-col">
            {openNotes.length > 0 && (
              <div className="flex items-center gap-0.5 overflow-x-auto border-b border-white/[0.06] px-2 py-1">
                {openNotes.map((note) => {
                  const label = drafts[note.id]?.title ?? note.title ?? "Untitled";
                  const isActive = activeNote?.id === note.id;
                  return (
                    <div
                      key={note.id}
                      className={`group flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] ${isActive ? "bg-white/[0.06] text-slate-100" : "text-slate-500 hover:bg-white/[0.03] hover:text-slate-300"}`}
                    >
                      <button
                        onClick={() => {
                          setActiveId(note.id);
                          openNote(note.id);
                        }}
                        onDoubleClick={() => startRename(note.id)}
                        className="max-w-[160px] truncate"
                        title={label || "Untitled"}
                      >
                        {label || "Untitled"}
                      </button>
                      <button onClick={() => closeTab(note.id)} className="rounded p-0.5 text-slate-600 hover:text-slate-300" title="Close tab">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {activeNote && activeDraft ? (
              <div className="flex flex-1 flex-col">
                <div className="border-b border-white/[0.06] px-3 py-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      {!previewing && (
                        <button
                          type="button"
                          onClick={() => setToolsOpen((v) => !v)}
                          className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[11px] text-slate-400 hover:bg-white/[0.06] hover:text-white"
                          title={toolsOpen ? "Hide tools" : "Show tools"}
                          aria-expanded={toolsOpen}
                          aria-controls="notes-tools"
                        >
                          {toolsOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          Tools
                        </button>
                      )}

                      <div className="inline-flex rounded-md border border-white/10 bg-ink-900/60 p-0.5" role="tablist" aria-label="Note view">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={!previewing}
                          onClick={() => setPreview(activeNote.id, false)}
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] transition ${!previewing ? "bg-white/[0.08] text-white" : "text-slate-400 hover:text-slate-200"}`}
                        >
                          <Pencil className="h-3 w-3" /> Write
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={previewing}
                          onClick={() => setPreview(activeNote.id, true)}
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] transition ${previewing ? "bg-white/[0.08] text-white" : "text-slate-400 hover:text-slate-200"}`}
                        >
                          <Eye className="h-3 w-3" /> Preview
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[11px] text-slate-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-40" onClick={() => void saveActive()} disabled={busy === "note"} title="Save note">
                        <Save className="h-3.5 w-3.5" /> Save
                      </button>
                      <button className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[11px] text-slate-400 hover:bg-white/[0.06] hover:text-white" onClick={() => downloadMarkdown(activeDraft)} title="Download as .md file">
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[11px] text-rose-300/70 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-40"
                        onClick={() => {
                          if (!window.confirm(`Delete note "${activeNote.title}"?`)) return;
                          closeTab(activeNote.id);
                          void onDelete(activeNote.id);
                        }}
                        disabled={busy === "note"}
                        title="Delete note"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {toolsOpen && !previewing && (
                    <div id="notes-tools" className="mt-2 flex flex-wrap items-center gap-0.5">
                      <ToolbarButton label="Bold (Ctrl+B)" onClick={() => wrapInline("**", "**", "bold text")}><Bold className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Italic (Ctrl+I)" onClick={() => wrapInline("_", "_", "italic text")}><Italic className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Strikethrough" onClick={() => wrapInline("~~", "~~", "strikethrough")}><Strikethrough className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Inline code" onClick={() => wrapInline("`", "`", "code")}><Code className="h-3.5 w-3.5" /></ToolbarButton>
                      <Divider />
                      <ToolbarButton label="Heading 1" onClick={() => setHeading(1)}><Heading1 className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Heading 2" onClick={() => setHeading(2)}><Heading2 className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Heading 3" onClick={() => setHeading(3)}><Heading3 className="h-3.5 w-3.5" /></ToolbarButton>
                      <Divider />
                      <ToolbarButton label="Bullet list" onClick={toggleBulletList}><List className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Numbered list" onClick={toggleOrderedList}><ListOrdered className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Task list" onClick={toggleTaskList}><ListChecks className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Blockquote" onClick={toggleQuote}><Quote className="h-3.5 w-3.5" /></ToolbarButton>
                      <Divider />
                      <ToolbarButton label="Link (Ctrl+K)" onClick={insertLink}><Link2 className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Code block" onClick={toggleCodeBlock}><SquareCode className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Table" onClick={() => insertBlock(TABLE_SNIPPET)}><Table2 className="h-3.5 w-3.5" /></ToolbarButton>
                      <ToolbarButton label="Horizontal rule" onClick={() => insertBlock("---")}><Minus className="h-3.5 w-3.5" /></ToolbarButton>
                    </div>
                  )}
                </div>

                <div className="flex-1 px-5 py-4 sm:px-8">
                  <input
                    className="w-full bg-transparent text-2xl font-semibold tracking-tight text-slate-100 outline-none placeholder:text-slate-600"
                    value={activeDraft.title}
                    onChange={(e) => updateDraft(activeNote.id, { title: e.target.value })}
                    onBlur={() => {
                      if (!activeDraft.title.trim()) updateDraft(activeNote.id, { title: "Untitled note" });
                    }}
                    placeholder="Untitled"
                    aria-label="Note title"
                  />

                  <div className="mt-4">
                    {previewing ? (
                      <div className="markdown-body min-h-[66vh] pb-16">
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
                          <p className="text-sm text-slate-500">Nothing to preview yet.</p>
                        )}
                      </div>
                    ) : (
                      <textarea
                        ref={textareaRef}
                        className="block min-h-[66vh] w-full resize-none overflow-hidden bg-transparent font-mono text-[13px] leading-7 text-slate-200 outline-none placeholder:text-slate-600"
                        value={activeDraft.content}
                        onChange={(e) => {
                          updateDraft(activeNote.id, { content: e.target.value });
                          resizeEditor();
                        }}
                        onKeyDown={handleEditorKeyDown}
                        placeholder={"Start writing...\n\n# Heading\n- List item\n- [ ] Task"}
                        spellCheck={false}
                      />
                    )}
                  </div>
                </div>

                {activeNote.filePath && (
                  <div className="border-t border-white/[0.06] px-4 py-1.5">
                    <span className="text-[10px] text-slate-600">Saved to: {activeNote.filePath}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center px-6 py-20 text-center">
                <div>
                  <p className="text-sm text-slate-400">No note open</p>
                  <p className="mt-1 text-xs text-slate-600">Select a note from the sidebar, or press + to create one.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
