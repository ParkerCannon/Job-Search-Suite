"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Bold,
  BriefcaseBusiness,
  ChevronDown,
  ChevronRight,
  Code,
  Download,
  ExternalLink,
  Eye,
  FolderDown,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Linkedin,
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
import type { CareerTarget, Note, ProfileLinksSettings } from "@/lib/types";

type Props = {
  notes: Note[];
  busy: string | null;
  onSave: (note: { id?: string; title: string; content: string }) => Promise<Note | null>;
  onDelete: (id: string) => Promise<void>;
  fullPage?: boolean;
  profileLinks?: ProfileLinksSettings;
  careerTargets?: CareerTarget[];
  onAddCareerTarget?: (name: string, url: string) => Promise<boolean>;
  onRemoveCareerTarget?: (id: string) => Promise<boolean>;
  onReorderCareerTargets?: (targets: CareerTarget[]) => Promise<boolean>;
  jobBoards?: { id: string; name: string; url: string }[];
  onAddJobBoard?: (name: string, url: string) => Promise<boolean>;
  onRemoveJobBoard?: (id: string) => Promise<boolean>;
  onReorderJobBoards?: (items: { id: string; name: string; url: string }[]) => Promise<boolean>;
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

function normalizeExternalUrl(value: string | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw.replace(/^\/+/, "")}`;
}

export default function NotesPanel({ notes, busy, onSave, onDelete, fullPage = false, profileLinks, careerTargets = [], onAddCareerTarget, onRemoveCareerTarget, onReorderCareerTargets, jobBoards = [], onAddJobBoard, onRemoveJobBoard, onReorderJobBoards }: Props) {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { title: string; content: string }>>({});
  const [previewMode, setPreviewMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [addingCareer, setAddingCareer] = useState(false);
  const [careerName, setCareerName] = useState("");
  const [careerUrl, setCareerUrl] = useState("");
  const [careerBusy, setCareerBusy] = useState(false);
  const [draggingCareerId, setDraggingCareerId] = useState<string | null>(null);
  const [dragOverCareerId, setDragOverCareerId] = useState<string | null>(null);
  const draggingCareerIdRef = useRef<string | null>(null);

  const [addingBoard, setAddingBoard] = useState(false);
  const [boardName, setBoardName] = useState("");
  const [boardUrl, setBoardUrl] = useState("");
  const [boardBusy, setBoardBusy] = useState(false);
  const [draggingBoardId, setDraggingBoardId] = useState<string | null>(null);
  const [dragOverBoardId, setDragOverBoardId] = useState<string | null>(null);
  const draggingBoardIdRef = useRef<string | null>(null);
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

  const linkedinUrl = normalizeExternalUrl(profileLinks?.linkedin);
  const indeedUrl = normalizeExternalUrl(profileLinks?.indeed);
  const profileButtonBase = "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition";
  const profileButtonOn = "border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-accent-500/30 hover:bg-accent-500/10 hover:text-accent-200";
  const profileButtonOff = "border-white/[0.05] bg-white/[0.02] text-slate-600 cursor-not-allowed";

  const unifiedJobBoards = useMemo(() => {
    const items: { id: string; name: string; url: string; builtin?: "linkedin" | "indeed" }[] = [];
    const seen = new Set<string>();
    const push = (item: { id: string; name: string; url: string; builtin?: "linkedin" | "indeed" }) => {
      const key = item.url.trim().toLowerCase();
      if (!item.url.trim() || seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };
    for (const b of jobBoards) {
      if (b.id === "builtin-linkedin") { if (linkedinUrl) push({ id: "builtin-linkedin", name: "LinkedIn", url: linkedinUrl, builtin: "linkedin" }); continue; }
      if (b.id === "builtin-indeed") { if (indeedUrl) push({ id: "builtin-indeed", name: "Indeed", url: indeedUrl, builtin: "indeed" }); continue; }
      const href = normalizeExternalUrl(b.url);
      if (href) push({ id: b.id, name: b.name, url: href });
    }
    if (!items.some((b) => b.id === "builtin-linkedin") && linkedinUrl) items.unshift({ id: "builtin-linkedin", name: "LinkedIn", url: linkedinUrl, builtin: "linkedin" });
    if (!items.some((b) => b.id === "builtin-indeed") && indeedUrl) items.splice(items.some((b) => b.id === "builtin-linkedin") ? 1 : 0, 0, { id: "builtin-indeed", name: "Indeed", url: indeedUrl, builtin: "indeed" });
    return items;
  }, [jobBoards, linkedinUrl, indeedUrl]);

  async function handleCareerDrop(targetId: string) {
    const sourceId = draggingCareerIdRef.current ?? draggingCareerId;
    setDragOverCareerId(null);
    if (!sourceId || sourceId === targetId || !onReorderCareerTargets) return;
    const from = careerTargets.findIndex((t) => t.id === sourceId);
    const to = careerTargets.findIndex((t) => t.id === targetId);
    if (from < 0 || to < 0) {
      draggingCareerIdRef.current = null;
      setDraggingCareerId(null);
      return;
    }
    const next = [...careerTargets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    draggingCareerIdRef.current = null;
    setDraggingCareerId(null);
    await onReorderCareerTargets(next);
  }

  async function handleBoardDrop(targetId: string) {
    const sourceId = draggingBoardIdRef.current ?? draggingBoardId;
    setDragOverBoardId(null);
    if (!sourceId || sourceId === targetId || !onReorderJobBoards) return;
    const from = unifiedJobBoards.findIndex((b) => b.id === sourceId);
    const to = unifiedJobBoards.findIndex((b) => b.id === targetId);
    if (from < 0 || to < 0) {
      draggingBoardIdRef.current = null;
      setDraggingBoardId(null);
      return;
    }
    const next = [...unifiedJobBoards];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    draggingBoardIdRef.current = null;
    setDraggingBoardId(null);
    await onReorderJobBoards(next.map(({ id, name, url }) => ({ id, name, url })));
  }

  async function submitJobBoard() {
    const name = boardName.trim();
    const url = boardUrl.trim();
    if (!url) {
      window.alert("Enter a job board URL.");
      return;
    }
    if (!onAddJobBoard) return;
    setBoardBusy(true);
    try {
      const ok = await onAddJobBoard(name, url);
      if (ok) {
        setBoardName("");
        setBoardUrl("");
        setAddingBoard(false);
      }
    } finally {
      setBoardBusy(false);
    }
  }

  async function submitCareerTarget() {
    const name = careerName.trim();
    const url = careerUrl.trim();
    if (!url) {
      window.alert("Enter a company career page URL.");
      return;
    }
    if (!onAddCareerTarget) return;
    setCareerBusy(true);
    try {
      const ok = await onAddCareerTarget(name, url);
      if (ok) {
        setCareerName("");
        setCareerUrl("");
        setAddingCareer(false);
      }
    } finally {
      setCareerBusy(false);
    }
  }

  return (
    <div className={fullPage ? "flex min-h-[calc(100vh-6rem)] flex-col" : undefined}>
      <div className="mb-4 flex flex-col items-start gap-2">
        <div className="flex w-full flex-col items-start gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">Job board pages</span>
            <button
              type="button"
              onClick={() => setAddingBoard((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:border-accent-500/30 hover:bg-accent-500/10 hover:text-accent-200"
            >
              <Plus className="h-3 w-3" />
              Add job board
            </button>
          </div>

          {addingBoard && (
            <div className="flex w-full max-w-2xl flex-wrap items-end gap-2 rounded-lg border border-white/[0.07] bg-ink-900/40 p-2.5">
              <label className="min-w-[180px] flex-1">
                <span className="mb-1 block text-[10px] text-slate-500">Board name</span>
                <input
                  value={boardName}
                  onChange={(e) => setBoardName(e.target.value)}
                  className="w-full rounded-md border border-white/[0.08] bg-ink-900/80 px-2.5 py-1.5 text-[12px] text-slate-200 outline-none focus:border-accent-500/40"
                  placeholder="LinkedIn / Indeed / etc."
                />
              </label>
              <label className="min-w-[240px] flex-[2]">
                <span className="mb-1 block text-[10px] text-slate-500">Job board URL</span>
                <input
                  value={boardUrl}
                  onChange={(e) => setBoardUrl(e.target.value)}
                  className="w-full rounded-md border border-white/[0.08] bg-ink-900/80 px-2.5 py-1.5 text-[12px] text-slate-200 outline-none focus:border-accent-500/40"
                  placeholder="https://..."
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submitJobBoard(); } }}
                />
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void submitJobBoard()}
                  disabled={boardBusy || !onAddJobBoard}
                  className="inline-flex items-center gap-1 rounded-md border border-accent-500/30 bg-accent-500/10 px-2.5 py-1.5 text-[11px] font-medium text-accent-200 transition hover:bg-accent-500/20 disabled:opacity-50"
                >
                  <Save className="h-3 w-3" />
                  {boardBusy ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => { setAddingBoard(false); setBoardName(""); setBoardUrl(""); }}
                  className="inline-flex items-center rounded-md border border-white/[0.08] px-2.5 py-1.5 text-[11px] text-slate-400 transition hover:bg-white/[0.05] hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {unifiedJobBoards.length === 0 ? (
              <span className="text-[11px] text-slate-500">No job board pages saved. LinkedIn/Indeed shortcuts appear here when set in Settings.</span>
            ) : (
              unifiedJobBoards.map((board) => {
                const href = normalizeExternalUrl(board.url);
                if (!href) return null;
                const label = board.name?.trim() || (() => { try { return new URL(href).hostname.replace(/^www\./, ""); } catch { return "Job board"; } })();
                const dragging = draggingBoardId === board.id;
                const dragOver = dragOverBoardId === board.id && draggingBoardId !== board.id;
                const icon = board.builtin === "linkedin" ? <Linkedin className="h-3.5 w-3.5" /> : board.builtin === "indeed" ? <BriefcaseBusiness className="h-3.5 w-3.5" /> : <Link2 className="h-3 w-3 text-slate-500" />;
                return (
                  <div
                    key={board.id}
                    draggable={Boolean(onReorderJobBoards)}
                    onDragStart={(e) => { draggingBoardIdRef.current = board.id; setDraggingBoardId(board.id); try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", board.id); } catch {} }}
                    onDragEnd={() => { draggingBoardIdRef.current = null; setDraggingBoardId(null); setDragOverBoardId(null); }}
                    onDragOver={(e) => { if (!onReorderJobBoards || (!draggingBoardIdRef.current && !draggingBoardId)) return; e.preventDefault(); try { e.dataTransfer.dropEffect = "move"; } catch {} if (dragOverBoardId !== board.id) setDragOverBoardId(board.id); }}
                    onDragLeave={() => { if (dragOverBoardId === board.id) setDragOverBoardId(null); }}
                    onDrop={(e) => { e.preventDefault(); void handleBoardDrop(board.id); }}
                    className={`relative inline-flex items-center rounded-md border text-[11px] text-slate-300 transition ${dragging ? "border-accent-500/40 bg-accent-500/10 opacity-50" : dragOver ? "border-accent-400/70 bg-accent-500/10 ring-1 ring-accent-400/40" : "border-white/[0.08] bg-white/[0.03] hover:border-accent-500/30 hover:bg-accent-500/10"}`}
                  >
                    {dragOver && <span className="absolute -left-1.5 top-1 bottom-1 w-1 rounded-full bg-accent-400" aria-hidden="true" />}
                    {onReorderJobBoards && (
                      <span className="inline-flex items-center self-stretch border-r border-white/[0.06] px-1 text-slate-500 cursor-grab active:cursor-grabbing" title="Drag to reorder" aria-hidden="true">
                        <GripVertical className="h-3 w-3" />
                      </span>
                    )}
                    <a href={href} target="_blank" rel="noreferrer noopener" draggable={false} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 hover:text-accent-200" title={href}>
                      {icon}
                      <span className="max-w-[220px] truncate">{label}</span>
                      <ExternalLink className="h-3 w-3 opacity-60" />
                    </a>
                    {onRemoveJobBoard && (
                      <button type="button" onClick={() => void onRemoveJobBoard(board.id)} className="inline-flex h-full items-center self-stretch border-l border-white/[0.06] px-1.5 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300" title={`Remove ${label}`} aria-label={`Remove ${label}`}>
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex w-full flex-col items-start gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">Company career pages</span>
            <button
              type="button"
              onClick={() => setAddingCareer((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:border-accent-500/30 hover:bg-accent-500/10 hover:text-accent-200"
            >
              <Plus className="h-3 w-3" />
              Add career page
            </button>
          </div>

          {addingCareer && (
            <div className="flex w-full max-w-2xl flex-wrap items-end gap-2 rounded-lg border border-white/[0.07] bg-ink-900/40 p-2.5">
              <label className="min-w-[180px] flex-1">
                <span className="mb-1 block text-[10px] text-slate-500">Company name</span>
                <input
                  value={careerName}
                  onChange={(e) => setCareerName(e.target.value)}
                  className="w-full rounded-md border border-white/[0.08] bg-ink-900/80 px-2.5 py-1.5 text-[12px] text-slate-200 outline-none focus:border-accent-500/40"
                  placeholder="Acme"
                />
              </label>
              <label className="min-w-[240px] flex-[2]">
                <span className="mb-1 block text-[10px] text-slate-500">Career page URL</span>
                <input
                  value={careerUrl}
                  onChange={(e) => setCareerUrl(e.target.value)}
                  className="w-full rounded-md border border-white/[0.08] bg-ink-900/80 px-2.5 py-1.5 text-[12px] text-slate-200 outline-none focus:border-accent-500/40"
                  placeholder="https://acme.com/careers"
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submitCareerTarget(); } }}
                />
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void submitCareerTarget()}
                  disabled={careerBusy || !onAddCareerTarget}
                  className="inline-flex items-center gap-1 rounded-md border border-accent-500/30 bg-accent-500/10 px-2.5 py-1.5 text-[11px] font-medium text-accent-200 transition hover:bg-accent-500/20 disabled:opacity-50"
                >
                  <Save className="h-3 w-3" />
                  {careerBusy ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => { setAddingCareer(false); setCareerName(""); setCareerUrl(""); }}
                  className="inline-flex items-center rounded-md border border-white/[0.08] px-2.5 py-1.5 text-[11px] text-slate-400 transition hover:bg-white/[0.05] hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {careerTargets.length === 0 ? (
              <span className="text-[11px] text-slate-500">No company career pages saved.</span>
            ) : (
              careerTargets.map((target) => {
                const href = normalizeExternalUrl(target.careerUrl || target.url);
                if (!href) return null;
                const label = target.name?.trim() || (() => { try { return new URL(href).hostname.replace(/^www\./, ""); } catch { return "Career page"; } })();
                const dragging = draggingCareerId === target.id;
                const dragOver = dragOverCareerId === target.id && draggingCareerId !== target.id;
                return (
                  <div
                    key={target.id || href}
                    draggable={Boolean(onReorderCareerTargets)}
                    onDragStart={(e) => {
                      draggingCareerIdRef.current = target.id;
                      setDraggingCareerId(target.id);
                      try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", target.id); } catch {}
                    }}
                    onDragEnd={() => { draggingCareerIdRef.current = null; setDraggingCareerId(null); setDragOverCareerId(null); }}
                    onDragOver={(e) => {
                      if (!onReorderCareerTargets || (!draggingCareerIdRef.current && !draggingCareerId)) return;
                      e.preventDefault();
                      try { e.dataTransfer.dropEffect = "move"; } catch {}
                      if (dragOverCareerId !== target.id) setDragOverCareerId(target.id);
                    }}
                    onDragLeave={() => { if (dragOverCareerId === target.id) setDragOverCareerId(null); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleCareerDrop(target.id);
                    }}
                    className={`relative inline-flex items-center rounded-md border text-[11px] text-slate-300 transition ${
                      dragging
                        ? "border-accent-500/40 bg-accent-500/10 opacity-50"
                        : dragOver
                          ? "border-accent-400/70 bg-accent-500/10 ring-1 ring-accent-400/40"
                          : "border-white/[0.08] bg-white/[0.03] hover:border-accent-500/30 hover:bg-accent-500/10"
                    }`}
                  >
                    {dragOver && <span className="absolute -left-1.5 top-1 bottom-1 w-1 rounded-full bg-accent-400" aria-hidden="true" />}
                    {onReorderCareerTargets && (
                      <span className="inline-flex items-center self-stretch border-r border-white/[0.06] px-1 text-slate-500 cursor-grab active:cursor-grabbing" title="Drag to reorder" aria-hidden="true">
                        <GripVertical className="h-3 w-3" />
                      </span>
                    )}
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer noopener"
                      draggable={false}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 hover:text-accent-200"
                      title={href}
                    >
                      <Link2 className="h-3 w-3 text-slate-500" />
                      <span className="max-w-[220px] truncate">{label}</span>
                      <ExternalLink className="h-3 w-3 opacity-60" />
                    </a>
                    {onRemoveCareerTarget && (
                      <button
                        type="button"
                        onClick={() => void onRemoveCareerTarget(target.id)}
                        className="inline-flex h-full items-center self-stretch border-l border-white/[0.06] px-1.5 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                        title={`Remove ${label}`}
                        aria-label={`Remove ${label}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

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
