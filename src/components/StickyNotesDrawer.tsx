import React, { useMemo, useState } from "react";
import { Pin, Plus, Search, Send, Trash2, Download, Upload, X, StickyNote as StickyIcon } from "lucide-react";
import type { StickyNote } from "../types";

interface StickyNotesDrawerProps {
  notes: StickyNote[];
  onSaveNote: (note: StickyNote) => void;
  onDeleteNote: (id: string) => void;
  onImportNotes: (notes: StickyNote[]) => void;
  onSendNoteByEmail: (subject: string, body: string) => void;
  onOpenLinkedMail?: (folder: string, uid: number) => void;
  onClose: () => void;
  notify: (msg: string) => void;
}

const NOTE_COLORS: {
  id: "amber" | "sky" | "emerald" | "rose" | "violet";
  label: string;
  dot: string;
  card: string;
  border: string;
  headerBg: string;
}[] = [
  {
    id: "amber",
    label: "Amarillo",
    dot: "bg-amber-400",
    card: "bg-amber-50 text-slate-900",
    border: "border-amber-300",
    headerBg: "bg-amber-200/70 border-amber-300/80",
  },
  {
    id: "sky",
    label: "Celeste",
    dot: "bg-sky-400",
    card: "bg-sky-50 text-slate-900",
    border: "border-sky-300",
    headerBg: "bg-sky-200/70 border-sky-300/80",
  },
  {
    id: "emerald",
    label: "Verde",
    dot: "bg-emerald-400",
    card: "bg-emerald-50 text-slate-900",
    border: "border-emerald-300",
    headerBg: "bg-emerald-200/70 border-emerald-300/80",
  },
  {
    id: "rose",
    label: "Rosa",
    dot: "bg-rose-400",
    card: "bg-rose-50 text-slate-900",
    border: "border-rose-300",
    headerBg: "bg-rose-200/70 border-rose-300/80",
  },
  {
    id: "violet",
    label: "Violeta",
    dot: "bg-violet-400",
    card: "bg-violet-50 text-slate-900",
    border: "border-violet-300",
    headerBg: "bg-violet-200/70 border-violet-300/80",
  },
];

export function StickyNotesDrawer({
  notes,
  onSaveNote,
  onDeleteNote,
  onImportNotes,
  onSendNoteByEmail,
  onOpenLinkedMail,
  onClose,
  notify,
}: StickyNotesDrawerProps) {
  const [filter, setFilter] = useState("");
  const [colorFilter, setColorFilter] = useState<string>("all");
  const [compactMode, setCompactMode] = useState<boolean>(false);
  const [expandedNoteIds, setExpandedNoteIds] = useState<Record<string, boolean>>({});

  const sortedNotes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return [...notes]
      .filter(
        (n) =>
          (colorFilter === "all" || n.color === colorFilter) &&
          (!q ||
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updated_at - a.updated_at;
      });
  }, [notes, filter, colorFilter]);

  function handleCreate() {
    const now = Math.floor(Date.now() / 1000);
    const id = `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    onSaveNote({
      id,
      title: "",
      content: "",
      color: "amber",
      pinned: false,
      updated_at: now,
    });
  }

  function handleExportBackup() {
    const blob = new Blob([JSON.stringify(notes, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `putruele_notas_backup_${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`💾 Backup exportado (${notes.length} notas)`);
  }

  function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "[]"));
        if (!Array.isArray(parsed)) throw new Error("Formato inválido");
        const clean: StickyNote[] = parsed
          .filter((x) => x && typeof x.id === "string")
          .map((x) => ({
            id: String(x.id),
            title: String(x.title || ""),
            content: String(x.content || ""),
            color: String(x.color || "amber"),
            pinned: Boolean(x.pinned),
            updated_at: Number(x.updated_at || Math.floor(Date.now() / 1000)),
          }));
        onImportNotes(clean);
        notify(`📂 Restauradas ${clean.length} notas`);
      } catch {
        notify("Error leyendo el archivo de backup (.json)");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  return (
    <aside className="w-80 sm:w-96 shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-xl flex flex-col overflow-hidden shadow-2xl">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-amber-500/20 via-amber-400/10 to-transparent border-b border-[var(--border)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow">
            <StickyIcon className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold leading-tight">Sticky Notes</div>
            <div className="text-[10px] text-[var(--muted-foreground)]">
              {notes.length} {notes.length === 1 ? "nota" : "notas"} • Auto-backup
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleCreate}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-bold shadow hover:brightness-105 transition"
            title="Crear nueva nota"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva</span>
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition"
            title="Cerrar panel de notas"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="p-2.5 border-b border-[var(--border)] space-y-2">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]">
          <Search className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar en tus notas..."
            className="w-full bg-transparent text-xs focus:outline-none"
          />
          {filter && (
            <button
              onClick={() => setFilter("")}
              className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              ✕
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setColorFilter("all")}
              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold cursor-pointer ${
                colorFilter === "all"
                  ? "bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]"
                  : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              }`}
            >
              Todas
            </button>
            {NOTE_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setColorFilter(colorFilter === c.id ? "all" : c.id)}
                title={`Filtrar: ${c.label}`}
                className={`w-3.5 h-3.5 rounded-full ${c.dot} border cursor-pointer transition ${
                  colorFilter === c.id ? "ring-2 ring-[var(--primary)] scale-110 border-white" : "border-black/30 opacity-80 hover:opacity-100"
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setCompactMode((v) => !v)}
            className="px-2 py-0.5 rounded-full border border-[var(--border)] hover:border-[var(--primary)] text-[10px] font-semibold cursor-pointer"
            title="Alternar entre vista compacta (solo títulos) y completa"
          >
            {compactMode ? "☷ Completa" : "☰ Compacta"}
          </button>
        </div>
      </div>

      {/* Notes List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {sortedNotes.length === 0 ? (
          <div className="text-center py-12 px-4 space-y-2">
            <div className="text-3xl">📝</div>
            <div className="text-xs font-semibold">
              {notes.length === 0 ? "Todavía no tenés notas" : "Sin coincidencias"}
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              {notes.length === 0
                ? "Tocá '+ Nueva' para anotar recordatorios, teléfonos o datos rápidos."
                : "Probá con otra palabra o color."}
            </div>
          </div>
        ) : (
          sortedNotes.map((note) => {
            const theme = NOTE_COLORS.find((c) => c.id === note.color) || NOTE_COLORS[0];
            const isCompact = compactMode && !expandedNoteIds[note.id];
            if (isCompact) {
              return (
                <div
                  key={note.id}
                  onClick={() => setExpandedNoteIds((p) => ({ ...p, [note.id]: true }))}
                  className={`rounded-xl border ${theme.border} ${theme.card} px-3 py-2 shadow-sm flex items-center justify-between gap-2 cursor-pointer hover:brightness-95 transition`}
                  title="Clic para expandir nota"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {note.pinned && <span className="text-xs">📌</span>}
                    <span className="text-xs font-bold truncate">
                      {note.title.trim() || note.content.split("\n")[0] || "(Sin título)"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-slate-600">
                    {note.remind_at && <span>⏰</span>}
                    {note.mail_uid && <span>📧</span>}
                    <span>▾</span>
                  </div>
                </div>
              );
            }
            return (
              <div
                key={note.id}
                className={`rounded-xl border ${theme.border} ${theme.card} shadow-md overflow-hidden transition`}
              >
                <div className={`px-2.5 py-1.5 border-b ${theme.headerBg} flex items-center justify-between gap-1`}>
                  <div className="flex items-center gap-1">
                    {compactMode && (
                      <button
                        type="button"
                        onClick={() => setExpandedNoteIds((p) => ({ ...p, [note.id]: false }))}
                        className="px-1 text-[10px] font-bold text-slate-700 hover:bg-black/10 rounded"
                        title="Contraer nota"
                      >
                        ▴
                      </button>
                    )}
                    {NOTE_COLORS.map((c) => (
                      <button
                        key={c.id}
                        onClick={() =>
                          onSaveNote({
                            ...note,
                            color: c.id,
                            updated_at: Math.floor(Date.now() / 1000),
                          })
                        }
                        title={c.label}
                        className={`w-3 h-3 rounded-full ${c.dot} border ${
                          note.color === c.id ? "border-slate-900 scale-110" : "border-black/20 opacity-75 hover:opacity-100"
                        } transition`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() =>
                        onSaveNote({
                          ...note,
                          pinned: !note.pinned,
                          updated_at: Math.floor(Date.now() / 1000),
                        })
                      }
                      title={note.pinned ? "Desfijar" : "Fijar arriba"}
                      className={`p-1 rounded hover:bg-black/10 transition ${
                        note.pinned ? "text-orange-700 font-bold" : "text-slate-600"
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        onSendNoteByEmail(
                          note.title ? `Nota: ${note.title}` : "Nota rápida — Putruele Mail",
                          note.content
                        )
                      }
                      title="Enviar esta nota por mail"
                      className="p-1 rounded hover:bg-black/10 text-slate-700 transition"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteNote(note.id)}
                      title="Eliminar nota"
                      className="p-1 rounded hover:bg-red-500/20 text-red-700 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="p-2.5 space-y-1.5">
                  <input
                    value={note.title}
                    onChange={(e) =>
                      onSaveNote({
                        ...note,
                        title: e.target.value,
                        updated_at: Math.floor(Date.now() / 1000),
                      })
                    }
                    placeholder="Título de la nota..."
                    className="w-full bg-transparent text-xs font-bold text-slate-900 placeholder:text-slate-500 focus:outline-none"
                  />
                  <textarea
                    value={note.content}
                    onChange={(e) =>
                      onSaveNote({
                        ...note,
                        content: e.target.value,
                        updated_at: Math.floor(Date.now() / 1000),
                      })
                    }
                    rows={3}
                    placeholder="Escribí tu anotación..."
                    className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-500 focus:outline-none resize-y leading-relaxed"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-black/10">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {note.mail_uid && note.mail_folder && onOpenLinkedMail && (
                        <button
                          type="button"
                          onClick={() => onOpenLinkedMail(note.mail_folder!, note.mail_uid!)}
                          className="px-2 py-0.5 rounded-full bg-slate-900/10 hover:bg-slate-900/20 text-slate-900 text-[10px] font-bold transition cursor-pointer"
                          title={note.mail_subject ? `Abrir correo: ${note.mail_subject}` : "Abrir correo vinculado"}
                        >
                          📧 Ver mail
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1 text-[10px] text-slate-700 cursor-pointer" title="Recordatorio opcional (avisa con baliza/notificación)">
                        <span>⏰</span>
                        <input
                          type="datetime-local"
                          value={
                            note.remind_at
                              ? new Date(note.remind_at * 1000 - new Date().getTimezoneOffset() * 60000)
                                  .toISOString()
                                  .slice(0, 16)
                              : ""
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            const ts = val ? Math.floor(new Date(val).getTime() / 1000) : null;
                            onSaveNote({
                              ...note,
                              remind_at: ts,
                              updated_at: Math.floor(Date.now() / 1000),
                            });
                          }}
                          className="bg-black/5 rounded px-1 py-0.5 text-[10px] text-slate-800 border border-black/10 focus:outline-none max-w-[125px]"
                        />
                        {note.remind_at && (
                          <button
                            type="button"
                            onClick={() =>
                              onSaveNote({
                                ...note,
                                remind_at: null,
                                updated_at: Math.floor(Date.now() / 1000),
                              })
                            }
                            className="text-red-700 font-bold hover:underline"
                            title="Quitar recordatorio"
                          >
                            ✕
                          </button>
                        )}
                      </label>
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-600 flex items-center justify-between pt-0.5">
                    <span>{note.pinned ? "📌 Fijada" : ""}</span>
                    <span>
                      {new Date(note.updated_at * 1000).toLocaleString("es-AR", {
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Backup */}
      <div className="px-3 py-2 border-t border-[var(--border)] bg-[var(--sidebar)] flex items-center justify-between gap-2 text-[11px]">
        <button
          onClick={handleExportBackup}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] font-medium transition"
          title="Descargar backup completo (.json)"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exportar</span>
        </button>
        <label
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] font-medium cursor-pointer transition"
          title="Restaurar desde archivo .json"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Restaurar</span>
          <input type="file" accept=".json,application/json" className="hidden" onChange={handleImportBackup} />
        </label>
        <span className="text-[10px] text-emerald-400 truncate" title="Se guarda copia automática en AppData\\Local\\PutrueleMail\\notes_backup.json">
          ✓ Auto-backup
        </span>
      </div>
    </aside>
  );
}
