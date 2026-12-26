import React, { useEffect, useRef, useState } from "react";
import type { SignatureItem } from "../types";

interface SignatureSettingsProps {
  signatures: SignatureItem[];
  sigNewId: string;
  sigReplyId: string;
  defaultName: string;
  defaultEmail: string;
  onChange: (next: { signatures: SignatureItem[]; sig_new_id: string; sig_reply_id: string }) => void;
}

function optimizeLogoImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 260;
        const maxH = 110;
        let w = img.width;
        let h = img.height;
        const ratio = Math.min(maxW / w, maxH / h, 1);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(String(reader.result || ""));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png", 0.92));
      };
      img.onerror = () => reject(new Error("Imagen inválida"));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(file);
  });
}

export const SignatureSettings: React.FC<SignatureSettingsProps> = ({
  signatures,
  sigNewId,
  sigReplyId,
  defaultName,
  defaultEmail,
  onChange,
}) => {
  const [selectedId, setSelectedId] = useState<string>(signatures[0]?.id || "");
  const [mode, setMode] = useState<"editor" | "generator">("editor");
  const editorRef = useRef<HTMLDivElement>(null);

  // Generator state
  const [genTemplate, setGenTemplate] = useState<"corporativa" | "minimal" | "clasica">("corporativa");
  const [genName, setGenName] = useState(defaultName || "");
  const [genRole, setGenRole] = useState("");
  const [genCompany, setGenCompany] = useState("Putruele Hnos.");
  const [genPhone, setGenPhone] = useState("");
  const [genEmail, setGenEmail] = useState(defaultEmail || "");
  const [genAddress, setGenAddress] = useState("");
  const [genWeb, setGenWeb] = useState("");
  const [genColor, setGenColor] = useState("#2563eb");
  const [genLogo, setGenLogo] = useState("");

  const activeSig = signatures.find((s) => s.id === selectedId) || signatures[0] || null;

  useEffect(() => {
    if (!activeSig && signatures.length > 0) {
      setSelectedId(signatures[0].id);
    }
  }, [signatures, activeSig]);

  useEffect(() => {
    if (editorRef.current && activeSig) {
      if (editorRef.current.innerHTML !== activeSig.html) {
        editorRef.current.innerHTML = activeSig.html;
      }
    }
  }, [activeSig?.id, mode]);

  function addNewSignature() {
    const id = `sig_${Date.now()}`;
    const nextItem: SignatureItem = {
      id,
      name: `Firma ${signatures.length + 1}`,
      html: `<div><strong>${defaultName || "Tu Nombre"}</strong></div><div style="color:#64748b;font-size:12px;">${defaultEmail || ""}</div>`,
    };
    const nextList = [...signatures, nextItem];
    setSelectedId(id);
    onChange({
      signatures: nextList,
      sig_new_id: sigNewId || id,
      sig_reply_id: sigReplyId,
    });
  }

  function updateActiveHtml(html: string) {
    if (!activeSig) return;
    onChange({
      signatures: signatures.map((s) => (s.id === activeSig.id ? { ...s, html } : s)),
      sig_new_id: sigNewId,
      sig_reply_id: sigReplyId,
    });
  }

  function renameActive(name: string) {
    if (!activeSig) return;
    onChange({
      signatures: signatures.map((s) => (s.id === activeSig.id ? { ...s, name } : s)),
      sig_new_id: sigNewId,
      sig_reply_id: sigReplyId,
    });
  }

  function deleteSignature(id: string) {
    const nextList = signatures.filter((s) => s.id !== id);
    onChange({
      signatures: nextList,
      sig_new_id: sigNewId === id ? "" : sigNewId,
      sig_reply_id: sigReplyId === id ? "" : sigReplyId,
    });
    if (selectedId === id) setSelectedId(nextList[0]?.id || "");
  }

  function buildGeneratedHtml(): string {
    const esc = (v: string) =>
      v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const logoImg = genLogo
      ? `<img src="${genLogo}" alt="Logo" style="max-width:170px;max-height:70px;display:block;border:0;" />`
      : "";
    const contactLines = [
      genPhone ? `Tel: ${esc(genPhone)}` : "",
      genEmail ? `<a href="mailto:${esc(genEmail)}" style="color:${genColor};text-decoration:none;">${esc(genEmail)}</a>` : "",
      genWeb ? `<a href="${genWeb.startsWith("http") ? esc(genWeb) : "https://" + esc(genWeb)}" style="color:${genColor};text-decoration:none;">${esc(genWeb)}</a>` : "",
      genAddress ? esc(genAddress) : "",
    ]
      .filter(Boolean)
      .join("<br>");

    if (genTemplate === "corporativa") {
      return `<table cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;font-size:13px;color:#1f2937;border-collapse:collapse;">
  <tr>
    ${logoImg ? `<td style="padding-right:14px;vertical-align:middle;">${logoImg}</td>` : ""}
    <td style="border-left:3px solid ${genColor};padding-left:14px;vertical-align:top;">
      <div style="font-size:15px;font-weight:bold;color:${genColor};">${esc(genName || "Nombre y Apellido")}</div>
      ${genRole || genCompany ? `<div style="font-size:12px;font-weight:600;color:#374151;margin-top:2px;">${[esc(genRole), esc(genCompany)].filter(Boolean).join(" | ")}</div>` : ""}
      ${contactLines ? `<div style="font-size:12px;color:#4b5563;margin-top:6px;line-height:1.45;">${contactLines}</div>` : ""}
    </td>
  </tr>
</table>`;
    }
    if (genTemplate === "minimal") {
      return `<div style="font-family:Arial,sans-serif;font-size:13px;color:#1f2937;line-height:1.45;">
  <div style="font-size:14px;font-weight:bold;color:#111827;">${esc(genName || "Nombre y Apellido")}</div>
  ${genRole || genCompany ? `<div style="font-size:12px;color:${genColor};font-weight:600;">${[esc(genRole), esc(genCompany)].filter(Boolean).join(" • ")}</div>` : ""}
  ${contactLines ? `<div style="font-size:12px;color:#4b5563;margin-top:4px;">${contactLines}</div>` : ""}
  ${logoImg ? `<div style="margin-top:8px;">${logoImg}</div>` : ""}
</div>`;
    }
    return `<div style="font-family:Arial,sans-serif;font-size:13px;color:#1f2937;line-height:1.5;border-top:2px solid ${genColor};padding-top:10px;display:inline-block;">
  <div style="font-size:15px;font-weight:bold;color:#111827;">${esc(genName || "Nombre y Apellido")}</div>
  ${genRole ? `<div style="font-size:12px;font-weight:600;color:${genColor};">${esc(genRole)}</div>` : ""}
  ${genCompany ? `<div style="font-size:12px;color:#374151;">${esc(genCompany)}</div>` : ""}
  ${contactLines ? `<div style="font-size:12px;color:#4b5563;margin-top:6px;">${contactLines}</div>` : ""}
  ${logoImg ? `<div style="margin-top:8px;">${logoImg}</div>` : ""}
</div>`;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-bold">✍️ Firmas de Correo Pro</div>
          <div className="text-[11px] text-[var(--muted-foreground)]">
            Creá múltiples firmas, editá texto/imagen o usá el generador de plantillas corporativas.
          </div>
        </div>
        <button
          type="button"
          onClick={addNewSignature}
          className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
        >
          + Crear firma
        </button>
      </div>

      {/* Default assignment */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[var(--background)] p-3 rounded-xl border border-[var(--border)]">
        <label className="text-xs space-y-1">
          <span className="text-[var(--muted-foreground)]">Firma para correos nuevos:</span>
          <select
            value={sigNewId}
            onChange={(e) => onChange({ signatures, sig_new_id: e.target.value, sig_reply_id: sigReplyId })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs"
          >
            <option value="">(Sin firma)</option>
            {signatures.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs space-y-1">
          <span className="text-[var(--muted-foreground)]">Firma para respuestas / reenvíos:</span>
          <select
            value={sigReplyId}
            onChange={(e) => onChange({ signatures, sig_new_id: sigNewId, sig_reply_id: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs"
          >
            <option value="">(Sin firma)</option>
            {signatures.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      </div>

      {signatures.length === 0 ? (
        <div className="p-6 text-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--muted-foreground)]">
          Todavía no creaste ninguna firma. Hacé clic en <strong>+ Crear firma</strong> para empezar.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Signature list */}
          <div className="space-y-1.5 bg-[var(--background)] p-2.5 rounded-xl border border-[var(--border)]">
            {signatures.map((s) => (
              <div
                key={s.id}
                onClick={() => setSelectedId(s.id)}
                className={`px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-xs cursor-pointer ${
                  activeSig?.id === s.id ? "bg-[var(--primary)]/20 border border-[var(--primary)]/40 font-semibold" : "hover:bg-[var(--secondary)]"
                }`}
              >
                <span className="truncate">{s.name}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSignature(s.id);
                  }}
                  className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 px-1 cursor-pointer"
                  title="Eliminar firma"
                >
                  🗑️
                </button>
              </div>
            ))}
          </div>

          {/* Editor / Generator */}
          {activeSig && (
            <div className="md:col-span-2 space-y-3 bg-[var(--background)] p-3 rounded-xl border border-[var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={activeSig.name}
                  onChange={(e) => renameActive(e.target.value)}
                  placeholder="Nombre de la firma"
                  className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs font-semibold"
                />
                <div className="flex rounded-lg overflow-hidden border border-[var(--border)] text-xs">
                  <button
                    type="button"
                    onClick={() => setMode("editor")}
                    className={`px-3 py-1 cursor-pointer ${mode === "editor" ? "bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold" : "bg-[var(--card)]"}`}
                  >
                    ✏️ Editor visual
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("generator")}
                    className={`px-3 py-1 cursor-pointer ${mode === "generator" ? "bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold" : "bg-[var(--card)]"}`}
                  >
                    ✨ Generador Pro
                  </button>
                </div>
              </div>

              {mode === "editor" ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1 p-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs">
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { document.execCommand("bold"); if (editorRef.current) updateActiveHtml(editorRef.current.innerHTML); }} className="px-2 py-1 rounded hover:bg-[var(--secondary)] font-bold">B</button>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { document.execCommand("italic"); if (editorRef.current) updateActiveHtml(editorRef.current.innerHTML); }} className="px-2 py-1 rounded hover:bg-[var(--secondary)] italic">I</button>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { document.execCommand("underline"); if (editorRef.current) updateActiveHtml(editorRef.current.innerHTML); }} className="px-2 py-1 rounded hover:bg-[var(--secondary)] underline">U</button>
                    <input
                      type="color"
                      defaultValue="#2563eb"
                      onChange={(e) => {
                        document.execCommand("foreColor", false, e.target.value);
                        if (editorRef.current) updateActiveHtml(editorRef.current.innerHTML);
                      }}
                      title="Color de texto"
                      className="w-7 h-6 rounded cursor-pointer bg-transparent border-0"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const url = window.prompt("Pegá el enlace (URL):");
                        if (url) {
                          document.execCommand("createLink", false, url);
                          if (editorRef.current) updateActiveHtml(editorRef.current.innerHTML);
                        }
                      }}
                      className="px-2 py-1 rounded hover:bg-[var(--secondary)]"
                      title="Insertar enlace"
                    >
                      🔗
                    </button>
                    <label className="px-2 py-1 rounded hover:bg-[var(--secondary)] cursor-pointer flex items-center gap-1" title="Insertar imagen o logo">
                      🖼️ <span className="text-[11px]">Logo / Imagen</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const dataUrl = await optimizeLogoImage(file);
                          editorRef.current?.focus();
                          document.execCommand("insertHTML", false, `<img src="${dataUrl}" alt="Logo" style="max-width:220px;height:auto;display:block;margin-top:6px;" />`);
                          if (editorRef.current) updateActiveHtml(editorRef.current.innerHTML);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  <div
                    ref={editorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={() => editorRef.current && updateActiveHtml(editorRef.current.innerHTML)}
                    className="min-h-[150px] max-h-[240px] overflow-y-auto p-3 rounded-lg bg-white text-gray-900 text-sm focus:outline-none border border-[var(--border)]"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <input value={genName} onChange={(e) => setGenName(e.target.value)} placeholder="Nombre y Apellido" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]" />
                    <input value={genRole} onChange={(e) => setGenRole(e.target.value)} placeholder="Cargo / Sector (ej. Liquidación)" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]" />
                    <input value={genCompany} onChange={(e) => setGenCompany(e.target.value)} placeholder="Empresa (ej. Putruele Hnos.)" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]" />
                    <input value={genPhone} onChange={(e) => setGenPhone(e.target.value)} placeholder="Teléfono / WhatsApp" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]" />
                    <input value={genEmail} onChange={(e) => setGenEmail(e.target.value)} placeholder="Email" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]" />
                    <input value={genAddress} onChange={(e) => setGenAddress(e.target.value)} placeholder="Dirección" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]" />
                    <input value={genWeb} onChange={(e) => setGenWeb(e.target.value)} placeholder="Sitio web (opcional)" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]" />
                    <div className="flex items-center gap-2">
                      <select value={genTemplate} onChange={(e) => setGenTemplate(e.target.value as any)} className="flex-1 px-2 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)]">
                        <option value="corporativa">Plantilla: Corporativa</option>
                        <option value="minimal">Plantilla: Minimalista</option>
                        <option value="clasica">Plantilla: Clásica</option>
                      </select>
                      <input type="color" value={genColor} onChange={(e) => setGenColor(e.target.value)} title="Color de marca" className="w-8 h-7 rounded cursor-pointer" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] cursor-pointer">
                      🖼️ {genLogo ? "Cambiar logo" : "Subir logo de la empresa"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setGenLogo(await optimizeLogoImage(file));
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {genLogo && (
                      <button type="button" onClick={() => setGenLogo("")} className="text-red-400 text-xs cursor-pointer">
                        Quitar logo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        updateActiveHtml(buildGeneratedHtml());
                        setMode("editor");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                    >
                      ✓ Aplicar a "{activeSig.name}"
                    </button>
                  </div>
                  <div className="p-3 rounded-lg bg-white text-gray-900 border border-[var(--border)]">
                    <div className="text-[10px] uppercase tracking-wider text-gray-400 mb-1.5">Vista previa en vivo</div>
                    <div dangerouslySetInnerHTML={{ __html: buildGeneratedHtml() }} />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
