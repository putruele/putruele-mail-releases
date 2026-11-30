import React, { useState } from "react";
import type { LabelInfo, MailRule } from "../types";

interface MailRulesSettingsProps {
  rules: MailRule[];
  labels: LabelInfo[];
  prefill?: Partial<MailRule> | null;
  onChange: (rules: MailRule[]) => void;
  onApplyNow: (rule: MailRule) => void;
}

export const MailRulesSettings: React.FC<MailRulesSettingsProps> = ({
  rules,
  labels,
  prefill,
  onChange,
  onApplyNow,
}) => {
  const [draft, setDraft] = useState<MailRule>(() => ({
    id: `rule_${Date.now()}`,
    name: prefill?.name || "",
    scope: prefill?.scope || "incoming",
    from_contains: prefill?.from_contains || "",
    to_contains: prefill?.to_contains || "",
    subject_contains: prefill?.subject_contains || "",
    has_attachments: prefill?.has_attachments || false,
    label_id: prefill?.label_id || "",
    mark_read: prefill?.mark_read || false,
    star: prefill?.star || false,
    archive: prefill?.archive || false,
    delete_msg: prefill?.delete_msg || false,
    enabled: true,
  }));
  const [showForm, setShowForm] = useState<boolean>(Boolean(prefill));

  function saveRule() {
    if (!draft.from_contains.trim() && !draft.to_contains.trim() && !draft.subject_contains.trim() && !draft.has_attachments) {
      return;
    }
    const autoName =
      draft.name.trim() ||
      [
        draft.subject_contains ? `Asunto: ${draft.subject_contains}` : "",
        draft.from_contains ? `De: ${draft.from_contains}` : "",
        draft.to_contains ? `Para: ${draft.to_contains}` : "",
      ]
        .filter(Boolean)
        .join(" • ") ||
      "Nueva regla";
    const nextRule: MailRule = { ...draft, name: autoName };
    const exists = rules.some((r) => r.id === nextRule.id);
    onChange(exists ? rules.map((r) => (r.id === nextRule.id ? nextRule : r)) : [nextRule, ...rules]);
    setShowForm(false);
    setDraft({
      id: `rule_${Date.now()}`,
      name: "",
      scope: "incoming",
      from_contains: "",
      to_contains: "",
      subject_contains: "",
      has_attachments: false,
      label_id: "",
      mark_read: false,
      star: false,
      archive: false,
      delete_msg: false,
      enabled: true,
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-bold">⚙️ Reglas y Filtros Automáticos</div>
          <div className="text-[11px] text-[var(--muted-foreground)]">
            Automatizá etiquetas, leídos o archivo al recibir correos o al enviarlos (ej. asunto &quot;resultado&quot; → etiqueta Resultados Mcba).
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setDraft({
              id: `rule_${Date.now()}`,
              name: "",
              scope: "incoming",
              from_contains: "",
              to_contains: "",
              subject_contains: "",
              has_attachments: false,
              label_id: "",
              mark_read: false,
              star: false,
              archive: false,
              delete_msg: false,
              enabled: true,
            });
            setShowForm(true);
          }}
          className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
        >
          + Nueva regla
        </button>
      </div>

      {showForm && (
        <div className="p-3.5 rounded-xl bg-[var(--background)] border border-[var(--primary)]/50 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Nombre de la regla (opcional)"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]"
            />
            <select
              value={draft.scope}
              onChange={(e) => setDraft({ ...draft, scope: e.target.value as MailRule["scope"] })}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]"
            >
              <option value="incoming">📥 Aplicar a: Correos recibidos</option>
              <option value="outgoing">➤ Aplicar a: Correos que envío</option>
              <option value="both">📥+➤ Aplicar a: Ambos</option>
            </select>
          </div>

          <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">SI EL CORREO CUMPLE:</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={draft.from_contains}
              onChange={(e) => setDraft({ ...draft, from_contains: e.target.value })}
              placeholder="De contiene (ej: @osde.com.ar)"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]"
            />
            <input
              value={draft.to_contains}
              onChange={(e) => setDraft({ ...draft, to_contains: e.target.value })}
              placeholder="Para contiene..."
              className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]"
            />
            <input
              value={draft.subject_contains}
              onChange={(e) => setDraft({ ...draft, subject_contains: e.target.value })}
              placeholder="Asunto contiene (ej: resultado)"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]"
            />
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.has_attachments}
              onChange={(e) => setDraft({ ...draft, has_attachments: e.target.checked })}
              className="accent-[var(--primary)]"
            />
            <span>Solo si contiene archivos adjuntos</span>
          </label>

          <div className="text-[11px] font-semibold text-[var(--muted-foreground)] pt-1">ENTONCES HACER:</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
            <select
              value={draft.label_id}
              onChange={(e) => setDraft({ ...draft, label_id: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]"
            >
              <option value="">(No mover/etiquetar)</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  🏷️ Etiquetar / Mover a: {l.name}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={draft.mark_read} onChange={(e) => setDraft({ ...draft, mark_read: e.target.checked })} className="accent-[var(--primary)]" />
                <span>Marcar leído</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={draft.star} onChange={(e) => setDraft({ ...draft, star: e.target.checked })} className="accent-[var(--primary)]" />
                <span>Destacar ⭐</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={draft.archive} onChange={(e) => setDraft({ ...draft, archive: e.target.checked })} className="accent-[var(--primary)]" />
                <span>Archivar</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-red-400">
                <input type="checkbox" checked={draft.delete_msg} onChange={(e) => setDraft({ ...draft, delete_msg: e.target.checked })} className="accent-red-500" />
                <span>Eliminar</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 rounded-lg border border-[var(--border)] cursor-pointer">
              Cancelar
            </button>
            <button type="button" onClick={saveRule} className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer">
              Guardar regla
            </button>
          </div>
        </div>
      )}

      {rules.length === 0 ? (
        <div className="p-6 text-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--muted-foreground)]">
          Todavía no creaste reglas. Hacé clic en <strong>+ Nueva regla</strong> para automatizar tus correos.
        </div>
      ) : (
        <div className="space-y-2">
          {rules.map((r) => (
            <div key={r.id} className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={r.enabled}
                    onChange={() => onChange(rules.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)))}
                    className="accent-[var(--primary)] cursor-pointer"
                    title="Activar/Desactivar regla"
                  />
                  <span className={`font-bold ${!r.enabled ? "opacity-50 line-through" : ""}`}>{r.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[10px]">
                    {r.scope === "outgoing" ? "➤ Enviados" : r.scope === "both" ? "📥+➤ Ambos" : "📥 Recibidos"}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  {[
                    r.from_contains ? `De: "${r.from_contains}"` : "",
                    r.to_contains ? `Para: "${r.to_contains}"` : "",
                    r.subject_contains ? `Asunto: "${r.subject_contains}"` : "",
                    r.has_attachments ? "Con adjuntos" : "",
                  ]
                    .filter(Boolean)
                    .join(" • ")}{" "}
                  →{" "}
                  {[
                    r.label_id ? `Etiqueta: ${r.label_id}` : "",
                    r.mark_read ? "Leído" : "",
                    r.star ? "Destacar" : "",
                    r.archive ? "Archivar" : "",
                    r.delete_msg ? "Eliminar" : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(r.scope === "incoming" || r.scope === "both") && (
                  <button
                    type="button"
                    onClick={() => onApplyNow(r)}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] text-[11px] cursor-pointer"
                    title="Ejecutar esta regla sobre los correos actuales de Recibidos"
                  >
                    ▶ Aplicar ahora
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDraft(r);
                    setShowForm(true);
                  }}
                  className="px-2 py-1 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] cursor-pointer"
                  title="Editar"
                >
                  ✏️
                </button>
                <button
                  type="button"
                  onClick={() => onChange(rules.filter((x) => x.id !== r.id))}
                  className="px-2 py-1 rounded-lg border border-[var(--border)] text-red-400 hover:border-red-400 cursor-pointer"
                  title="Eliminar"
                >
                  🗑️
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
