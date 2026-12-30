import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import { open as openExternalUrl } from "@tauri-apps/plugin-shell";
import { save as saveFileDialog, confirm as confirmDialog } from "@tauri-apps/plugin-dialog";
import { check as checkAppUpdate } from "@tauri-apps/plugin-updater";
import { relaunch as relaunchApp } from "@tauri-apps/plugin-process";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { Trash2, StickyNote as StickyIcon } from "lucide-react";
import {
  addLocalContact,
  archiveEmail,
  archiveEmailsBatch,
  checkFolderIncremental,
  checkNewInboxEmails,
  createGmailLabel,
  deleteContactGroup,
  deleteEmail,
  deleteEmailsBatch,
  deleteGmailLabel,
  deleteStickyNote,
  enqueueOutbox,
  fetchAttachmentData,
  fetchEmailDetail,
  fetchIcsEvents,
  getConfig,
  getGmailQuota,
  getGoogleCalendar,
  getGoogleContacts,
  getGoogleTasks,
  getUnreadCounts,
  getUserAvatar,
  googleOauthLogin,
  importContactsBackup,
  importContactsFromSent,
  importStickyNotes,
  isTauri,
  loadCachedFolder,
  loadContactGroups,
  loadLocalContacts,
  loadOutbox,
  loadStickyNotes,
  moveEmailToLabel,
  moveEmailsToLabelBatch,
  openAttachmentWithOs,
  openGoogleCalendarWindow,
  openGoogleChatWindow,
  openPathInOs,
  prefetchAttachmentIfNeeded,
  prepareAttachmentDragFile,
  prepareEmailDragFile,
  removeOutbox,
  renameGmailLabel,
  saveAttachmentToDownloads,
  saveAttachmentToPath,
  createMeetingInvite,
  enqueueScheduled,
  getGmailVacation,
  loadScheduled,
  removeScheduled,
  saveConfig,
  saveContactGroup,
  saveLabelsCache,
  saveStickyNote,
  searchCachedAttachments,
  fetchAndSearchAttachmentsBatch,
  searchServerEmails,
  sendEmail,
  sendNativeNotification,
  setGmailVacation,
  setStarred,
  setTaskbarUnreadBadge,
  setUnread,
  setUnreadBatch,
  syncFolder,
  loadCachedLabels,
  syncLabels,
  testCustomSmtp,
  testImap,
  testSmtp,
  type OutboxItem,
  type ScheduledItem,
} from "./api";
import type {
  AccountConfig,
  AttachmentData,
  CalendarEventInfo,
  ContactGroupInfo,
  ContactInfo,
  EmailRecord,
  ExtraSmtpAccount,
  LabelInfo,
  MailRule,
  QuotaInfo,
  StickyNote,
  TaskItemInfo,
  VacationSettings,
} from "./types";
import { PutrueleChat, SUPABASE_CHAT_SQL, SUPABASE_CHAT_STRICT_RLS_SQL } from "./components/PutrueleChat";
import { SignatureSettings } from "./components/SignatureSettings";
import { MailRulesSettings } from "./components/MailRulesSettings";
import { StickyNotesDrawer } from "./components/StickyNotesDrawer";
import { CasioCalculator } from "./components/CasioCalculator";
import { SplashConstellationCanvas, HeaderSyncFlowCanvas } from "./components/AmbientAnimations";
import { EMOJI_CATEGORIES } from "./data/emojis";

const APP_VERSION = "0.1.65";

function formatLocalDateTime(ts: number, fallback: string, full = false): string {
  if (!ts || ts <= 0) return fallback;
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return fallback;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const yy = String(yyyy).slice(-2);
  const timeStr = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (full) {
    return `${dd}/${mm}/${yyyy}, ${timeStr}`;
  }
  return `${dd}/${mm}/${yy}`;
}

const COLOR_THEMES: Record<string, Record<string, string>> = {
  "gmail-dark": {
    "--background": "#18181b",
    "--sidebar": "#18181b",
    "--card": "#202124",
    "--border": "#32363c",
    "--foreground": "#f4f4f5",
    "--muted-foreground": "#a1a1aa",
    "--primary": "#3b82f6",
    "--primary-foreground": "#ffffff",
    "--secondary": "#2c2f36",
    "--link": "#60a5fa",
  },
  "outlook-blue": {
    "--background": "#eff4fa",
    "--sidebar": "#eff4fa",
    "--card": "#ffffff",
    "--border": "#d6e0ec",
    "--foreground": "#1e293b",
    "--muted-foreground": "#64748b",
    "--primary": "#0f6cbd",
    "--primary-foreground": "#ffffff",
    "--secondary": "#e1ecf7",
    "--link": "#0f6cbd",
  },
  "azul-marino-pro": {
    "--background": "#241926",
    "--sidebar": "#1d1420",
    "--card": "#2f2132",
    "--border": "#4d3552",
    "--foreground": "#fcf3f7",
    "--muted-foreground": "#cab0c0",
    "--primary": "#d13657",
    "--primary-foreground": "#ffffff",
    "--secondary": "#3b283f",
    "--link": "#7dd3fc",
    "--input-bg": "#fff5f7",
    "--input-fg": "#2b121c",
    "--input-placeholder": "#8a6271",
    "--input-border": "#f2b8c6",
  },
  "azul-ejecutivo": {
    "--background": "#edf1f5",
    "--sidebar": "#dde4ec",
    "--card": "#ffffff",
    "--border": "#c3cdd9",
    "--foreground": "#0f172a",
    "--muted-foreground": "#475569",
    "--primary": "#1e3a5f",
    "--primary-foreground": "#ffffff",
    "--secondary": "#cfd9e5",
    "--link": "#1e4b85",
  },
  "verde-bosque": {
    "--background": "#142a30",
    "--sidebar": "#0f2227",
    "--card": "#1b363d",
    "--border": "#2f5761",
    "--foreground": "#e8fffb",
    "--muted-foreground": "#9cc9c7",
    "--primary": "#0ea5b8",
    "--primary-foreground": "#031f24",
    "--secondary": "#23464f",
    "--link": "#5eead4",
    "--input-bg": "#f0fdfa",
    "--input-fg": "#0f2926",
    "--input-placeholder": "#547873",
    "--input-border": "#99f6e4",
  },
  "grafito-ambar": {
    "--background": "#111113",
    "--sidebar": "#16161a",
    "--card": "#1c1c22",
    "--border": "#33333d",
    "--foreground": "#fafafa",
    "--muted-foreground": "#a1a1aa",
    "--primary": "#f59e0b",
    "--primary-foreground": "#18181b",
    "--secondary": "#27272e",
    "--link": "#fbbf24",
  },
  "agro-green": {
    "--background": "#1c2540",
    "--sidebar": "#172038",
    "--card": "#243052",
    "--border": "#3c4b75",
    "--foreground": "#f0f4ff",
    "--muted-foreground": "#b2c0e0",
    "--primary": "#9333ea",
    "--primary-foreground": "#ffffff",
    "--secondary": "#2d3b63",
    "--link": "#67e8f9",
    "--input-bg": "#eef2ff",
    "--input-fg": "#1e1b4b",
    "--input-placeholder": "#63668a",
    "--input-border": "#a5b4fc",
  },
  "slate-pro": {
    "--background": "#18202c",
    "--sidebar": "#1b2431",
    "--card": "#212c3b",
    "--border": "#2f3d50",
    "--foreground": "#ebf1f7",
    "--muted-foreground": "#96a8bc",
    "--primary": "#64b6c7",
    "--primary-foreground": "#0b1a20",
    "--secondary": "#263447",
    "--link": "#8ed0de",
  },
  "warm-sand": {
    "--background": "#1c2128",
    "--sidebar": "#181c22",
    "--card": "#22272e",
    "--border": "#323944",
    "--foreground": "#cdd9e5",
    "--muted-foreground": "#768390",
    "--primary": "#6cb6ff",
    "--primary-foreground": "#131920",
    "--secondary": "#2b313a",
    "--link": "#8cc8ff",
  },
  "chicle-pop": {
    "--background": "#fbf7ff",
    "--sidebar": "#f3ebff",
    "--card": "#ffffff",
    "--border": "#dfc7fb",
    "--foreground": "#1e1233",
    "--muted-foreground": "#624d82",
    "--primary": "#d6156f",
    "--primary-foreground": "#ffffff",
    "--secondary": "#f0dbff",
    "--link": "#0066db",
  },
  "cotton-candy": {
    "--background": "#fff1f7",
    "--sidebar": "#d9f0ff",
    "--card": "#ffffff",
    "--border": "#f5b8d5",
    "--foreground": "#231230",
    "--muted-foreground": "#6b5078",
    "--primary": "#d81b78",
    "--primary-foreground": "#ffffff",
    "--secondary": "#ffd9ec",
    "--link": "#0066db",
  },
  "blue-pop": {
    "--background": "#1d2945",
    "--sidebar": "#17223a",
    "--card": "#263557",
    "--border": "#3d5382",
    "--foreground": "#f4faff",
    "--muted-foreground": "#adc4e8",
    "--primary": "#38bdf8",
    "--primary-foreground": "#041c2c",
    "--secondary": "#30436d",
    "--link": "#ff7ab8",
    "--input-bg": "#f0f9ff",
    "--input-fg": "#0c2340",
    "--input-placeholder": "#4a6484",
    "--input-border": "#bae6fd",
  },
};

const THEME_LABELS: Record<string, string> = {
  "gmail-dark": "Oscuro",
  "outlook-blue": "Outlook",
  "azul-marino-pro": "Tokyo",
  "azul-ejecutivo": "Ejecutivo",
  "verde-bosque": "Matrix",
  "grafito-ambar": "Ámbar",
  "agro-green": "Cyber",
  "slate-pro": "Niebla",
  "warm-sand": "Zen",
  "chicle-pop": "Chicle Pop",
  "cotton-candy": "Cotton Candy",
  "blue-pop": "Blue Pop",
};

const LIGHT_THEMES = new Set(["outlook-blue", "azul-ejecutivo", "chicle-pop", "cotton-candy"]);
const isLightTheme = (theme: string): boolean => LIGHT_THEMES.has(theme);
const OPTIONAL_INPUT_VARS = ["--input-bg", "--input-fg", "--input-placeholder", "--input-border"];
const applyThemeVarsToRoot = (safeTheme: string) => {
  const rootStyle = document.documentElement.style;
  OPTIONAL_INPUT_VARS.forEach((k) => rootStyle.removeProperty(k));
  const vars = COLOR_THEMES[safeTheme];
  if (vars) {
    Object.entries(vars).forEach(([k, v]) => rootStyle.setProperty(k, v));
  }
  const isLight = isLightTheme(safeTheme);
  rootStyle.colorScheme = isLight ? "light" : "dark";
  document.documentElement.classList.toggle("dark", !isLight);
};

const DEMO_EMAILS: EmailRecord[] = [
  {
    uid: 101,
    folder: "inbox",
    labels: ["costos"],
    from_name: "IRMA GANDOLFO",
    from_email: "irma@putruele.com.ar",
    to_email: "juan@putruele.com.ar",
    subject: "FC SAIEP CINCO SALTOS * CIPOLLETTI PACK LIST 308",
    snippet: "Buen día, adjunto Fc. FC. 51-18668 y Pack List 322...",
    body_text: "Buen día,\n\nAdjunto factura FC 51-18668 y Pack List 322 correspondiente al envío.\n\nSaludos,\nIrma Gandolfo",
    body_html: "",
    date_display: "24 nov",
    timestamp: 1764000000,
    unread: true,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [
      { filename: "FCT005120100.pdf", content_type: "application/pdf", size_bytes: 124000, is_dangerous: false },
    ],
  },
  {
    uid: 102,
    folder: "inbox",
    labels: ["Allytech"],
    from_name: "Soporte Allytech",
    from_email: "soporte@allytech.com",
    to_email: "juan@putruele.com.ar",
    subject: "SMTP Autenticado listo en mail.putruele.com.ar (465 SSL)",
    snippet: "Confirmamos que los registros SPF, DKIM y DMARC están activos...",
    body_text: "Estimado cliente,\n\nConfirmamos que su servidor SMTP Allytech está listo para usar desde Putruele Mail en el puerto 465 SSL.",
    body_html: "",
    date_display: "24 nov",
    timestamp: 1763950000,
    unread: true,
    starred: true,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 103,
    folder: "inbox",
    labels: ["Remitos cba"],
    from_name: "Cristian Arnst",
    from_email: "carnst@putruele.com.ar",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Re: Transferencia Flete camión tomates ROCKY de MENDOZA a PILAR",
    snippet: "Te confirmo que ya quedó impactada la transferencia y el remito...",
    body_text: "Hola Matías,\n\nTe confirmo que ya quedó impactada la transferencia del flete Mendoza a Pilar.\n\nSaludos,\nCristian",
    body_html: "",
    date_display: "24 nov",
    timestamp: 1763930000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [
      { filename: "Comprobante_Flete_8821.pdf", content_type: "application/pdf", size_bytes: 98500, is_dangerous: false },
    ],
  },
  {
    uid: 104,
    folder: "inbox",
    labels: ["costos"],
    from_name: "Depósito Putruele",
    from_email: "deposito@putruele.com.ar",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Stock cámara frigorífica #3 — Cierre semanal",
    snippet: "Buen día, confirmamos ingreso de pallets y control de temperatura...",
    body_text: "Buen día,\n\nAdjuntamos el cierre semanal de stock en cámara #3.\n\nSaludos,\nDepósito",
    body_html: "",
    date_display: "23 nov",
    timestamp: 1763890000,
    unread: true,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [
      { filename: "Stock_Camara3.xlsx", content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size_bytes: 184200, is_dangerous: false },
    ],
  },
  {
    uid: 105,
    folder: "inbox",
    labels: [],
    from_name: "Administración",
    from_email: "admin@putruele.com.ar",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Comprobante transferencia proveedores #9042",
    snippet: "Te paso el comprobante bancario del proveedor para archivo...",
    body_text: "Hola,\n\nAdjunto comprobante #9042 para archivo.\n\nGracias.",
    body_html: "",
    date_display: "23 nov",
    timestamp: 1763860000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 106,
    folder: "inbox",
    labels: ["Remitos cba"],
    from_name: "Rocío Ferrari",
    from_email: "rocioferrari1601@gmail.com",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Cotización flete semanal Córdoba / Pilar",
    snippet: "Buenas Matías, te confirmo tarifa vigente para la próxima semana...",
    body_text: "Buenas Matías,\n\nTe confirmo la tarifa vigente para los viajes de esta semana.\n\nSaludos,\nRocío",
    body_html: "",
    date_display: "22 nov",
    timestamp: 1763810000,
    unread: true,
    starred: true,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 107,
    folder: "inbox",
    labels: [],
    from_name: "Logística Norte",
    from_email: "despacho@logisticanorte.com.ar",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Hoja de ruta confirmada — Salida 05:30 hs",
    snippet: "Unidad #14 asignada con chofer confirmado para carga en planta...",
    body_text: "Estimados,\n\nConfirmamos unidad #14 para salida 05:30 hs.\n\nSaludos.",
    body_html: "",
    date_display: "22 nov",
    timestamp: 1763780000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 108,
    folder: "inbox",
    labels: ["costos"],
    from_name: "Francisco Putruele",
    from_email: "francisco@putruele.com.ar",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Re: Liquidación final Juanita y Rocky",
    snippet: "Perfecto Mati, revisé los números y está todo ok para cerrar...",
    body_text: "Perfecto Mati, revisé los números y está todo ok para cerrar hoy.\n\nAbrazo,\nFrancisco",
    body_html: "",
    date_display: "21 nov",
    timestamp: 1763720000,
    unread: false,
    starred: true,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 109,
    folder: "inbox",
    labels: [],
    from_name: "Banco Galicia Empresas",
    from_email: "avisos@galicia.com.ar",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Resumen de movimientos cuenta corriente",
    snippet: "Ya se encuentra disponible el resumen mensual en Office Banking...",
    body_text: "Ya se encuentra disponible tu resumen mensual en Office Banking.",
    body_html: "",
    date_display: "20 nov",
    timestamp: 1763640000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 110,
    folder: "inbox",
    labels: ["Allytech"],
    from_name: "Facturación Allytech",
    from_email: "facturacion@allytech.com",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Factura servicio hosting y correo corporativo",
    snippet: "Adjuntamos comprobante electrónico correspondiente al mes en curso...",
    body_text: "Adjuntamos su factura electrónica mensual.\n\nSaludos,\nAllytech",
    body_html: "",
    date_display: "19 nov",
    timestamp: 1763550000,
    unread: true,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [
      { filename: "FC_Allytech_Nov.pdf", content_type: "application/pdf", size_bytes: 86400, is_dangerous: false },
    ],
  },
  {
    uid: 201,
    folder: "sent",
    labels: [],
    from_name: "Matías Rivarola",
    from_email: "mrivarola@putruele.com.ar",
    to_email: "deposito@putruele.com.ar, francisco@putruele.com.ar",
    subject: "MONTOS FINALES PENDIENTES DE LIQUIDAR JUANITA Y ROCKY",
    snippet: "Adjunto cuadros actualizados con los pendientes de octubre y noviembre...",
    body_text: "Adjunto cuadros actualizados con los pendientes de octubre y noviembre.",
    body_html: "",
    date_display: "24 nov",
    timestamp: 1763990000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 202,
    folder: "sent",
    labels: [],
    from_name: "Ventas Bodega",
    from_email: "ventas@bodegaputruele.com",
    to_email: "compras@distribuidora.com.ar",
    subject: "Lista de precios actualizada — Diciembre",
    snippet: "Enviamos lista vigente con bonificaciones por volumen...",
    body_text: "Enviamos lista vigente con bonificaciones por volumen.",
    body_html: "",
    date_display: "23 nov",
    timestamp: 1763880000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 301,
    folder: "trash",
    labels: [],
    from_name: "Newsletter Ofertas",
    from_email: "promo@ofertas-demo.com",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Promoción especial de fin de semana",
    snippet: "Aprovechá descuentos exclusivos por tiempo limitado...",
    body_text: "Correo de prueba en Papelera.",
    body_html: "",
    date_display: "18 nov",
    timestamp: 1763450000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
  {
    uid: 302,
    folder: "trash",
    labels: [],
    from_name: "Notificaciones Automáticas",
    from_email: "noreply@sistema-demo.com",
    to_email: "mrivarola@putruele.com.ar",
    subject: "Aviso de mantenimiento programado",
    snippet: "El mantenimiento del domingo finalizó correctamente...",
    body_text: "Correo de prueba en Papelera.",
    body_html: "",
    date_display: "17 nov",
    timestamp: 1763360000,
    unread: false,
    starred: false,
    phishing_alert: false,
    phishing_reasons: [],
    attachments: [],
  },
];

const DEMO_LABELS: LabelInfo[] = [
  { id: "costos", name: "costos", color: "#3b82f6", synced: true },
  { id: "Remitos cba", name: "Remitos cba", color: "#10b981", synced: true },
  { id: "Allytech", name: "Allytech", color: "#f59e0b", synced: true },
];

export default function App() {
  const [config, setConfig] = useState<AccountConfig>({
    gmail_email: "",
    auth_mode: "app_password",
    app_password: "",
    oauth_client_id: "",
    oauth_client_secret: "",
    oauth_access_token: "",
    oauth_refresh_token: "",
    smtp_host: "mail.putruele.com.ar",
    smtp_port: 465,
    smtp_email: "",
    smtp_password: "",
    smtp_display_name: "",
    save_copy_to_sent: true,
    sync_days: 90,
    sync_limit: 100,
    sync_idle: true,
    attachment_mode: "on_demand",
    synced_labels: [],
  });

  const [emails, setEmails] = useState<EmailRecord[]>(() => (isTauri() ? [] : DEMO_EMAILS));
  const [labels, setLabels] = useState<LabelInfo[]>(() => (isTauri() ? [] : DEMO_LABELS));
  const [contacts, setContacts] = useState<ContactInfo[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventInfo[]>([]);
  const [tasks, setTasks] = useState<TaskItemInfo[]>([]);

  const [currentFolder, setCurrentFolder] = useState<string>("inbox");
  const [currentLabel, setCurrentLabel] = useState<string | null>(null);
  const [selectedUid, setSelectedUid] = useState<number | null>(101);
  const [readingFull, setReadingFull] = useState<boolean>(false);
  const readingFullRef = useRef<boolean>(false);
  const openedFullAtRef = useRef<number>(0);
  function setReadingFullSafe(next: boolean) {
    readingFullRef.current = next;
    if (next) openedFullAtRef.current = Date.now();
    setReadingFull(next);
  }
  const [progressTask, setProgressTask] = useState<{ label: string; pct: number } | null>(null);
  const [layoutMode, setLayoutMode] = useState<"gmail" | "outlook-right" | "outlook-bottom">(() => {
    const v = localStorage.getItem("pm_layout");
    return v === "outlook-right" || v === "outlook-bottom" ? v : "gmail";
  });
  const [paneSize, setPaneSize] = useState<number>(() => {
    const n = Number(localStorage.getItem("pm_pane_size"));
    return n >= 20 && n <= 82 ? n : 60;
  });
  const [activeTheme, setActiveTheme] = useState<string>(() => {
    const saved = localStorage.getItem("pm_theme");
    return saved && COLOR_THEMES[saved] ? saved : "gmail-dark";
  });
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [previewPan, setPreviewPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [previewRotate, setPreviewRotate] = useState<number>(0);
  const [previewDragging, setPreviewDragging] = useState<boolean>(false);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const previewDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [sortCriteria, setSortCriteria] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pm_sort_criteria") || "null");
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch {}
    const legacy = localStorage.getItem("pm_sort_mode");
    return legacy ? [legacy] : ["newest"];
  });
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [ctxLabelOpen, setCtxLabelOpen] = useState(false);
  const dismissedBeaconsRef = useRef<Set<string>>((() => {
    try {
      const arr = JSON.parse(localStorage.getItem("pm_dismissed_beacons") || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  })());
  const [initialSyncState, setInitialSyncState] = useState<{ pct: number; step: string } | null>(null);
  const [loadingMailUid, setLoadingMailUid] = useState<number | null>(null);
  const loadingMailDetail = loadingMailUid !== null;
  const [newMailAlert, setNewMailAlert] = useState<{ count: number; sender: string; subject: string; uid: number } | null>(null);
  const [printingMail, setPrintingMail] = useState<EmailRecord | null>(null);
  const [userAvatarUrl, setUserAvatarUrl] = useState<string>("");
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  const avatarMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showAvatarMenu) return;
    const onDown = (e: MouseEvent) => {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target as Node)) {
        setShowAvatarMenu(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showAvatarMenu]);
  const knownInboxUidsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const email = (config.gmail_email || config.smtp_email || "").trim().toLowerCase();
    if (!email) {
      setUserAvatarUrl("");
      return;
    }
    const cached = localStorage.getItem(`pm_avatar_${email}`);
    if (cached) {
      setUserAvatarUrl(cached);
    }
    if (isTauri() && config.oauth_access_token) {
      getUserAvatar()
        .then((pic) => {
          if (pic) {
            setUserAvatarUrl(pic);
            localStorage.setItem(`pm_avatar_${email}`, pic);
          }
        })
        .catch(() => {});
    }
  }, [config.gmail_email, config.smtp_email, config.oauth_access_token]);

  function playNewMailSound() {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playNote = (freq: number, start: number, dur: number, vol: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      };
      playNote(587.33, 0, 0.22, 0.14);
      playNote(880.0, 0.13, 0.36, 0.16);
      setTimeout(() => ctx.close().catch(() => {}), 800);
    } catch {
      // ignorar si el navegador bloquea audio sin interacción
    }
  }

  function playReminderSound() {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const playNote = (freq: number, start: number, dur: number, vol: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      };
      // 3 notas cristalinas ascendentes (La5 -> Do#6 -> Mi6)
      playNote(880.0, 0, 0.24, 0.15);
      playNote(1108.73, 0.14, 0.24, 0.15);
      playNote(1318.51, 0.28, 0.42, 0.17);
      setTimeout(() => ctx.close().catch(() => {}), 1500);
    } catch {
      // ignorar
    }
  }

  function notifyNewEmails(freshUnread: EmailRecord[]) {
    if (freshUnread.length === 0) return;
    const latest = freshUnread[0];
    playNewMailSound();
    document.title = `(${freshUnread.length}) Nuevo correo - Putruele Mail`;
    setNewMailAlert({
      count: freshUnread.length,
      sender: latest.from_name || latest.from_email,
      subject: latest.subject || "(Sin asunto)",
      uid: latest.uid,
    });
    setTimeout(() => {
      setNewMailAlert((cur) => (cur?.uid === latest.uid ? null : cur));
    }, 9000);
    const title =
      freshUnread.length === 1
        ? `Nuevo correo de ${latest.from_name || latest.from_email}`
        : `${freshUnread.length} correos nuevos`;
    const body = latest.subject || "(Sin asunto)";
    if (isTauri()) {
      sendNativeNotification(title, body).catch(() => {});
    } else if ("Notification" in window) {
      if (Notification.permission === "granted") {
        try {
          new Notification(title, { body });
        } catch {
          // ignorar
        }
      } else if (Notification.permission === "default") {
        Notification.requestPermission()
          .then((perm) => {
            if (perm === "granted") {
              new Notification(title, { body });
            }
          })
          .catch(() => {});
      }
    }
  }

  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const composeEmojiRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showEmojiPicker) return;
    const onDown = (e: MouseEvent) => {
      if (composeEmojiRef.current && !composeEmojiRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showEmojiPicker]);
  const [composeEmojiCatIdx, setComposeEmojiCatIdx] = useState(0);

  function handlePrintMail(mail: EmailRecord) {
    setPrintingMail(mail);
    setShowPrintPreview(true);
  }

  useEffect(() => {
    localStorage.setItem("pm_sort_criteria", JSON.stringify(sortCriteria));
  }, [sortCriteria]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const onFocus = () => {
      const unread = unreadCounts.inbox || 0;
      document.title = unread > 0 ? `(${unread}) Putruele Mail` : "Putruele Mail";
    };
    window.addEventListener("focus", onFocus);
    onFocus();
    return () => window.removeEventListener("focus", onFocus);
  }, [unreadCounts.inbox]);
  const [trustedSenders, setTrustedSenders] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("pm_trusted_senders") || "[]");
    } catch {
      return [];
    }
  });
  const [senderColWidth, setSenderColWidth] = useState<number>(() => {
    const w = Number(localStorage.getItem("pm_sender_w"));
    return w >= 110 && w <= 340 ? w : 176;
  });
  const [listDensity, setListDensity] = useState<"compact" | "normal" | "large">(() => {
    const d = localStorage.getItem("pm_density");
    return d === "compact" || d === "large" ? d : "normal";
  });
  type HighlightColor = "orange" | "yellow" | "emerald" | "sky" | "pink";
  const [importantColors, setImportantColors] = useState<Record<number, HighlightColor>>(() => {
    try {
      const saved = localStorage.getItem("pm_important_colors");
      if (saved) return JSON.parse(saved);
      const legacy: number[] = JSON.parse(localStorage.getItem("pm_important_uids") || "[]");
      const migrated: Record<number, HighlightColor> = {};
      for (const uid of legacy) migrated[uid] = "orange";
      return migrated;
    } catch {
      return {};
    }
  });
  const [hlPaletteUid, setHlPaletteUid] = useState<number | null>(null);
  useEffect(() => {
    if (hlPaletteUid === null) return;
    const onDown = () => setHlPaletteUid(null);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [hlPaletteUid]);
  const [labelMenuId, setLabelMenuId] = useState<string | null>(null);
  const [labelPrefs, setLabelPrefs] = useState<Record<string, { color?: string; showMode?: "show" | "unread" | "hide" }>>(() => {
    try {
      return JSON.parse(localStorage.getItem("pm_label_prefs") || "{}");
    } catch {
      return {};
    }
  });
  const [showHiddenLabels, setShowHiddenLabels] = useState(false);
  const [composeRect, setComposeRect] = useState<{ x: number; y: number; w: number; h: number }>(() => {
    const w = Math.min(640, Math.max(460, window.innerWidth - 80));
    const h = Math.min(560, Math.max(440, window.innerHeight - 100));
    return {
      x: Math.max(20, Math.round((window.innerWidth - w) / 2)),
      y: Math.max(20, Math.round((window.innerHeight - h) / 2)),
      w,
      h,
    };
  });
  const splitContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    localStorage.setItem("pm_sender_w", String(senderColWidth));
  }, [senderColWidth]);

  useEffect(() => {
    localStorage.setItem("pm_density", listDensity);
  }, [listDensity]);

  useEffect(() => {
    localStorage.setItem("pm_label_prefs", JSON.stringify(labelPrefs));
  }, [labelPrefs]);

  async function toggleStar(mail: EmailRecord) {
    const next = !mail.starred;
    setEmails((prev) => prev.map((x) => (x.uid === mail.uid ? { ...x, starred: next } : x)));
    if (isTauri()) {
      try {
        await setStarred(currentLabel || currentFolder, mail.uid, next);
      } catch (e: any) {
        notify(`Error marcando destacado: ${e}`);
      }
    }
  }

  function setImportantColor(uid: number, color: HighlightColor | null) {
    setImportantColors((prev) => {
      const next = { ...prev };
      if (!color) delete next[uid];
      else next[uid] = color;
      try {
        localStorage.setItem("pm_important_colors", JSON.stringify(next));
      } catch {}
      return next;
    });
    setHlPaletteUid(null);
  }

  const [dateColWidth, setDateColWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem("pm_date_col_width") || 92);
    return Number.isFinite(saved) ? Math.min(180, Math.max(78, saved)) : 92;
  });

  function startDateColResize(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = dateColWidth;
    let latestW = startW;
    const onMove = (ev: MouseEvent) => {
      latestW = Math.min(180, Math.max(78, startW + (ev.clientX - startX)));
      setDateColWidth(latestW);
    };
    const onUp = () => {
      try { localStorage.setItem("pm_date_col_width", String(latestW)); } catch {}
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function startSenderColResize(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = senderColWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(340, Math.max(110, startW + (ev.clientX - startX)));
      setSenderColWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function startComposeDrag(e: React.MouseEvent) {
    if (composeMax || composeMin) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = composeRect.x;
    const origY = composeRect.y;
    const onMove = (ev: MouseEvent) => {
      setComposeRect((r) => ({
        ...r,
        x: Math.min(window.innerWidth - 160, Math.max(8, origX + (ev.clientX - startX))),
        y: Math.min(window.innerHeight - 60, Math.max(8, origY + (ev.clientY - startY))),
      }));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function startComposeResize(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = composeRect.w;
    const origH = composeRect.h;
    const onMove = (ev: MouseEvent) => {
      setComposeRect((r) => ({
        ...r,
        w: Math.min(window.innerWidth - r.x - 12, Math.max(360, origW + (ev.clientX - startX))),
        h: Math.min(window.innerHeight - r.y - 12, Math.max(300, origH + (ev.clientY - startY))),
      }));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function markSenderSafe(email: string) {
    const clean = email.trim().toLowerCase();
    if (!clean) return;
    setTrustedSenders((prev) => {
      const next = prev.includes(clean) ? prev : [...prev, clean];
      localStorage.setItem("pm_trusted_senders", JSON.stringify(next));
      return next;
    });
    notify(`✓ Remitente marcado como seguro: ${clean}`);
  }

  function isSuspicious(mail: EmailRecord): boolean {
    return mail.phishing_alert && !trustedSenders.includes((mail.from_email || "").trim().toLowerCase());
  }

  useEffect(() => {
    localStorage.setItem("pm_layout", layoutMode);
  }, [layoutMode]);

  useEffect(() => {
    localStorage.setItem("pm_pane_size", String(paneSize));
  }, [paneSize]);

  useEffect(() => {
    const safeTheme = COLOR_THEMES[activeTheme] ? activeTheme : "gmail-dark";
    applyThemeVarsToRoot(safeTheme);
    localStorage.setItem("pm_theme", safeTheme);
  }, [activeTheme]);

  function startSplitDrag(e: React.MouseEvent) {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;
    const onMove = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      if (layoutMode === "outlook-bottom") {
        const listRatio = ((ev.clientY - rect.top) / rect.height) * 100;
        const readingPct = Math.round(Math.min(82, Math.max(20, 100 - listRatio)));
        setPaneSize(readingPct);
      } else if (layoutMode === "outlook-right") {
        const listRatio = ((ev.clientX - rect.left) / rect.width) * 100;
        const readingPct = Math.round(Math.min(82, Math.max(20, 100 - listRatio)));
        setPaneSize(readingPct);
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchInAttachments, setSearchInAttachments] = useState<boolean>(false);
  const [attMatchedUids, setAttMatchedUids] = useState<Set<number>>(new Set());
  const [serverMatchedUids, setServerMatchedUids] = useState<Set<number>>(new Set());
  const [searchingAttachments, setSearchingAttachments] = useState<boolean>(false);
  const [attSearchStats, setAttSearchStats] = useState<{
    cached: number;
    total: number;
    missing: [number, string][];
  } | null>(null);
  const [fetchingMissingAtts, setFetchingMissingAtts] = useState<boolean>(false);
  const [missingAttsProgress, setMissingAttsProgress] = useState<{ done: number; total: number } | null>(null);
  const fetchingMissingAttsRef = useRef<boolean>(false);
  const missingAttsCancelRef = useRef<boolean>(false);
  const previewModalRef = useRef<HTMLDivElement | null>(null);
  const [oauthExpiredBanner, setOauthExpiredBanner] = useState<boolean>(false);
  const [showNotes, setShowNotes] = useState<boolean>(false);
  const [stickyNotes, setStickyNotes] = useState<StickyNote[]>([]);
  const [showCalculator, setShowCalculator] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem("pm_sidebar_collapsed") === "1"
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem("pm_sidebar_width") || 224);
    return Number.isFinite(saved) ? Math.min(440, Math.max(180, saved)) : 224;
  });
  const [expandedLabelPaths, setExpandedLabelPaths] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem("pm_expanded_labels") || "{}");
    } catch {
      return {};
    }
  });
  const [calendarBeacon, setCalendarBeacon] = useState<{
    id: string;
    title: string;
    whenTxt: string;
  } | null>(null);
  const [offlineMode, setOfflineMode] = useState<boolean>(
    () => localStorage.getItem("pm_offline_mode") === "1"
  );
  const [scheduledItems, setScheduledItems] = useState<ScheduledItem[]>([]);
  const [showScheduleMenu, setShowScheduleMenu] = useState(false);
  const scheduleMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showScheduleMenu) return;
    const onDown = (e: MouseEvent) => {
      if (scheduleMenuRef.current && !scheduleMenuRef.current.contains(e.target as Node)) {
        setShowScheduleMenu(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showScheduleMenu]);
  const [showCustomScheduleModal, setShowCustomScheduleModal] = useState(false);
  const [customScheduleDate, setCustomScheduleDate] = useState(() => {
    const d = new Date(Date.now() + 86400 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [customScheduleTime, setCustomScheduleTime] = useState("08:30");
  const [offlinePrepPct, setOfflinePrepPct] = useState<number | null>(null);
  const [offlinePrepStep, setOfflinePrepStep] = useState<string>("");
  const [networkDown, setNetworkDown] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [outboxItems, setOutboxItems] = useState<OutboxItem[]>([]);
  const [showAdvSearch, setShowAdvSearch] = useState(false);
  const [advFrom, setAdvFrom] = useState("");
  const [advTo, setAdvTo] = useState("");
  const [advSubject, setAdvSubject] = useState("");
  const [advHasWords, setAdvHasWords] = useState("");
  const [advNotWords, setAdvNotWords] = useState("");
  const [advFolder, setAdvFolder] = useState<string>("current");
  const [advDateRange, setAdvDateRange] = useState<string>("any");
  const [advDateFrom, setAdvDateFrom] = useState<string>("");
  const [advDateTo, setAdvDateTo] = useState<string>("");
  const [advReadStatus, setAdvReadStatus] = useState<string>("all");
  const [advHasAttachment, setAdvHasAttachment] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  const hasActiveAdvFilters =
    Boolean(advFrom.trim()) ||
    Boolean(advTo.trim()) ||
    Boolean(advSubject.trim()) ||
    Boolean(advHasWords.trim()) ||
    Boolean(advNotWords.trim()) ||
    advFolder !== "current" ||
    advDateRange !== "any" ||
    Boolean(advDateFrom) ||
    Boolean(advDateTo) ||
    advReadStatus !== "all" ||
    advHasAttachment;

  function clearAdvSearch() {
    setSearchQuery("");
    setAdvFrom("");
    setAdvTo("");
    setAdvSubject("");
    setAdvHasWords("");
    setAdvNotWords("");
    setAdvFolder("current");
    setAdvDateRange("any");
    setAdvDateFrom("");
    setAdvDateTo("");
    setAdvReadStatus("all");
    setAdvHasAttachment(false);
  }

  useEffect(() => {
    if (!showAdvSearch) return;
    const onDown = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowAdvSearch(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAdvSearch(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [showAdvSearch]);

  const [showViewMenu, setShowViewMenu] = useState(false);
  const [unreadStyle, setUnreadStyle] = useState<"haz" | "classic">(() => {
    try {
      const v = localStorage.getItem("pm_unread_style");
      return v === "classic" ? "classic" : "haz";
    } catch {
      return "haz";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("pm_unread_style", unreadStyle);
    } catch {}
  }, [unreadStyle]);

  const [headerFlowEnabled, setHeaderFlowEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem("pm_header_flow") !== "0";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("pm_header_flow", headerFlowEnabled ? "1" : "0");
    } catch {}
  }, [headerFlowEnabled]);
  const [searchTypingAnim, setSearchTypingAnim] = useState(false);
  const searchTypingTimerRef = useRef<number | null>(null);
  const [colOrder, setColOrder] = useState<("sender" | "subject" | "date")[]>(() => {
    try {
      const saved = localStorage.getItem("pm_col_order");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          Array.isArray(parsed) &&
          parsed.length === 3 &&
          parsed.includes("sender") &&
          parsed.includes("subject") &&
          parsed.includes("date")
        ) {
          return parsed;
        }
      }
    } catch {}
    return ["sender", "subject", "date"];
  });
  function swapCol(idxA: number, idxB: number) {
    setColOrder((prev) => {
      const next = [...prev];
      const tmp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = tmp;
      try {
        localStorage.setItem("pm_col_order", JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  // Búsqueda en servidor (Mails viejos)
  const [searchingServer, setSearchingServer] = useState(false);
  async function handleSearchServer() {
    const q = searchQuery.trim();
    if (!q) return notify("Escribí qué querés buscar en correos viejos (ej: factura 2024)");
    if (!isTauri()) return;
    if (offlineMode || !navigator.onLine) return notify("Necesitás conexión (salí de Modo Offline) para buscar mails viejos en Gmail");
    const targetFolder = currentLabel || currentFolder || "inbox";
    if (targetFolder === "scheduled") return;
    setSearchingServer(true);
    setProgressTask({ label: `Buscando "${q}" en todo Gmail...`, pct: 45 });
    try {
      const found = await searchServerEmails(targetFolder, q, 50);
      if (found.length === 0) {
        setServerMatchedUids(new Set());
        notify(`No se encontraron correos antiguos con "${q}" en esta carpeta`);
      } else {
        setServerMatchedUids(new Set(found.map((x) => x.uid)));
        setEmails((prev) => {
          const existing = new Set(prev.map((x) => x.uid));
          const merged = [...prev, ...found.filter((x) => !existing.has(x.uid))];
          merged.sort((a, b) => b.timestamp - a.timestamp);
          return merged;
        });
        notify(`🌐 Se encontraron ${found.length} correo(s) en Gmail para "${q}"`);
      }
    } catch (e: any) {
      notify(`Error buscando en Gmail: ${e?.message || e}`);
    } finally {
      setSearchingServer(false);
      setProgressTask(null);
    }
  }

  useEffect(() => {
    setServerMatchedUids(new Set());
  }, [searchQuery, currentFolder, currentLabel]);

  // Fuera de oficina (Out of Office)
  const [showVacationModal, setShowVacationModal] = useState(false);
  const [vacationLoading, setVacationLoading] = useState(false);
  const [vacationSaving, setVacationSaving] = useState(false);
  const [vacationNeedsAuth, setVacationNeedsAuth] = useState(false);
  const [vacationError, setVacationError] = useState<string | null>(null);
  const [vacationForm, setVacationForm] = useState<VacationSettings>({
    enable_auto_reply: false,
    response_subject: "Fuera de oficina",
    response_body: "Hola, actualmente me encuentro fuera de la oficina. Responderé tu mensaje apenas regrese.",
    restrict_to_contacts: false,
    start_time_ms: null,
    end_time_ms: null,
  });
  async function openVacationModal(preserveForm = false) {
    setShowVacationModal(true);
    setVacationError(null);
    setVacationNeedsAuth(false);
    const hasOauth = Boolean(config.oauth_access_token || config.oauth_refresh_token);
    if (!isTauri() || !hasOauth) return;
    setVacationLoading(true);
    try {
      const res = await getGmailVacation();
      setVacationNeedsAuth(false);
      if (!preserveForm) {
        setVacationForm({
          enable_auto_reply: res.enable_auto_reply,
          response_subject: res.response_subject || "Fuera de oficina",
          response_body: res.response_body || "",
          restrict_to_contacts: res.restrict_to_contacts,
          start_time_ms: res.start_time_ms ?? null,
          end_time_ms: res.end_time_ms ?? null,
        });
      }
    } catch (e: any) {
      const msg = String(e?.message || e);
      if (msg.includes("403") || msg.includes("insufficient") || msg.includes("401")) {
        setVacationNeedsAuth(true);
      } else {
        setVacationError(msg);
      }
    } finally {
      setVacationLoading(false);
    }
  }
  async function saveVacationModal() {
    setVacationSaving(true);
    setVacationError(null);
    try {
      await setGmailVacation(vacationForm);
      notify(vacationForm.enable_auto_reply ? "🏖️ Fuera de oficina ACTIVADO en Gmail" : "✓ Fuera de oficina desactivado");
      setShowVacationModal(false);
    } catch (e: any) {
      setVacationError(String(e?.message || e));
    } finally {
      setVacationSaving(false);
    }
  }

  // Nueva reunión (Híbrida: Google Calendar + Meet o .ics por SMTP)
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [meetingSaving, setMeetingSaving] = useState(false);
  const [meetingForm, setMeetingForm] = useState({
    title: "",
    date: new Date().toISOString().slice(0, 10),
    startTime: "10:00",
    endTime: "11:00",
    location: "",
    description: "",
    attendeesText: "",
    createMeetLink: true,
  });
  function openMeetingModal(prefill?: { title?: string; attendees?: string; description?: string }) {
    const today = new Date().toISOString().slice(0, 10);
    setMeetingForm({
      title: prefill?.title || "",
      date: today,
      startTime: "10:00",
      endTime: "11:00",
      location: "",
      description: prefill?.description || "",
      attendeesText: prefill?.attendees || "",
      createMeetLink: Boolean(config.oauth_access_token || config.oauth_refresh_token),
    });
    setShowMeetingModal(true);
  }
  async function handleCreateMeeting() {
    if (!meetingForm.title.trim()) return notify("Ingresá un título para la reunión");
    const attendees = meetingForm.attendeesText
      .split(/[;,\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes("@"));
    const tzOffsetMin = -new Date(`${meetingForm.date}T${meetingForm.startTime}:00`).getTimezoneOffset();
    const sign = tzOffsetMin >= 0 ? "+" : "-";
    const absM = Math.abs(tzOffsetMin);
    const tzStr = `${sign}${String(Math.floor(absM / 60)).padStart(2, "0")}:${String(absM % 60).padStart(2, "0")}`;
    const startIso = `${meetingForm.date}T${meetingForm.startTime}:00${tzStr}`;
    const endIso = `${meetingForm.date}T${meetingForm.endTime}:00${tzStr}`;
    setMeetingSaving(true);
    try {
      const res = await createMeetingInvite({
        title: meetingForm.title.trim(),
        start_iso: startIso,
        end_iso: endIso,
        location: meetingForm.location.trim(),
        description: meetingForm.description.trim(),
        attendees,
        create_meet_link: meetingForm.createMeetLink,
      });
      if (res.startsWith("google:")) {
        const link = res.slice(7);
        notify(link ? `📅 Reunión agendada en Google Calendar (${link})` : "📅 Reunión agendada en Google Calendar");
        getGoogleCalendar().then(setCalendarEvents).catch(() => {});
      } else {
        notify("📅 Invitación .ics enviada por correo a los participantes");
      }
      setShowMeetingModal(false);
    } catch (e: any) {
      notify(`Error agendando reunión: ${e?.message || e}`);
    } finally {
      setMeetingSaving(false);
    }
  }

  // Modals & Drawers
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"gmail" | "smtp" | "sync" | "signatures" | "chat" | "rules">("gmail");
  const [settingsUnlocked, setSettingsUnlocked] = useState(false);
  const [settingsPinInput, setSettingsPinInput] = useState("");
  const [settingsPinError, setSettingsPinError] = useState("");
  const [gmailQuota, setGmailQuota] = useState<QuotaInfo | null>(null);
  const [rulePrefill, setRulePrefill] = useState<Partial<MailRule> | null>(null);
  const [appTab, setAppTab] = useState<"mail" | "chat">("mail");
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [contactGroups, setContactGroups] = useState<ContactGroupInfo[]>([]);
  const [editingGroup, setEditingGroup] = useState<ContactGroupInfo | null>(null);
  const [editingGroupText, setEditingGroupText] = useState("");
  const [groupSuggestOpen, setGroupSuggestOpen] = useState(false);
  const [smtpTestMsg, setSmtpTestMsg] = useState("");
  const [imapTestMsg, setImapTestMsg] = useState("");
  const [syncing, setSyncing] = useState(false);

  const [showNewLabel, setShowNewLabel] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [sideApp, setSideApp] = useState<"calendar" | "contacts" | "tasks" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [downloadBubble, setDownloadBubble] = useState<{ filename: string; path: string } | null>(null);
  const progressStartRef = useRef<number | null>(null);
  const [, setProgressTick] = useState(0);

  useEffect(() => {
    if (!progressTask) {
      progressStartRef.current = null;
      return;
    }
    if (!progressStartRef.current || progressTask.pct <= 15) {
      progressStartRef.current = Date.now();
    }
    if (progressTask.pct >= 100) return;
    const id = setInterval(() => setProgressTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [progressTask?.pct]);

  // Compose state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMin, setComposeMin] = useState(false);
  const [composeMax, setComposeMax] = useState(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeCc, setComposeCc] = useState("");
  const [composeBcc, setComposeBcc] = useState("");
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeBodyHtml, setComposeBodyHtml] = useState("");
  const composeEditorRef = useRef<HTMLDivElement | null>(null);
  const composeSeedRef = useRef<number>(0);
  const [composeSeed, setComposeSeed] = useState(0);
  const [composeIsReplyAll, setComposeIsReplyAll] = useState(false);
  const [pendingSend, setPendingSend] = useState<{
    req: {
      to: string;
      cc: string;
      bcc: string;
      subject: string;
      body: string;
      body_html?: string;
      attachments: { filename: string; content_base64: string; content_type: string }[];
      smtp_account_id?: string;
    };
    draftId: number | null;
    rawBody: string;
    rawHtml: string;
    files: typeof composeFiles;
    secondsLeft: number;
  } | null>(null);
  const pendingSendTimerRef = useRef<number | null>(null);
  const composeOpenRef = useRef<boolean>(false);
  composeOpenRef.current = composeOpen;
  const notifiedIcsRef = useRef<Set<string>>(new Set());
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [activeTextColor, setActiveTextColor] = useState("#111827");
  const savedRangeRef = useRef<Range | null>(null);

  function saveEditorSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && composeEditorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  }

  function applyTextColor(color: string) {
    setActiveTextColor(color);
    const editor = composeEditorRef.current;
    if (editor) {
      editor.focus();
      if (savedRangeRef.current) {
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRangeRef.current);
        }
      }
      try {
        document.execCommand("styleWithCSS", false, "true");
      } catch {
        // ignorar si no es soportado
      }
      document.execCommand("foreColor", false, color);
      setComposeBodyHtml(editor.innerHTML);
      setComposeBody(editor.innerText);
    }
    setShowColorPicker(false);
  }

  useEffect(() => {
    const ed = composeEditorRef.current;
    if (ed) {
      ed.innerHTML = composeBodyHtml;
      const head = ed.querySelector('[data-reply-head="1"]');
      if (head) {
        requestAnimationFrame(() => {
          try {
            ed.focus();
            const range = document.createRange();
            range.setStart(head, 0);
            range.collapse(true);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
          } catch {}
        });
      }
    }
  }, [composeSeed]);
  const [composeFiles, setComposeFiles] = useState<{ filename: string; content_base64: string; content_type: string; size: number }[]>([]);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [activeRecipientField, setActiveRecipientField] = useState<"to" | "cc" | "bcc" | null>(null);
  const [suggestIdx, setSuggestIdx] = useState<number>(0);
  const [composeSmtpAccountId, setComposeSmtpAccountId] = useState<string>("");
  const [extraSmtpTestMsg, setExtraSmtpTestMsg] = useState<Record<string, string>>({});
  const [bgStatus, setBgStatus] = useState<string | null>(null);

  type LocalDraft = {
    id: number;
    to: string;
    cc: string;
    bcc: string;
    subject: string;
    body: string;
    bodyHtml?: string;
    files: { filename: string; content_base64: string; content_type: string; size: number }[];
    updatedAt: number;
  };
  const composeInitialHtmlRef = useRef<string>("");
  const draftQuotaWarnedRef = useRef<boolean>(false);
  const [localDrafts, setLocalDrafts] = useState<LocalDraft[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("pm_drafts") || "[]");
    } catch {
      return [];
    }
  });
  const [activeDraftId, setActiveDraftId] = useState<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem("pm_drafts", JSON.stringify(localDrafts));
      draftQuotaWarnedRef.current = false;
    } catch {
      if (!draftQuotaWarnedRef.current) {
        draftQuotaWarnedRef.current = true;
        notify("⚠️ Un borrador tiene imágenes muy pesadas y superó el límite de guardado local (~5 MB)");
      }
    }
  }, [localDrafts]);

  useEffect(() => {
    if (!composeOpen) return;
    const htmlNow = composeEditorRef.current?.innerHTML ?? composeBodyHtml;
    const hasUserImg = htmlNow.includes("<img") && htmlNow !== composeInitialHtmlRef.current;
    const hasContent =
      composeTo.trim() ||
      composeCc.trim() ||
      composeBcc.trim() ||
      composeSubject.trim() ||
      composeBody.trim() ||
      hasUserImg ||
      composeFiles.length > 0;
    if (!hasContent) return;
    const draftId = activeDraftId ?? Date.now();
    if (!activeDraftId) setActiveDraftId(draftId);
    setLocalDrafts((prev) => {
      const nextDraft: LocalDraft = {
        id: draftId,
        to: composeTo,
        cc: composeCc,
        bcc: composeBcc,
        subject: composeSubject,
        body: composeBody,
        bodyHtml: htmlNow,
        files: composeFiles,
        updatedAt: Math.floor(Date.now() / 1000),
      };
      const exists = prev.some((d) => d.id === draftId);
      return exists ? prev.map((d) => (d.id === draftId ? nextDraft : d)) : [nextDraft, ...prev];
    });
  }, [composeOpen, composeTo, composeCc, composeBcc, composeSubject, composeBody, composeBodyHtml, composeFiles]);

  function textToBasicHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br>");
  }

  function getSignatureHtmlById(sigId?: string): string {
    if (!sigId) return "";
    const sig = (config.signatures || []).find((s) => s.id === sigId);
    if (!sig || !sig.html) return "";
    return `<div data-pm-sig="1" style="margin-top:16px;">${sig.html}</div>`;
  }

  function swapComposeSignature(sigId: string) {
    const editor = composeEditorRef.current;
    const baseHtml = editor ? editor.innerHTML : composeBodyHtml;
    const doc = new DOMParser().parseFromString(baseHtml || "", "text/html");
    doc.querySelectorAll('[data-pm-sig="1"]').forEach((el) => el.remove());
    const sigHtml = getSignatureHtmlById(sigId);
    const nextHtml = `${doc.body.innerHTML}${sigHtml ? `<br>${sigHtml}` : ""}`;
    if (editor) {
      editor.innerHTML = nextHtml;
      setComposeBody(editor.innerText);
    }
    setComposeBodyHtml(nextHtml);
  }

  function openNewCompose(to = "", subject = "", body = "", bodyHtmlOverride?: string) {
    setActiveDraftId(null);
    setComposeTo(to);
    setComposeCc("");
    setComposeBcc("");
    setShowCc(false);
    setShowBcc(false);
    setComposeIsReplyAll(false);
    setActiveRecipientField(null);
    setSuggestIdx(0);
    setComposeSmtpAccountId("");
    setComposeSubject(subject);
    setComposeBody(body);
    const isReplyOrFwd = /^(re|rv|fwd?):/i.test(subject.trim());
    const sigId = isReplyOrFwd ? config.sig_reply_id : config.sig_new_id;
    const sigHtml = getSignatureHtmlById(sigId);
    const nextInitialHtml =
      bodyHtmlOverride !== undefined
        ? sigHtml
          ? `<div data-reply-head="1"><br></div>${sigHtml}<br><br>${bodyHtmlOverride}`
          : `<div data-reply-head="1"><br></div><br>${bodyHtmlOverride}`
        : sigHtml
        ? `${body ? textToBasicHtml(body) : ""}<br><br>${sigHtml}`
        : body
        ? textToBasicHtml(body)
        : "";
    composeInitialHtmlRef.current = nextInitialHtml;
    setComposeBodyHtml(nextInitialHtml);
    composeSeedRef.current += 1;
    setComposeSeed(composeSeedRef.current);
    setComposeFiles([]);
    const w = Math.min(640, Math.max(460, window.innerWidth - 80));
    const h = Math.min(560, Math.max(440, window.innerHeight - 100));
    setComposeRect({
      x: Math.max(20, Math.round((window.innerWidth - w) / 2)),
      y: Math.max(20, Math.round((window.innerHeight - h) / 2)),
      w,
      h,
    });
    setComposeMax(false);
    setComposeMin(false);
    setComposeOpen(true);
  }

  function discardActiveDraft() {
    if (activeDraftId) {
      setLocalDrafts((prev) => prev.filter((d) => d.id !== activeDraftId));
    }
    setActiveDraftId(null);
    setComposeTo("");
    setComposeCc("");
    setComposeBcc("");
    setComposeSubject("");
    setComposeBody("");
    setComposeBodyHtml("");
    composeSeedRef.current += 1;
    setComposeSeed(composeSeedRef.current);
    setComposeFiles([]);
    setComposeOpen(false);
  }

  function getContactSuggestions(rawValue: string): { name: string; email: string; role?: string }[] {
    const lastSeg = rawValue.split(/[;,]/).pop() || "";
    const spaceAfterEmail = lastSeg.match(/^\s*([^@\s]+@[^@\s]+\.[^@\s]+)\s+(.*)$/i);
    const token = spaceAfterEmail ? spaceAfterEmail[2].trim().toLowerCase() : lastSeg.trim().toLowerCase();
    if (!token) {
      return spaceAfterEmail ? contacts.slice(0, 6) : [];
    }
    const matchingGroups = contactGroups
      .filter((g) => g.emails.length > 0 && g.name.toLowerCase().includes(token))
      .slice(0, 3)
      .map((g) => ({
        name: `👥 Grupo: ${g.name} (${g.emails.length})`,
        email: g.emails.join("; "),
      }));
    const matchingContacts = contacts
      .filter((c) => c.name.toLowerCase().includes(token) || c.email.toLowerCase().includes(token))
      .slice(0, 6);
    return [...matchingGroups, ...matchingContacts];
  }

  function applyContactSuggestion(field: "to" | "cc" | "bcc", email: string) {
    const setter = field === "to" ? setComposeTo : field === "cc" ? setComposeCc : setComposeBcc;
    const current = field === "to" ? composeTo : field === "cc" ? composeCc : composeBcc;
    const parts = current.split(/[;,]/);
    const lastSeg = parts.pop() || "";
    const existing = parts.map((p) => p.trim()).filter(Boolean);
    const spaceAfterEmail = lastSeg.match(/^\s*([^@\s]+@[^@\s]+\.[^@\s]+)\s+(.*)$/i);
    if (spaceAfterEmail) {
      existing.push(spaceAfterEmail[1].trim());
    }
    const prefix = existing.join("; ");
    setter(prefix ? `${prefix}; ${email}` : email);
    setActiveRecipientField(null);
  }

  // Context menu & multi-select & attachment preview
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; mail: EmailRecord } | null>(null);
  const [selectedUids, setSelectedUids] = useState<number[]>([]);
  const [showSelectMenu, setShowSelectMenu] = useState(false);
  const [previewAtt, setPreviewAtt] = useState<AttachmentData | null>(null);

  useEffect(() => {
    setPreviewZoom(1);
    setPreviewPan({ x: 0, y: 0 });
    setPreviewRotate(0);
    setPreviewDragging(false);
    previewDragRef.current = null;
  }, [previewAtt]);

  useEffect(() => {
    if (!previewAtt) return;
    const isImg =
      previewAtt.content_type.startsWith("image/") ||
      /\.(png|jpe?g|gif|webp|bmp)$/i.test(previewAtt.filename);
    if (!isImg) return;
    const el = previewStageRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const delta = ev.deltaY < 0 ? 0.25 : -0.25;
      setPreviewZoom((z) => {
        const next = Math.min(5, Math.max(1, Math.round((z + delta) * 100) / 100));
        if (next <= 1) setPreviewPan({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [previewAtt]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewLoadingName, setPreviewLoadingName] = useState<string | null>(null);
  const [excelSheets, setExcelSheets] = useState<
    {
      name: string;
      colWidths: number[];
      colLabels?: string[];
      rows: {
        text: string;
        bg?: string;
        color?: string;
        bold?: boolean;
        italic?: boolean;
        align?: "left" | "center" | "right";
        border?: boolean;
        colSpan?: number;
        rowSpan?: number;
        skip?: boolean;
      }[][];
    }[]
  >([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [excelVisibleRows, setExcelVisibleRows] = useState(120);
  const [showHelp, setShowHelp] = useState(false);
  const excelTableContainerRef = useRef<HTMLDivElement | null>(null);
  const stickyNotifiedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const checkNoteReminders = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      for (const n of stickyNotes) {
        if (!n.remind_at) continue;
        const key = `${n.id}:${n.remind_at}`;
        if (stickyNotifiedRef.current.has(key) || dismissedBeaconsRef.current.has(key)) continue;
        if (n.remind_at <= nowSec && nowSec - n.remind_at <= 3600) {
          stickyNotifiedRef.current.add(key);
          const title = n.title.trim() || "Recordatorio de Nota";
          const whenTxt = new Date(n.remind_at * 1000).toLocaleTimeString("es-AR", {
            hour: "2-digit",
            minute: "2-digit",
          });
          setCalendarBeacon({ id: key, title: `📝 ${title}`, whenTxt });
          notify(`⏰ Nota: ${title}`);
          if (isTauri()) {
            sendNativeNotification(`📝 Recordatorio: ${title}`, n.content.slice(0, 120)).catch(() => {});
          }
        }
      }
    };
    checkNoteReminders();
    const iv = setInterval(checkNoteReminders, 30_000);
    return () => clearInterval(iv);
  }, [stickyNotes]);

  type MailReminder = {
    id: string;
    folder: string;
    uid: number;
    subject: string;
    sender: string;
    remindAt: number; // unix seconds
    note?: string;
    notifiedAt?: number;
  };

  const reminderAccountKey = useMemo(() => {
    const email = (config.gmail_email || config.smtp_email || "default").trim().toLowerCase();
    return `pm_mail_reminders_${email}`;
  }, [config.gmail_email, config.smtp_email]);

  const [mailReminders, setMailReminders] = useState<MailReminder[]>(() => {
    try {
      const raw = localStorage.getItem(reminderAccountKey);
      return raw ? (JSON.parse(raw) as MailReminder[]) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      const raw = localStorage.getItem(reminderAccountKey);
      setMailReminders(raw ? (JSON.parse(raw) as MailReminder[]) : []);
    } catch {
      setMailReminders([]);
    }
  }, [reminderAccountKey]);
  useEffect(() => {
    try {
      localStorage.setItem(reminderAccountKey, JSON.stringify(mailReminders));
    } catch {}
  }, [mailReminders, reminderAccountKey]);

  const [reminderNowSec, setReminderNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));
  const [reminderModalMail, setReminderModalMail] = useState<{ mail: EmailRecord; folder: string } | null>(null);
  const [reminderDtInput, setReminderDtInput] = useState<string>("");
  const [reminderNoteInput, setReminderNoteInput] = useState<string>("");
  const [showRemindersMenu, setShowRemindersMenu] = useState<boolean>(false);
  const remindersMenuRef = useRef<HTMLDivElement | null>(null);
  const pendingReminderJumpRef = useRef<MailReminder | null>(null);

  const reminderByKey = useMemo(() => {
    const map = new Map<string, MailReminder>();
    for (const r of mailReminders) {
      map.set(`${r.folder}:${r.uid}`, r);
    }
    return map;
  }, [mailReminders]);

  const dueReminders = useMemo(
    () =>
      mailReminders
        .filter((r) => r.remindAt <= reminderNowSec)
        .sort((a, b) => a.remindAt - b.remindAt),
    [mailReminders, reminderNowSec]
  );

  // Cerrar menú desplegable 🔔 N al hacer clic afuera
  useEffect(() => {
    if (!showRemindersMenu) return;
    const onDown = (e: MouseEvent) => {
      if (remindersMenuRef.current && !remindersMenuRef.current.contains(e.target as Node)) {
        setShowRemindersMenu(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [showRemindersMenu]);

  const [showBulkMoveMenu, setShowBulkMoveMenu] = useState<boolean>(false);
  const bulkMoveMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!showBulkMoveMenu) return;
    const onDown = (e: MouseEvent) => {
      if (bulkMoveMenuRef.current && !bulkMoveMenuRef.current.contains(e.target as Node)) {
        setShowBulkMoveMenu(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [showBulkMoveMenu]);

  // Chequeo cada 15s de recordatorios vencidos (dispara sonido y notificación 1 sola vez por vencimiento)
  useEffect(() => {
    const checkDue = () => {
      const now = Math.floor(Date.now() / 1000);
      setReminderNowSec(now);
      let firedAny = false;
      setMailReminders((prev) => {
        let changed = false;
        const next = prev.map((r) => {
          if (r.remindAt <= now && !r.notifiedAt) {
            changed = true;
            firedAny = true;
            if (isTauri()) {
              const title = `🔔 Recordatorio: ${r.sender}`;
              const body = r.note ? `${r.subject} — ${r.note}` : r.subject;
              sendNativeNotification(title, body).catch(() => {});
            }
            return { ...r, notifiedAt: now };
          }
          return r;
        });
        return changed ? next : prev;
      });
      if (firedAny) {
        playReminderSound();
      }
    };
    checkDue();
    const iv = setInterval(checkDue, 15_000);
    return () => clearInterval(iv);
  }, []);

  function toLocalDatetimeInputValue(tsSec: number): string {
    const d = new Date(tsSec * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatReminderShort(tsSec: number): string {
    const d = new Date(tsSec * 1000);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const isTomorrow =
      d.getFullYear() === tom.getFullYear() &&
      d.getMonth() === tom.getMonth() &&
      d.getDate() === tom.getDate();
    const hhmm = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
    if (sameDay) return `Hoy ${hhmm}`;
    if (isTomorrow) return `Mañana ${hhmm}`;
    return `${d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })} ${hhmm}`;
  }

  function getSmartReminderPresets(): { label: string; icon: string; tsSec: number }[] {
    const now = new Date();
    const day = now.getDay(); // 0=Dom, 1=Lun..5=Vie, 6=Sab
    const mins = now.getHours() * 60 + now.getMinutes();
    const mkTime = (addDays: number, h: number, m: number) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + addDays, h, m, 0, 0);
      return Math.floor(d.getTime() / 1000);
    };
    const in1h = new Date(now.getTime() + 3600 * 1000);
    const in1hLabel = in1h.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
    const in1hTs = Math.floor(in1h.getTime() / 1000);

    const daysToMon = day === 5 ? 3 : day === 6 ? 2 : day === 0 ? 1 : 8 - day;
    const isWeekend = day === 0 || day === 6;

    if (isWeekend) {
      return [
        { icon: "⏱️", label: `En 1 hora (${in1hLabel})`, tsSec: in1hTs },
        { icon: "☕", label: "Lunes 08:30", tsSec: mkTime(daysToMon, 8, 30) },
        { icon: "☀️", label: "Lunes 11:00", tsSec: mkTime(daysToMon, 11, 0) },
        { icon: "📅", label: "En 1 semana", tsSec: mkTime(7, 9, 0) },
      ];
    }
    if (mins < 12 * 60 + 30) {
      return [
        { icon: "⏱️", label: `En 1 hora (${in1hLabel})`, tsSec: in1hTs },
        { icon: "🌤️", label: "Hoy 14:00", tsSec: mkTime(0, 14, 0) },
        { icon: "☀️", label: "Mañana 09:00", tsSec: mkTime(1, 9, 0) },
        { icon: "📅", label: "Lunes 09:00", tsSec: mkTime(daysToMon, 9, 0) },
      ];
    }
    if (mins < 15 * 60 + 30) {
      return [
        { icon: "⏱️", label: `En 1 hora (${in1hLabel})`, tsSec: in1hTs },
        { icon: "🌆", label: "Hoy 17:00", tsSec: mkTime(0, 17, 0) },
        { icon: "☀️", label: day === 5 ? "Lunes 09:00" : "Mañana 09:00", tsSec: day === 5 ? mkTime(3, 9, 0) : mkTime(1, 9, 0) },
        { icon: "📅", label: day === 5 ? "En 1 semana" : "Lunes 09:00", tsSec: day === 5 ? mkTime(7, 9, 0) : mkTime(daysToMon, 9, 0) },
      ];
    }
    if (mins < 17 * 60) {
      return [
        { icon: "⏱️", label: `En 1 hora (${in1hLabel})`, tsSec: in1hTs },
        { icon: "🌆", label: "Hoy 18:30", tsSec: mkTime(0, 18, 30) },
        { icon: "☀️", label: day === 5 ? "Lunes 09:00" : "Mañana 09:00", tsSec: day === 5 ? mkTime(3, 9, 0) : mkTime(1, 9, 0) },
        { icon: "📅", label: day === 5 ? "En 1 semana" : "Lunes 09:00", tsSec: day === 5 ? mkTime(7, 9, 0) : mkTime(daysToMon, 9, 0) },
      ];
    }
    // >= 17:00 (fin de jornada)
    if (day === 5) {
      return [
        { icon: "⏱️", label: `En 1 hora (${in1hLabel})`, tsSec: in1hTs },
        { icon: "☕", label: "Lunes 08:30", tsSec: mkTime(3, 8, 30) },
        { icon: "☀️", label: "Lunes 11:00", tsSec: mkTime(3, 11, 0) },
        { icon: "📅", label: "En 1 semana", tsSec: mkTime(7, 9, 0) },
      ];
    }
    return [
      { icon: "⏱️", label: `En 1 hora (${in1hLabel})`, tsSec: in1hTs },
      { icon: "☕", label: "Mañana 08:30", tsSec: mkTime(1, 8, 30) },
      { icon: "☀️", label: "Mañana 11:00", tsSec: mkTime(1, 11, 0) },
      { icon: "📅", label: "Lunes 09:00", tsSec: mkTime(daysToMon, 9, 0) },
    ];
  }

  function openReminderModal(mail: EmailRecord) {
    if (mail.uid <= 0) return;
    const folder = currentLabel || currentFolder;
    const existing = reminderByKey.get(`${folder}:${mail.uid}`);
    const defaultTs = existing ? existing.remindAt : Math.floor(Date.now() / 1000) + 3600;
    setReminderDtInput(toLocalDatetimeInputValue(defaultTs));
    setReminderNoteInput(existing?.note || "");
    setReminderModalMail({ mail, folder });
  }

  function saveMailReminder(tsSec: number) {
    if (!reminderModalMail) return;
    const { mail, folder } = reminderModalMail;
    const key = `${folder}:${mail.uid}`;
    const note = reminderNoteInput.trim() || undefined;
    const rec: MailReminder = {
      id: key,
      folder,
      uid: mail.uid,
      subject: mail.subject || "(Sin asunto)",
      sender: mail.from_name || mail.from_email || "Remitente",
      remindAt: tsSec,
      note,
    };
    setMailReminders((prev) => [...prev.filter((r) => r.id !== key), rec]);
    setReminderModalMail(null);
    notify(`🔔 Recordatorio guardado: ${formatReminderShort(tsSec)}`);
  }

  function removeMailReminder(folder: string, uid: number) {
    const key = `${folder}:${uid}`;
    setMailReminders((prev) => prev.filter((r) => r.id !== key));
  }

  function snoozeMailReminder(rem: MailReminder, addMinutes = 15) {
    const nextTs = Math.floor(Date.now() / 1000) + addMinutes * 60;
    setMailReminders((prev) =>
      prev.map((r) => (r.id === rem.id ? { ...r, remindAt: nextTs, notifiedAt: undefined } : r))
    );
    notify(`🔔 Recordatorio pospuesto ${addMinutes} min`);
  }

  const [reminderJumpTick, setReminderJumpTick] = useState(0);

  function goToReminder(rem: MailReminder) {
    setShowRemindersMenu(false);
    setAppTab("mail");
    pendingReminderJumpRef.current = rem;
    const activeFolder = currentLabel || currentFolder;
    const isStd = ["inbox", "starred", "sent", "drafts", "archived", "spam", "trash"].includes(rem.folder);
    if (activeFolder !== rem.folder) {
      if (isStd) {
        setCurrentLabel(null);
        setCurrentFolder(rem.folder);
      } else {
        setCurrentFolder("inbox");
        setCurrentLabel(rem.folder);
      }
      setReadingFullSafe(false);
      setCurrentPage(0);
    } else {
      // Ya estamos en la carpeta destino; limpiar filtros si ocultan el mail
      if (!emails.some((m) => m.uid === rem.uid)) {
        pendingReminderJumpRef.current = null;
        notify("Este correo fue movido o eliminado de su carpeta original");
        return;
      }
      setReminderJumpTick((n) => n + 1);
    }
  }

  function createNoteFromMail(mail: EmailRecord) {
    let selectedText = "";
    try {
      selectedText = window.getSelection()?.toString().trim() || "";
    } catch {}
    const now = Math.floor(Date.now() / 1000);
    const headerInfo = `De: ${mail.from_name || mail.from_email} (${mail.date_display})`;
    const bodySnippet = selectedText || (mail.snippet || "").slice(0, 220);
    const note: StickyNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: mail.subject || "(Sin asunto)",
      content: bodySnippet ? `${headerInfo}\n\n${bodySnippet}` : headerInfo,
      color: "amber",
      pinned: true,
      updated_at: now,
      mail_uid: mail.uid,
      mail_folder: currentLabel || currentFolder,
      mail_subject: mail.subject || "(Sin asunto)",
      remind_at: null,
    };
    setStickyNotes((prev) => [note, ...prev]);
    if (isTauri()) {
      saveStickyNote(note).catch(() => {});
    }
    setShowNotes(true);
    notify("📝 Nota creada y vinculada al correo");
  }

  async function openLinkedMail(folder: string, uid: number) {
    const isStd = ["inbox", "starred", "sent", "drafts", "archived", "spam", "trash"].includes(folder);
    if (isStd) {
      setCurrentLabel(null);
      setCurrentFolder(folder);
    } else {
      setCurrentLabel(folder);
    }
    setCurrentPage(0);
    if (isTauri()) {
      try {
        const cached = await loadCachedFolder(folder);
        if (cached.length > 0) setEmails(cached);
        const target = cached.find((m) => m.uid === uid);
        if (target) {
          await handleOpenMail(target, true);
          return;
        }
        const detail = await fetchEmailDetail(folder, uid);
        setEmails((prev) => (prev.some((m) => m.uid === uid) ? prev : [detail, ...prev]));
        setSelectedUid(uid);
        setReadingFullSafe(true);
      } catch {
        notify("No se pudo abrir el correo vinculado (probá sincronizar esa carpeta)");
      }
    } else {
      setSelectedUid(uid);
      setReadingFullSafe(true);
    }
  }
  const [splashStage, setSplashStage] = useState<"visible" | "fading" | "hidden">("visible");

  const [availableUpdate, setAvailableUpdate] = useState<{
    version: string;
    body?: string;
    downloadAndInstall: (onProgress?: (pct: number) => void) => Promise<void>;
  } | null>(null);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [updatePct, setUpdatePct] = useState<number | null>(null);

  async function runUpdateCheck(manual = false) {
    if (!isTauri()) {
      if (manual) notify("Actualizaciones automáticas disponibles en la app de escritorio");
      return;
    }
    try {
      const update = await checkAppUpdate();
      if (update) {
        setAvailableUpdate({
          version: update.version,
          body: update.body || undefined,
          downloadAndInstall: async (onProgress) => {
            let downloaded = 0;
            let total = 0;
            await update.downloadAndInstall((event: any) => {
              if (event?.event === "Started") {
                total = Number(event?.data?.contentLength || 0);
                onProgress?.(0);
              } else if (event?.event === "Progress") {
                downloaded += Number(event?.data?.chunkLength || 0);
                if (total > 0) {
                  onProgress?.(Math.min(99, Math.round((downloaded / total) * 100)));
                }
              } else if (event?.event === "Finished") {
                onProgress?.(100);
              }
            });
          },
        });
      } else if (manual) {
        notify("✓ Ya tenés la última versión de Putruele Mail");
      }
    } catch (e: any) {
      if (manual) notify(`No se pudo verificar actualizaciones: ${e}`);
    }
  }

  async function handleInstallUpdate() {
    if (!availableUpdate || updatingApp) return;
    setUpdatingApp(true);
    setUpdatePct(0);
    setProgressTask({ label: `Descargando actualización v${availableUpdate.version}...`, pct: 10 });
    try {
      await availableUpdate.downloadAndInstall((pct) => {
        setUpdatePct(pct);
        setProgressTask({
          label: `Descargando v${availableUpdate.version} (${pct}%)...`,
          pct: Math.max(10, pct),
        });
      });
      setProgressTask({ label: "Reiniciando Putruele Mail...", pct: 100 });
      await relaunchApp();
    } catch (e: any) {
      notify(`Error actualizando: ${e}`);
      setUpdatingApp(false);
      setUpdatePct(null);
      setProgressTask(null);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      runUpdateCheck(false);
    }, 6000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const t1 = setTimeout(() => setSplashStage("fading"), 2000);
    const t2 = setTimeout(() => setSplashStage("hidden"), 2550);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  function sanitizeEmailHtml(html: string): string {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("script,style,iframe,object,embed,link,meta").forEach((el) => el.remove());
      doc.querySelectorAll("*").forEach((el) => {
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim().toLowerCase();
          if (name.startsWith("on") || ((name === "href" || name === "src") && val.startsWith("javascript:"))) {
            el.removeAttribute(attr.name);
          }
        }
        // Evitar colores oscuros fijos sobre tema oscuro
        if (el instanceof HTMLElement) {
          el.style.removeProperty("color");
          el.style.removeProperty("background-color");
          el.style.removeProperty("background");
          el.removeAttribute("color");
          el.removeAttribute("bgcolor");
        }
      });
      return doc.body.innerHTML;
    } catch {
      return "";
    }
  }

  const previewLoadingRef = useRef(false);

  async function handlePreviewAttachment(mail: EmailRecord, filename: string) {
    if (previewLoading || previewLoadingRef.current) return;
    if (!isTauri()) {
      notify("Vista previa de adjuntos disponible en la app de escritorio");
      return;
    }
    previewLoadingRef.current = true;
    lastActivityRef.current = Date.now();
    setPreviewLoading(true);
    setPreviewLoadingName(filename);
    setProgressTask({ label: `Abriendo adjunto (prioridad): ${filename}...`, pct: 45 });
    try {
      const folder = currentLabel || currentFolder;
      const data = await fetchAttachmentData(folder, mail.uid, filename);
      if (/\.(xlsx?|xlsm|ods)$/i.test(data.filename) || data.content_type.includes("excel") || data.content_type.includes("spreadsheet")) {
        try {
          const resolveExcelColor = (c?: { argb?: string; theme?: number; tint?: number }): string | undefined => {
            if (!c) return undefined;
            if (c.argb && c.argb.length >= 6) {
              const hex = c.argb.length === 8 ? c.argb.slice(2) : c.argb;
              return `#${hex}`;
            }
            if (typeof c.theme === "number") {
              const palette = ["#ffffff", "#000000", "#e7e6e6", "#44546a", "#4472c4", "#ed7d31", "#a5a5a5", "#ffc000", "#5b9bd5", "#70ad47"];
              return palette[c.theme] || undefined;
            }
            return undefined;
          };

          const isXlsxLike = /\.(xlsx|xlsm)$/i.test(data.filename);
          if (isXlsxLike) {
            const binStr = atob(data.base64_data);
            const bytes = new Uint8Array(binStr.length);
            for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
            const wb = new ExcelJS.Workbook();
            await wb.xlsx.load(bytes.buffer);
            const rawActiveIdx = Number((wb.views?.[0] as any)?.activeTab ?? 0);
            const rawActiveSheet = wb.worksheets[rawActiveIdx];
            const visibleWorksheets = wb.worksheets.filter(
              (ws) => (ws as any).state !== "hidden" && (ws as any).state !== "veryHidden"
            );
            const sheetsToParse = visibleWorksheets.length > 0 ? visibleWorksheets : wb.worksheets;
            const resolvedActiveIdx = rawActiveSheet
              ? Math.max(0, sheetsToParse.findIndex((ws) => ws.id === rawActiveSheet.id || ws.name === rawActiveSheet.name))
              : 0;
            const sheets = sheetsToParse.map((ws) => {
              const maxRows = Math.min(ws.actualRowCount || ws.rowCount || 1, 600);
              const maxCols = Math.min(Math.max(ws.actualColumnCount || ws.columnCount || 1, 1), 40);
              const colIdxToLetter = (idx1: number) => {
                let s = "";
                let n = idx1;
                while (n > 0) {
                  const rem = (n - 1) % 26;
                  s = String.fromCharCode(65 + rem) + s;
                  n = Math.floor((n - 1) / 26);
                }
                return s;
              };
              const visibleCols: number[] = [];
              for (let c = 1; c <= maxCols; c++) {
                if (!(ws.getColumn(c) as any)?.hidden) visibleCols.push(c);
              }
              const colsToUse = visibleCols.length > 0 ? visibleCols : Array.from({ length: maxCols }, (_, i) => i + 1);
              const colWidths = colsToUse.map((c) => {
                const w = ws.getColumn(c)?.width;
                return w ? Math.min(260, Math.max(55, Math.round(w * 7.5))) : 95;
              });
              const colLabels = colsToUse.map((c) => colIdxToLetter(c));

              const mergeMap = new Map<string, { rowSpan: number; colSpan: number }>();
              const skipSet = new Set<string>();
              const colLettersToIdx = (letters: string) => {
                let n = 0;
                for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
                return n;
              };
              const parseRef = (ref: string) => {
                const m = ref.match(/^([A-Z]+)(\d+)$/i);
                if (!m) return null;
                return { col: colLettersToIdx(m[1].toUpperCase()), row: Number(m[2]) };
              };
              const merges: string[] = (ws.model as any)?.merges || [];
              for (const range of merges) {
                const [sRef, eRef] = range.split(":");
                const s = parseRef(sRef);
                const e = parseRef(eRef);
                if (s && e) {
                  mergeMap.set(`${s.row}:${s.col}`, {
                    rowSpan: e.row - s.row + 1,
                    colSpan: e.col - s.col + 1,
                  });
                  for (let r = s.row; r <= e.row; r++) {
                    for (let c = s.col; c <= e.col; c++) {
                      if (r !== s.row || c !== s.col) skipSet.add(`${r}:${c}`);
                    }
                  }
                }
              }

              const rows: {
                text: string;
                bg?: string;
                color?: string;
                bold?: boolean;
                italic?: boolean;
                align?: "left" | "center" | "right";
                border?: boolean;
                colSpan?: number;
                rowSpan?: number;
                skip?: boolean;
              }[][] = [];

              for (let r = 1; r <= maxRows; r++) {
                const rowObj = ws.getRow(r);
                if ((rowObj as any).hidden) continue;
                const rowCells: (typeof rows)[number] = [];
                let hasAny = false;
                for (const c of colsToUse) {
                  const key = `${r}:${c}`;
                  if (skipSet.has(key)) {
                    rowCells.push({ text: "", skip: true });
                    continue;
                  }
                  const cell = rowObj.getCell(c);
                  let text = "";
                  const v = cell.value as any;
                  if (v instanceof Date) {
                    const dd = String(v.getUTCDate()).padStart(2, "0");
                    const mm = String(v.getUTCMonth() + 1).padStart(2, "0");
                    const yy = v.getUTCFullYear();
                    text = `${dd}/${mm}/${yy}`;
                  } else if (v && typeof v === "object" && "result" in v) {
                    const resVal = v.result;
                    if (resVal instanceof Date) {
                      const dd = String(resVal.getUTCDate()).padStart(2, "0");
                      const mm = String(resVal.getUTCMonth() + 1).padStart(2, "0");
                      const yy = resVal.getUTCFullYear();
                      text = `${dd}/${mm}/${yy}`;
                    } else {
                      text = cell.text || (resVal !== undefined && resVal !== null ? String(resVal) : "");
                    }
                  } else {
                    text = cell.text ?? "";
                  }
                  const fill = cell.fill as any;
                  const bg =
                    fill && fill.type === "pattern" && fill.pattern !== "none"
                      ? resolveExcelColor(fill.fgColor)
                      : undefined;
                  const font = cell.font as any;
                  const color = resolveExcelColor(font?.color);
                  const alignRaw = cell.alignment?.horizontal;
                  const align =
                    alignRaw === "center" || alignRaw === "right" || alignRaw === "left"
                      ? alignRaw
                      : undefined;
                  const b = cell.border as any;
                  const border = Boolean(b && (b.top?.style || b.bottom?.style || b.left?.style || b.right?.style));
                  const merge = mergeMap.get(key);
                  if (text.trim() !== "" || bg) hasAny = true;
                  rowCells.push({
                    text,
                    bg,
                    color,
                    bold: Boolean(font?.bold),
                    italic: Boolean(font?.italic),
                    align,
                    border,
                    colSpan: merge?.colSpan,
                    rowSpan: merge?.rowSpan,
                  });
                }
                if (hasAny || r <= 5) {
                  rows.push(rowCells);
                }
              }
              return { name: ws.name, colWidths, colLabels, rows: rows.length > 0 ? rows : [[{ text: "" }]] };
            });
            setExcelSheets(sheets);
            setActiveSheetIdx(resolvedActiveIdx);
            setExcelVisibleRows(120);
          } else {
            const wb = XLSX.read(data.base64_data, {
              type: "base64",
              cellDates: true,
              cellNF: true,
              cellStyles: true,
            });
            const rawActiveTab = Number((wb.Workbook?.Views?.[0] as any)?.activeTab ?? 0);
            const rawActiveName = wb.SheetNames[rawActiveTab];
            const wbSheetsMeta = wb.Workbook?.Sheets || [];
            const visibleNames = wb.SheetNames.filter((_, idx) => {
              const meta = wbSheetsMeta[idx] as any;
              return !meta?.Hidden;
            });
            const namesToParse = visibleNames.length > 0 ? visibleNames : wb.SheetNames;
            const resolvedIdx = rawActiveName ? Math.max(0, namesToParse.indexOf(rawActiveName)) : 0;
            const colIdxToLetter = (idx0: number) => {
              let s = "";
              let n = idx0 + 1;
              while (n > 0) {
                const rem = (n - 1) % 26;
                s = String.fromCharCode(65 + rem) + s;
                n = Math.floor((n - 1) / 26);
              }
              return s;
            };
            const parseSjsColor = (c: any): string | undefined => {
              if (!c) return undefined;
              const rgb = c.rgb || c.argb;
              if (typeof rgb === "string" && rgb.length >= 6) {
                const hex = rgb.length === 8 ? rgb.slice(2) : rgb;
                return `#${hex}`;
              }
              return undefined;
            };
            const sheets = namesToParse.map((name) => {
              const ws = wb.Sheets[name];
              const refRange = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
              const maxR = Math.min(refRange.e.r, 599);
              const maxC = Math.min(refRange.e.c, 39);
              const rowMeta = (ws["!rows"] || []) as { hidden?: boolean }[];
              const colMeta = (ws["!cols"] || []) as { hidden?: boolean; wpx?: number; wch?: number }[];
              const visibleColIdxs: number[] = [];
              for (let c = refRange.s.c; c <= maxC; c++) {
                if (!colMeta[c]?.hidden) visibleColIdxs.push(c);
              }
              const colsToUse = visibleColIdxs.length > 0 ? visibleColIdxs : Array.from({ length: maxC - refRange.s.c + 1 }, (_, i) => refRange.s.c + i);
              const colWidths = colsToUse.map((c) => {
                const cm = colMeta[c];
                if (cm?.wpx) return Math.min(260, Math.max(55, Math.round(cm.wpx)));
                if (cm?.wch) return Math.min(260, Math.max(55, Math.round(cm.wch * 7.5)));
                return 95;
              });
              const colLabels = colsToUse.map((c) => colIdxToLetter(c));

              const sjsMerges = (ws["!merges"] || []) as XLSX.Range[];
              const mergeMap = new Map<string, { rowSpan: number; colSpan: number }>();
              const skipSet = new Set<string>();
              for (const m of sjsMerges) {
                mergeMap.set(`${m.s.r}:${m.s.c}`, {
                  rowSpan: m.e.r - m.s.r + 1,
                  colSpan: m.e.c - m.s.c + 1,
                });
                for (let rr = m.s.r; rr <= m.e.r; rr++) {
                  for (let cc = m.s.c; cc <= m.e.c; cc++) {
                    if (rr !== m.s.r || cc !== m.s.c) skipSet.add(`${rr}:${cc}`);
                  }
                }
              }

              const rows: {
                text: string;
                bg?: string;
                color?: string;
                bold?: boolean;
                italic?: boolean;
                align?: "left" | "center" | "right";
                border?: boolean;
                colSpan?: number;
                rowSpan?: number;
                skip?: boolean;
              }[][] = [];

              for (let r = refRange.s.r; r <= maxR; r++) {
                if (rowMeta[r]?.hidden) continue;
                const rowCells: (typeof rows)[number] = [];
                let hasAny = false;
                for (const c of colsToUse) {
                  const key = `${r}:${c}`;
                  if (skipSet.has(key)) {
                    rowCells.push({ text: "", skip: true });
                    continue;
                  }
                  const addr = XLSX.utils.encode_cell({ r, c });
                  const cell = ws[addr] as any;
                  let text = "";
                  if (cell) {
                    if (cell.w !== undefined && cell.w !== null) {
                      text = String(cell.w);
                    } else if (cell.v instanceof Date) {
                      const dd = String(cell.v.getDate()).padStart(2, "0");
                      const mm = String(cell.v.getMonth() + 1).padStart(2, "0");
                      const yy = cell.v.getFullYear();
                      text = `${dd}/${mm}/${yy}`;
                    } else if (cell.v !== undefined && cell.v !== null) {
                      text = String(cell.v);
                    }
                  }
                  const st = cell?.s || {};
                  const bg = parseSjsColor(st.fgColor || st.fill?.fgColor);
                  const color = parseSjsColor(st.font?.color);
                  const alignRaw = st.alignment?.horizontal;
                  const align =
                    alignRaw === "center" || alignRaw === "right" || alignRaw === "left"
                      ? alignRaw
                      : undefined;
                  const merge = mergeMap.get(key);
                  if (text.trim() !== "" || bg) hasAny = true;
                  rowCells.push({
                    text,
                    bg,
                    color,
                    bold: Boolean(st.font?.bold),
                    italic: Boolean(st.font?.italic),
                    align,
                    border: Boolean(st.border),
                    colSpan: merge?.colSpan,
                    rowSpan: merge?.rowSpan,
                  });
                }
                if (hasAny || r <= 4) rows.push(rowCells);
              }
              return {
                name,
                colWidths,
                colLabels,
                rows: rows.length > 0 ? rows : [[{ text: "" }]],
              };
            });
            setExcelSheets(sheets);
            setActiveSheetIdx(resolvedIdx);
            setExcelVisibleRows(120);
          }
        } catch {
          setExcelSheets([]);
        }
      } else {
        setExcelSheets([]);
      }
      setPreviewAtt(data);
    } catch (e: any) {
      notify(`Error abriendo adjunto: ${e}`);
    } finally {
      previewLoadingRef.current = false;
      setPreviewLoading(false);
      setPreviewLoadingName(null);
      setProgressTask(null);
    }
  }

  async function handleDownloadAttachment(att: AttachmentData) {
    try {
      if (isTauri()) {
        const path = await saveAttachmentToDownloads(att.filename, att.base64_data);
        setDownloadBubble({ filename: att.filename, path });
        setTimeout(() => {
          setDownloadBubble((cur) => (cur?.path === path ? null : cur));
        }, 9000);
        notify(`✓ Guardado en Descargas: ${att.filename}`);
      } else {
        const a = document.createElement("a");
        a.href = `data:${att.content_type};base64,${att.base64_data}`;
        a.download = att.filename;
        a.click();
      }
    } catch (e: any) {
      notify(`Error guardando adjunto: ${e}`);
    }
  }

  function selectByFilter(mode: "all" | "none" | "read" | "unread" | "starred" | "unstarred") {
    setShowSelectMenu(false);
    if (mode === "none") {
      setSelectedUids([]);
      return;
    }
    if (mode === "all") {
      setSelectedUids(filteredEmails.map((m) => m.uid));
      return;
    }
    if (mode === "read") {
      setSelectedUids(filteredEmails.filter((m) => !m.unread).map((m) => m.uid));
      return;
    }
    if (mode === "unread") {
      setSelectedUids(filteredEmails.filter((m) => m.unread).map((m) => m.uid));
      return;
    }
    if (mode === "starred") {
      setSelectedUids(filteredEmails.filter((m) => m.starred).map((m) => m.uid));
      return;
    }
    if (mode === "unstarred") {
      setSelectedUids(filteredEmails.filter((m) => !m.starred).map((m) => m.uid));
    }
  }

  const [busyOverlay, setBusyOverlay] = useState<{ title: string; detail?: string; pct?: number } | null>(null);
  const busyActionRef = useRef(false);

  function removeLocalDraftIds(draftIds: number[]) {
    if (draftIds.length === 0) return;
    const idSet = new Set(draftIds);
    setLocalDrafts((prev) => prev.filter((d) => !idSet.has(d.id)));
    setSelectedUids((prev) => prev.filter((u) => !(u < 0 && idSet.has(-u))));
    if (activeDraftId && idSet.has(activeDraftId)) {
      setActiveDraftId(null);
      setComposeOpen(false);
    }
  }

  async function handleBulkAction(action: "archive" | "delete" | "read" | "unread") {
    if (selectedUids.length === 0) return;
    const draftIds = selectedUids.filter((u) => u < 0).map((u) => -u);
    const targets = emails.filter((m) => selectedUids.includes(m.uid));
    const selectedSet = new Set(selectedUids);
    const folder = currentLabel || currentFolder;
    const uids = targets.map((m) => m.uid).filter((u) => u > 0);
    lastActivityRef.current = Date.now();
    setSelectedUids([]);

    if (action === "archive") {
      if (targets.length === 0) return;
      setEmails((prev) => prev.filter((m) => !selectedSet.has(m.uid)));
      notify(`✓ ${targets.length} correos archivados`);
      if (isTauri() && uids.length > 0) {
        archiveEmailsBatch(folder, uids)
          .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
          .catch((e: any) => notify(`Error archivando en servidor: ${e}`));
      }
    } else if (action === "delete") {
      if (draftIds.length > 0) {
        removeLocalDraftIds(draftIds);
      }
      if (uids.length > 0) {
        const rmIds = new Set(uids.map((u) => `${folder}:${u}`));
        setMailReminders((prev) => prev.filter((r) => !rmIds.has(r.id)));
      }
      if (targets.length > 0) {
        setEmails((prev) => prev.filter((m) => !selectedSet.has(m.uid)));
      }
      const totalDeleted = targets.length + draftIds.length;
      if (totalDeleted === 0) return;
      if (targets.length === 0) {
        notify(`✓ ${draftIds.length} borrador(es) eliminado(s)`);
      } else {
        notify(
          folder === "trash"
            ? `✓ ${totalDeleted} correos eliminados`
            : `✓ ${totalDeleted} elemento(s) movido(s) a Papelera / eliminados`
        );
      }
      if (isTauri() && uids.length > 0) {
        deleteEmailsBatch(folder, uids)
          .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
          .catch((e: any) => notify(`Error eliminando en servidor: ${e}`));
      }
    } else if (action === "read" || action === "unread") {
      if (targets.length === 0) return;
      const markUnread = action === "unread";
      setEmails((prev) =>
        prev.map((m) => (selectedSet.has(m.uid) ? { ...m, unread: markUnread } : m))
      );
      notify(`✓ Marcados como ${markUnread ? "no leídos" : "leídos"}`);
      if (isTauri() && uids.length > 0) {
        setUnreadBatch(folder, uids, markUnread)
          .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
          .catch((e: any) => notify(`Error actualizando estado en servidor: ${e}`));
      }
    }
  }

  async function applyRulesToIncoming(
    targetMails: EmailRecord[],
    rulesOverride?: MailRule[],
    folderName = "inbox"
  ) {
    const activeRules = (rulesOverride || config.rules || []).filter(
      (r) => r.enabled && (r.scope === "incoming" || r.scope === "both")
    );
    if (!isTauri() || activeRules.length === 0 || targetMails.length === 0) return;
    let applied = 0;
    for (const m of targetMails) {
      const fromAll = `${m.from_name} ${m.from_email}`.toLowerCase();
      const toAll = (m.to_email || "").toLowerCase();
      const subj = (m.subject || "").toLowerCase();
      const hasAtt = m.has_attachments || (m.attachments && m.attachments.length > 0);
      for (const r of activeRules) {
        const fromOk = !r.from_contains.trim() || fromAll.includes(r.from_contains.trim().toLowerCase());
        const toOk = !r.to_contains.trim() || toAll.includes(r.to_contains.trim().toLowerCase());
        const subjOk = !r.subject_contains.trim() || subj.includes(r.subject_contains.trim().toLowerCase());
        const attOk = !r.has_attachments || hasAtt;
        if (!fromOk || !toOk || !subjOk || !attOk) continue;
        applied += 1;
        if (r.mark_read && m.unread) {
          await setUnread(folderName, m.uid, false).catch(() => {});
          setEmails((prev) => prev.map((x) => (x.uid === m.uid ? { ...x, unread: false } : x)));
        }
        if (r.star && !m.starred) {
          await setStarred(folderName, m.uid, true).catch(() => {});
          setEmails((prev) => prev.map((x) => (x.uid === m.uid ? { ...x, starred: true } : x)));
        }
        if (r.label_id) {
          await moveEmailToLabel(folderName, m.uid, r.label_id).catch(() => {});
        }
        if (r.delete_msg) {
          await deleteEmailsBatch(folderName, [m.uid]).catch(() => {});
          setEmails((prev) => prev.filter((x) => x.uid !== m.uid));
          break;
        } else if (r.archive) {
          await archiveEmailsBatch(folderName, [m.uid]).catch(() => {});
          setEmails((prev) => prev.filter((x) => x.uid !== m.uid));
          break;
        }
      }
    }
    if (applied > 0) {
      getUnreadCounts().then(setUnreadCounts).catch(() => {});
    }
  }

  useEffect(() => {
    if (!isTauri()) return;
    (async () => {
      try {
        const localC = await loadLocalContacts();
        if (localC.length > 0) setContacts(localC);
        loadContactGroups().then(setContactGroups).catch(() => {});
        loadStickyNotes().then(setStickyNotes).catch(() => {});
        const cfg = await getConfig();
        setConfig(cfg);
        if (cfg.gmail_email) {
          const cached = await loadCachedFolder("inbox");
          if (cached.length > 0) setEmails(cached);
          loadCachedLabels().then((lbls) => { if (lbls.length > 0) setLabels(lbls); }).catch(() => {});
          getUnreadCounts().then(setUnreadCounts).catch(() => {});
          getGmailQuota().then(setGmailQuota).catch(() => {});
          handleSync("inbox");
          if (!localStorage.getItem("pm_sent_contacts_imported")) {
            importContactsFromSent(200)
              .then((c) => {
                if (c.length > 0) setContacts(c);
                localStorage.setItem("pm_sent_contacts_imported", "1");
              })
              .catch(() => {});
          }
          if (localStorage.getItem("pm_gchat_enabled") === "1") {
            setTimeout(() => {
              openGoogleChatWindow(true).catch(() => {});
            }, 3500);
          }
        } else {
          setShowSettings(true);
        }
      } catch (e) {
        console.error(e);
      }
    })();
  }, []);

  useEffect(() => {
    const icsUrl = (config.calendar_ics_url || "").trim();
    if (!isTauri() || !icsUrl) return;
    const checkIcs = async () => {
      try {
        const events = await fetchIcsEvents(icsUrl);
        const nowSec = Math.floor(Date.now() / 1000);
        for (const ev of events) {
          const diffMin = Math.round((ev.start_ts - nowSec) / 60);
          if (diffMin >= -5 && diffMin <= 30 && !notifiedIcsRef.current.has(ev.uid) && !dismissedBeaconsRef.current.has(ev.uid)) {
            notifiedIcsRef.current.add(ev.uid);
            const whenTxt = diffMin <= 0 ? "Ahora" : `en ${diffMin} min`;
            setCalendarBeacon({ id: ev.uid, title: ev.summary, whenTxt });
            playNewMailSound();
            sendNativeNotification(`📅 Evento (${whenTxt})`, ev.summary).catch(() => {});
            notify(`📅 Recordatorio (${whenTxt}): ${ev.summary}`);
          }
        }
      } catch {
        // silent retry
      }
    };
    const t = setTimeout(checkIcs, 5000);
    const iv = setInterval(checkIcs, 60000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [config.calendar_ics_url]);

  useEffect(() => {
    const hasOauth = Boolean(config.oauth_access_token || config.oauth_refresh_token);
    if (!isTauri() || !hasOauth) return;
    const checkOauthCal = async () => {
      try {
        const events = await getGoogleCalendar();
        const nowSec = Math.floor(Date.now() / 1000);
        for (const ev of events) {
          if (!ev.start_ts || ev.start_ts <= 0) continue;
          const diffMin = Math.round((ev.start_ts - nowSec) / 60);
          const key = `oauth_${ev.id}_${ev.start_ts}`;
          if (diffMin >= -5 && diffMin <= 30 && !notifiedIcsRef.current.has(key) && !dismissedBeaconsRef.current.has(key)) {
            notifiedIcsRef.current.add(key);
            const whenTxt = diffMin <= 0 ? "Ahora" : `en ${diffMin} min`;
            setCalendarBeacon({ id: key, title: ev.title, whenTxt });
            playNewMailSound();
            sendNativeNotification(`📅 Evento (${whenTxt})`, ev.title).catch(() => {});
            notify(`📅 Recordatorio (${whenTxt}): ${ev.title}`);
          }
        }
      } catch {
        // silent retry
      }
    };
    const t = setTimeout(checkOauthCal, 6000);
    const iv = setInterval(checkOauthCal, 60000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [config.oauth_access_token, config.oauth_refresh_token]);

  async function flushOutboxQueue() {
    if (!isTauri() || offlineMode || !navigator.onLine) return;
    try {
      const pending = await loadOutbox();
      setOutboxItems(pending);
      if (pending.length === 0) return;
      let sentCount = 0;
      for (const item of pending) {
        try {
          await sendEmail(item.req);
          await removeOutbox(item.id);
          sentCount++;
        } catch {
          break;
        }
      }
      const remaining = await loadOutbox();
      setOutboxItems(remaining);
      if (sentCount > 0) {
        notify(`✓ Se enviaron ${sentCount} correo(s) que estaban en Cola de Salida`);
        handleSync();
      }
    } catch {
      // ignore
    }
  }

  async function flushScheduledQueue() {
    if (!isTauri() || offlineMode || !navigator.onLine) return;
    try {
      const list = await loadScheduled();
      setScheduledItems(list);
      const nowSec = Math.floor(Date.now() / 1000);
      let sentCount = 0;
      for (const item of list) {
        if (item.scheduled_at <= nowSec) {
          try {
            await sendEmail(item.req);
            await removeScheduled(item.id);
            sentCount++;
          } catch {
            // retry on next tick
          }
        }
      }
      if (sentCount > 0) {
        setScheduledItems(await loadScheduled());
        notify(`⏰ Se enviaron ${sentCount} correo(s) programado(s)`);
        handleSync();
      }
    } catch {}
  }

  useEffect(() => {
    if (isTauri()) {
      loadOutbox().then(setOutboxItems).catch(() => {});
      loadScheduled().then(setScheduledItems).catch(() => {});
    }
    const onOnline = () => {
      setNetworkDown(false);
      if (!offlineMode) {
        flushOutboxQueue();
        flushScheduledQueue();
      }
    };
    const onOffline = () => {
      setNetworkDown(true);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const schedIv = setInterval(() => {
      if (!offlineMode && navigator.onLine) flushScheduledQueue();
    }, 30_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearInterval(schedIv);
    };
  }, [offlineMode]);

  useEffect(() => {
    if (!isTauri()) return;
    const hasUnread = (unreadCounts["inbox"] || 0) > 0;
    setTaskbarUnreadBadge(hasUnread, chatUnreadCount > 0).catch(() => {});
  }, [unreadCounts, chatUnreadCount]);

  useEffect(() => {
    const activeKey = currentLabel || currentFolder;
    const count = emails.filter((e) => e.unread).length;
    setUnreadCounts((prev) => (prev[activeKey] === count ? prev : { ...prev, [activeKey]: count }));
  }, [emails, currentFolder, currentLabel]);

  const syncSeqRef = useRef(0);
  const lastActivityRef = useRef(Date.now());
  const lastInboxCheckRef = useRef(Date.now());
  const bgFolderIdxRef = useRef(0);
  const prefetchedAttsRef = useRef<Set<string>>(new Set());
  const bgBusyRef = useRef(false);

  useEffect(() => {
    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener("mousemove", markActive);
    window.addEventListener("keydown", markActive);
    window.addEventListener("mousedown", markActive);
    window.addEventListener("scroll", markActive, true);
    return () => {
      window.removeEventListener("mousemove", markActive);
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("mousedown", markActive);
      window.removeEventListener("scroll", markActive, true);
    };
  }, []);

  const emailsRef = useRef(emails);
  const labelsRef = useRef(labels);
  const configRef = useRef(config);
  const syncingRef = useRef(syncing);
  const activeFolderRef = useRef(currentLabel || currentFolder);
  const offlineModeRef = useRef(offlineMode);
  const offlineCancelRef = useRef(false);
  const unreadCountsRef = useRef(unreadCounts);
  const attemptedBgLabelsRef = useRef<Set<string>>(new Set());
  const bgRoundVisitedRef = useRef<Set<string>>(new Set());

  useEffect(() => { emailsRef.current = emails; }, [emails]);
  useEffect(() => { labelsRef.current = labels; }, [labels]);
  useEffect(() => { configRef.current = config; }, [config]);
  useEffect(() => { syncingRef.current = syncing; }, [syncing]);
  useEffect(() => { activeFolderRef.current = currentLabel || currentFolder; }, [currentFolder, currentLabel]);
  useEffect(() => { offlineModeRef.current = offlineMode; }, [offlineMode]);
  useEffect(() => { unreadCountsRef.current = unreadCounts; }, [unreadCounts]);

  useEffect(() => {
    if (!isTauri() || !config.gmail_email || config.background_sync === false) return;
    const timer = setInterval(async () => {
      if (offlineModeRef.current || !navigator.onLine) return;
      if (bgBusyRef.current || syncingRef.current || previewLoadingRef.current || sendingRef.current || fetchingMissingAttsRef.current) return;
      const cfg = configRef.current;
      const needsInboxCheck = Date.now() - lastInboxCheckRef.current >= 60_000;
      if (!needsInboxCheck && Date.now() - lastActivityRef.current < 10000) return;

      bgBusyRef.current = true;
      try {
        if (needsInboxCheck) {
          lastInboxCheckRef.current = Date.now();
          setBgStatus("🔄 Verificando cambios en Recibidos...");
          const knownMaxUid = Array.from(knownInboxUidsRef.current).reduce((mx, u) => (u > mx ? u : mx), 0);
          const recentUids =
            activeFolderRef.current === "inbox"
              ? emailsRef.current.filter((m) => m.uid > 0).slice(0, 60).map((m) => m.uid)
              : Array.from(knownInboxUidsRef.current).sort((a, b) => b - a).slice(0, 60);

          const res = await checkNewInboxEmails(knownMaxUid, recentUids);
          if (knownInboxUidsRef.current.size > 0) {
            const freshUnread = res.new_emails.filter((m) => m.unread && !knownInboxUidsRef.current.has(m.uid));
            if (freshUnread.length > 0) {
              notifyNewEmails(freshUnread);
              applyRulesToIncoming(freshUnread, cfg.rules);
            }
          }
          for (const item of res.new_emails) {
            knownInboxUidsRef.current.add(item.uid);
          }
          for (const uid of res.removed_uids) {
            knownInboxUidsRef.current.delete(uid);
          }
          if (activeFolderRef.current === "inbox") {
            const flagMap = new Map(res.updated_flags.map((f) => [f.uid, f]));
            const removedSet = new Set(res.removed_uids);
            setEmails((prev) => {
              const brandNew = res.new_emails.filter((m) => !prev.some((p) => p.uid === m.uid));
              const updatedExisting = prev
                .filter((p) => !removedSet.has(p.uid))
                .map((p) => {
                  const fl = flagMap.get(p.uid);
                  if (!fl) return p;
                  if (p.unread === fl.unread && p.starred === fl.starred) return p;
                  return { ...p, unread: fl.unread, starred: fl.starred };
                });
              return [...brandNew, ...updatedExisting];
            });
          }
          getUnreadCounts().then(setUnreadCounts).catch(() => {});
          return;
        }

        const activeFolder = activeFolderRef.current;
        const cutoffTs = Math.floor(Date.now() / 1000) - (cfg.sync_days || 90) * 86400;
        const nextUncached = emailsRef.current.find(
          (m) =>
            m.timestamp >= cutoffTs &&
            !m.is_full &&
            !fullLoadedRef.current.has(`${activeFolder}:${m.uid}`)
        );
        const queue = [
          "sent",
          "spam",
          "trash",
          ...labelsRef.current.filter((l) => l.synced).map((l) => l.id),
        ];
        bgFolderIdxRef.current += 1;
        const preferLabelTurn = bgFolderIdxRef.current % 2 === 1;

        // Alternar: 1 turno de pre-cacheo, 1 turno de carpeta/etiqueta para que las etiquetas con reglas en Gmail nunca queden esperando
        if (nextUncached && !preferLabelTurn) {
          setBgStatus(`🔄 2do plano: cacheando "${nextUncached.subject.slice(0, 28)}..."`);
          const full = await fetchEmailDetail(activeFolder, nextUncached.uid);
          fullLoadedRef.current.add(`${activeFolder}:${nextUncached.uid}`);
          if (activeFolderRef.current === activeFolder) {
            setEmails((prev) =>
              prev.map((x) => (x.uid === nextUncached.uid ? { ...full, unread: x.unread } : x))
            );
          }
          return;
        }

        // Pre-cachear en 2do plano: primero documentos buscables (Excel/PDF/Word/texto <= 5 MB) hasta 90 días (tope sync_days),
        // y luego el resto de adjuntos (<= 15 MB) de los últimos 30 días
        if (!preferLabelTurn) {
          const isSearchableDoc = (name: string) =>
            /\.(xls|xlsx|xlsm|ods|pdf|docx|txt|csv|json|xml|html|htm|md|log)$/i.test(name);
          const docDays = Math.min(90, cfg.sync_days || 90);
          const docCutoff = Math.floor(Date.now() / 1000) - docDays * 86400;
          const generalCutoff = Math.floor(Date.now() / 1000) - 30 * 86400;
          let targetAtt: { uid: number; filename: string } | null = null;
          // Paso 1: priorizar documentos buscables hasta 90 días (<= 5 MB)
          for (const m of emailsRef.current) {
            if (m.timestamp < docCutoff || !m.attachments || m.attachments.length === 0) continue;
            for (const a of m.attachments) {
              if (a.is_dangerous || a.size_bytes > 5 * 1024 * 1024 || !isSearchableDoc(a.filename)) continue;
              const k = `${activeFolder}:${m.uid}:${a.filename}`;
              if (!prefetchedAttsRef.current.has(k)) {
                targetAtt = { uid: m.uid, filename: a.filename };
                prefetchedAttsRef.current.add(k);
                break;
              }
            }
            if (targetAtt) break;
          }
          // Paso 2: si ya están todos los documentos buscables, precargar resto de adjuntos de los últimos 30 días (<= 15 MB)
          if (!targetAtt) {
            for (const m of emailsRef.current) {
              if (m.timestamp < generalCutoff || !m.attachments || m.attachments.length === 0) continue;
              for (const a of m.attachments) {
                if (a.is_dangerous || a.size_bytes > 15 * 1024 * 1024) continue;
                const k = `${activeFolder}:${m.uid}:${a.filename}`;
                if (!prefetchedAttsRef.current.has(k)) {
                  targetAtt = { uid: m.uid, filename: a.filename };
                  prefetchedAttsRef.current.add(k);
                  break;
                }
              }
              if (targetAtt) break;
            }
          }
          if (targetAtt) {
            setBgStatus(`📎 2do plano: precargando "${targetAtt.filename.slice(0, 26)}"`);
            await prefetchAttachmentIfNeeded(activeFolder, targetAtt.uid, targetAtt.filename).catch(() => {});
            return;
          }
        }

        if (queue.length > 0) {
          if (bgRoundVisitedRef.current.size >= queue.length) {
            bgRoundVisitedRef.current.clear();
          }
          const unreadFirst = queue.find(
            (t) => (unreadCountsRef.current[t] || 0) > 0 && !bgRoundVisitedRef.current.has(t)
          );
          const unattempted = queue.find((t) => !attemptedBgLabelsRef.current.has(t));
          const idx = Math.floor((bgFolderIdxRef.current - 1) / (nextUncached ? 2 : 1)) % queue.length;
          const target = unreadFirst || unattempted || queue[idx];
          attemptedBgLabelsRef.current.add(target);
          bgRoundVisitedRef.current.add(target);
          setBgStatus(`🔄 2do plano: sincronizando ${target}...`);
          const cachedTarget = await loadCachedFolder(target).catch(() => []);
          if (cachedTarget.length > 0) {
            const maxTargetUid = cachedTarget.reduce((mx, m) => (m.uid > mx ? m.uid : mx), 0);
            const recentTarget = cachedTarget.slice(0, 60).map((m) => m.uid);
            const res = await checkFolderIncremental(target, maxTargetUid, recentTarget);
            if (activeFolderRef.current === target) {
              const flagMap = new Map(res.updated_flags.map((f) => [f.uid, f]));
              const removedSet = new Set(res.removed_uids);
              setEmails((prev) => {
                const brandNew = res.new_emails.filter((m) => !prev.some((p) => p.uid === m.uid));
                const updated = prev
                  .filter((p) => !removedSet.has(p.uid))
                  .map((p) => {
                    const fl = flagMap.get(p.uid);
                    return fl ? { ...p, unread: fl.unread, starred: fl.starred } : p;
                  });
                return [...brandNew, ...updated];
              });
            }
          } else {
            await syncFolder(target, cfg.sync_limit || 100);
          }
          getUnreadCounts().then(setUnreadCounts).catch(() => {});
        } else if (nextUncached) {
          setBgStatus(`🔄 2do plano: cacheando "${nextUncached.subject.slice(0, 28)}..."`);
          const full = await fetchEmailDetail(activeFolder, nextUncached.uid);
          fullLoadedRef.current.add(`${activeFolder}:${nextUncached.uid}`);
          if (activeFolderRef.current === activeFolder) {
            setEmails((prev) =>
              prev.map((x) => (x.uid === nextUncached.uid ? { ...full, unread: x.unread } : x))
            );
          }
        }
      } catch {
        // Silencioso en segundo plano para no molestar al usuario
      } finally {
        bgBusyRef.current = false;
        setTimeout(() => setBgStatus(null), 2500);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [config.gmail_email, config.background_sync]);

  async function handleSync(targetFolder = currentLabel || currentFolder, overrideLimit?: number) {
    if (!isTauri()) {
      notify("Modo vista previa (abriendo en Windows Tauri sincroniza IMAP real)");
      return;
    }
    const seq = ++syncSeqRef.current;
    // 1. Cargar caché local SQLite al instante (0 ms) para no quedar colgado
    let cachedList: EmailRecord[] = [];
    try {
      cachedList = await loadCachedFolder(targetFolder);
      if (syncSeqRef.current !== seq) return;
      if (targetFolder === "inbox" && knownInboxUidsRef.current.size === 0 && cachedList.length > 0) {
        knownInboxUidsRef.current = new Set(cachedList.map((m) => m.uid));
      }
      setEmails(cachedList);
      setSelectedUid((prev) =>
        readingFullRef.current && prev && cachedList.some((m) => m.uid === prev)
          ? prev
          : layoutMode === "gmail"
          ? null
          : (cachedList[0]?.uid ?? null)
      );
    } catch {
      // ignorar si aún no hay caché
    }

    // 2. Si está en Modo Offline o sin internet, quedarse con la caché SQLite local
    if (offlineMode || !navigator.onLine) {
      return;
    }

    // 3. Sincronizar cabeceras rápidas desde IMAP en segundo plano
    const isFirstSetup = !localStorage.getItem("pm_initial_setup_done");
    if (isFirstSetup) {
      setInitialSyncState({ pct: 15, step: "Conectando con el servidor IMAP..." });
    }
    setSyncing(true);
    setProgressTask({ label: `Sincronizando ${targetFolder}...`, pct: 35 });
    try {
      if (cachedList.length > 0 && !overrideLimit) {
        const maxUid = cachedList.reduce((mx, m) => (m.uid > mx ? m.uid : mx), 0);
        const recentUids = cachedList.slice(0, 60).map((m) => m.uid);
        const res = await checkFolderIncremental(targetFolder, maxUid, recentUids);
        if (syncSeqRef.current !== seq) return;
        if (targetFolder === "inbox" && res.new_emails.length > 0) {
          const freshUnread = res.new_emails.filter(
            (m) => m.unread && !knownInboxUidsRef.current.has(m.uid)
          );
          if (freshUnread.length > 0) {
            notifyNewEmails(freshUnread);
            applyRulesToIncoming(freshUnread);
          }
          res.new_emails.forEach((m) => knownInboxUidsRef.current.add(m.uid));
        }
        const flagMap = new Map(res.updated_flags.map((f) => [f.uid, f]));
        const removedSet = new Set(res.removed_uids);
        setEmails((prev) => {
          const brandNew = res.new_emails.filter((m) => !prev.some((p) => p.uid === m.uid));
          const updated = prev
            .filter((p) => !removedSet.has(p.uid))
            .map((p) => {
              const fl = flagMap.get(p.uid);
              return fl ? { ...p, unread: fl.unread, starred: fl.starred } : p;
            });
          return [...brandNew, ...updated];
        });
        syncLabels().then((lbls) => { setLabels(lbls); }).catch(() => {});
        if (isFirstSetup) {
          localStorage.setItem("pm_initial_setup_done", "1");
          setInitialSyncState(null);
        }
        setProgressTask({ label: `Al día (${res.new_emails.length} nuevos)`, pct: 100 });
        return;
      }
      const items = await syncFolder(targetFolder, overrideLimit ?? config.sync_limit ?? 100);
      if (syncSeqRef.current !== seq) return; // El usuario cambió de carpeta mientras sincronizaba
      if (targetFolder === "inbox") {
        if (knownInboxUidsRef.current.size > 0) {
          const freshUnread = items.filter((m) => m.unread && !knownInboxUidsRef.current.has(m.uid));
          if (freshUnread.length > 0) {
            notifyNewEmails(freshUnread);
          }
        }
        knownInboxUidsRef.current = new Set(items.map((m) => m.uid));
      }
      if (isFirstSetup) {
        setInitialSyncState({ pct: 30, step: `Cargando carpetas y etiquetas (${items.length} correos)...` });
      }
      setEmails((prev) =>
        items.map((item) => {
          const existing = prev.find((p) => p.uid === item.uid);
          if (existing && (existing.is_full || fullLoadedRef.current.has(`${targetFolder}:${item.uid}`))) {
            return { ...existing, unread: item.unread, starred: item.starred };
          }
          return item;
        })
      );
      setSelectedUid((prev) =>
        readingFullRef.current && prev && items.some((m) => m.uid === prev)
          ? prev
          : layoutMode === "gmail"
          ? null
          : prev && items.some((m) => m.uid === prev)
          ? prev
          : (items[0]?.uid ?? null)
      );
      setProgressTask({ label: "Actualizando etiquetas...", pct: 85 });
      const lbls = await syncLabels();
      if (syncSeqRef.current !== seq) return;
      setLabels(lbls);
      if (isFirstSetup) {
        setInitialSyncState({ pct: 40, step: "¡Bandeja lista! Continuando sincronización en segundo plano..." });
        localStorage.setItem("pm_initial_setup_done", "1");
        setTimeout(() => setInitialSyncState(null), 700);
      }
      setOauthExpiredBanner(false);
      setProgressTask({ label: `Listo (${items.length} correos)`, pct: 100 });
    } catch (e: any) {
      if (isFirstSetup) setInitialSyncState(null);
      const errLow = String(e || "").toLowerCase();
      const isRealAuthFailure =
        errLow.includes("invalid_grant") ||
        errLow.includes("invalid_client") ||
        errLow.includes("authentication failed") ||
        errLow.includes("invalid credentials") ||
        errLow.includes("token has been expired or revoked") ||
        errLow.includes("401");
      if (config.auth_mode === "oauth2" && isRealAuthFailure) {
        setOauthExpiredBanner(true);
      }
      if (syncSeqRef.current === seq) notify(`Error IMAP: ${e}`);
    } finally {
      if (syncSeqRef.current === seq) {
        setSyncing(false);
        setTimeout(() => setProgressTask(null), 1200);
      }
    }
  }

  function applyTheme(key: string) {
    const safeKey = COLOR_THEMES[key] ? key : "gmail-dark";
    setActiveTheme(safeKey);
    applyThemeVarsToRoot(safeKey);
  }

  const companyName = useMemo(() => {
    const email = config.smtp_email || "";
    const dom = email.split("@")[1] || "putruele.com.ar";
    if (dom.includes("putruele")) return "Putruele Hnos";
    const base = dom.split(".")[0] || "Empresa";
    return base.charAt(0).toUpperCase() + base.slice(1);
  }, [config.smtp_email]);

  // Cancelar descarga bajo demanda solo si cambia carpeta, etiqueta, consulta o se destilda "En adjuntos"
  useEffect(() => {
    missingAttsCancelRef.current = true;
    setFetchingMissingAtts(false);
    setMissingAttsProgress(null);
    fetchingMissingAttsRef.current = false;
  }, [searchInAttachments, searchQuery, currentFolder, currentLabel]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!searchInAttachments || q.length < 2 || !isTauri()) {
      setAttMatchedUids(new Set());
      setAttSearchStats(null);
      setSearchingAttachments(false);
      return;
    }
    if (fetchingMissingAttsRef.current) return;
    let cancelled = false;
    setSearchingAttachments(true);
    const timer = setTimeout(async () => {
      try {
        // Filtrar adjuntos <= 5 MB y no peligrosos para búsqueda de contenido
        const candidates: [number, string[]][] = emails
          .filter((e) => e.uid > 0 && e.attachments && e.attachments.length > 0)
          .map((e): [number, string[]] => [
            e.uid,
            e.attachments
              .filter((a) => !a.is_dangerous && a.size_bytes <= 5 * 1024 * 1024)
              .map((a) => a.filename),
          ])
          .filter(([, fnames]) => fnames.length > 0);
        if (candidates.length === 0) {
          if (!cancelled) {
            setAttMatchedUids(new Set());
            setAttSearchStats({ cached: 0, total: 0, missing: [] });
            setSearchingAttachments(false);
          }
          return;
        }
        const res = await searchCachedAttachments(
          currentLabel || currentFolder,
          candidates,
          q
        );
        if (!cancelled && !fetchingMissingAttsRef.current) {
          setAttMatchedUids(new Set(res.matched_uids));
          setAttSearchStats({
            cached: res.cached_searchable,
            total: res.total_searchable,
            missing: res.missing,
          });
        }
      } catch {
        if (!cancelled && !fetchingMissingAttsRef.current) {
          setAttMatchedUids(new Set());
          setAttSearchStats(null);
        }
      } finally {
        if (!cancelled) setSearchingAttachments(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInAttachments, searchQuery, emails, currentFolder, currentLabel]);

  async function handleFetchMissingAttachments() {
    if (!isTauri() || !attSearchStats || attSearchStats.missing.length === 0) return;
    if (offlineMode || !navigator.onLine) {
      notify("Necesitás conexión (salí de Modo Offline) para descargar adjuntos faltantes");
      return;
    }
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const targetFolder = currentLabel || currentFolder;
    const queue = [...attSearchStats.missing];
    const initialCached = attSearchStats.cached;
    const totalDocs = attSearchStats.total;

    missingAttsCancelRef.current = false;
    fetchingMissingAttsRef.current = true;
    setFetchingMissingAtts(true);
    setMissingAttsProgress({ done: 0, total: queue.length });

    let processed = 0;
    let totalNewHits = 0;
    const BATCH_SIZE = 5;
    try {
      for (let i = 0; i < queue.length; i += BATCH_SIZE) {
        if (missingAttsCancelRef.current) break;
        const batch = queue.slice(i, i + BATCH_SIZE);
        const batchMatched = await fetchAndSearchAttachmentsBatch(targetFolder, batch, q).catch(() => [] as number[]);
        if (missingAttsCancelRef.current) break;
        processed += batch.length;
        if (batchMatched.length > 0) {
          totalNewHits += batchMatched.length;
          setAttMatchedUids((prev) => {
            const next = new Set(prev);
            for (const u of batchMatched) next.add(u);
            return next;
          });
        }
        const remaining = queue.slice(i + BATCH_SIZE);
        setMissingAttsProgress({ done: processed, total: queue.length });
        setAttSearchStats({
          cached: Math.min(totalDocs, initialCached + processed),
          total: totalDocs,
          missing: remaining,
        });
      }
      if (!missingAttsCancelRef.current) {
        if (totalNewHits > 0) {
          notify(`📎 Se encontraron ${totalNewHits} coincidencia(s) en los adjuntos descargados`);
        } else {
          notify(`📎 Se revisaron los ${processed} adjuntos faltantes sin nuevas coincidencias`);
        }
      }
    } finally {
      fetchingMissingAttsRef.current = false;
      setFetchingMissingAtts(false);
      setMissingAttsProgress(null);
    }
  }

  function handleCancelMissingAttachments() {
    missingAttsCancelRef.current = true;
  }

  const filteredEmails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const draftRecords: EmailRecord[] =
      !currentLabel && currentFolder === "drafts"
        ? localDrafts.map((d) => ({
            uid: -d.id,
            folder: "drafts",
            labels: [],
            from_name: d.to.trim()
              ? `Borrador → ${d.to.trim()}`
              : d.cc.trim()
              ? `Borrador → CC: ${d.cc.trim()}`
              : d.bcc.trim()
              ? `Borrador → CCO: ${d.bcc.trim()}`
              : "(Borrador sin destinatario)",
            from_email: config.smtp_email || "",
            to_email: d.to || d.cc || d.bcc,
            subject: d.subject || "(Sin asunto)",
            snippet: d.body.slice(0, 100) || "Borrador en edición...",
            body_text: d.body,
            body_html: "",
            date_display: "Borrador",
            timestamp: d.updatedAt,
            unread: false,
            starred: false,
            phishing_alert: false,
            phishing_reasons: [],
            attachments: d.files.map((f) => ({
              filename: f.filename,
              content_type: f.content_type,
              size_bytes: f.size,
              is_dangerous: false,
              danger_reason: null,
            })),
            has_attachments: d.files.length > 0,
          }))
        : [];

    const base = [...draftRecords, ...emails];
    const fFrom = advFrom.trim().toLowerCase();
    const fTo = advTo.trim().toLowerCase();
    const fSubj = advSubject.trim().toLowerCase();
    const fHas = advHasWords.trim().toLowerCase();
    const fNot = advNotWords.trim().toLowerCase();
    const nowSec = Math.floor(Date.now() / 1000);
    const dateCutoff =
      advDateRange === "1d"
        ? nowSec - 86400
        : advDateRange === "7d"
        ? nowSec - 7 * 86400
        : advDateRange === "30d"
        ? nowSec - 30 * 86400
        : advDateRange === "90d"
        ? nowSec - 90 * 86400
        : advDateRange === "365d"
        ? nowSec - 365 * 86400
        : 0;
    const customFromTs =
      advDateRange === "custom" && advDateFrom
        ? Math.floor(new Date(`${advDateFrom}T00:00:00`).getTime() / 1000)
        : 0;
    const customToTs =
      advDateRange === "custom" && advDateTo
        ? Math.floor(new Date(`${advDateTo}T23:59:59`).getTime() / 1000)
        : 0;

    const list = base.filter((e) => {
      if (advFolder === "current") {
        if (!q && !hasActiveAdvFilters) {
          if (currentLabel) return e.labels.includes(currentLabel) || e.folder === currentLabel;
          return e.folder === currentFolder || isTauri();
        }
      } else if (advFolder !== "all") {
        if (advFolder === "starred") {
          if (!e.starred) return false;
        } else if (!e.labels.includes(advFolder) && e.folder !== advFolder) {
          return false;
        }
      }

      if (dateCutoff > 0 && e.timestamp < dateCutoff) return false;
      if (customFromTs > 0 && e.timestamp < customFromTs) return false;
      if (customToTs > 0 && e.timestamp > customToTs) return false;
      if (advReadStatus === "unread" && !e.unread) return false;
      if (advReadStatus === "read" && e.unread) return false;
      if (advReadStatus === "starred" && !e.starred) return false;

      const hasAtt = e.has_attachments || e.attachments.length > 0;
      if (advHasAttachment && !hasAtt) return false;

      if (fFrom) {
        const sender = `${e.from_name} ${e.from_email}`.toLowerCase();
        if (!sender.includes(fFrom)) return false;
      }
      if (fTo) {
        const recip = (e.to_email || "").toLowerCase();
        if (!recip.includes(fTo)) return false;
      }
      if (fSubj && !e.subject.toLowerCase().includes(fSubj)) return false;

      const attNames = e.attachments.map((a) => a.filename).join(" ");
      const fullHay = `${e.from_name} ${e.from_email} ${e.to_email || ""} ${e.subject} ${e.snippet} ${e.body_text} ${attNames}`.toLowerCase();

      if (fHas && !fullHay.includes(fHas)) return false;
      if (fNot && fullHay.includes(fNot)) return false;
      if (
        q &&
        !fullHay.includes(q) &&
        !(searchInAttachments && attMatchedUids.has(e.uid)) &&
        !serverMatchedUids.has(e.uid)
      ) {
        return false;
      }

      return true;
    });
    const monthKey = (ts: number) => {
      if (!ts) return 0;
      const d = new Date(ts * 1000);
      return d.getFullYear() * 12 + d.getMonth();
    };
    const oldestDir = sortCriteria.includes("oldest");
    return [...list].sort((a, b) => {
      for (const crit of sortCriteria) {
        if (crit === "by-month") {
          const ma = monthKey(a.timestamp);
          const mb = monthKey(b.timestamp);
          if (ma !== mb) return oldestDir ? ma - mb : mb - ma;
        } else if (crit === "unread-first") {
          if (a.unread !== b.unread) return a.unread ? -1 : 1;
        } else if (crit === "attachments-first") {
          const aa = a.has_attachments || a.attachments.length > 0 ? 1 : 0;
          const bb = b.has_attachments || b.attachments.length > 0 ? 1 : 0;
          if (aa !== bb) return bb - aa;
        } else if (crit === "sender-az") {
          const cmp = (a.from_name || a.from_email).localeCompare(b.from_name || b.from_email);
          if (cmp !== 0) return cmp;
        } else if (crit === "subject-az") {
          const cmp = a.subject.localeCompare(b.subject);
          if (cmp !== 0) return cmp;
        } else if (crit === "oldest") {
          if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
        } else if (crit === "newest") {
          if (a.timestamp !== b.timestamp) return b.timestamp - a.timestamp;
        }
      }
      return oldestDir ? a.timestamp - b.timestamp : b.timestamp - a.timestamp;
    });
  }, [
    emails,
    localDrafts,
    config.smtp_email,
    currentFolder,
    currentLabel,
    searchQuery,
    searchInAttachments,
    attMatchedUids,
    serverMatchedUids,
    sortCriteria,
    advFrom,
    advTo,
    advSubject,
    advHasWords,
    advNotWords,
    advFolder,
    advDateRange,
    advDateFrom,
    advDateTo,
    advReadStatus,
    advHasAttachment,
    hasActiveAdvFilters,
  ]);

  function getGroupLabel(m: EmailRecord): string | null {
    const parts: string[] = [];
    for (const crit of sortCriteria) {
      if (crit === "by-month") {
        if (!m.timestamp) {
          parts.push("📅 Sin fecha");
        } else {
          const d = new Date(m.timestamp * 1000);
          const label = d.toLocaleDateString("es-AR", { month: "long", year: "numeric" });
          parts.push(`📅 ${label.charAt(0).toUpperCase() + label.slice(1)}`);
        }
      } else if (crit === "sender-az") {
        parts.push(`👤 ${m.from_name || m.from_email || "(Sin remitente)"}`);
      } else if (crit === "unread-first") {
        parts.push(m.unread ? "📩 Sin leer" : "✓ Leídos");
      }
    }
    return parts.length > 0 ? parts.join(" • ") : null;
  }

  const selectedMail = useMemo(
    () =>
      filteredEmails.find((e) => e.uid === selectedUid) ||
      (readingFull && selectedUid !== null ? emails.find((e) => e.uid === selectedUid) || null : null),
    [filteredEmails, emails, selectedUid, readingFull]
  );

  const PAGE_SIZE = 50;
  const [currentPage, setCurrentPage] = useState(0);
  useEffect(() => {
    setCurrentPage(0);
  }, [currentFolder, currentLabel, searchQuery, sortCriteria]);

  const totalPages = Math.max(1, Math.ceil(filteredEmails.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages - 1);
  const pagedEmails = useMemo(
    () => filteredEmails.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredEmails, safePage]
  );

  useEffect(() => {
    const rem = pendingReminderJumpRef.current;
    if (!rem) return;
    const activeFolder = currentLabel || currentFolder;
    if (activeFolder !== rem.folder) return;
    const inAll = emails.some((m) => m.uid === rem.uid);
    if (!inAll) return;
    const idx = filteredEmails.findIndex((m) => m.uid === rem.uid);
    if (idx === -1) {
      clearAdvSearch();
      return;
    }
    const targetMail = filteredEmails[idx];
    pendingReminderJumpRef.current = null;
    const targetPage = Math.floor(idx / PAGE_SIZE);
    if (safePage !== targetPage) {
      setCurrentPage(targetPage);
    }
    handleOpenMail(targetMail, layoutMode === "gmail");
    requestAnimationFrame(() => {
      document.querySelector(`[data-mail-uid="${rem.uid}"]`)?.scrollIntoView({ block: "center" });
    });
  }, [emails, filteredEmails, currentFolder, currentLabel, safePage, layoutMode, reminderJumpTick]);

  // Enfocar el contenedor de vista previa de adjunto al abrir (para que Esc funcione incluso en PDFs)
  useEffect(() => {
    if (previewAtt) {
      requestAnimationFrame(() => previewModalRef.current?.focus());
    }
  }, [previewAtt]);

  // Navegación por teclado en la lista de correos (↑ / ↓ + Enter / Esc / Supr)
  const kbOpenTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Esc cierra siempre la capa más alta (respetando z-index); se ignora si hay spinner de carga
      if (e.key === "Escape") {
        if (busyOverlay || previewLoading) return;
        if (ctxMenu) {
          e.preventDefault();
          setCtxMenu(null);
          return;
        }
        if (reminderModalMail) {
          e.preventDefault();
          setReminderModalMail(null);
          return;
        }
        if (showRemindersMenu) {
          e.preventDefault();
          setShowRemindersMenu(false);
          return;
        }
        if (showBulkMoveMenu) {
          e.preventDefault();
          setShowBulkMoveMenu(false);
          return;
        }
        if (hlPaletteUid !== null) {
          e.preventDefault();
          setHlPaletteUid(null);
          return;
        }
        if (showHelp) {
          e.preventDefault();
          setShowHelp(false);
          return;
        }
        if (showPrintPreview) {
          e.preventDefault();
          setShowPrintPreview(false);
          return;
        }
        if (showCustomScheduleModal) {
          e.preventDefault();
          setShowCustomScheduleModal(false);
          return;
        }
        if (previewAtt) {
          e.preventDefault();
          setPreviewAtt(null);
          return;
        }
        if (showVacationModal) {
          e.preventDefault();
          setShowVacationModal(false);
          return;
        }
        if (showMeetingModal) {
          e.preventDefault();
          setShowMeetingModal(false);
          return;
        }
        if (showNewLabel) {
          e.preventDefault();
          setShowNewLabel(false);
          return;
        }
        if (showAdvSearch) {
          e.preventDefault();
          setShowAdvSearch(false);
          return;
        }
        if (showSettings) {
          e.preventDefault();
          setShowSettings(false);
          return;
        }
        // No cerrar Redactar (composeOpen) con Esc para evitar perder borradores
        if (readingFull && !composeOpen) {
          e.preventDefault();
          setReadingFullSafe(false);
          return;
        }
        return;
      }

      if (appTab !== "mail") return;
      if (!currentLabel && currentFolder === "scheduled") return;
      if (
        composeOpen ||
        showSettings ||
        showAdvSearch ||
        showVacationModal ||
        showMeetingModal ||
        showNewLabel ||
        showCustomScheduleModal ||
        showPrintPreview ||
        showHelp ||
        previewAtt ||
        showNotes ||
        reminderModalMail ||
        busyOverlay ||
        previewLoading
      ) {
        return;
      }

      if (ctxMenu || hlPaletteUid !== null) return;
      if (readingFull) return;

      const activeEl = document.activeElement as HTMLElement | null;
      const tag = (activeEl?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || activeEl?.isContentEditable) {
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (pagedEmails.length === 0) return;
        e.preventDefault();
        if (tag === "button" || tag === "a") activeEl?.blur();
        const curIdx = selectedUid !== null ? pagedEmails.findIndex((m) => m.uid === selectedUid) : -1;
        let nextIdx = 0;
        if (curIdx === -1) {
          nextIdx = e.key === "ArrowDown" ? 0 : pagedEmails.length - 1;
        } else {
          nextIdx =
            e.key === "ArrowDown"
              ? Math.min(pagedEmails.length - 1, curIdx + 1)
              : Math.max(0, curIdx - 1);
        }
        const nextMail = pagedEmails[nextIdx];
        if (!nextMail) return;
        setSelectedUid(nextMail.uid);
        requestAnimationFrame(() => {
          const rowEl = document.querySelector(`[data-mail-uid="${nextMail.uid}"]`);
          rowEl?.scrollIntoView({ block: "nearest" });
        });
        if (layoutMode !== "gmail") {
          if (kbOpenTimerRef.current) window.clearTimeout(kbOpenTimerRef.current);
          kbOpenTimerRef.current = window.setTimeout(() => {
            handleOpenMail(nextMail, false);
          }, 250);
        }
        return;
      }

      if (e.key === "Enter") {
        if (tag === "button" || tag === "a") return;
        if (selectedUid === null) return;
        const target = pagedEmails.find((m) => m.uid === selectedUid);
        if (!target) return;
        e.preventDefault();
        if (kbOpenTimerRef.current) window.clearTimeout(kbOpenTimerRef.current);
        handleOpenMail(target, layoutMode === "gmail");
        return;
      }

      if (e.key === "Delete") {
        if (selectedUids.length > 0) {
          e.preventDefault();
          const inTrash = !currentLabel && currentFolder === "trash";
          if (inTrash) {
            const msg = `¿Eliminar definitivamente estos ${selectedUids.length} correos de la Papelera?`;
            const run = async () => {
              const ok = isTauri()
                ? await confirmDialog(msg, { title: "Eliminar definitivamente", kind: "warning", okLabel: "Eliminar", cancelLabel: "Cancelar" })
                : window.confirm(msg);
              if (ok) handleBulkAction("delete");
            };
            run();
          } else {
            handleBulkAction("delete");
          }
          return;
        }
        if (selectedUid === null) return;
        const curIdx = pagedEmails.findIndex((m) => m.uid === selectedUid);
        if (curIdx === -1) return;
        const target = pagedEmails[curIdx];
        e.preventDefault();
        const nextMail = pagedEmails[curIdx + 1] || pagedEmails[curIdx - 1] || null;
        const inTrash = !currentLabel && currentFolder === "trash";
        const doDel = async () => {
          if (inTrash) {
            const msg = `¿Eliminar definitivamente "${target.subject}" de la Papelera?`;
            const ok = isTauri()
              ? await confirmDialog(msg, { title: "Eliminar definitivamente", kind: "warning", okLabel: "Eliminar", cancelLabel: "Cancelar" })
              : window.confirm(msg);
            if (!ok) return;
          }
          if (kbOpenTimerRef.current) window.clearTimeout(kbOpenTimerRef.current);
          setSelectedUid(nextMail ? nextMail.uid : null);
          handleDelete(target);
        };
        doDel();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (kbOpenTimerRef.current) {
        window.clearTimeout(kbOpenTimerRef.current);
        kbOpenTimerRef.current = null;
      }
    };
  }, [
    appTab,
    currentFolder,
    currentLabel,
    composeOpen,
    showSettings,
    showAdvSearch,
    showVacationModal,
    showMeetingModal,
    showNewLabel,
    showCustomScheduleModal,
    showPrintPreview,
    showHelp,
    previewAtt,
    showNotes,
    busyOverlay,
    previewLoading,
    ctxMenu,
    hlPaletteUid,
    reminderModalMail,
    showRemindersMenu,
    showBulkMoveMenu,
    readingFull,
    pagedEmails,
    selectedUid,
    selectedUids,
    layoutMode,
  ]);

  const fullLoadedRef = useRef<Set<string>>(new Set());

  async function handleOpenMail(mail: EmailRecord, openFull = false) {
    if (mail.uid < 0) {
      const draft = localDrafts.find((d) => d.id === -mail.uid);
      if (draft) {
        setActiveDraftId(draft.id);
        setComposeTo(draft.to);
        setComposeCc(draft.cc);
        setComposeBcc(draft.bcc);
        setShowCc(Boolean(draft.cc));
        setShowBcc(Boolean(draft.bcc));
        setComposeSubject(draft.subject);
        setComposeBody(draft.body);
        composeInitialHtmlRef.current = "";
        setComposeBodyHtml(draft.bodyHtml || (draft.body ? textToBasicHtml(draft.body) : ""));
        composeSeedRef.current += 1;
        setComposeSeed(composeSeedRef.current);
        setComposeFiles(draft.files);
        setComposeMin(false);
        setComposeOpen(true);
      }
      return;
    }
    setSelectedUid(mail.uid);
    if (layoutMode === "gmail" || openFull) {
      setReadingFullSafe(true);
    }
    const folder = currentLabel || currentFolder;
    if (mail.unread) {
      setEmails((prev) => prev.map((x) => (x.uid === mail.uid ? { ...x, unread: false } : x)));
      if (isTauri()) {
        setUnread(folder, mail.uid, false).catch(() => {});
      }
    }
    const cacheKey = `${folder}:${mail.uid}`;
    if (isTauri() && !mail.is_full && !fullLoadedRef.current.has(cacheKey)) {
      try {
        setLoadingMailUid(mail.uid);
        setProgressTask({ label: "Cargando contenido del correo...", pct: 60 });
        const full = await fetchEmailDetail(folder, mail.uid);
        fullLoadedRef.current.add(cacheKey);
        setEmails((prev) => prev.map((x) => (x.uid === mail.uid ? { ...full, unread: false } : x)));
      } catch (e: any) {
        notify(`Error cargando contenido: ${e}`);
      } finally {
        setLoadingMailUid((cur) => (cur === mail.uid ? null : cur));
        if (!syncingRef.current) setProgressTask(null);
      }
    }
  }

  async function handleArchive(mail: EmailRecord) {
    setEmails((prev) => prev.filter((x) => x.uid !== mail.uid));
    if (isTauri()) {
      setProgressTask({ label: "Archivando correo en Gmail...", pct: 60 });
      await archiveEmail(currentLabel || currentFolder, mail.uid).catch((e) => notify(`Error: ${e}`));
      setTimeout(() => setProgressTask(null), 800);
    }
    notify("✓ Movido a Archivados");
  }

  async function handleDelete(mail: EmailRecord) {
    if (mail.uid < 0) {
      removeLocalDraftIds([-mail.uid]);
      notify("✓ Borrador eliminado");
      return;
    }
    const folder = currentLabel || currentFolder;
    removeMailReminder(folder, mail.uid);
    setEmails((prev) => prev.filter((x) => x.uid !== mail.uid));
    setSelectedUids((prev) => prev.filter((u) => u !== mail.uid));
    if (isTauri()) {
      setProgressTask({ label: "Moviendo a Papelera...", pct: 60 });
      await deleteEmail(folder, mail.uid).catch((e) => notify(`Error: ${e}`));
      setTimeout(() => setProgressTask(null), 800);
    }
    notify("✓ Movido a Papelera");
  }

  async function handleNotSpam(mail: EmailRecord) {
    if (mail.from_email) {
      markSenderSafe(mail.from_email);
    }
    setEmails((prev) => prev.filter((x) => x.uid !== mail.uid));
    if (selectedUid === mail.uid) {
      setReadingFullSafe(false);
    }
    if (isTauri()) {
      setProgressTask({ label: "Moviendo a Recibidos en Gmail...", pct: 60 });
      try {
        await moveEmailToLabel(currentLabel || currentFolder || "spam", mail.uid, "INBOX");
        getUnreadCounts().then(setUnreadCounts).catch(() => {});
      } catch (e: any) {
        notify(`Error moviendo a Recibidos: ${e}`);
      } finally {
        setTimeout(() => setProgressTask(null), 600);
      }
    }
    notify("✓ Movido a Recibidos y remitente agregado a lista blanca");
  }

  function buildReplyQuotedHtml(mail: EmailRecord): string {
    const esc = (s: string) =>
      (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const dateTxt = formatLocalDateTime(mail.timestamp, mail.date_display || "", true);
    const senderName = mail.from_name ? `<strong>${esc(mail.from_name)}</strong>` : "";
    const senderEmail = mail.from_email ? `&lt;${esc(mail.from_email)}&gt;` : "";
    const who = [senderName, senderEmail].filter(Boolean).join(" ") || "el remitente";
    const innerHtml = mail.body_html
      ? sanitizeEmailHtml(mail.body_html)
      : textToBasicHtml(mail.body_text || mail.snippet || "");
    return [
      `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed rgba(148,163,184,0.35);font-size:12px;opacity:0.85;">`,
      `El ${esc(dateTxt)}, ${who} escribió:`,
      `</div>`,
      `<blockquote style="margin:6px 0 0 2px;padding-left:12px;border-left:3px solid #0f6cbd;color:inherit;opacity:0.88;">`,
      innerHtml,
      `</blockquote>`,
    ].join("");
  }

  function handleReply(mail: EmailRecord) {
    const subj = /^re:/i.test(mail.subject.trim()) ? mail.subject : `Re: ${mail.subject}`;
    const quoteText = `\n\n--- El ${mail.date_display}, ${mail.from_name || mail.from_email} escribió: ---\n${mail.body_text || mail.snippet || ""}`;
    const quoteHtml = buildReplyQuotedHtml(mail);
    openNewCompose(mail.from_email, subj, quoteText, quoteHtml);
  }

  function handleReplyAll(mail: EmailRecord) {
    const myEmails = new Set(
      [config.gmail_email, config.smtp_email].map((x) => (x || "").trim().toLowerCase()).filter(Boolean)
    );
    const extractAddr = (raw: string) => {
      const m = raw.match(/<([^>]+)>/);
      return (m ? m[1] : raw).trim().toLowerCase();
    };
    const splitAddrList = (raw: string): string[] => {
      const out: string[] = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (ch === '"') inQuotes = !inQuotes;
        if (!inQuotes && (ch === "," || ch === ";")) {
          if (cur.trim()) out.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) out.push(cur.trim());
      return out;
    };
    const fromEmail = (mail.from_email || "").trim();
    const fromAddr = extractAddr(fromEmail);
    const seen = new Set<string>();
    if (fromAddr) seen.add(fromAddr);
    for (const me of myEmails) seen.add(me);

    const rawCombined = [...splitAddrList(mail.to_email || ""), ...splitAddrList(mail.cc_email || "")];
    const others: string[] = [];
    for (const entry of rawCombined) {
      const addr = extractAddr(entry);
      if (!addr || !addr.includes("@") || seen.has(addr)) continue;
      seen.add(addr);
      others.push(entry);
    }

    const subj = /^re:/i.test(mail.subject.trim()) ? mail.subject : `Re: ${mail.subject}`;
    const quote = `\n\n--- El ${mail.date_display}, ${mail.from_name || mail.from_email} escribió: ---\n${mail.body_text || mail.snippet || ""}`;
    const quoteHtml = buildReplyQuotedHtml(mail);
    openNewCompose(fromEmail, subj, quote, quoteHtml);
    setComposeIsReplyAll(true);
    if (others.length > 0) {
      setComposeCc(others.join("; "));
      setShowCc(true);
    }
  }

  async function handleForward(mail: EmailRecord) {
    const subj = mail.subject.toLowerCase().startsWith("fwd:") || mail.subject.toLowerCase().startsWith("rv:")
      ? mail.subject
      : `Fwd: ${mail.subject}`;
    const fwdMeta = [
      "---------- Mensaje reenviado ----------",
      `De: ${mail.from_name} <${mail.from_email}>`,
      `Fecha: ${mail.date_display}`,
      `Asunto: ${mail.subject}`,
      mail.to_email ? `Para: ${mail.to_email}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const fwdHeader = [
      "",
      "",
      fwdMeta,
      "",
      mail.body_text || mail.snippet || "",
    ].join("\n");
    const fwdHtml = mail.body_html
      ? `${textToBasicHtml(fwdMeta)}<br><br>${sanitizeEmailHtml(mail.body_html)}`
      : undefined;
    openNewCompose("", subj, fwdHeader, fwdHtml);
    if (isTauri() && mail.attachments && mail.attachments.length > 0) {
      const folder = currentLabel || currentFolder;
      try {
        setProgressTask({ label: "Adjuntando archivos para reenviar...", pct: 45 });
        const loaded: { filename: string; content_base64: string; content_type: string; size: number }[] = [];
        for (const att of mail.attachments) {
          if (att.is_dangerous) continue;
          const data = await fetchAttachmentData(folder, mail.uid, att.filename);
          loaded.push({
            filename: data.filename,
            content_base64: data.base64_data,
            content_type: data.content_type || "application/octet-stream",
            size: data.size_bytes,
          });
        }
        if (loaded.length > 0) setComposeFiles(loaded);
      } catch (e: any) {
        notify(`Aviso al reenviar adjuntos: ${e}`);
      } finally {
        setProgressTask(null);
      }
    }
  }

  async function handleForwardAsAttachment(mail: EmailRecord) {
    const safeHtmlBody = mail.body_html
      ? sanitizeEmailHtml(mail.body_html)
      : `<pre style="font-family:sans-serif;white-space:pre-wrap;">${textToBasicHtml(mail.body_text || mail.snippet || "")}</pre>`;
    const attListHtml =
      mail.attachments && mail.attachments.length > 0
        ? `<div style="font-size:12px;color:#4b5563;margin-top:4px;"><strong>Adjuntos originales:</strong> ${mail.attachments.map((a) => a.filename).join(", ")}</div>`
        : "";
    const docHtml = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${mail.subject}</title></head><body style="font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#111827;"><div style="border-bottom:1px solid #d1d5db;padding-bottom:12px;margin-bottom:16px;"><h2 style="margin:0 0 8px 0;">${mail.subject}</h2><div style="font-size:13px;color:#4b5563;"><strong>De:</strong> ${mail.from_name} &lt;${mail.from_email}&gt;<br><strong>Para:</strong> ${mail.to_email}<br><strong>Fecha:</strong> ${mail.date_display}</div>${attListHtml}</div>${safeHtmlBody}</body></html>`;
    const bytes = new TextEncoder().encode(docHtml);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin);
    const safeName = `Correo_${(mail.subject || "adjunto").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 36)}.html`;
    const subj = mail.subject.toLowerCase().startsWith("fwd:") ? mail.subject : `Fwd: ${mail.subject}`;
    openNewCompose("", subj, `\nAdjunto el correo original "${mail.subject}".`);
    const files: { filename: string; content_base64: string; content_type: string; size: number }[] = [
      {
        filename: safeName,
        content_base64: b64,
        content_type: "text/html",
        size: bytes.length,
      },
    ];
    if (isTauri() && mail.attachments && mail.attachments.length > 0) {
      const folder = currentLabel || currentFolder;
      try {
        setProgressTask({ label: "Adjuntando archivos del correo original...", pct: 45 });
        for (const att of mail.attachments) {
          if (att.is_dangerous) continue;
          const data = await fetchAttachmentData(folder, mail.uid, att.filename);
          files.push({
            filename: data.filename,
            content_base64: data.base64_data,
            content_type: data.content_type || "application/octet-stream",
            size: data.size_bytes,
          });
        }
      } catch (e: any) {
        notify(`Aviso al adjuntar archivos: ${e}`);
      } finally {
        setProgressTask(null);
      }
    }
    setComposeFiles(files);
  }

  async function handleForwardSelected() {
    if (selectedUids.length === 0) return;
    const targets = emails.filter((m) => selectedUids.includes(m.uid));
    if (targets.length === 0) return;
    if (targets.length === 1) {
      await handleForwardAsAttachment(targets[0]);
      return;
    }
    const folder = currentLabel || currentFolder;
    const files: { filename: string; content_base64: string; content_type: string; size: number }[] = [];
    const summaryLines: string[] = [];
    if (isTauri()) {
      setProgressTask({ label: `Preparando ${targets.length} correos para reenviar...`, pct: 20 });
    }
    try {
      for (let idx = 0; idx < targets.length; idx++) {
        let mail = targets[idx];
        if (isTauri() && !mail.is_full && !fullLoadedRef.current.has(`${folder}:${mail.uid}`)) {
          try {
            mail = await fetchEmailDetail(folder, mail.uid);
          } catch {
            // fallback to cached fields
          }
        }
        const safeHtmlBody = mail.body_html
          ? sanitizeEmailHtml(mail.body_html)
          : `<pre style="font-family:sans-serif;white-space:pre-wrap;">${textToBasicHtml(mail.body_text || mail.snippet || "")}</pre>`;
        const attListHtml =
          mail.attachments && mail.attachments.length > 0
            ? `<div style="font-size:12px;color:#4b5563;margin-top:4px;"><strong>Adjuntos originales:</strong> ${mail.attachments.map((a) => a.filename).join(", ")}</div>`
            : "";
        const docHtml = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${mail.subject}</title></head><body style="font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#111827;"><div style="border-bottom:1px solid #d1d5db;padding-bottom:12px;margin-bottom:16px;"><h2 style="margin:0 0 8px 0;">${mail.subject}</h2><div style="font-size:13px;color:#4b5563;"><strong>De:</strong> ${mail.from_name} &lt;${mail.from_email}&gt;<br><strong>Para:</strong> ${mail.to_email}<br><strong>Fecha:</strong> ${mail.date_display}</div>${attListHtml}</div>${safeHtmlBody}</body></html>`;
        const bytes = new TextEncoder().encode(docHtml);
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        const b64 = btoa(bin);
        const safeName = `Correo_${idx + 1}_${(mail.subject || "adjunto").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 32)}.html`;
        files.push({
          filename: safeName,
          content_base64: b64,
          content_type: "text/html",
          size: bytes.length,
        });
        summaryLines.push(`${idx + 1}. ${mail.subject} (${mail.from_name || mail.from_email})`);
        if (isTauri() && mail.attachments && mail.attachments.length > 0) {
          for (const att of mail.attachments) {
            if (att.is_dangerous) continue;
            try {
              const data = await fetchAttachmentData(folder, mail.uid, att.filename);
              files.push({
                filename: data.filename,
                content_base64: data.base64_data,
                content_type: data.content_type || "application/octet-stream",
                size: data.size_bytes,
              });
            } catch {
              // continue with remaining attachments
            }
          }
        }
        if (isTauri()) {
          setProgressTask({
            label: `Preparando ${idx + 1}/${targets.length} correos...`,
            pct: Math.round(((idx + 1) / targets.length) * 90),
          });
        }
      }
      openNewCompose(
        "",
        `Fwd: ${targets.length} correos reenviados`,
        `\nAdjunto los ${targets.length} correos seleccionados:\n${summaryLines.join("\n")}`
      );
      setComposeFiles(files);
    } finally {
      if (isTauri()) setProgressTask(null);
    }
  }

  const nativeDragRef = useRef<{
    x: number;
    y: number;
    started: boolean;
    ready: { file_path: string; icon_path: string } | null;
  } | null>(null);
  const suppressDragClickRef = useRef(false);

  function startNativeDragPrep(
    e: React.PointerEvent,
    loader: () => Promise<{ file_path: string; icon_path: string }>
  ) {
    if (!isTauri() || e.button !== 0) return;
    const state = {
      x: e.clientX,
      y: e.clientY,
      started: false,
      ready: null as { file_path: string; icon_path: string } | null,
    };
    nativeDragRef.current = state;
    loader()
      .then((res) => {
        if (nativeDragRef.current === state) {
          state.ready = res;
        }
      })
      .catch(() => {});
  }

  function handleNativeDragMove(e: React.PointerEvent) {
    const state = nativeDragRef.current;
    if (!state || state.started || e.buttons !== 1) return;
    if (Math.hypot(e.clientX - state.x, e.clientY - state.y) <= 6) return;
    if (!state.ready) return;
    state.started = true;
    suppressDragClickRef.current = true;
    startDrag({
      item: [state.ready.file_path],
      icon: state.ready.icon_path,
    }).catch((err) => notify(`No se pudo iniciar arrastre: ${err}`));
  }

  function endNativeDrag() {
    nativeDragRef.current = null;
  }

  async function attachEmailToCompose(mail: EmailRecord) {
    const folder = currentLabel || currentFolder;
    let fullMail = mail;
    if (isTauri() && !mail.is_full && !fullLoadedRef.current.has(`${folder}:${mail.uid}`)) {
      try {
        setProgressTask({ label: `Cargando correo "${mail.subject.slice(0, 28)}"...`, pct: 30 });
        fullMail = await fetchEmailDetail(folder, mail.uid);
        fullLoadedRef.current.add(`${folder}:${mail.uid}`);
      } catch {
        // continuar con los datos disponibles
      }
    }
    const safeHtmlBody = fullMail.body_html
      ? sanitizeEmailHtml(fullMail.body_html)
      : `<pre style="font-family:sans-serif;white-space:pre-wrap;">${textToBasicHtml(fullMail.body_text || fullMail.snippet || "")}</pre>`;
    const attListHtml =
      fullMail.attachments && fullMail.attachments.length > 0
        ? `<div style="font-size:12px;color:#4b5563;margin-top:4px;"><strong>Adjuntos originales:</strong> ${fullMail.attachments.map((a) => a.filename).join(", ")}</div>`
        : "";
    const docHtml = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${fullMail.subject}</title></head><body style="font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#111827;"><div style="border-bottom:1px solid #d1d5db;padding-bottom:12px;margin-bottom:16px;"><h2 style="margin:0 0 8px 0;">${fullMail.subject}</h2><div style="font-size:13px;color:#4b5563;"><strong>De:</strong> ${fullMail.from_name} &lt;${fullMail.from_email}&gt;<br><strong>Para:</strong> ${fullMail.to_email}<br><strong>Fecha:</strong> ${fullMail.date_display}</div>${attListHtml}</div>${safeHtmlBody}</body></html>`;
    const bytes = new TextEncoder().encode(docHtml);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin);
    const safeName = `Correo_${(fullMail.subject || "adjunto").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 36)}.html`;
    const newFiles: { filename: string; content_base64: string; content_type: string; size: number }[] = [
      {
        filename: safeName,
        content_base64: b64,
        content_type: "text/html",
        size: bytes.length,
      },
    ];
    if (isTauri() && fullMail.attachments && fullMail.attachments.length > 0) {
      try {
        setProgressTask({ label: "Adjuntando archivos del correo arrastrado...", pct: 60 });
        for (const att of fullMail.attachments) {
          if (att.is_dangerous) continue;
          const data = await fetchAttachmentData(folder, fullMail.uid, att.filename);
          newFiles.push({
            filename: data.filename,
            content_base64: data.base64_data,
            content_type: data.content_type || "application/octet-stream",
            size: data.size_bytes,
          });
        }
      } catch (e: any) {
        notify(`Aviso al adjuntar archivos: ${e}`);
      }
    }
    setProgressTask(null);
    setComposeFiles((prev) => {
      const merged = [...prev];
      for (const nf of newFiles) {
        if (!merged.some((p) => p.filename === nf.filename && p.size === nf.size)) {
          merged.push(nf);
        }
      }
      return merged;
    });
    notify(`📎 Correo "${fullMail.subject}" adjuntado`);
  }

  async function handleMarkAsSpam(mail: EmailRecord) {
    setEmails((prev) => prev.filter((x) => x.uid !== mail.uid));
    if (selectedUid === mail.uid) {
      setReadingFullSafe(false);
    }
    if (isTauri()) {
      setProgressTask({ label: "Marcando como Spam en Gmail...", pct: 60 });
      try {
        await moveEmailToLabel(currentLabel || currentFolder, mail.uid, "spam");
        getUnreadCounts().then(setUnreadCounts).catch(() => {});
      } catch (e: any) {
        notify(`Error marcando como Spam: ${e}`);
      } finally {
        setTimeout(() => setProgressTask(null), 600);
      }
    }
    notify("🚫 Correo marcado como Spam");
  }

  function getDraggedUids(e: React.DragEvent): number[] {
    try {
      const rawBatch = e.dataTransfer.getData("application/x-putruele-uids");
      if (rawBatch) {
        const parsed = JSON.parse(rawBatch);
        if (Array.isArray(parsed)) {
          const valid = parsed.map(Number).filter((n) => Number.isFinite(n) && n !== 0);
          if (valid.length > 0) return Array.from(new Set(valid));
        }
      }
    } catch {}
    const single = Number(e.dataTransfer.getData("text/plain"));
    return Number.isFinite(single) && single !== 0 ? [single] : [];
  }

  async function handleMoveUidsToLabel(rawUids: number[], labelId: string, clearSelection = true) {
    const sourceFolder = currentLabel || currentFolder;
    const isSameInbox =
      (sourceFolder.toLowerCase() === "inbox" && labelId.toLowerCase() === "inbox");
    if (sourceFolder === labelId || isSameInbox) {
      return;
    }
    const uids = Array.from(new Set(rawUids.filter((u) => u > 0)));
    const skippedDrafts = rawUids.filter((u) => u < 0).length;
    if (uids.length === 0) {
      if (skippedDrafts > 0) {
        notify("Los borradores locales no se pueden mover a carpetas/etiquetas");
      }
      return;
    }
    if (isTauri() && (offlineMode || !navigator.onLine)) {
      notify("Necesitás conexión (salí de Modo Offline) para mover correos");
      return;
    }
    const displayTarget =
      labelId.toLowerCase() === "inbox"
        ? "Recibidos"
        : labelId === "spam"
        ? "Spam"
        : labelId === "archived"
        ? "Archivados"
        : labels.find((l) => l.id === labelId)?.name || labelId;
    const uidSet = new Set(uids);
    const affectedReminders = mailReminders.filter(
      (r) => r.folder === sourceFolder && uidSet.has(r.uid)
    ).length;

    setShowBulkMoveMenu(false);
    if (isTauri()) {
      setProgressTask({
        label:
          uids.length === 1
            ? `Moviendo correo a "${displayTarget}"...`
            : `Moviendo ${uids.length} correos a "${displayTarget}"...`,
        pct: 60,
      });
      try {
        await moveEmailsToLabelBatch(sourceFolder, uids, labelId);
        setEmails((prev) => prev.filter((x) => !uidSet.has(x.uid)));
        if (clearSelection) {
          setSelectedUids((prev) => prev.filter((u) => !uidSet.has(u)));
        }
        if (selectedUid !== null && uidSet.has(selectedUid)) {
          setReadingFullSafe(false);
        }
        getUnreadCounts().then(setUnreadCounts).catch(() => {});
        syncFolder(labelId, config.sync_limit ?? 100).catch(() => {});
      } catch (e: any) {
        notify(`Error moviendo a "${displayTarget}": ${e}`);
        setProgressTask(null);
        return;
      }
      setTimeout(() => setProgressTask(null), 800);
    } else {
      setEmails((prev) => prev.filter((x) => !uidSet.has(x.uid)));
      if (clearSelection) {
        setSelectedUids((prev) => prev.filter((u) => !uidSet.has(u)));
      }
      if (selectedUid !== null && uidSet.has(selectedUid)) {
        setReadingFullSafe(false);
      }
    }
    const baseMsg =
      uids.length === 1
        ? `✓ 1 correo movido a "${displayTarget}"`
        : `✓ ${uids.length} correos movidos a "${displayTarget}"`;
    const draftNote = skippedDrafts > 0 ? ` (${skippedDrafts} borrador/es omitido/s)` : "";
    const remNote =
      affectedReminders > 0
        ? ` • ${affectedReminders} recordatorio(s) quedaron en la carpeta anterior`
        : "";
    notify(`${baseMsg}${draftNote}${remNote}`);
  }

  async function handleCreateLabel() {
    const clean = newLabelName.trim();
    if (!clean) return;
    if (isTauri()) {
      try {
        setProgressTask({ label: `Creando etiqueta "${clean}" en Gmail...`, pct: 60 });
        await createGmailLabel(clean);
      } catch (e: any) {
        notify(`Error creando etiqueta: ${e}`);
        setProgressTask(null);
        return;
      }
    }
    setLabels((prev) => [...prev, { id: clean, name: clean, color: "#16a34a", synced: true }]);
    setNewLabelName("");
    setShowNewLabel(false);
    setTimeout(() => setProgressTask(null), 800);
    notify(`✓ Etiqueta "${clean}" creada en Gmail`);
  }

  async function toggleOfflineMode() {
    if (offlinePrepPct !== null) {
      offlineCancelRef.current = true;
      setOfflinePrepStep("Cancelando preparación...");
      return;
    }
    if (offlineMode) {
      setOfflineMode(false);
      try { localStorage.removeItem("pm_offline_mode"); } catch {}
      notify("🌐 En línea nuevamente. Sincronizando...");
      if (navigator.onLine) {
        await flushOutboxQueue();
        handleSync();
      }
      return;
    }

    if (!navigator.onLine) {
      setOfflineMode(true);
      try { localStorage.setItem("pm_offline_mode", "1"); } catch {}
      notify("✈️ Modo Offline activado (usando caché local)");
      return;
    }

    // Advertir antes de preparar últimos 3 meses (90 días)
    const offlineWarnMsg =
      "Se descargarán los últimos 90 días de Recibidos y Enviados para trabajar sin internet.\n\n" +
      "Este proceso puede demorar varios minutos. No cierres Putruele Mail hasta que llegue al 100%.";
    const confirmed = isTauri()
      ? await confirmDialog(offlineWarnMsg, {
          title: "Activar Modo Sin Conexión (Offline)",
          kind: "info",
          okLabel: "Comenzar descarga",
          cancelLabel: "Cancelar",
        })
      : window.confirm(offlineWarnMsg);
    if (!confirmed) return;

    offlineCancelRef.current = false;
    const cutoffSec = Math.floor(Date.now() / 1000) - 90 * 86400;
    const abortOfflinePrep = () => {
      setOfflinePrepPct(null);
      setOfflinePrepStep("");
      notify("Preparación de Modo Offline cancelada");
    };
    try {
      setOfflinePrepPct(5);
      setOfflinePrepStep("Sincronizando Recibidos (3 meses)...");
      let inboxList: EmailRecord[] = [];
      let sentList: EmailRecord[] = [];
      if (isTauri()) {
        inboxList = await syncFolder("inbox", 500);
        if (offlineCancelRef.current) return abortOfflinePrep();
        setOfflinePrepPct(20);
        setOfflinePrepStep("Sincronizando Enviados (3 meses)...");
        sentList = await syncFolder("sent", 300);
        if (offlineCancelRef.current) return abortOfflinePrep();
        setOfflinePrepPct(35);
        setOfflinePrepStep("Actualizando etiquetas...");
        try {
          const syncedLabels = await syncLabels();
          setLabels(syncedLabels);
        } catch {
          // continuar aunque falle etiquetas
        }
        if (offlineCancelRef.current) return abortOfflinePrep();

        const recentInbox = inboxList.filter((m) => (m.timestamp || 0) >= cutoffSec);
        const recentSent = sentList.filter((m) => (m.timestamp || 0) >= cutoffSec);
        const toFetchBodies: { folder: string; mail: EmailRecord }[] = [
          ...recentInbox.map((mail) => ({ folder: "inbox", mail })),
          ...recentSent.map((mail) => ({ folder: "sent", mail })),
        ];
        const missingBodies = toFetchBodies.filter(
          (x) => !x.mail.body_html && !x.mail.body_text
        );
        const totalBodies = missingBodies.length || 1;
        for (let i = 0; i < missingBodies.length; i++) {
          if (offlineCancelRef.current) return abortOfflinePrep();
          const { folder, mail } = missingBodies[i];
          setOfflinePrepPct(35 + Math.round(((i + 1) / totalBodies) * 40));
          setOfflinePrepStep(`Descargando cuerpos (${i + 1}/${missingBodies.length})...`);
          try {
            await fetchEmailDetail(folder, mail.uid);
          } catch {
            // ignorar fallo individual
          }
        }

        const withAtts = toFetchBodies.filter((x) => x.mail.attachments && x.mail.attachments.length > 0);
        const totalAtts = withAtts.length || 1;
        for (let i = 0; i < withAtts.length; i++) {
          if (offlineCancelRef.current) return abortOfflinePrep();
          const { folder, mail } = withAtts[i];
          setOfflinePrepPct(75 + Math.round(((i + 1) / totalAtts) * 23));
          setOfflinePrepStep(`Descargando adjuntos (${i + 1}/${withAtts.length})...`);
          for (const att of mail.attachments) {
            if (offlineCancelRef.current) return abortOfflinePrep();
            try {
              await fetchAttachmentData(folder, mail.uid, att.filename);
            } catch {
              // ignorar adjunto individual
            }
          }
        }
      }

      if (offlineCancelRef.current) return abortOfflinePrep();
      setOfflinePrepPct(100);
      setOfflinePrepStep("¡Listo para trabajar sin conexión!");
      setOfflineMode(true);
      try { localStorage.setItem("pm_offline_mode", "1"); } catch {}
      notify("✈️ Modo Offline listo: últimos 3 meses guardados en tu PC");
      setTimeout(() => {
        setOfflinePrepPct(null);
        setOfflinePrepStep("");
      }, 1200);
    } catch (e: any) {
      setOfflinePrepPct(null);
      setOfflinePrepStep("");
      notify(`Error preparando Modo Offline: ${e}`);
    }
  }

  function clearAndCloseComposeOnly() {
    setActiveDraftId(null);
    setComposeTo("");
    setComposeCc("");
    setComposeBcc("");
    setComposeSubject("");
    setComposeBody("");
    setComposeBodyHtml("");
    composeInitialHtmlRef.current = "";
    composeSeedRef.current += 1;
    setComposeSeed(composeSeedRef.current);
    setComposeFiles([]);
    setComposeIsReplyAll(false);
    setComposeOpen(false);
  }

  function restoreComposeFromSnapshot(ps: {
    req: {
      to: string;
      cc: string;
      bcc: string;
      subject: string;
      smtp_account_id?: string;
    };
    draftId: number | null;
    rawBody: string;
    rawHtml: string;
    files: typeof composeFiles;
  }) {
    setActiveDraftId(ps.draftId);
    setComposeTo(ps.req.to);
    setComposeCc(ps.req.cc);
    setComposeBcc(ps.req.bcc);
    if (ps.req.cc) setShowCc(true);
    if (ps.req.bcc) setShowBcc(true);
    setComposeSmtpAccountId(ps.req.smtp_account_id || "");
    setComposeSubject(ps.req.subject === "(Sin asunto)" ? "" : ps.req.subject);
    setComposeBody(ps.rawBody);
    composeInitialHtmlRef.current = "";
    setComposeBodyHtml(ps.rawHtml);
    composeSeedRef.current += 1;
    setComposeSeed(composeSeedRef.current);
    setComposeFiles(ps.files);
    setComposeMin(false);
    setComposeOpen(true);
  }

  function findInvalidRecipient(raw: string): string | null {
    const parts = raw
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const simpleEmailRe = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
    const namedEmailRe = /^[^<>]+<\s*([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)\s*>$/;
    for (const part of parts) {
      if (simpleEmailRe.test(part)) continue;
      const m = part.match(namedEmailRe);
      if (m && simpleEmailRe.test(m[1])) continue;
      return part;
    }
    return null;
  }

  async function executePendingSend(
    req: {
      to: string;
      cc: string;
      bcc: string;
      subject: string;
      body: string;
      body_html?: string;
      attachments: { filename: string; content_base64: string; content_type: string }[];
      smtp_account_id?: string;
    },
    snapshot: {
      draftId: number | null;
      rawBody: string;
      rawHtml: string;
      files: typeof composeFiles;
    }
  ) {
    const removeDraftIfAny = () => {
      if (snapshot.draftId !== null) {
        setLocalDrafts((prev) => prev.filter((d) => d.id !== snapshot.draftId));
      }
    };

    const ensureDraftSaved = () => {
      if (snapshot.draftId === null) return;
      const draftRec: LocalDraft = {
        id: snapshot.draftId,
        to: req.to,
        cc: req.cc,
        bcc: req.bcc,
        subject: req.subject === "(Sin asunto)" ? "" : req.subject,
        body: snapshot.rawBody,
        bodyHtml: snapshot.rawHtml,
        files: snapshot.files,
        updatedAt: Math.floor(Date.now() / 1000),
      };
      setLocalDrafts((prev) => {
        const exists = prev.some((d) => d.id === draftRec.id);
        return exists ? prev.map((d) => (d.id === draftRec.id ? draftRec : d)) : [draftRec, ...prev];
      });
    };

    if (offlineMode || !navigator.onLine) {
      const item: OutboxItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        req,
        created_at: Math.floor(Date.now() / 1000),
      };
      if (isTauri()) {
        await enqueueOutbox(item).catch(() => {});
      }
      setOutboxItems((prev) => [...prev, item]);
      removeDraftIfAny();
      notify("📤 Sin conexión: correo guardado en Bandeja de Salida. Se enviará al reconectar.");
      return;
    }

    sendingRef.current = true;
    lastActivityRef.current = Date.now();
    setSending(true);
    setProgressTask({ label: `Enviando por ${config.smtp_host} (${config.smtp_port})...`, pct: 45 });
    try {
      if (isTauri()) {
        await sendEmail(req);
      }
      removeDraftIfAny();
      setProgressTask({ label: "Guardando copia en [Gmail]/Enviados...", pct: 100 });
      loadLocalContacts().then(setContacts).catch(() => {});
      notify("✓ Enviado por Allytech SMTP y guardado en [Gmail]/Enviados");
    } catch (e: any) {
      const msg = String(e || "");
      const looksNetworkError =
        !navigator.onLine ||
        /network|timeout|dns|connection|timed out|failed to lookup|refused|unreachable|os error/i.test(msg);
      if (looksNetworkError) {
        const item: OutboxItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          req,
          created_at: Math.floor(Date.now() / 1000),
        };
        if (isTauri()) {
          await enqueueOutbox(item).catch(() => {});
        }
        setOutboxItems((prev) => [...prev, item]);
        removeDraftIfAny();
        notify("📤 Corte de red: correo guardado en Bandeja de Salida para reenvío automático.");
      } else {
        // Error real (destinatario inválido, rechazo SMTP, auth, etc.): conservar el borrador intacto
        ensureDraftSaved();
        const reopened = !composeOpenRef.current;
        if (reopened) {
          restoreComposeFromSnapshot({ req, ...snapshot });
        }
        const alertMsg = reopened
          ? `No se pudo enviar el correo.\n\nMotivo: ${msg}\n\nEl mensaje se volvió a abrir con todo su contenido y adjuntos intactos para que lo corrijas.`
          : `No se pudo enviar el correo.\n\nMotivo: ${msg}\n\nEl mensaje quedó guardado en Borradores con todos sus destinatarios y adjuntos intactos.`;
        notify(`Error enviando: ${msg}`);
        if (isTauri()) {
          await confirmDialog(alertMsg, {
            title: "No se pudo enviar el correo",
            kind: "error",
            okLabel: "Entendido",
            cancelLabel: "Cerrar",
          }).catch(() => {});
        } else {
          window.alert(alertMsg);
        }
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
      setTimeout(() => {
        if (!syncingRef.current) setProgressTask(null);
      }, 1500);
    }
  }

  function cancelPendingSend() {
    if (pendingSendTimerRef.current) {
      window.clearInterval(pendingSendTimerRef.current);
      pendingSendTimerRef.current = null;
    }
    if (!pendingSend) return;
    const ps = pendingSend;
    setPendingSend(null);
    restoreComposeFromSnapshot(ps);
    notify("✓ Envío cancelado — podés editar tu correo");
  }

  async function validateComposeRecipients(): Promise<boolean> {
    const splitReal = (raw: string) =>
      raw
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter(Boolean);
    const hasAny =
      splitReal(composeTo).length > 0 ||
      splitReal(composeCc).length > 0 ||
      splitReal(composeBcc).length > 0;
    if (!hasAny) {
      notify("Ingresá al menos un destinatario válido (Para, CC o CCO)");
      return false;
    }
    const checks: Array<[string, string, string]> = [
      [composeTo, "Para", "Destinatario inválido"],
      [composeCc, "CC", "CC inválido"],
      [composeBcc, "CCO", "CCO inválido"],
    ];
    for (const [val, label, title] of checks) {
      if (!val.trim()) continue;
      const bad = findInvalidRecipient(val);
      if (bad) {
        const msg = `Dirección inválida en "${label}":\n${bad}\n\nSepará múltiples correos con coma (,) o punto y coma (;).`;
        if (isTauri()) {
          await confirmDialog(msg, { title, kind: "warning", okLabel: "Corregir", cancelLabel: "Cerrar" }).catch(() => {});
        } else {
          window.alert(msg);
        }
        return false;
      }
    }
    return true;
  }

  async function handleScheduleSend(scheduledAtSec: number) {
    if (!(await validateComposeRecipients())) return;
    const plainText = composeEditorRef.current ? composeEditorRef.current.innerText : composeBody;
    const htmlBody = composeEditorRef.current ? composeEditorRef.current.innerHTML : composeBodyHtml;
    const req = {
      to: composeTo.trim(),
      cc: composeCc.trim(),
      bcc: composeBcc.trim(),
      subject: composeSubject.trim() || "(Sin asunto)",
      body: plainText,
      body_html: htmlBody || undefined,
      attachments: composeFiles.map((f) => ({
        filename: f.filename,
        content_base64: f.content_base64,
        content_type: f.content_type,
      })),
      smtp_account_id: composeSmtpAccountId || undefined,
    };
    const item: ScheduledItem = {
      id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      req,
      scheduled_at: scheduledAtSec,
      created_at: Math.floor(Date.now() / 1000),
    };
    if (isTauri()) {
      const updated = await enqueueScheduled(item);
      setScheduledItems(updated);
    } else {
      setScheduledItems((prev) => [...prev, item].sort((a, b) => a.scheduled_at - b.scheduled_at));
    }
    discardActiveDraft();
    setComposeIsReplyAll(false);
    setComposeOpen(false);
    setShowScheduleMenu(false);
    setShowCustomScheduleModal(false);
    const whenStr = formatLocalDateTime(scheduledAtSec, "", true);
    notify(`⏰ Correo programado para ${whenStr} (recordá tener la app abierta a esa hora)`);
  }

  async function handleSend() {
    if (pendingSend) {
      notify("Esperá a que termine la cuenta regresiva del envío actual (o cancelalo) antes de enviar otro correo.");
      return;
    }
    if (!(await validateComposeRecipients())) return;
    if (!composeSubject.trim()) {
      const ok = isTauri()
        ? await confirmDialog("El correo no tiene asunto.\n\n¿Querés enviarlo igual?", {
            title: "Correo sin asunto",
            kind: "warning",
            okLabel: "Enviar igual",
            cancelLabel: "Cancelar",
          })
        : window.confirm("⚠️ El correo no tiene asunto.\n\n¿Querés enviarlo igual?");
      if (!ok) return;
    }
    const allRecipients = `${composeTo};${composeCc};${composeBcc}`
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter((s) => s.includes("@"));
    if (composeIsReplyAll && allRecipients.length >= 2) {
      const previewList = allRecipients.slice(0, 6).join(", ") + (allRecipients.length > 6 ? ` y ${allRecipients.length - 6} más` : "");
      const msg = `Estás respondiendo A TODOS (${allRecipients.length} destinatarios):\n\n${previewList}\n\n¿Confirmás enviarlo a todos?`;
      const ok = isTauri()
        ? await confirmDialog(msg, {
            title: "Responder a todos",
            kind: "warning",
            okLabel: "Enviar a todos",
            cancelLabel: "Cancelar",
          })
        : window.confirm(`⚠️ Atención: ${msg}`);
      if (!ok) return;
    }
    const plainText = composeEditorRef.current ? composeEditorRef.current.innerText : composeBody;
    const htmlBody = composeEditorRef.current ? composeEditorRef.current.innerHTML : composeBodyHtml;
    const req = {
      to: composeTo.trim(),
      cc: composeCc.trim(),
      bcc: composeBcc.trim(),
      subject: composeSubject.trim() || "(Sin asunto)",
      body: plainText,
      body_html: htmlBody || undefined,
      attachments: composeFiles.map((f) => ({
        filename: f.filename,
        content_base64: f.content_base64,
        content_type: f.content_type,
      })),
      smtp_account_id: composeSmtpAccountId || undefined,
    };
    const snapshotFiles = [...composeFiles];
    const draftIdSnapshot = activeDraftId ?? Date.now();
    // Asegurar que el borrador quede persistido durante los 5s de cuenta regresiva (solo se borra tras envío OK o Outbox)
    const draftRec: LocalDraft = {
      id: draftIdSnapshot,
      to: req.to,
      cc: req.cc,
      bcc: req.bcc,
      subject: req.subject === "(Sin asunto)" ? "" : req.subject,
      body: plainText,
      bodyHtml: htmlBody,
      files: snapshotFiles,
      updatedAt: Math.floor(Date.now() / 1000),
    };
    setLocalDrafts((prev) => {
      const exists = prev.some((d) => d.id === draftIdSnapshot);
      return exists ? prev.map((d) => (d.id === draftIdSnapshot ? draftRec : d)) : [draftRec, ...prev];
    });
    const snapshot = {
      draftId: draftIdSnapshot,
      rawBody: plainText,
      rawHtml: htmlBody,
      files: snapshotFiles,
    };
    clearAndCloseComposeOnly();
    setPendingSend({ req, ...snapshot, secondsLeft: 5 });
    let secs = 5;
    pendingSendTimerRef.current = window.setInterval(() => {
      secs -= 1;
      if (secs <= 0) {
        if (pendingSendTimerRef.current) {
          window.clearInterval(pendingSendTimerRef.current);
          pendingSendTimerRef.current = null;
        }
        setPendingSend(null);
        executePendingSend(req, snapshot);
      } else {
        setPendingSend((cur) => (cur ? { ...cur, secondsLeft: secs } : null));
      }
    }, 1000);
  }

  function handleAttachFiles(fileList: FileList | null) {
    if (!fileList) return;
    Array.from(fileList).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const b64 = res.includes(",") ? res.split(",")[1] : res;
        setComposeFiles((prev) => {
          if (prev.some((p) => p.filename === file.name && p.size === file.size)) {
            return prev;
          }
          return [
            ...prev,
            {
              filename: file.name,
              content_base64: b64,
              content_type: file.type || "application/octet-stream",
              size: file.size,
            },
          ];
        });
      };
      reader.readAsDataURL(file);
    });
  }

  async function openSideApp(app: "calendar" | "contacts" | "tasks") {
    if (app === "calendar") {
      if (isTauri()) {
        openGoogleCalendarWindow().catch((e) => notify(`Error abriendo Google Calendar: ${e}`));
      } else {
        window.open("https://calendar.google.com", "_blank");
      }
      return;
    }
    if (sideApp === app) {
      setSideApp(null);
      return;
    }
    setSideApp(app);
    if (!isTauri()) return;
    try {
      if (app === "contacts") {
        setContacts(await getGoogleContacts());
        loadContactGroups().then(setContactGroups).catch(() => {});
      }
      if (app === "tasks") setTasks(await getGoogleTasks());
    } catch (e) {
      console.error(e);
    }
  }

  function exportEml(mail: EmailRecord) {
    const eml = [
      `From: ${mail.from_name} <${mail.from_email}>`,
      `To: ${mail.to_email}`,
      `Subject: ${mail.subject}`,
      `Date: ${mail.date_display}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=UTF-8`,
      ``,
      mail.body_text,
    ].join("\r\n");
    const blob = new Blob([eml], { type: "message/rfc822" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${mail.subject.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40)}.eml`;
    a.click();
    URL.revokeObjectURL(url);
    notify("✓ Guardado en formato .eml");
  }

  return (
    <div
      className="h-screen flex flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]"
      onClick={() => {
        setCtxMenu(null);
        setShowSelectMenu(false);
        setShowViewMenu(false);
        setShowSortMenu(false);
        setLabelMenuId(null);
      }}
    >
      {/* PRO STARTUP SPLASH & FIRST-TIME WINDOWS-STYLE CIRCULAR SYNC */}
      {(splashStage !== "hidden" || initialSyncState) && (() => {
        const isLightSplash = isLightTheme(activeTheme);
        const s1 = isLightSplash ? "#7e22ce" : "#a855f7";
        const s2 = isLightSplash ? "#0284c7" : "#38bdf8";
        const s3 = isLightSplash ? "#16a34a" : "#22c55e";
        const centerDot = isLightSplash ? "#7e22ce" : "#ffffff";
        return (
        <div
          className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[var(--background)] transition-all duration-500 ${
            !initialSyncState && splashStage === "fading" ? "opacity-0 scale-105 pointer-events-none" : "opacity-100 scale-100"
          }`}
        >
          <div className="relative flex flex-col items-center gap-3">
            <div className="relative w-80 h-80 flex items-center justify-center">
              <SplashConstellationCanvas isLight={isLightSplash} isSync={Boolean(initialSyncState)} />
              {initialSyncState && (
                <svg className="absolute w-32 h-32 -rotate-90 z-[4] pointer-events-none" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="44" stroke="var(--border)" strokeWidth="4" fill="none" />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    stroke="url(#syncGrad)"
                    strokeWidth="4"
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={276}
                    strokeDashoffset={276 - (276 * initialSyncState.pct) / 100}
                    className="transition-all duration-500"
                  />
                  <defs>
                    <linearGradient id="syncGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor={s1} />
                      <stop offset="50%" stopColor={s2} />
                      <stop offset="100%" stopColor={s3} />
                    </linearGradient>
                  </defs>
                </svg>
              )}
              <div
                className="relative z-[5] w-20 h-20 rounded-2xl border shadow-2xl flex flex-col items-center justify-center backdrop-blur-md"
                style={{
                  background: isLightSplash ? "rgba(255,255,255,0.92)" : "rgba(11,17,29,0.88)",
                  borderColor: isLightSplash ? "rgba(126,34,206,0.28)" : "rgba(168,85,247,0.38)",
                  boxShadow: isLightSplash
                    ? "0 18px 40px rgba(15,23,42,0.14), 0 0 28px rgba(126,34,206,0.12)"
                    : "0 20px 45px rgba(0,0,0,0.72), 0 0 32px rgba(168,85,247,0.22)",
                  animation: "splashPop 0.65s cubic-bezier(0.22, 1, 0.36, 1) both",
                }}
              >
                <svg className={initialSyncState ? "w-9 h-9" : "w-11 h-11"} viewBox="0 0 24 24" fill="none">
                  <defs>
                    <linearGradient id="splashEnvGrad" x1="2" y1="5" x2="22" y2="19" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor={s1} />
                      <stop offset="55%" stopColor={s2} />
                      <stop offset="100%" stopColor={s3} />
                    </linearGradient>
                  </defs>
                  <rect
                    x="2.5"
                    y="5"
                    width="19"
                    height="14"
                    rx="3"
                    fill="url(#splashEnvGrad)"
                    fillOpacity={isLightSplash ? 0.12 : 0.16}
                    stroke="url(#splashEnvGrad)"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M3.5 6.5L12 13.2L20.5 6.5"
                    stroke="url(#splashEnvGrad)"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="12" cy="13.2" r="1.4" fill={centerDot} />
                </svg>
                {initialSyncState && (
                  <span className="text-[11px] font-bold font-mono text-[var(--primary)] leading-none mt-0.5">
                    {initialSyncState.pct}%
                  </span>
                )}
              </div>
            </div>
            <div
              className="text-center space-y-1.5 -mt-3"
              style={{ animation: "splashFadeUp 0.6s ease-out 0.2s both" }}
            >
              <div className="text-xl font-bold tracking-tight text-[var(--foreground)]">
                Putruele Mail
              </div>
              <div className="text-xs text-[var(--muted-foreground)] tracking-wide">
                {initialSyncState ? initialSyncState.step : `${companyName} • Cliente Corporativo`}
              </div>
            </div>
            {initialSyncState ? (
              <div className="flex flex-col items-center gap-3 mt-1">
                <div className="w-60 h-1.5 rounded-full bg-[var(--border)] overflow-hidden relative">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 via-purple-500 to-emerald-400 transition-all duration-500 relative overflow-hidden"
                    style={{ width: `${Math.max(8, initialSyncState.pct)}%` }}
                  >
                    <div
                      className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                      style={{ animation: "syncShimmer 1.3s ease-in-out infinite" }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    syncSeqRef.current++;
                    setInitialSyncState(null);
                    setSyncing(false);
                    setSettingsTab("sync");
                    setShowSettings(true);
                  }}
                  className="px-3 py-1 rounded-full bg-[var(--card)]/80 border border-[var(--border)] hover:border-[var(--primary)] text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer transition"
                  title="Si elegiste 1 año o más en una cuenta muy grande, podés bajar el período a 3 meses"
                >
                  ⚙️ ¿Tarda mucho? Cambiar período
                </button>
              </div>
            ) : (
              <div
                className="w-48 h-1 rounded-full bg-[var(--border)] overflow-hidden mt-1"
                style={{ animation: "splashFadeUp 0.5s ease-out 0.35s both" }}
              >
                <div
                  className="h-full w-1/2 rounded-full bg-gradient-to-r from-purple-500 via-sky-400 to-emerald-400"
                  style={{ animation: "splashBar 1.1s ease-in-out infinite" }}
                />
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* HEADER */}
      <header className="relative z-[45] px-3 py-2 flex items-center justify-between gap-3 shrink-0">
        {headerFlowEnabled && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
            <HeaderSyncFlowCanvas
              active={syncing || Boolean(progressTask) || Boolean(bgStatus) || loadingMailDetail}
              theme={activeTheme}
            />
          </div>
        )}
        <div className="relative z-[1] flex items-center gap-2.5 shrink-0">
          {/* Gmail SVG */}
          <svg className="w-7 h-7 shrink-0" viewBox="0 0 24 24" fill="none">
            <path d="M2 6.5V18a2 2 0 002 2h3V11.5L2 7.8V6.5z" fill="#4285F4" />
            <path d="M22 6.5V18a2 2 0 01-2 2h-3V11.5l5-3.7V6.5z" fill="#34A853" />
            <path d="M17 11.5V20h-10v-8.5l5 3.7 5-3.7z" fill="#FBBC05" opacity="0.15" />
            <path d="M22 6.5L12 13.8 2 6.5A2 2 0 014 4h.5L12 9.5 19.5 4H20a2 2 0 012 2.5z" fill="#EA4335" />
          </svg>
          <span className="h-6 w-px bg-[var(--border)]" />
          {/* Logo U2 Putruele Hnos */}
          {(() => {
            const isWorking = syncing || Boolean(progressTask) || Boolean(bgStatus) || loadingMailDetail;
            return (
              <div
                className="flex items-center gap-2"
                title={isWorking ? progressTask?.label || bgStatus || "Trabajando..." : companyName}
              >
                <div className="relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
                  {isWorking && (
                    <div
                      className="absolute inset-0 rounded-xl p-[2px]"
                      style={{
                        background: "conic-gradient(from 0deg, #9333ea, #22c55e, #3b82f6, rgba(147,51,234,0.15) 75%)",
                        animation: "logoOrbitSpin 1.15s linear infinite",
                      }}
                    />
                  )}
                  <div
                    className={`relative w-full h-full rounded-[10px] flex items-center justify-center transition-all ${
                      isWorking ? "scale-[0.88] bg-[var(--card)] shadow-inner" : ""
                    }`}
                    style={
                      isWorking
                        ? undefined
                        : { background: "rgba(126,34,206,0.08)", border: "1px solid rgba(126,34,206,0.24)" }
                    }
                  >
                    <svg
                      className="w-5 h-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      style={isWorking ? { animation: "logoBreath 1.4s ease-in-out infinite" } : undefined}
                    >
                      <path d="M7 19V6.5H11.5C13.8 6.5 15.2 7.8 15.2 9.8C15.2 11.8 13.8 13.2 11.5 13.2H7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M16.5 6.5C16.5 5 17.7 4 19.2 4C19.2 5.5 18 6.5 16.5 6.5Z" fill="#16a34a" fillOpacity="0.35" stroke="#16a34a" strokeWidth="1.1" />
                      <circle cx="15.2" cy="14.2" r="1.7" fill="#7e22ce" fillOpacity="0.22" stroke="#7e22ce" strokeWidth="1.2" />
                      <circle cx="18.6" cy="14.2" r="1.7" fill="#7e22ce" fillOpacity="0.22" stroke="#7e22ce" strokeWidth="1.2" />
                      <circle cx="16.9" cy="17.2" r="1.7" fill="#7e22ce" fillOpacity="0.3" stroke="#7e22ce" strokeWidth="1.2" />
                    </svg>
                  </div>
                  {isWorking && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-[var(--background)]" />
                    </span>
                  )}
                </div>
                <div className="leading-tight min-w-0">
                  <div className="text-sm font-semibold flex items-center gap-1.5">
                    <span className="truncate">{companyName}</span>
                    {isWorking && (
                      <span className="hidden 2xl:inline text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-purple-500/15 text-purple-400 animate-pulse">
                        Sincronizando
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)] max-w-[140px] 2xl:max-w-none truncate">{config.smtp_email || "Configurar SMTP"}</div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Search Bar */}
        <div ref={searchContainerRef} className="flex-1 min-w-[180px] max-w-2xl relative z-[1]">
          <div className={`flex items-center bg-[var(--input-bg,var(--card))] border rounded-full px-3 py-1.5 2xl:px-3.5 2xl:py-2 transition ${showAdvSearch || hasActiveAdvFilters ? "border-[var(--primary)] ring-1 ring-[var(--primary)]/30" : "border-[var(--input-border,var(--border))]"}`}>
            <span className={`text-[var(--input-placeholder,var(--muted-foreground))] mr-2 text-sm inline-block transition-transform ${searchTypingAnim ? "anim-mag-pulse text-[var(--primary)]" : ""}`}>🔍</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const v = e.target.value;
                setSearchQuery(v);
                if (searchTypingTimerRef.current) window.clearTimeout(searchTypingTimerRef.current);
                if (v.length > 0) {
                  setSearchTypingAnim(true);
                  searchTypingTimerRef.current = window.setTimeout(() => setSearchTypingAnim(false), 1200);
                } else {
                  setSearchTypingAnim(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") setShowAdvSearch(false);
              }}
              placeholder="Buscar correo"
              className="min-w-0 flex-1 bg-transparent text-sm text-[var(--input-fg,var(--foreground))] placeholder:text-[var(--input-placeholder,var(--muted-foreground))] focus:outline-none"
            />
            {(searchQuery || hasActiveAdvFilters) && (
              <button
                onClick={clearAdvSearch}
                className={`text-xs transition mr-1 cursor-pointer ${
                  hasActiveAdvFilters
                    ? "w-6 h-6 rounded-full bg-red-500/20 hover:bg-red-500/35 text-red-600 dark:text-red-400 border border-red-500/50 flex items-center justify-center font-bold shadow-sm"
                    : "px-1.5 text-[var(--input-placeholder,var(--muted-foreground))] hover:text-[var(--input-fg,var(--foreground))]"
                }`}
                title="Limpiar búsqueda y filtros"
              >
                ✕
              </button>
            )}
            <label
              className={`flex items-center gap-1 text-[11px] px-2 py-0.5 mr-1 rounded-full border cursor-pointer select-none whitespace-nowrap transition ${
                searchInAttachments
                  ? "border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)] font-semibold"
                  : "border-[var(--input-border,var(--border))] text-[var(--input-placeholder,var(--muted-foreground))] hover:text-[var(--input-fg,var(--foreground))]"
              }`}
              title="Buscar también dentro de adjuntos descargados (PDF, Word, Excel, texto)"
            >
              <input
                type="checkbox"
                checked={searchInAttachments}
                onChange={(e) => setSearchInAttachments(e.target.checked)}
                className="accent-[var(--primary)] w-3 h-3"
              />
              <span>
                📎 <span className="hidden 2xl:inline">En adjuntos</span><span className="2xl:hidden">Adj.</span>{searchingAttachments ? "..." : ""}
              </span>
            </label>
            <button
              type="button"
              disabled={searchingServer}
              onClick={handleSearchServer}
              className={`flex items-center gap-1 text-[11px] px-2 py-0.5 mr-1 rounded-full border whitespace-nowrap transition cursor-pointer ${
                searchingServer
                  ? COLOR_THEMES[activeTheme]?.["--input-bg"]
                    ? "border-emerald-600 bg-emerald-500/20 text-emerald-800 font-semibold animate-pulse"
                    : "border-emerald-400 bg-emerald-500/20 text-emerald-400 font-semibold animate-pulse"
                  : COLOR_THEMES[activeTheme]?.["--input-bg"]
                  ? "border-emerald-600/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 font-semibold"
                  : "border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 dark:text-emerald-400 font-semibold"
              }`}
              title="Busca en correos viejos (todos los años) directo en Gmail, incluyendo contenido de Excel, PDF y Word"
            >
              <span>🌐</span>
              <span>
                {searchingServer ? "..." : (
                  <>
                    <span className="hidden 2xl:inline">Mails viejos</span>
                    <span className="2xl:hidden">Viejos</span>
                  </>
                )}
              </span>
            </button>
            <button
              onClick={() => setShowAdvSearch((v) => !v)}
              className={`relative flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition shrink-0 cursor-pointer ${
                hasActiveAdvFilters
                  ? "bg-blue-600 text-white shadow-sm ring-2 ring-amber-400/80 filter-beat"
                  : showAdvSearch
                  ? "bg-blue-600 text-white shadow-sm ring-2 ring-blue-400/40"
                  : "bg-blue-600/90 hover:bg-blue-500 text-white shadow-sm"
              }`}
              title="Desplegar opciones de búsqueda avanzada"
            >
              <span>Filtros</span>
              <svg
                className={`w-3.5 h-3.5 transition-transform duration-200 ${showAdvSearch ? "rotate-180" : ""}`}
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
              </svg>
              {hasActiveAdvFilters && (
                <span className="w-2 h-2 rounded-full bg-amber-300" />
              )}
            </button>
          </div>

          {showAdvSearch && (
            <div className="absolute left-0 right-0 top-full mt-2 z-50 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                <span className="font-semibold text-sm">Búsqueda avanzada</span>
                <button
                  onClick={() => setShowAdvSearch(false)}
                  className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-1.5 py-0.5 rounded"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[var(--muted-foreground)]">De</span>
                  <input
                    type="text"
                    value={advFrom}
                    onChange={(e) => setAdvFrom(e.target.value)}
                    placeholder="Nombre o correo del remitente"
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[var(--muted-foreground)]">Para</span>
                  <input
                    type="text"
                    value={advTo}
                    onChange={(e) => setAdvTo(e.target.value)}
                    placeholder="Destinatario"
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-[var(--muted-foreground)]">Asunto</span>
                  <input
                    type="text"
                    value={advSubject}
                    onChange={(e) => setAdvSubject(e.target.value)}
                    placeholder="Palabras en el asunto"
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[var(--muted-foreground)]">Contiene las palabras</span>
                  <input
                    type="text"
                    value={advHasWords}
                    onChange={(e) => setAdvHasWords(e.target.value)}
                    placeholder="Texto en cuerpo o adjuntos"
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[var(--muted-foreground)]">No contiene</span>
                  <input
                    type="text"
                    value={advNotWords}
                    onChange={(e) => setAdvNotWords(e.target.value)}
                    placeholder="Excluir correos con..."
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[var(--muted-foreground)]">Buscar en</span>
                  <select
                    value={advFolder}
                    onChange={(e) => setAdvFolder(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  >
                    <option value="current">Carpeta actual</option>
                    <option value="all">Todos los correos</option>
                    <option value="inbox">Recibidos</option>
                    <option value="starred">Destacados</option>
                    <option value="sent">Enviados</option>
                    <option value="drafts">Borradores</option>
                    <option value="archived">Archivados</option>
                    <option value="spam">Spam</option>
                    <option value="trash">Papelera</option>
                    {labels.map((l) => (
                      <option key={l.id} value={l.id}>
                        Etiqueta: {l.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[var(--muted-foreground)]">Intervalo de fechas</span>
                  <select
                    value={advDateRange}
                    onChange={(e) => setAdvDateRange(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  >
                    <option value="any">Cualquier fecha</option>
                    <option value="1d">Último día</option>
                    <option value="7d">Últimos 7 días</option>
                    <option value="30d">Último mes</option>
                    <option value="90d">Últimos 3 meses</option>
                    <option value="365d">Último año</option>
                    <option value="custom">Rango personalizado (Desde / Hasta)</option>
                  </select>
                </label>

                {advDateRange === "custom" && (
                  <div className="sm:col-span-2 grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[var(--muted-foreground)]">Desde</span>
                      <input
                        type="date"
                        value={advDateFrom}
                        onChange={(e) => setAdvDateFrom(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[var(--muted-foreground)]">Hasta</span>
                      <input
                        type="date"
                        value={advDateTo}
                        onChange={(e) => setAdvDateTo(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                <label className="flex flex-col gap-1">
                  <span className="text-[var(--muted-foreground)]">Estado</span>
                  <select
                    value={advReadStatus}
                    onChange={(e) => setAdvReadStatus(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  >
                    <option value="all">Todos</option>
                    <option value="unread">Solo no leídos</option>
                    <option value="read">Solo leídos</option>
                    <option value="starred">Solo destacados</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={advHasAttachment}
                    onChange={(e) => setAdvHasAttachment(e.target.checked)}
                    className="rounded accent-[var(--primary)]"
                  />
                  <span>Tiene archivos adjuntos</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={clearAdvSearch}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)]"
                  >
                    Limpiar
                  </button>
                  <button
                    onClick={() => {
                      setCurrentPage(0);
                      setShowAdvSearch(false);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90"
                  >
                    Buscar ({filteredEmails.length})
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Status & Settings */}
        <div className="relative z-[1] flex items-center gap-2 shrink-0">
          {calendarBeacon && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600 text-white text-xs font-bold shadow-lg ring-2 ring-amber-300/80 animate-pulse">
              <span>🚨 📅</span>
              <span className="max-w-[180px] truncate" title={`${calendarBeacon.title} (${calendarBeacon.whenTxt})`}>
                {calendarBeacon.title} • {calendarBeacon.whenTxt}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (calendarBeacon?.id) {
                    dismissedBeaconsRef.current.add(calendarBeacon.id);
                    try {
                      const arr = Array.from(dismissedBeaconsRef.current).slice(-200);
                      localStorage.setItem("pm_dismissed_beacons", JSON.stringify(arr));
                    } catch {}
                  }
                  setCalendarBeacon(null);
                }}
                className="ml-1 px-1.5 py-0.5 rounded-full bg-white/20 hover:bg-white/30 text-[10px] font-extrabold transition cursor-pointer"
                title="Descartar aviso permanentemente"
              >
                ✓ Entendido
              </button>
            </div>
          )}

          <div className="relative group">
            <button
              type="button"
              onClick={toggleOfflineMode}
              className={`flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-semibold transition shadow-sm border cursor-pointer ${
                offlinePrepPct !== null
                  ? "bg-sky-600/15 border-sky-500 text-sky-600 dark:text-sky-300"
                  : offlineMode
                  ? "bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/40"
                  : networkDown
                  ? "bg-red-500/15 border-red-500 text-red-600 dark:text-red-300"
                  : "bg-[var(--card)] border-[var(--border)] hover:border-[var(--primary)] text-[var(--foreground)]"
              }`}
              title={offlinePrepPct !== null ? "Clic para detener la preparación Offline" : "Cambiar entre En línea y Modo Offline"}
            >
              {offlinePrepPct !== null ? (
                <span>⏳ Preparando {offlinePrepPct}% • ✕</span>
              ) : (
                <>
                  <span className={!offlineMode && !networkDown ? "font-bold text-emerald-600 dark:text-emerald-400" : "text-[var(--muted-foreground)]"}>
                    {networkDown ? "⚠️ Sin red" : "🌐 En línea"}
                  </span>
                  <span
                    className={`relative inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                      offlineMode ? "bg-amber-500" : networkDown ? "bg-red-500" : "bg-emerald-600"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${
                        offlineMode ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </span>
                  <span className={offlineMode ? "font-bold text-amber-600 dark:text-amber-400" : "text-[var(--muted-foreground)]"}>
                    ✈️ Offline
                  </span>
                </>
              )}
              {outboxItems.length > 0 && (
                <span
                  className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-extrabold"
                  title={`${outboxItems.length} correo(s) en Bandeja de Salida esperando reconexión`}
                >
                  📤 {outboxItems.length}
                </span>
              )}
            </button>
            <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-2 z-50 w-72 px-3 py-2 rounded-xl bg-slate-900/95 text-slate-100 border border-slate-700 text-[11px] leading-snug shadow-xl">
              {offlinePrepPct !== null
                ? offlinePrepStep || "Preparando caché local de 3 meses..."
                : "Modo Offline: prepara los últimos 3 meses en tu PC para trabajar sin internet. Lo que envíes saldrá al reconectar."}
            </div>
          </div>

          <button
            type="button"
            onClick={() => openVacationModal(false)}
            className="hidden md:flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)] text-xs font-medium cursor-pointer transition"
            title="Configurar respuesta automática / Fuera de oficina (funciona con la PC apagada)"
          >
            <span>🏖️</span>
            <span className="hidden 2xl:inline">Fuera de oficina</span>
          </button>

          <button
            onClick={() => { setSettingsTab("smtp"); setShowSettings(true); }}
            className="hidden sm:flex items-center gap-2 px-2.5 2xl:px-3 py-1.5 rounded-full bg-[var(--card)] border border-[var(--border)] text-xs"
            title={`Cuenta ${config.gmail_email ? "activa" : "sin configurar"} • ${config.smtp_host}`}
          >
            <span className={`w-2.5 h-2.5 rounded-full ${config.gmail_email ? "bg-[var(--success)]" : "bg-[var(--warning)]"}`} />
            <span>{config.gmail_email ? "Activo" : "Sin configurar"}</span>
            <span className="hidden 2xl:inline text-[var(--muted-foreground)]">• {config.smtp_host}</span>
          </button>
          <button
            onClick={() => {
              const url = "https://gemini.google.com/app?hl=es";
              if (isTauri()) {
                openExternalUrl(url).catch(() => openPathInOs(url, false).catch(() => window.open(url, "_blank")));
              } else {
                window.open(url, "_blank");
              }
            }}
            title="Abrir Gemini"
            className="w-8 h-8 rounded-full border border-[var(--border)] bg-[var(--card)] hover:border-blue-400/70 hover:bg-[var(--secondary)] flex items-center justify-center shrink-0 transition shadow-sm"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none">
              <defs>
                <linearGradient id="geminiSparkle" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#EA4335" />
                  <stop offset="35%" stopColor="#FBBC05" />
                  <stop offset="68%" stopColor="#34A853" />
                  <stop offset="100%" stopColor="#4285F4" />
                </linearGradient>
              </defs>
              <path
                d="M12 2C12.7 7.3 16.7 11.3 22 12C16.7 12.7 12.7 16.7 12 22C11.3 16.7 7.3 12.7 2 12C7.3 11.3 11.3 7.3 12 2Z"
                fill="url(#geminiSparkle)"
              />
            </svg>
          </button>
          <button
            onClick={() => setShowNotes((v) => !v)}
            title="Abrir Sticky Notes (anotaciones rápidas)"
            className={`relative flex items-center gap-1.5 px-2.5 2xl:px-3 py-1.5 rounded-full text-xs font-bold transition shadow-md ${
              showNotes
                ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 ring-2 ring-amber-300/60"
                : isLightTheme(activeTheme)
                ? "bg-amber-100 border border-amber-500/70 text-amber-900 hover:bg-amber-200"
                : "bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-400/50 text-amber-300 hover:from-amber-400/30 hover:to-orange-400/30 hover:border-amber-300"
            }`}
          >
            <StickyIcon className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Notas</span>
            {stickyNotes.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${showNotes ? "bg-slate-950/20 text-slate-950" : "bg-amber-400 text-slate-950"}`}>
                {stickyNotes.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            title="Manual de Ayuda completo de Putruele Mail"
            className="flex items-center gap-1 px-2.5 2xl:px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] text-xs font-semibold transition cursor-pointer"
          >
            <span>❓</span>
            <span className="hidden 2xl:inline">Ayuda</span>
          </button>
          <button
            onClick={() => setShowSettings(true)}
            title="Configurar cuenta, SMTP y preferencias"
            className="flex items-center gap-1 px-2.5 2xl:px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] text-xs font-medium cursor-pointer"
          >
            <span>⚙️</span>
            <span className="hidden 2xl:inline">Configurar</span>
            <span className="2xl:hidden">Config</span>
          </button>
          <div ref={avatarMenuRef} className="relative">
            <button
              onClick={() => setShowAvatarMenu((v) => !v)}
              title={config.gmail_email || config.smtp_email || "Perfil de usuario"}
              className="w-8 h-8 rounded-full border-2 border-[var(--border)] hover:border-[var(--primary)] overflow-hidden flex items-center justify-center bg-gradient-to-br from-purple-600 to-blue-600 text-white text-xs font-bold shrink-0 transition"
            >
              {userAvatarUrl ? (
                <img src={userAvatarUrl} alt="Perfil" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <span>
                  {((config.smtp_display_name || config.gmail_email || config.smtp_email || "P").trim()[0] || "P").toUpperCase()}
                </span>
              )}
            </button>
            {showAvatarMenu && (
              <div className="absolute right-0 top-full mt-2 z-50 w-72 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl p-3.5 text-xs space-y-2.5">
                <div className="flex items-center gap-2.5 pb-2 border-b border-[var(--border)]">
                  <div className="w-10 h-10 rounded-full border border-[var(--border)] overflow-hidden flex items-center justify-center bg-gradient-to-br from-purple-600 to-blue-600 text-white font-bold shrink-0">
                    {userAvatarUrl ? (
                      <img src={userAvatarUrl} alt="Perfil" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span>{((config.smtp_display_name || config.gmail_email || "P").trim()[0] || "P").toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold truncate">{config.smtp_display_name || companyName}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] truncate">{config.gmail_email || config.smtp_email}</div>
                  </div>
                  <button onClick={() => setShowAvatarMenu(false)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]">✕</button>
                </div>
                <label className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--background)] hover:bg-[var(--secondary)] border border-[var(--border)] cursor-pointer transition">
                  <span>📷</span>
                  <span>Elegir foto desde mi PC</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const dataUrl = String(reader.result || "");
                        const email = (config.gmail_email || config.smtp_email || "").trim().toLowerCase();
                        setUserAvatarUrl(dataUrl);
                        if (email) localStorage.setItem(`pm_avatar_${email}`, dataUrl);
                        setShowAvatarMenu(false);
                        notify("✓ Foto de perfil actualizada");
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <button
                  onClick={async () => {
                    if (!config.oauth_access_token) {
                      setShowAvatarMenu(false);
                      setSettingsTab("gmail");
                      setShowSettings(true);
                      notify("Para traer la foto automática de Gmail iniciá sesión con Google (OAuth 2.0)");
                      return;
                    }
                    const pic = await getUserAvatar().catch(() => null);
                    if (pic) {
                      const email = (config.gmail_email || config.smtp_email || "").trim().toLowerCase();
                      setUserAvatarUrl(pic);
                      if (email) localStorage.setItem(`pm_avatar_${email}`, pic);
                      notify("✓ Foto sincronizada desde Gmail");
                    } else {
                      notify("No se pudo obtener la foto de Google (verificá OAuth 2.0)");
                    }
                    setShowAvatarMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--background)] hover:bg-[var(--secondary)] border border-[var(--border)] text-left transition"
                >
                  <span>🔄</span>
                  <span>Traer foto de Gmail (OAuth 2.0)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {oauthExpiredBanner && (
        <div className="mx-2 mb-2 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/50 text-amber-200 flex items-center justify-between gap-3 text-xs shadow">
          <div className="font-semibold">
            🔒 Sesión expirada por seguridad, debe volver a loguearse.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={async () => {
                try {
                  const updated = await googleOauthLogin();
                  setConfig(updated);
                  setOauthExpiredBanner(false);
                  notify("✓ Sesión de Google renovada");
                  handleSync();
                } catch (e: any) {
                  notify(`Error iniciando sesión: ${e}`);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-black font-bold transition"
            >
              Iniciar sesión con Google
            </button>
            <button
              onClick={() => setOauthExpiredBanner(false)}
              className="px-2 py-1 rounded hover:bg-amber-500/20 text-amber-200"
              title="Ocultar aviso"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* BODY */}
      <div
        style={offlineMode ? { filter: "grayscale(82%) contrast(0.94)" } : undefined}
        className="flex-1 flex min-h-0 px-2 pb-2 gap-2 overflow-hidden transition-[filter] duration-200"
      >
        {/* SIDEBAR */}
        <aside
          style={{ width: sidebarCollapsed ? 64 : sidebarWidth }}
          className={`relative shrink-0 flex flex-col py-1 transition-[width] duration-150 ${sidebarCollapsed ? "pr-0.5" : "pr-1.5"}`}
        >
          {!sidebarCollapsed && (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const startW = sidebarWidth;
                let latestW = startW;
                const onMove = (ev: MouseEvent) => {
                  latestW = Math.min(440, Math.max(180, startW + (ev.clientX - startX)));
                  setSidebarWidth(latestW);
                };
                const onUp = () => {
                  window.removeEventListener("mousemove", onMove);
                  window.removeEventListener("mouseup", onUp);
                  try { localStorage.setItem("pm_sidebar_width", String(latestW)); } catch {}
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
              }}
              title="Arrastrá para ajustar el ancho del menú lateral"
              className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize z-20 rounded-full hover:bg-[var(--primary)]/40 active:bg-[var(--primary)]/70 transition-colors"
            />
          )}
          <button
            type="button"
            onClick={() => {
              setSidebarCollapsed((v) => {
                const next = !v;
                if (next) setSideApp(null);
                try { localStorage.setItem("pm_sidebar_collapsed", next ? "1" : "0"); } catch {}
                return next;
              });
            }}
            title={sidebarCollapsed ? "Expandir menú lateral" : "Contraer menú lateral (solo iconos)"}
            className="absolute -right-2.5 top-1/2 -translate-y-1/2 z-30 w-5 h-11 rounded-full bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-[var(--foreground)] shadow-md flex items-center justify-center text-xs font-bold transition cursor-pointer"
          >
            {sidebarCollapsed ? "›" : "‹"}
          </button>

          <div className="flex-1 flex flex-col gap-3 overflow-y-auto overflow-x-hidden">
          <div className="px-1 space-y-1.5 relative z-10">
            <div className={`grid gap-1 p-1 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs ${sidebarCollapsed ? "grid-cols-1" : "grid-cols-2"}`}>
              <button
                type="button"
                onClick={() => setAppTab("mail")}
                title="Correo"
                className={`py-1.5 px-2 rounded-lg font-semibold transition cursor-pointer flex items-center justify-center ${
                  appTab === "mail"
                    ? activeTheme === "verde-bosque"
                      ? "bg-[#23464f] text-[#5eead4] border border-[#5eead4]/45 shadow"
                      : activeTheme === "agro-green"
                      ? "bg-gradient-to-r from-[#67e8f9]/22 to-[#c084fc]/22 text-[#f0f4ff] border border-[#67e8f9]/55 shadow"
                      : activeTheme === "azul-marino-pro"
                      ? "bg-gradient-to-r from-[#d13657]/25 to-[#7dd3fc]/18 text-[#fcf3f7] border border-[#d13657]/55 shadow"
                      : "bg-[var(--primary)] text-[var(--primary-foreground)] shadow"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                }`}
              >
                {sidebarCollapsed ? "📧" : "📧 Correo"}
              </button>
              <button
                type="button"
                onClick={() => setAppTab("chat")}
                title="Chat"
                className={`py-1.5 px-2 rounded-lg font-semibold transition flex items-center justify-center gap-1 cursor-pointer relative ${
                  appTab === "chat"
                    ? activeTheme === "verde-bosque"
                      ? "bg-[#1b3d3a] text-[#5eead4] border border-[#5eead4]/45 shadow"
                      : activeTheme === "agro-green"
                      ? "bg-gradient-to-r from-[#c084fc]/24 to-[#67e8f9]/22 text-[#f0f4ff] border border-[#c084fc]/55 shadow"
                      : activeTheme === "azul-marino-pro"
                      ? "bg-gradient-to-r from-[#7dd3fc]/22 to-[#d13657]/18 text-[#fcf3f7] border border-[#7dd3fc]/55 shadow"
                      : "bg-emerald-600 text-white shadow"
                    : chatUnreadCount > 0
                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/50 animate-pulse"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                }`}
              >
                <span>{sidebarCollapsed ? "💬" : "💬 Chat"}</span>
                {chatUnreadCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-bold shadow">
                    {chatUnreadCount}
                  </span>
                )}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openNewCompose();
                }}
                title="Redactar nuevo correo"
                className={`group flex-1 inline-flex items-center justify-center gap-2 ${sidebarCollapsed ? "px-2 py-2.5" : "px-4 py-2.5"} rounded-2xl font-semibold text-sm shadow-md cursor-pointer hover:brightness-110 active:scale-[0.98] transition ${
                  activeTheme === "verde-bosque"
                    ? "bg-gradient-to-r from-[#1e4047] to-[#23464f] text-[#e8fffb] border border-[#5eead4]/50"
                    : activeTheme === "agro-green"
                    ? "bg-gradient-to-r from-[#67e8f9]/22 to-[#c084fc]/26 text-[#f0f4ff] border border-[#67e8f9]/55"
                    : activeTheme === "azul-marino-pro"
                    ? "bg-gradient-to-r from-[#d13657]/28 to-[#7dd3fc]/18 text-[#fcf3f7] border border-[#d13657]/55"
                    : "bg-[var(--primary)] text-[var(--primary-foreground)]"
                }`}
              >
                <span className="relative inline-flex items-center">
                  <span className="anim-pencil inline-block">✏️</span>
                  <span className="anim-line absolute -bottom-0.5 left-0 h-[2px] bg-current/80 rounded-full w-0" />
                </span>
                {!sidebarCollapsed && <span>Redactar</span>}
              </button>
            </div>
          </div>

          <nav className="space-y-0.5 text-xs">
            {[
              { id: "inbox", name: "Recibidos", icon: "📥" },
              { id: "starred", name: "Destacados", icon: "☆" },
              { id: "sent", name: "Enviados", icon: "➤" },
              { id: "scheduled", name: "Programados", icon: "⏰" },
              { id: "drafts", name: "Borradores", icon: "📄" },
              { id: "archived", name: "Archivados", icon: "📦" },
              { id: "spam", name: "Spam", icon: "🚫" },
              { id: "trash", name: "Papelera", icon: "🗑️" },
            ].map((f) => {
              const trashTotal = unreadCounts["__trash_total"] ?? unreadCounts["trash"] ?? 0;
              const badgeCount =
                f.id === "drafts"
                  ? localDrafts.length + (unreadCounts[f.id] || 0)
                  : f.id === "scheduled"
                  ? scheduledItems.length
                  : f.id === "trash"
                  ? trashTotal
                  : (unreadCounts[f.id] || 0);
              const isSpamFlare = f.id === "spam" && badgeCount > 0;
              const isTrashCritical = f.id === "trash" && badgeCount >= 500;
              const isTrashWarn = f.id === "trash" && badgeCount >= 300 && badgeCount < 500;
              return (
              <button
                key={f.id}
                title={
                  isTrashCritical || isTrashWarn
                    ? `Papelera con ${badgeCount} correos acumulados — conviene vaciarla`
                    : badgeCount > 0
                    ? `${f.name} (${badgeCount})`
                    : f.name
                }
                onClick={() => {
                  setCurrentFolder(f.id);
                  setCurrentLabel(null);
                  setReadingFullSafe(false);
                  setCurrentPage(0);
                  if (isTauri() && f.id !== "scheduled") handleSync(f.id);
                }}
                onDragOver={(e) => {
                  if (f.id !== "drafts") e.preventDefault();
                }}
                onDrop={(e) => {
                  if (f.id === "drafts") return;
                  e.preventDefault();
                  const uids = getDraggedUids(e);
                  if (uids.length === 0) return;
                  if (f.id === "trash") {
                    const draftIds = uids.filter((u) => u < 0).map((u) => -u);
                    const realUids = uids.filter((u) => u > 0);
                    if (draftIds.length > 0) removeLocalDraftIds(draftIds);
                    if (realUids.length === 1) {
                      const mail = emails.find((x) => x.uid === realUids[0]);
                      if (mail) handleDelete(mail);
                    } else if (realUids.length > 1) {
                      const folder = currentLabel || currentFolder;
                      const uidSet = new Set(realUids);
                      setMailReminders((prev) => prev.filter((r) => !(r.folder === folder && uidSet.has(r.uid))));
                      setEmails((prev) => prev.filter((m) => !uidSet.has(m.uid)));
                      setSelectedUids((prev) => prev.filter((u) => !uidSet.has(u)));
                      if (selectedUid !== null && uidSet.has(selectedUid)) setReadingFullSafe(false);
                      if (isTauri()) {
                        deleteEmailsBatch(folder, realUids)
                          .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
                          .catch((err: any) => notify(`Error eliminando en servidor: ${err}`));
                      }
                      notify(`✓ ${realUids.length} correo(s) movido(s) a Papelera`);
                    } else if (draftIds.length > 0) {
                      notify(`✓ ${draftIds.length} borrador(es) eliminado(s)`);
                    }
                  } else if (f.id === "spam") {
                    handleMoveUidsToLabel(uids, "spam", uids.length > 1);
                  } else if (f.id === "archived") {
                    const realUids = uids.filter((u) => u > 0);
                    if (realUids.length === 1) {
                      const mail = emails.find((x) => x.uid === realUids[0]);
                      if (mail) handleArchive(mail);
                    } else if (realUids.length > 1) {
                      const folder = currentLabel || currentFolder;
                      const uidSet = new Set(realUids);
                      setEmails((prev) => prev.filter((m) => !uidSet.has(m.uid)));
                      setSelectedUids((prev) => prev.filter((u) => !uidSet.has(u)));
                      if (selectedUid !== null && uidSet.has(selectedUid)) setReadingFullSafe(false);
                      if (isTauri()) {
                        archiveEmailsBatch(folder, realUids)
                          .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
                          .catch((err: any) => notify(`Error archivando en servidor: ${err}`));
                      }
                      notify(`✓ ${realUids.length} correo(s) archivado(s)`);
                    }
                  } else {
                    handleMoveUidsToLabel(uids, f.id, uids.length > 1);
                  }
                }}
                className={`relative w-full flex items-center ${sidebarCollapsed ? "justify-center px-2 py-2 rounded-full" : ["verde-bosque", "agro-green", "azul-marino-pro"].includes(activeTheme) ? "gap-3 px-4 py-2 rounded-lg" : "gap-3 px-4 py-2 rounded-full"} transition ${
                  !currentLabel && currentFolder === f.id
                    ? isSpamFlare
                      ? "bg-red-500/20 text-red-400 font-semibold border border-red-500/40"
                      : isTrashCritical
                      ? "bg-red-500/15 text-red-700 dark:text-red-300 font-semibold border border-red-500/35"
                      : isTrashWarn
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold border border-amber-500/35"
                      : activeTheme === "verde-bosque"
                      ? sidebarCollapsed
                        ? "bg-[#23464f]/95 text-white font-semibold border border-[#5eead4]/50"
                        : "bg-[#23464f]/90 text-white font-semibold border-l-2 border-[#5eead4]"
                      : activeTheme === "agro-green"
                      ? sidebarCollapsed
                        ? "bg-[#2d3b63]/95 text-white font-semibold border border-[#c084fc]/55"
                        : "bg-[#2d3b63]/95 text-white font-semibold border-l-2 border-[#c084fc]"
                      : activeTheme === "azul-marino-pro"
                      ? sidebarCollapsed
                        ? "bg-[#3b283f]/95 text-white font-semibold border border-[#d13657]/55"
                        : "bg-[#3b283f]/95 text-white font-semibold border-l-2 border-[#d13657]"
                      : "bg-[var(--primary)]/20 font-semibold"
                    : isSpamFlare
                    ? "bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/30 font-semibold"
                    : isTrashCritical
                    ? "bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-500/15 border border-red-500/25 font-medium"
                    : isTrashWarn
                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 border border-amber-500/25 font-medium"
                    : "hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
                }`}
              >
                <span className="text-sm">{f.icon}</span>
                {!sidebarCollapsed && (
                  <span className="flex-1 text-left truncate flex items-center gap-2">
                    <span>{f.name}</span>
                    {isSpamFlare && (
                      <span className="relative flex h-2.5 w-2.5 shrink-0" title="Hay correos en Spam">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-85" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
                      </span>
                    )}
                    {(isTrashWarn || isTrashCritical) && (
                      <span
                        className="relative flex h-2 w-2 shrink-0"
                        title={`Papelera con ${badgeCount} correos acumulados`}
                      >
                        <span
                          className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                            isTrashCritical ? "bg-red-400" : "bg-amber-400"
                          }`}
                        />
                        <span
                          className={`relative inline-flex rounded-full h-2 w-2 ${
                            isTrashCritical ? "bg-red-500" : "bg-amber-400"
                          }`}
                        />
                      </span>
                    )}
                  </span>
                )}
                {badgeCount > 0 && (
                  <span
                    className={`${sidebarCollapsed ? "absolute -top-0.5 right-1 text-[9px] px-1 py-0" : "ml-auto text-[11px] px-1.5 py-0.5"} font-bold rounded-full ${
                      isSpamFlare || isTrashCritical
                        ? "bg-red-500 text-white shadow-sm"
                        : isTrashWarn
                        ? "bg-amber-500 text-black shadow-sm"
                        : "bg-[var(--primary)]/20 text-[var(--primary)]"
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
              );
            })}
          </nav>

          <div className="pt-2">
            <div className={`flex items-center ${sidebarCollapsed ? "justify-center px-1" : "justify-between px-3"} mb-1.5`}>
              {!sidebarCollapsed && <span className="text-sm font-medium">Etiquetas</span>}
              <div className="flex items-center gap-0.5">
                {!sidebarCollapsed && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!isTauri() || offlineMode || !navigator.onLine) {
                          notify(offlineMode || !navigator.onLine ? "Sin conexión para sincronizar etiquetas" : "Modo vista previa");
                          return;
                        }
                        const targets = labels.filter((l) => l.synced).map((l) => l.id);
                        if (targets.length === 0) {
                          notify("No hay etiquetas marcadas para sincronizar");
                          return;
                        }
                        try {
                          for (let i = 0; i < targets.length; i++) {
                            const id = targets[i];
                            const pct = Math.round(((i + 1) / targets.length) * 100);
                            setProgressTask({ label: `Sincronizando etiqueta "${id}" (${i + 1}/${targets.length})...`, pct });
                            const cachedTarget = await loadCachedFolder(id).catch(() => []);
                            if (cachedTarget.length > 0) {
                              const maxUid = cachedTarget.reduce((mx, m) => (m.uid > mx ? m.uid : mx), 0);
                              const recentUids = cachedTarget.slice(0, 60).map((m) => m.uid);
                              await checkFolderIncremental(id, maxUid, recentUids).catch(() => {});
                            } else {
                              await syncFolder(id, config.sync_limit || 100).catch(() => {});
                            }
                            attemptedBgLabelsRef.current.add(id);
                          }
                          getUnreadCounts().then(setUnreadCounts).catch(() => {});
                          notify(`✓ ${targets.length} etiquetas sincronizadas`);
                        } finally {
                          setTimeout(() => setProgressTask(null), 900);
                        }
                      }}
                      className="p-1 rounded-full hover:bg-[var(--secondary)] text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      title="Descargar correos de todas las etiquetas ahora"
                    >
                      📥
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!isTauri() || offlineMode || !navigator.onLine) {
                          notify(offlineMode || !navigator.onLine ? "Sin conexión para refrescar etiquetas" : "Modo vista previa");
                          return;
                        }
                        try {
                          const refreshed = await syncLabels();
                          setLabels(refreshed);
                          notify("✓ Etiquetas actualizadas desde Gmail");
                        } catch (e: any) {
                          notify(`Error actualizando etiquetas: ${e}`);
                        }
                      }}
                      className="p-1 rounded-full hover:bg-[var(--secondary)] text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      title="Actualizar lista de etiquetas desde Gmail"
                    >
                      ↻
                    </button>
                  </>
                )}
                <button
                  onClick={() => setShowNewLabel(true)}
                  className="p-1 rounded-full hover:bg-[var(--secondary)] text-sm font-bold"
                  title="Crear etiqueta nueva"
                >
                  +
                </button>
              </div>
            </div>
            <nav className="space-y-0.5 text-xs">
              {(() => {
                type LabelTreeNode = {
                  fullPath: string;
                  segment: string;
                  label?: LabelInfo;
                  children: LabelTreeNode[];
                };
                const visibleLabels = labels.filter((l) => {
                  if (!l.synced) return false;
                  const mode = labelPrefs[l.id]?.showMode || "show";
                  if (showHiddenLabels) return true;
                  if (mode === "hide") return false;
                  if (mode === "unread") return (unreadCounts[l.id] || 0) > 0;
                  return true;
                });

                const rootNodes: LabelTreeNode[] = [];
                const nodeByPath = new Map<string, LabelTreeNode>();

                for (const l of visibleLabels) {
                  const parts = l.name.split(/(?<!\s)\/(?!\s)/).filter(Boolean);
                  const segments = parts.length > 0 ? parts : [l.name];
                  let parentList = rootNodes;
                  let runningPath = "";
                  for (let idx = 0; idx < segments.length; idx++) {
                    const seg = segments[idx];
                    runningPath = runningPath ? `${runningPath}/${seg}` : seg;
                    let node = nodeByPath.get(runningPath);
                    if (!node) {
                      node = { fullPath: runningPath, segment: seg, children: [] };
                      nodeByPath.set(runningPath, node);
                      parentList.push(node);
                    }
                    if (idx === segments.length - 1) {
                      node.label = l;
                    }
                    parentList = node.children;
                  }
                }

                const sortNodes = (nodes: LabelTreeNode[]) => {
                  nodes.sort((a, b) => a.segment.localeCompare(b.segment, "es", { sensitivity: "base" }));
                  for (const n of nodes) sortNodes(n.children);
                };
                sortNodes(rootNodes);

                const toggleExpand = (path: string) => {
                  setExpandedLabelPaths((prev) => {
                    const next = { ...prev, [path]: !prev[path] };
                    try { localStorage.setItem("pm_expanded_labels", JSON.stringify(next)); } catch {}
                    return next;
                  });
                };

                const renderNode = (node: LabelTreeNode, depth: number): React.ReactNode => {
                  const l = node.label;
                  const hasChildren = node.children.length > 0;
                  const isExpanded = Boolean(expandedLabelPaths[node.fullPath]);
                  const pref = l ? (labelPrefs[l.id] || {}) : {};
                  const dotColor = pref.color || l?.color || "#64748b";
                  const showMode = pref.showMode || "show";
                  const unread = l ? (unreadCounts[l.id] || 0) : 0;

                  if (sidebarCollapsed) {
                    if (depth > 0) return null;
                    return (
                      <div key={node.fullPath} className="relative group">
                        <div
                          title={unread > 0 ? `${node.segment} (${unread})` : node.segment}
                          onClick={() => {
                            if (l) {
                              setCurrentLabel(l.id);
                              setReadingFullSafe(false);
                              setCurrentPage(0);
                              if (isTauri()) handleSync(l.id);
                            }
                          }}
                          onDragOver={(e) => { if (l) e.preventDefault(); }}
                          onDrop={(e) => {
                            if (!l) return;
                            e.preventDefault();
                            const uids = getDraggedUids(e);
                            if (uids.length > 0) handleMoveUidsToLabel(uids, l.id, uids.length > 1);
                          }}
                          className={`relative w-full flex items-center justify-center px-2 py-2 rounded-full transition cursor-pointer ${
                            l && currentLabel === l.id ? "bg-[var(--primary)]/20 font-semibold" : "hover:bg-[var(--secondary)]"
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: dotColor }} />
                          {unread > 0 && (
                            <span className="absolute -top-0.5 right-1 text-[9px] px-1 py-0 font-bold rounded-full bg-[var(--primary)]/25 text-[var(--primary)]">
                              {unread}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={node.fullPath}>
                      <div className="relative group">
                        <div
                          title={node.fullPath}
                          style={{ paddingLeft: `${8 + depth * 14}px` }}
                          onClick={() => {
                            if (l) {
                              setCurrentLabel(l.id);
                              setReadingFullSafe(false);
                              setCurrentPage(0);
                              if (isTauri()) handleSync(l.id);
                            } else if (hasChildren) {
                              toggleExpand(node.fullPath);
                            }
                          }}
                          onDragOver={(e) => { if (l) e.preventDefault(); }}
                          onDrop={(e) => {
                            if (!l) return;
                            e.preventDefault();
                            const uids = getDraggedUids(e);
                            if (uids.length > 0) handleMoveUidsToLabel(uids, l.id, uids.length > 1);
                          }}
                          className={`w-full flex items-center gap-1.5 pr-2 py-1.5 rounded-full transition cursor-pointer ${
                            l && currentLabel === l.id ? "bg-[var(--primary)]/20 font-semibold" : "hover:bg-[var(--secondary)]"
                          }`}
                        >
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpand(node.fullPath);
                              }}
                              className="w-4 h-4 flex items-center justify-center rounded hover:bg-[var(--background)] text-[10px] text-[var(--muted-foreground)] shrink-0"
                              title={isExpanded ? "Contraer subetiquetas" : "Expandir subetiquetas"}
                            >
                              {isExpanded ? "▾" : "▸"}
                            </button>
                          ) : (
                            <span className="w-4 shrink-0" />
                          )}
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: dotColor }} />
                          <span className="truncate flex-1 text-left">{node.segment}</span>
                          {unread > 0 && (
                            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--primary)]/20 text-[var(--primary)]">
                              {unread}
                            </span>
                          )}
                          {l && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setLabelMenuId(labelMenuId === l.id ? null : l.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 px-1 rounded hover:bg-[var(--background)] text-[var(--muted-foreground)] font-bold"
                              title="Opciones de etiqueta"
                            >
                              ⋮
                            </button>
                          )}
                        </div>
                        {l && labelMenuId === l.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="fixed left-52 z-50 w-56 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl py-2 text-xs space-y-1"
                          >
                            <div className="px-3 py-1">
                              <div className="text-[11px] text-[var(--muted-foreground)] mb-1.5">Color de la etiqueta</div>
                              <div className="flex flex-wrap gap-1.5">
                                {["#10b981", "#3b82f6", "#8b5cf6", "#ef4444", "#f59e0b", "#ec4899", "#14b8a6", "#71717a"].map((c) => (
                                  <button
                                    key={c}
                                    onClick={() => setLabelPrefs((p) => ({ ...p, [l.id]: { ...p[l.id], color: c } }))}
                                    className={`w-4 h-4 rounded-full border ${dotColor === c ? "ring-2 ring-[var(--primary)]" : "border-white/20"}`}
                                    style={{ background: c }}
                                  />
                                ))}
                              </div>
                            </div>
                            <div className="border-t border-[var(--border)] my-1" />
                            <div className="px-3 py-0.5 text-[11px] text-[var(--muted-foreground)]">En la lista de etiquetas</div>
                            {(
                              [
                                ["show", "Mostrar"],
                                ["unread", "Mostrar si hay sin leer"],
                                ["hide", "Ocultar"],
                              ] as const
                            ).map(([mode, txt]) => (
                              <button
                                key={mode}
                                onClick={() => {
                                  setLabelPrefs((p) => ({ ...p, [l.id]: { ...p[l.id], showMode: mode } }));
                                  setLabelMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1 hover:bg-[var(--secondary)] flex items-center gap-2"
                              >
                                <span className="w-3">{showMode === mode ? "✓" : ""}</span>
                                <span>{txt}</span>
                              </button>
                            ))}
                            <div className="border-t border-[var(--border)] my-1" />
                            <button
                              onClick={async () => {
                                setLabelMenuId(null);
                                const nuevo = window.prompt("Nuevo nombre de la etiqueta:", l.name);
                                if (!nuevo || !nuevo.trim() || nuevo.trim() === l.name) return;
                                try {
                                  if (isTauri()) {
                                    await renameGmailLabel(l.id, nuevo.trim());
                                    const refreshed = await syncLabels();
                                    setLabels(refreshed);
                                  } else {
                                    setLabels((prev) => prev.map((x) => (x.id === l.id ? { ...x, id: nuevo.trim(), name: nuevo.trim() } : x)));
                                  }
                                  notify(`✓ Etiqueta renombrada a "${nuevo.trim()}" en Gmail`);
                                } catch (e: any) {
                                  notify(`Error renombrando: ${e}`);
                                }
                              }}
                              className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)]"
                            >
                              ✏️ Modificar
                            </button>
                            <button
                              onClick={async () => {
                                setLabelMenuId(null);
                                if (!window.confirm(`¿Eliminar la etiqueta "${l.name}" también en Gmail web?`)) return;
                                try {
                                  if (isTauri()) {
                                    await deleteGmailLabel(l.id);
                                    const refreshed = await syncLabels();
                                    setLabels(refreshed);
                                  } else {
                                    setLabels((prev) => prev.filter((x) => x.id !== l.id));
                                  }
                                  if (currentLabel === l.id) { setCurrentLabel(null); setCurrentFolder("inbox"); }
                                  notify(`✓ Etiqueta "${l.name}" eliminada de Gmail`);
                                } catch (e: any) {
                                  notify(`Error eliminando: ${e}`);
                                }
                              }}
                              className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] text-[var(--error)]"
                            >
                              🗑️ Eliminar etiqueta
                            </button>
                            <button
                              onClick={async () => {
                                setLabelMenuId(null);
                                const sub = window.prompt(`Nueva subetiqueta dentro de "${l.name}":`);
                                if (!sub || !sub.trim()) return;
                                const fullName = `${l.id}/${sub.trim()}`;
                                try {
                                  if (isTauri()) {
                                    await createGmailLabel(fullName);
                                    const refreshed = await syncLabels();
                                    setLabels(refreshed);
                                  } else {
                                    setLabels((prev) => [...prev, { id: fullName, name: fullName, color: dotColor, synced: true }]);
                                  }
                                  setExpandedLabelPaths((prev) => ({ ...prev, [node.fullPath]: true }));
                                  notify(`✓ Subetiqueta "${fullName}" creada en Gmail`);
                                } catch (e: any) {
                                  notify(`Error creando subetiqueta: ${e}`);
                                }
                              }}
                              className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)]"
                            >
                              ➕ Añadir subetiqueta
                            </button>
                          </div>
                        )}
                      </div>
                      {hasChildren && isExpanded && (
                        <div className="space-y-0.5">
                          {node.children.map((child) => renderNode(child, depth + 1))}
                        </div>
                      )}
                    </div>
                  );
                };

                return rootNodes.map((n) => renderNode(n, 0));
              })()}
              {labels.some((l) => (labelPrefs[l.id]?.showMode || "show") !== "show") && (
                <button
                  onClick={() => setShowHiddenLabels(!showHiddenLabels)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] rounded-full"
                >
                  <span>{showHiddenLabels ? "˄" : "⌄"}</span>
                  <span>{showHiddenLabels ? "Menos" : "Más"}</span>
                </button>
              )}
            </nav>
          </div>

          {gmailQuota && gmailQuota.limit_kb > 0 && (() => {
            const usedGb = gmailQuota.used_kb / (1024 * 1024);
            const limitGb = gmailQuota.limit_kb / (1024 * 1024);
            const freeGb = Math.max(0, limitGb - usedGb);
            const pct = Math.min(100, Math.round((gmailQuota.used_kb / gmailQuota.limit_kb) * 100));
            if (sidebarCollapsed) {
              return (
                <div
                  className="mt-auto mx-1 p-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] text-[10px] text-center"
                  title={`Espacio Gmail: ${pct}% usado (${freeGb.toFixed(1)} GB libre)`}
                >
                  <div>☁️</div>
                  <div className="font-mono font-bold">{pct}%</div>
                </div>
              );
            }
            return (
              <div className="mt-auto mx-1 p-2.5 rounded-xl bg-[var(--card)] border border-[var(--border)] text-[11px] space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-[var(--foreground)]">☁️ Espacio Gmail</span>
                  <span className="font-mono text-[10px] text-[var(--muted-foreground)]">{pct}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--border)] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct >= 90 ? "bg-red-500" : pct >= 75 ? "bg-amber-400" : "bg-cyan-400"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-[10px] text-[var(--muted-foreground)]">
                  Libre: <strong className="text-[var(--foreground)]">{freeGb.toFixed(1)} GB</strong> de {limitGb.toFixed(0)} GB
                </div>
              </div>
            );
          })()}
          </div>
        </aside>

        {/* PUTRUELE CHAT (KEEP MOUNTED FOR LIVE NOTIFICATIONS) */}
        <div className={appTab === "chat" ? "flex-1 flex min-w-0 min-h-0" : "hidden"}>
          <PutrueleChat
            config={config}
            isVisible={appTab === "chat"}
            onOpenSettings={() => {
              setSettingsTab("chat");
              setShowSettings(true);
            }}
            onNotify={notify}
            onUnreadChange={setChatUnreadCount}
            onNewChatMessage={(sender, body) => {
              playNewMailSound();
              if (isTauri()) {
                sendNativeNotification(`💬 ${sender}`, body).catch(() => {});
              }
            }}
            onPollOtpCode={async () => {
              const nowSec = Math.floor(Date.now() / 1000);
              const extractOtp = (list: EmailRecord[]): string | null => {
                for (const m of list) {
                  if (nowSec - (m.timestamp || 0) > 300) continue;
                  const hay = `${m.from_email} ${m.from_name} ${m.subject}`.toLowerCase();
                  if (!/supabase|confirm|login|code|verific/i.test(hay)) continue;
                  const txt = `${m.subject} ${m.snippet} ${m.body_text}`;
                  const match = txt.match(/\b(\d{6,8})\b/);
                  if (match) return match[1];
                }
                return null;
              };
              const localHit = extractOtp(emailsRef.current);
              if (localHit) return localHit;
              if (isTauri()) {
                try {
                  const maxUid = Array.from(knownInboxUidsRef.current).reduce((mx, u) => (u > mx ? u : mx), 0);
                  const res = await checkNewInboxEmails(maxUid, []);
                  if (res.new_emails.length > 0) {
                    const hit = extractOtp(res.new_emails);
                    if (hit) return hit;
                    for (const nm of res.new_emails) {
                      const hay = `${nm.from_email} ${nm.subject}`.toLowerCase();
                      if (/supabase|confirm|login|code|verific/i.test(hay)) {
                        const full = await fetchEmailDetail("inbox", nm.uid);
                        const fullTxt = `${full.subject} ${full.snippet} ${full.body_text} ${full.body_html}`;
                        const m6 = fullTxt.match(/\b(\d{6,8})\b/);
                        if (m6) return m6[1];
                      }
                    }
                  }
                } catch {}
              }
              return null;
            }}
          />
        </div>

        {/* MAIN CARD */}
        <main className={appTab === "mail" ? "flex-1 bg-[var(--card)] border border-[var(--border)] rounded-2xl flex flex-col min-w-0 overflow-hidden" : "hidden"}>
          {/* Ribbon + Gmail Selection Toolbar */}
          <div className="px-3 py-2 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 relative">
              {/* Checkbox + Dropdown (Todo / Nada / Leído / No leído / Destacado / Sin destacar) */}
              <div className="flex items-center border border-[var(--border)] rounded-lg bg-[var(--background)] px-1.5 py-1 gap-1">
                <input
                  type="checkbox"
                  checked={filteredEmails.length > 0 && selectedUids.length === filteredEmails.length}
                  onChange={(e) => selectByFilter(e.target.checked ? "all" : "none")}
                  className="cursor-pointer"
                  title="Seleccionar todos"
                />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowViewMenu(false);
                    setShowSelectMenu(!showSelectMenu);
                  }}
                  className="px-1 hover:bg-[var(--secondary)] rounded text-[var(--muted-foreground)]"
                  title="Opciones de selección"
                >
                  ▾
                </button>
              </div>
              {showSelectMenu && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 top-9 w-40 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-xl py-1 z-40 text-xs"
                >
                  {(
                    [
                      ["all", "Todo"],
                      ["none", "Nada"],
                      ["read", "Leído"],
                      ["unread", "No leído"],
                      ["starred", "Destacado"],
                      ["unstarred", "Sin destacar"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      onClick={() => selectByFilter(mode)}
                      className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <button
                onClick={() => handleSync(currentLabel || currentFolder, config.sync_limit ?? 100)}
                className="px-2.5 py-1 rounded hover:bg-[var(--secondary)] font-medium"
                title="Sincronizar carpeta"
              >
                {syncing ? "Sincronizando..." : "🔄 Sincronizar"}
              </button>

              <div className="relative" ref={remindersMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowRemindersMenu((v) => !v)}
                  className={`px-2.5 py-1 rounded font-semibold flex items-center gap-1 transition ${
                    dueReminders.length > 0
                      ? "bg-red-500 text-white animate-pulse"
                      : mailReminders.length > 0
                      ? "bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25"
                      : "hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
                  }`}
                  title="Recordatorios de correos activos"
                >
                  <span>🔔</span>
                  {mailReminders.length > 0 && <span>{mailReminders.length}</span>}
                </button>
                {showRemindersMenu && (
                  <div className="absolute left-0 top-full mt-1 z-50 w-80 max-h-96 overflow-y-auto rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-2xl p-2 text-xs">
                    <div className="px-2 py-1.5 border-b border-[var(--border)] flex items-center justify-between font-bold text-[var(--foreground)]">
                      <span>🔔 Recordatorios ({mailReminders.length})</span>
                      {dueReminders.length > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-500 text-white">
                          {dueReminders.length} vencido{dueReminders.length > 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                    {mailReminders.length === 0 ? (
                      <div className="p-4 text-center text-[var(--muted-foreground)]">
                        No hay recordatorios activos. Usá 🔔 en cualquier correo para agendar uno.
                      </div>
                    ) : (
                      <div className="divide-y divide-[var(--border)]/50 mt-1">
                        {[...mailReminders]
                          .sort((a, b) => {
                            const aDue = a.remindAt <= reminderNowSec ? 0 : 1;
                            const bDue = b.remindAt <= reminderNowSec ? 0 : 1;
                            if (aDue !== bDue) return aDue - bDue;
                            return a.remindAt - b.remindAt;
                          })
                          .map((r) => {
                            const isDue = r.remindAt <= reminderNowSec;
                            return (
                              <div
                                key={r.id}
                                className={`p-2 rounded-lg flex items-start justify-between gap-2 hover:bg-[var(--secondary)]/60 ${
                                  isDue ? "bg-red-500/10" : ""
                                }`}
                              >
                                <div
                                  className="min-w-0 flex-1 cursor-pointer"
                                  onClick={() => goToReminder(r)}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                        isDue ? "bg-red-500 text-white" : "bg-[var(--secondary)] text-[var(--foreground)]"
                                      }`}
                                    >
                                      {formatReminderShort(r.remindAt)}
                                    </span>
                                    <span className="text-[10px] text-[var(--muted-foreground)] truncate">
                                      {r.sender}
                                    </span>
                                  </div>
                                  <div className="font-semibold text-[var(--foreground)] truncate mt-0.5">
                                    {r.subject}
                                  </div>
                                  {r.note && (
                                    <div className="text-[11px] text-[var(--muted-foreground)] truncate">
                                      {r.note}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => goToReminder(r)}
                                    className="p-1 rounded hover:bg-[var(--primary)]/20 text-[var(--primary)]"
                                    title="Ir al correo"
                                  >
                                    👁️
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeMailReminder(r.folder, r.uid)}
                                    className="p-1 rounded hover:bg-red-500/20 text-red-400"
                                    title="Eliminar recordatorio"
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {selectedUids.length > 0 ? (
                <>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--primary)]/20 text-[var(--primary)] font-semibold">
                    {selectedUids.length} sel.
                  </span>
                  <button
                    onClick={handleForwardSelected}
                    className="px-2 py-1 rounded hover:bg-[var(--secondary)] font-medium text-[var(--primary)]"
                    title="Agrupar y reenviar los correos seleccionados"
                  >
                    📎 Reenviar ({selectedUids.length})
                  </button>
                  <div className="relative" ref={bulkMoveMenuRef}>
                    <button
                      type="button"
                      onClick={() => setShowBulkMoveMenu((v) => !v)}
                      className="px-2 py-1 rounded hover:bg-[var(--secondary)] font-medium"
                      title="Mover los correos seleccionados a una carpeta o etiqueta"
                    >
                      📁 Mover a...
                    </button>
                    {showBulkMoveMenu && (
                      <div className="absolute left-0 top-full mt-1 z-50 w-56 max-h-72 overflow-y-auto rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-2xl py-1 text-xs">
                        <div className="px-3 py-1.5 border-b border-[var(--border)] text-[11px] font-bold text-[var(--muted-foreground)]">
                          Mover {selectedUids.length} correo(s) a:
                        </div>
                        {(currentLabel || currentFolder !== "inbox") && (
                          <button
                            type="button"
                            onClick={() => handleMoveUidsToLabel(selectedUids, "inbox", true)}
                            className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] flex items-center gap-2"
                          >
                            <span>📥</span>
                            <span>Recibidos</span>
                          </button>
                        )}
                        {labels.filter((l) => l.synced && l.id !== (currentLabel || currentFolder)).length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
                            Sin otras etiquetas sincronizadas
                          </div>
                        ) : (
                          labels
                            .filter((l) => l.synced && l.id !== (currentLabel || currentFolder))
                            .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }))
                            .map((l) => (
                              <button
                                key={l.id}
                                type="button"
                                onClick={() => handleMoveUidsToLabel(selectedUids, l.id, true)}
                                className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] flex items-center gap-2 truncate"
                                title={l.name}
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ background: labelPrefs[l.id]?.color || l.color }}
                                />
                                <span className="truncate">{l.name}</span>
                              </button>
                            ))
                        )}
                      </div>
                    )}
                  </div>
                  <button onClick={() => handleBulkAction("archive")} className="px-2 py-1 rounded hover:bg-[var(--secondary)]">📦 Archivar</button>
                  <button onClick={() => handleBulkAction("delete")} className="px-2 py-1 rounded hover:bg-[var(--secondary)] text-[var(--error)]">🗑️ Eliminar</button>
                  <button onClick={() => handleBulkAction("read")} className="px-2 py-1 rounded hover:bg-[var(--secondary)]">✉️ Leído</button>
                  <button onClick={() => handleBulkAction("unread")} className="px-2 py-1 rounded hover:bg-[var(--secondary)]">📩 No leído</button>
                </>
              ) : (
                selectedMail && (
                  <>
                    <button
                      onClick={() => {
                        const folder = currentLabel || currentFolder;
                        setEmails((prev) => prev.map((x) => (x.uid === selectedMail.uid ? { ...x, unread: true } : x)));
                        if (isTauri()) {
                          setUnread(folder, selectedMail.uid, true)
                            .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
                            .catch((e: any) => notify(`Error actualizando estado: ${e}`));
                        }
                        if (layoutMode === "gmail") {
                          setReadingFullSafe(false);
                          setSelectedUid(null);
                        }
                        notify("📩 Marcado como no leído");
                      }}
                      className="px-2 py-1 rounded hover:bg-[var(--secondary)]"
                      title="Marcar como no leído"
                    >
                      📩 No leído
                    </button>
                    <button onClick={() => handleReply(selectedMail)} className="px-2 py-1 rounded hover:bg-[var(--secondary)]" title="Responder">↩️ Responder</button>
                    <button onClick={() => handleReplyAll(selectedMail)} className="px-2 py-1 rounded hover:bg-[var(--secondary)]" title="Responder a todos">↩️👥 A todos</button>
                    <button onClick={() => handleForward(selectedMail)} className="px-2 py-1 rounded hover:bg-[var(--secondary)]" title="Reenviar">↪️ Reenviar</button>
                    <button onClick={() => handleForwardAsAttachment(selectedMail)} className="px-2 py-1 rounded hover:bg-[var(--secondary)]" title="Reenviar como adjunto">📎 Reenviar como adjunto</button>
                    <button onClick={() => createNoteFromMail(selectedMail)} className="px-2 py-1 rounded hover:bg-amber-500/15 text-amber-500 font-semibold" title="Crear Sticky Note vinculada a este correo (toma texto seleccionado si hay)">📝 + Nota</button>
                    {selectedMail.uid > 0 && currentFolder !== "scheduled" && (
                      <button
                        onClick={() => openReminderModal(selectedMail)}
                        className={`px-2 py-1 rounded font-semibold ${
                          reminderByKey.has(`${currentLabel || currentFolder}:${selectedMail.uid}`)
                            ? "bg-red-500/15 text-red-400 hover:bg-red-500/25"
                            : "hover:bg-red-500/15 text-red-400"
                        }`}
                        title="Programar o editar recordatorio de este correo"
                      >
                        🔔 {reminderByKey.has(`${currentLabel || currentFolder}:${selectedMail.uid}`) ? "Recordatorio" : "Recordar"}
                      </button>
                    )}
                    {!currentLabel && currentFolder === "spam" ? (
                      <button
                        onClick={() => handleNotSpam(selectedMail)}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        ✓ No es spam
                      </button>
                    ) : (
                      <button
                        onClick={() => handleMarkAsSpam(selectedMail)}
                        className="px-2 py-1 rounded hover:bg-[var(--secondary)] text-amber-400"
                        title="Marcar como Spam"
                      >
                        🚫 Spam
                      </button>
                    )}
                    <button onClick={() => handleArchive(selectedMail)} className="px-2 py-1 rounded hover:bg-[var(--secondary)]">📦 Archivar</button>
                    <button onClick={() => handleDelete(selectedMail)} className="px-2 py-1 rounded hover:bg-[var(--secondary)] text-[var(--error)]">🗑️ Eliminar</button>
                  </>
                )
              )}
            </div>

            <div className="flex items-center gap-2 relative">
              <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--background)] border border-[var(--border)] shadow-sm">
                <span className="text-xs font-semibold tabular-nums px-1 text-[var(--foreground)]">
                  {filteredEmails.length > 0
                    ? `${safePage * PAGE_SIZE + 1}–${Math.min((safePage + 1) * PAGE_SIZE, filteredEmails.length)} de ${filteredEmails.length}`
                    : "0 elementos"}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                  disabled={safePage === 0}
                  className="w-7 h-7 rounded-full border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] flex items-center justify-center text-sm font-bold text-[var(--foreground)] transition disabled:opacity-30 cursor-pointer"
                  title="Página anterior"
                >
                  ‹
                </button>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={safePage >= totalPages - 1}
                  className="w-7 h-7 rounded-full border border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] flex items-center justify-center text-sm font-bold text-[var(--foreground)] transition disabled:opacity-30 cursor-pointer"
                  title="Página siguiente"
                >
                  ›
                </button>
              </div>
              <div className="flex bg-[var(--background)] border border-[var(--border)] rounded-lg p-0.5 gap-0.5">
                {(["gmail", "outlook-right", "outlook-bottom"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setLayoutMode(m)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                      layoutMode === m
                        ? "bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm"
                        : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {m === "gmail" && (
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
                        <path d="M4 6h8M4 8.5h8M4 11h5" />
                      </svg>
                    )}
                    {m === "outlook-right" && (
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
                        <path d="M7.5 2.5v11" />
                        <rect x="8.5" y="4" width="4.5" height="8" rx="0.5" fill="currentColor" stroke="none" opacity="0.55" />
                      </svg>
                    )}
                    {m === "outlook-bottom" && (
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
                        <path d="M1.5 8.5h13" />
                        <rect x="3" y="9.5" width="10" height="2.8" rx="0.5" fill="currentColor" stroke="none" opacity="0.55" />
                      </svg>
                    )}
                    <span>{m === "gmail" ? "Lista" : m === "outlook-right" ? "Derecha" : "Abajo"}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSelectMenu(false);
                  setShowViewMenu(false);
                  setShowSortMenu(!showSortMenu);
                }}
                className={`px-2.5 py-1 rounded-lg border bg-[var(--background)] hover:border-[var(--primary)] flex items-center gap-1 ${
                  sortCriteria.length > 1 || sortCriteria[0] !== "newest"
                    ? "border-[var(--primary)] text-[var(--primary)] font-semibold"
                    : "border-[var(--border)]"
                }`}
                title="Ordenar correos (podés combinar más de un criterio)"
              >
                <span>⇅ Ordenar</span>
                {sortCriteria.length > 1 && (
                  <span className="px-1 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] text-[10px] font-bold">
                    {sortCriteria.length}
                  </span>
                )}
                <span>▾</span>
              </button>
              {showSortMenu && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-14 top-9 w-64 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-xl py-1.5 z-40 text-xs"
                >
                  <div className="px-3 py-1 text-[10px] text-[var(--muted-foreground)] border-b border-[var(--border)] mb-1 flex items-center justify-between">
                    <span>Podés elegir varios en orden</span>
                    {(sortCriteria.length > 1 || sortCriteria[0] !== "newest") && (
                      <button
                        type="button"
                        onClick={() => setSortCriteria(["newest"])}
                        className="text-[var(--primary)] hover:underline font-semibold"
                      >
                        ↺ Restablecer
                      </button>
                    )}
                  </div>
                  {(
                    [
                      ["newest", "🕒 Más recientes primero"],
                      ["oldest", "📅 Más antiguos primero"],
                      ["by-month", "🗓️ Por meses (año)"],
                      ["unread-first", "📩 Sin leer primero (agrupados)"],
                      ["attachments-first", "📎 Con adjuntos primero"],
                      ["sender-az", "👤 Remitente (A–Z)"],
                      ["subject-az", "🔤 Asunto (A–Z)"],
                    ] as const
                  ).map(([mode, label]) => {
                    const orderIdx = sortCriteria.indexOf(mode);
                    const active = orderIdx !== -1;
                    return (
                      <button
                        key={mode}
                        onClick={() => {
                          setSortCriteria((prev) => {
                            if (prev.includes(mode)) {
                              const next = prev.filter((x) => x !== mode);
                              return next.length > 0 ? next : ["newest"];
                            }
                            let base = [...prev];
                            if (mode === "newest") base = base.filter((x) => x !== "oldest");
                            if (mode === "oldest") base = base.filter((x) => x !== "newest");
                            return [...base, mode];
                          });
                        }}
                        className={`w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] flex items-center justify-between gap-2 ${
                          active ? "text-[var(--primary)] font-semibold" : ""
                        }`}
                      >
                        <span>{label}</span>
                        {active && (
                          <span className="px-1.5 py-0.2 rounded-full bg-[var(--primary)]/20 text-[var(--primary)] text-[10px] font-bold">
                            {orderIdx + 1}°
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSelectMenu(false);
                  setShowSortMenu(false);
                  setShowViewMenu(!showViewMenu);
                }}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)]"
              >
                Vista
              </button>
              {showViewMenu && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-9 w-64 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-xl p-3 z-40 space-y-3"
                >
                  <div>
                    <div className="flex justify-between text-[var(--muted-foreground)] mb-1">
                      <span>Panel de lectura:</span>
                      <span className="font-mono font-semibold text-[var(--foreground)]">{paneSize}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={82}
                      value={paneSize}
                      onChange={(e) => setPaneSize(Number(e.target.value))}
                      className="w-full accent-[var(--primary)] mb-1.5 cursor-pointer"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      {[45, 60, 75].map((p) => (
                        <button key={p} onClick={() => setPaneSize(p)} className={`py-1 rounded border border-[var(--border)] ${paneSize === p ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : ""}`}>{p}%</button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--muted-foreground)] mb-1">Tamaño de lista:</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ["compact", "Compacta"],
                          ["normal", "Normal"],
                          ["large", "Grande"],
                        ] as const
                      ).map(([d, label]) => (
                        <button
                          key={d}
                          onClick={() => setListDensity(d)}
                          className={`py-1 rounded border border-[var(--border)] ${listDensity === d ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : ""}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--muted-foreground)] mb-1">Colores:</div>
                    <div className="grid grid-cols-3 gap-1">
                      {Object.keys(COLOR_THEMES).map((k) => (
                        <button
                          key={k}
                          title={THEME_LABELS[k] || k}
                          onClick={() => applyTheme(k)}
                          className={`py-1 px-1.5 rounded border flex items-center gap-1.5 truncate cursor-pointer ${
                            activeTheme === k
                              ? "border-[var(--primary)] bg-[var(--primary)]/15 font-semibold"
                              : "border-[var(--border)] hover:bg-[var(--secondary)]"
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0 border border-black/15 dark:border-white/25"
                            style={{ background: COLOR_THEMES[k]["--primary"] }}
                          />
                          <span className="truncate">{THEME_LABELS[k] || k.split("-")[1]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--muted-foreground)] mb-1">No leídos:</div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setUnreadStyle("haz")}
                        className={`py-1 px-1.5 rounded border text-center cursor-pointer transition ${
                          unreadStyle === "haz"
                            ? "border-[var(--primary)] bg-[var(--primary)]/20 font-semibold"
                            : "border-[var(--border)] hover:bg-[var(--secondary)]"
                        }`}
                      >
                        ✨ Haz de luz
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnreadStyle("classic")}
                        className={`py-1 px-1.5 rounded border text-center cursor-pointer transition ${
                          unreadStyle === "classic"
                            ? "border-[var(--primary)] bg-[var(--primary)]/20 font-semibold"
                            : "border-[var(--border)] hover:bg-[var(--secondary)]"
                        }`}
                      >
                        Clásico
                      </button>
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--muted-foreground)] mb-1">Animación al sincronizar:</div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setHeaderFlowEnabled(true)}
                        className={`py-1 px-1.5 rounded border text-center cursor-pointer transition ${
                          headerFlowEnabled
                            ? "border-[var(--primary)] bg-[var(--primary)]/20 font-semibold"
                            : "border-[var(--border)] hover:bg-[var(--secondary)]"
                        }`}
                      >
                        ✨ Puntos en barra
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeaderFlowEnabled(false)}
                        className={`py-1 px-1.5 rounded border text-center cursor-pointer transition ${
                          !headerFlowEnabled
                            ? "border-[var(--primary)] bg-[var(--primary)]/20 font-semibold"
                            : "border-[var(--border)] hover:bg-[var(--secondary)]"
                        }`}
                      >
                        Apagada
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Non-overlapping Papelera Banner (shrink-0 in normal flex flow) */}
          {!currentLabel && currentFolder === "trash" && emails.length > 0 && (
            <div
              className={`shrink-0 px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
                emails.length >= 500
                  ? "bg-red-500/15 border-red-500/35 text-red-200"
                  : emails.length >= 300
                  ? "bg-amber-500/15 border-amber-500/35 text-amber-200"
                  : "bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span>🗑️</span>
                <span className="truncate">
                  {emails.length >= 300
                    ? `Tenés ${emails.length} correos acumulados en la Papelera. Conviene vaciarla para mantener tu cuenta limpia.`
                    : `Hay ${emails.length} correos en la Papelera.`}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const uids = emails.filter((x) => x.uid > 0).map((x) => x.uid);
                  if (uids.length === 0) return;
                  if (isTauri() && (offlineMode || !navigator.onLine)) {
                    notify("Necesitás conexión (salí de Modo Offline) para vaciar la Papelera");
                    return;
                  }
                  const msg = `¿Vaciar la Papelera y eliminar definitivamente estos ${uids.length} correos?\n\nEsta acción no se puede deshacer.`;
                  const ok = isTauri()
                    ? await confirmDialog(msg, {
                        title: "Vaciar Papelera",
                        kind: "warning",
                        okLabel: "Vaciar Papelera",
                        cancelLabel: "Cancelar",
                      })
                    : window.confirm(msg);
                  if (!ok) return;
                  setEmails([]);
                  setSelectedUids([]);
                  setSelectedUid(null);
                  setReadingFullSafe(false);
                  if (isTauri()) {
                    setProgressTask({ label: `Vaciando Papelera (${uids.length} correos)...`, pct: 55 });
                    try {
                      await deleteEmailsBatch("trash", uids);
                      getUnreadCounts().then(setUnreadCounts).catch(() => {});
                      notify(`✓ Papelera vaciada (${uids.length} correos eliminados)`);
                    } catch (e: any) {
                      notify(`Error vaciando Papelera: ${e}`);
                    } finally {
                      setTimeout(() => setProgressTask(null), 800);
                    }
                  } else {
                    notify("✓ Papelera vaciada");
                  }
                }}
                className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs cursor-pointer shrink-0 transition"
              >
                🧹 Vaciar Papelera
              </button>
            </div>
          )}

          {/* Non-overlapping Spam Banner (shrink-0 in normal flex flow) */}
          {!currentLabel && currentFolder === "spam" && emails.length > 0 && (
            <div
              className={`shrink-0 px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
                emails.length >= 500
                  ? "bg-red-500/15 border-red-500/35 text-red-200"
                  : emails.length >= 300
                  ? "bg-amber-500/15 border-amber-500/35 text-amber-200"
                  : "bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span>🚫</span>
                <span className="truncate">
                  {emails.length >= 300
                    ? `Tenés ${emails.length} correos acumulados en Spam. Conviene vaciar la carpeta.`
                    : `Hay ${emails.length} correos en Spam.`}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const uids = emails.filter((x) => x.uid > 0).map((x) => x.uid);
                  if (uids.length === 0) return;
                  if (isTauri() && (offlineMode || !navigator.onLine)) {
                    notify("Necesitás conexión (salí de Modo Offline) para vaciar Spam");
                    return;
                  }
                  const msg = `¿Vaciar la carpeta Spam y mover estos ${uids.length} correos a la Papelera?`;
                  const ok = isTauri()
                    ? await confirmDialog(msg, {
                        title: "Vaciar Spam",
                        kind: "warning",
                        okLabel: "Vaciar Spam",
                        cancelLabel: "Cancelar",
                      })
                    : window.confirm(msg);
                  if (!ok) return;
                  setEmails([]);
                  setSelectedUids([]);
                  setSelectedUid(null);
                  setReadingFullSafe(false);
                  if (isTauri()) {
                    setProgressTask({ label: `Vaciando Spam (${uids.length} correos)...`, pct: 55 });
                    try {
                      await deleteEmailsBatch("spam", uids);
                      getUnreadCounts().then(setUnreadCounts).catch(() => {});
                      notify(`✓ Spam vaciado (${uids.length} correos movidos a Papelera)`);
                    } catch (e: any) {
                      notify(`Error vaciando Spam: ${e}`);
                    } finally {
                      setTimeout(() => setProgressTask(null), 800);
                    }
                  } else {
                    notify("✓ Spam vaciado");
                  }
                }}
                className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs cursor-pointer shrink-0 transition"
              >
                🧹 Vaciar Spam
              </button>
            </div>
          )}

          {searchInAttachments && searchQuery.trim().length >= 2 && attSearchStats && attSearchStats.total > 0 && (
            <div className="shrink-0 px-4 py-1.5 border-b border-[var(--border)] bg-[var(--card)]/90 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-[var(--muted-foreground)]">
                <span>📎</span>
                {fetchingMissingAtts && missingAttsProgress ? (
                  <span className="text-[var(--foreground)] font-medium">
                    Revisando adjuntos faltantes ({missingAttsProgress.done}/{missingAttsProgress.total})...
                  </span>
                ) : (
                  <span>
                    Revisados <strong className="text-[var(--foreground)]">{attSearchStats.cached}/{attSearchStats.total}</strong> documentos buscables (Excel, PDF, Word, texto)
                    {attSearchStats.missing.length === 0 ? " — todos al día ✓" : ""}
                  </span>
                )}
              </div>
              {fetchingMissingAtts ? (
                <button
                  type="button"
                  onClick={handleCancelMissingAttachments}
                  className="px-2.5 py-0.5 rounded-lg border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 text-red-400 font-semibold text-[11px] cursor-pointer shrink-0 transition"
                >
                  ⏹ Detener
                </button>
              ) : attSearchStats.missing.length > 0 ? (
                offlineMode ? (
                  <span className="text-[11px] text-amber-400/90 shrink-0">
                    Faltan {attSearchStats.missing.length} (requiere conexión)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleFetchMissingAttachments}
                    className="px-2.5 py-0.5 rounded-lg border border-[var(--primary)]/50 bg-[var(--primary)]/15 hover:bg-[var(--primary)]/25 text-[var(--primary)] font-semibold text-[11px] cursor-pointer shrink-0 transition"
                    title="Descarga y busca dentro de los documentos faltantes de esta carpeta (hasta 5 MB)"
                  >
                    📥 Buscar en los {attSearchStats.missing.length} faltantes
                  </button>
                )
              ) : null}
            </div>
          )}

          {/* List + Reading Pane */}
          <div
            ref={splitContainerRef}
            className={`flex-1 flex min-h-0 overflow-hidden ${layoutMode === "outlook-bottom" ? "flex-col" : "flex-row"}`}
          >
            {!(readingFull && selectedMail) && (
              <section
                className="overflow-y-auto divide-y divide-[var(--border)] shrink-0"
                style={{
                  width: layoutMode === "outlook-right" ? `${100 - paneSize}%` : "100%",
                  height: layoutMode === "outlook-bottom" ? `${100 - paneSize}%` : "auto",
                }}
              >
                {/* Outlook-style Resizable & Swappable Column Header */}
                <div className="sticky top-0 z-10 bg-[var(--sidebar)] border-b border-[var(--border)] px-3 py-1 flex items-center gap-2.5 text-[11px] text-[var(--muted-foreground)] select-none">
                  <span className="w-[114px] shrink-0" />
                  {colOrder.map((colKey, colIdx) => {
                    const isLast = colIdx === colOrder.length - 1;
                    const swapBtns = (
                      <span className="inline-flex items-center gap-0.5 ml-1 opacity-60 hover:opacity-100">
                        {colIdx > 0 && (
                          <button
                            type="button"
                            onClick={() => swapCol(colIdx, colIdx - 1)}
                            title="Mover columna a la izquierda"
                            className="px-1 rounded hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer"
                          >
                            ‹
                          </button>
                        )}
                        {colIdx < colOrder.length - 1 && (
                          <button
                            type="button"
                            onClick={() => swapCol(colIdx, colIdx + 1)}
                            title="Mover columna a la derecha"
                            className="px-1 rounded hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer"
                          >
                            ›
                          </button>
                        )}
                      </span>
                    );
                    if (colKey === "sender") {
                      return (
                        <div
                          key="sender"
                          className={`shrink-0 flex items-center justify-between pr-2 font-medium ${!isLast ? "border-r border-[var(--border)]/45" : ""}`}
                          style={{ width: senderColWidth }}
                        >
                          <span className="truncate flex items-center">
                            {!currentLabel && currentFolder === "sent" ? "Destinatario" : "Remitente"}
                            {swapBtns}
                          </span>
                          <span
                            onMouseDown={startSenderColResize}
                            title="Arrastrá para cambiar el ancho de la columna"
                            className="w-1.5 h-4 cursor-col-resize rounded bg-[var(--border)] hover:bg-[var(--primary)]"
                          />
                        </div>
                      );
                    }
                    if (colKey === "subject") {
                      return (
                        <div key="subject" className={`flex-1 min-w-0 truncate font-medium flex items-center ${!isLast ? "border-r border-[var(--border)]/45 pr-2" : ""}`}>
                          <span className="truncate">Asunto / Vista previa</span>
                          {swapBtns}
                        </div>
                      );
                    }
                    return (
                      <div
                        key="date"
                        style={{ width: dateColWidth }}
                        className={`shrink-0 font-medium flex items-center justify-between ${!isLast ? "border-r border-[var(--border)]/45 pr-2" : ""}`}
                      >
                        <span className={`truncate flex items-center ${isLast ? "ml-auto" : ""}`}>
                          <span>Fecha</span>
                          {swapBtns}
                        </span>
                        {!isLast && (
                          <span
                            onMouseDown={startDateColResize}
                            title="Arrastrá para cambiar el ancho de Fecha"
                            className="w-1.5 h-4 cursor-col-resize rounded bg-[var(--border)] hover:bg-[var(--primary)] shrink-0"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {!currentLabel && currentFolder === "scheduled" ? (
                  <div className="p-4 space-y-3">
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-center justify-between gap-2">
                      <span>⏰ Los correos programados se envían por Allytech SMTP automáticamente al llegar la hora (requiere tener la app abierta; si la PC estaba apagada, salen apenas la abras).</span>
                    </div>
                    {scheduledItems.length === 0 ? (
                      <div className="py-12 text-center text-xs text-[var(--muted-foreground)]">
                        No tenés correos programados. Usá la flechita <strong>▾</strong> al lado de <strong>Enviar</strong> en Redactar.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {scheduledItems.map((item) => (
                          <div key={item.id} className="p-3 rounded-xl bg-[var(--card)] border border-[var(--border)] flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="font-semibold truncate">
                                {item.req.to
                                  ? `Para: ${item.req.to}`
                                  : item.req.cc
                                  ? `CC: ${item.req.cc}`
                                  : `CCO: ${item.req.bcc}`}
                              </div>
                              <div className="truncate text-[var(--foreground)]">{item.req.subject}</div>
                              <div className="text-[11px] text-amber-400 font-medium">
                                ⏰ Sale: {formatLocalDateTime(item.scheduled_at, "", true)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await sendEmail(item.req);
                                    if (isTauri()) setScheduledItems(await removeScheduled(item.id));
                                    else setScheduledItems((prev) => prev.filter((x) => x.id !== item.id));
                                    notify("✓ Correo programado enviado ahora");
                                  } catch (e: any) {
                                    notify(`Error enviando: ${e}`);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer"
                              >
                                📤 Enviar ya
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isTauri()) setScheduledItems(await removeScheduled(item.id));
                                  else setScheduledItems((prev) => prev.filter((x) => x.id !== item.id));
                                  notify("✓ Envío programado cancelado");
                                }}
                                className="px-2.5 py-1 rounded-lg border border-[var(--border)] text-red-400 hover:bg-red-500/15 cursor-pointer"
                              >
                                🗑️ Cancelar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <>
                {syncing && pagedEmails.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
                    <div className="w-10 h-10 rounded-full border-2 border-[var(--primary)]/30 border-t-[var(--primary)] animate-spin" />
                    <div className="text-sm font-semibold text-[var(--foreground)]">Sincronizando correos...</div>
                    <div className="text-xs text-[var(--muted-foreground)]">Descargando cabeceras desde Gmail IMAP</div>
                  </div>
                )}

                {pagedEmails.map((m, idx) => {
                  const hlColor = importantColors[m.uid];
                  const isImp = Boolean(hlColor);
                  const isLight = isLightTheme(activeTheme);
                  const hlHexMap: Record<HighlightColor, string> = {
                    orange: isLight ? "#ea580c" : "#fb923c",
                    yellow: isLight ? "#ca8a04" : "#facc15",
                    emerald: isLight ? "#059669" : "#34d399",
                    sky: isLight ? "#0284c7" : "#38bdf8",
                    pink: isLight ? "#db2777" : "#f472b6",
                  };
                  const hlBgMap: Record<HighlightColor, string> = {
                    orange: isLight ? "rgba(234,88,12,0.14)" : "rgba(251,146,60,0.20)",
                    yellow: isLight ? "rgba(202,138,4,0.14)" : "rgba(250,204,21,0.18)",
                    emerald: isLight ? "rgba(5,150,105,0.13)" : "rgba(52,211,153,0.18)",
                    sky: isLight ? "rgba(2,132,199,0.13)" : "rgba(56,189,248,0.18)",
                    pink: isLight ? "rgba(219,39,119,0.13)" : "rgba(244,114,182,0.18)",
                  };
                  const hlHex = hlColor ? hlHexMap[hlColor] : undefined;
                  const densityCls =
                    listDensity === "compact"
                      ? "py-1 text-[11px]"
                      : listDensity === "large"
                      ? "py-3 text-sm"
                      : "py-2 text-xs";
                  const groupLabel = getGroupLabel(m);
                  const prevGroupLabel = idx > 0 ? getGroupLabel(pagedEmails[idx - 1]) : null;
                  const showGroupHeader = groupLabel && groupLabel !== prevGroupLabel;
                  const rowReminder = m.uid > 0 ? reminderByKey.get(`${currentLabel || currentFolder}:${m.uid}`) : undefined;
                  const isDueReminder = Boolean(rowReminder && rowReminder.remindAt <= reminderNowSec);
                  return (
                  <React.Fragment key={m.uid}>
                    {showGroupHeader && (
                      <div className="px-3 py-1.5 bg-[var(--sidebar)] border-t-2 border-[var(--primary)]/40 border-b border-[var(--border)] text-[11px] font-bold text-[var(--primary)] flex items-center justify-between">
                        <span>{groupLabel}</span>
                      </div>
                    )}
                  <div
                    data-mail-uid={m.uid}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", String(m.uid));
                      const batch =
                        selectedUids.includes(m.uid) && selectedUids.length > 1
                          ? selectedUids
                          : [m.uid];
                      e.dataTransfer.setData("application/x-putruele-uids", JSON.stringify(batch));
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setCtxMenu({ x: e.clientX, y: e.clientY, mail: m });
                    }}
                    onClick={() => handleOpenMail(m, layoutMode === "gmail")}
                    onDoubleClick={() => handleOpenMail(m, true)}
                    style={{
                      position: "relative",
                      ...(hlColor
                        ? {
                            backgroundImage: `linear-gradient(90deg, ${hlBgMap[hlColor]} 0%, transparent 85%)`,
                            borderLeft: `3px solid ${hlHex}`,
                          }
                        : m.unread
                        ? unreadStyle === "haz"
                          ? {
                              backgroundImage: isLight
                                ? "linear-gradient(90deg, rgba(15,108,189,0.13) 0%, rgba(15,108,189,0.04) 45%, transparent 100%)"
                                : "linear-gradient(90deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.05) 45%, rgba(255,255,255,0.01) 100%)",
                              boxShadow: isLight
                                ? "inset 3px 0 0 #0f6cbd, inset 8px 0 14px -8px rgba(15,108,189,0.35)"
                                : "inset 3px 0 0 rgba(255,255,255,0.92), inset 10px 0 18px -10px rgba(255,255,255,0.45)",
                            }
                          : {
                              backgroundImage: isLight
                                ? "linear-gradient(90deg, rgba(2,132,199,0.14) 0%, rgba(2,132,199,0.03) 85%)"
                                : "linear-gradient(90deg, rgba(34,211,238,0.20) 0%, rgba(34,211,238,0.04) 85%)",
                              borderLeft: `3px solid ${isLight ? "#0284c7" : "#22d3ee"}`,
                              boxShadow: isLight ? undefined : "inset 3px 0 12px rgba(34,211,238,0.20)",
                            }
                        : {}),
                      ...(m.uid === selectedUid
                        ? {
                            outline: "2px solid var(--primary)",
                            outlineOffset: "-2px",
                          }
                        : {}),
                    }}
                    className={`group scroll-mt-9 px-3 ${densityCls} cursor-pointer hover:bg-[var(--secondary)]/60 flex items-center gap-2.5 ${
                      m.uid === selectedUid ? "bg-[var(--primary)]/12" : ""
                    } ${isDueReminder ? "mail-reminder-due" : ""}`}
                  >
                    <div className="w-[114px] shrink-0 flex items-center gap-2">
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="p-2.5 -m-2.5 flex items-center justify-center cursor-pointer shrink-0"
                      title="Seleccionar correo"
                    >
                      <input
                        type="checkbox"
                        checked={selectedUids.includes(m.uid)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          setSelectedUids((prev) =>
                            e.target.checked ? [...prev, m.uid] : prev.filter((id) => id !== m.uid)
                          );
                        }}
                        className="cursor-pointer w-4 h-4 accent-[var(--primary)]"
                      />
                    </label>
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleStar(m); }}
                      title={m.starred ? "Quitar de Destacados" : "Marcar como Destacado"}
                      className={`shrink-0 text-sm leading-none ${m.starred ? "text-amber-400" : "text-[var(--muted-foreground)]/50 hover:text-amber-400"}`}
                    >
                      {m.starred ? "★" : "☆"}
                    </button>
                    <div className="relative shrink-0" onMouseDown={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHlPaletteUid((prev) => (prev === m.uid ? null : m.uid));
                        }}
                        title="Resaltar correo con color"
                        style={hlHex ? { color: hlHex } : undefined}
                        className={`p-0.5 rounded hover:bg-[var(--secondary)] cursor-pointer transition ${
                          hlHex ? "opacity-100" : "text-[var(--muted-foreground)]/45 hover:text-orange-400"
                        }`}
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m9 11-6 6v3h9l3-3" />
                          <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
                          <path d="M3 21h18" stroke={hlHex || "currentColor"} strokeWidth="2.5" />
                        </svg>
                      </button>
                      {hlPaletteUid === m.uid && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute left-6 top-1/2 -translate-y-1/2 z-40 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[var(--card)] border border-[var(--border)] shadow-2xl"
                        >
                          {(
                            [
                              ["orange", "bg-orange-400", "Naranja"],
                              ["yellow", "bg-yellow-400", "Amarillo"],
                              ["emerald", "bg-emerald-400", "Verde"],
                              ["sky", "bg-sky-400", "Celeste"],
                              ["pink", "bg-pink-400", "Rosa"],
                            ] as const
                          ).map(([cKey, bgCls, lbl]) => (
                            <button
                              key={cKey}
                              type="button"
                              onClick={() => setImportantColor(m.uid, cKey)}
                              className={`w-3.5 h-3.5 rounded-full ${bgCls} hover:scale-125 transition cursor-pointer ${
                                hlColor === cKey ? "ring-2 ring-white" : ""
                              }`}
                              title={lbl}
                            />
                          ))}
                          {hlColor && (
                            <>
                              <span className="w-px h-3 bg-[var(--border)] mx-0.5" />
                              <button
                                type="button"
                                onClick={() => setImportantColor(m.uid, null)}
                                className="text-[11px] text-[var(--muted-foreground)] hover:text-red-400 font-bold px-0.5 cursor-pointer"
                                title="Quitar resaltado"
                              >
                                ✕
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    {m.unread ? (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          background:
                            unreadStyle === "haz"
                              ? isLight
                                ? "#0f6cbd"
                                : "#ffffff"
                              : isLight
                              ? "#0284c7"
                              : "#22d3ee",
                          boxShadow: isLight
                            ? undefined
                            : unreadStyle === "haz"
                            ? "0 0 6px rgba(255,255,255,0.65)"
                            : "0 0 6px #22d3ee",
                        }}
                      />
                    ) : (
                      <span className="w-2 h-2 shrink-0" />
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(m);
                      }}
                      title="Eliminar correo"
                      className="p-1.5 rounded-lg text-[var(--muted-foreground)]/60 hover:text-red-400 hover:bg-red-500/15 transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    </div>
                    {colOrder.map((colKey, colIdx) => {
                      const isLast = colIdx === colOrder.length - 1;
                      if (colKey === "sender") {
                        return (
                          <span
                            key="sender"
                            className={`shrink-0 truncate pr-2 ${!isLast ? "border-r border-[var(--border)]/45" : ""} ${m.unread ? "font-bold text-[var(--foreground)]" : "font-normal text-[var(--foreground)]/80"}`}
                            style={{ width: senderColWidth }}
                          >
                            {!currentLabel && currentFolder === "sent"
                              ? (() => {
                                  const toText =
                                    (m.to_email || "")
                                      .split(",")
                                      .map((part) => {
                                        const trimmed = part.trim();
                                        const idx = trimmed.indexOf("<");
                                        if (idx > 0) return trimmed.slice(0, idx).replace(/["']/g, "").trim();
                                        return trimmed.replace(/[<>]/g, "");
                                      })
                                      .filter(Boolean)
                                      .join(", ") || "(Sin destinatario)";
                                  const fromLow = (m.from_email || "").trim().toLowerCase();
                                  const primarySmtp = (config.smtp_email || "").trim().toLowerCase();
                                  const primaryGmail = (config.gmail_email || "").trim().toLowerCase();
                                  const isSecondary =
                                    Boolean(fromLow) && fromLow !== primarySmtp && fromLow !== primaryGmail;
                                  const extraMatch = isSecondary
                                    ? (config.extra_smtp_accounts || []).find(
                                        (a) => (a.smtp_email || "").trim().toLowerCase() === fromLow
                                      )
                                    : undefined;
                                  const outLabel = extraMatch?.label?.trim() || m.from_email;
                                  return (
                                    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                                      <span className="truncate">{`Para: ${toText}`}</span>
                                      {isSecondary && (
                                        <span
                                          className="shrink-0 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-400 text-[9px] font-semibold"
                                          title={`Enviado desde ${m.from_email}`}
                                        >
                                          📤 {outLabel}
                                        </span>
                                      )}
                                    </span>
                                  );
                                })()
                              : m.from_name}
                          </span>
                        );
                      }
                      if (colKey === "subject") {
                        return (
                          <div key="subject" className={`flex-1 min-w-0 ${!isLast ? "border-r border-[var(--border)]/45 pr-2" : ""}`}>
                            <div className="truncate flex items-center gap-1">
                              {(m.has_attachments || (m.attachments && m.attachments.length > 0)) && (
                                <span title="Tiene archivos adjuntos" className="shrink-0 text-[var(--muted-foreground)]">
                                  📎
                                </span>
                              )}
                              {isSuspicious(m) && <span className="px-1.5 py-0.5 rounded bg-red-600 text-white mr-1 shrink-0">⚠️ Sospechoso</span>}
                              <span className={m.unread ? "font-bold" : ""}>{m.subject}</span>
                              <span className="text-[var(--muted-foreground)] truncate"> — {m.snippet}</span>
                            </div>
                            {m.attachments && m.attachments.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {m.attachments.slice(0, 3).map((a, idx) => {
                                  const lower = a.filename.toLowerCase();
                                  const badge = lower.endsWith(".pdf")
                                    ? { txt: "PDF", cls: "bg-red-600 text-white" }
                                    : /\.(xlsx?|csv)$/i.test(lower)
                                    ? { txt: "XLS", cls: "bg-emerald-600 text-white" }
                                    : /\.(docx?)$/i.test(lower)
                                    ? { txt: "DOC", cls: "bg-blue-600 text-white" }
                                    : /\.(png|jpe?g|gif|webp|bmp)$/i.test(lower)
                                    ? { txt: "IMG", cls: "bg-rose-600 text-white" }
                                    : { txt: "FILE", cls: "bg-zinc-600 text-white" };
                                  return (
                                    <button
                                      key={`${a.filename}-${idx}`}
                                      disabled={a.is_dangerous || previewLoading}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!a.is_dangerous && !previewLoading) handlePreviewAttachment(m, a.filename);
                                      }}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] text-[11px] max-w-[170px] ${
                                        previewLoading ? "opacity-60 cursor-wait" : ""
                                      }`}
                                      title={a.filename}
                                    >
                                      {previewLoading && previewLoadingName === a.filename ? (
                                        <span className="w-3 h-3 rounded-full border-2 border-[var(--primary)] border-t-transparent animate-spin shrink-0" />
                                      ) : (
                                        <span className={`px-1 rounded text-[9px] font-bold shrink-0 ${badge.cls}`}>{badge.txt}</span>
                                      )}
                                      <span className="truncate">{a.filename}</span>
                                    </button>
                                  );
                                })}
                                {m.attachments.length > 3 && (
                                  <span className="text-[11px] text-[var(--muted-foreground)] self-center">
                                    +{m.attachments.length - 3}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      }
                      return (
                        <div
                          key="date"
                          style={{ width: dateColWidth }}
                          className={`shrink-0 flex items-center gap-1.5 ${!isLast ? "border-r border-[var(--border)]/45 pr-2 justify-start" : "justify-end"}`}
                        >
                          {m.uid > 0 && currentFolder !== "scheduled" && (
                            rowReminder ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openReminderModal(m);
                                }}
                                title={
                                  rowReminder.note
                                    ? `Recordatorio: ${formatReminderShort(rowReminder.remindAt)} — ${rowReminder.note}`
                                    : `Recordatorio: ${formatReminderShort(rowReminder.remindAt)}`
                                }
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 transition cursor-pointer ${
                                  isDueReminder
                                    ? "bg-red-500 text-white animate-pulse"
                                    : "bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25"
                                }`}
                              >
                                🔔 {formatReminderShort(rowReminder.remindAt)}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openReminderModal(m);
                                }}
                                title="Programar recordatorio"
                                className="opacity-0 group-hover:opacity-100 px-1 py-0.5 rounded text-[11px] text-[var(--muted-foreground)] hover:text-red-400 hover:bg-red-500/10 transition shrink-0 cursor-pointer"
                              >
                                🔔
                              </button>
                            )
                          )}
                          <span
                            title={formatLocalDateTime(m.timestamp, m.date_display, true)}
                            style={
                              hlHex
                                ? { color: hlHex }
                                : m.unread
                                ? { color: isLightTheme(activeTheme) ? "#0284c7" : "#22d3ee" }
                                : undefined
                            }
                            className={`shrink-0 truncate ${m.unread || isImp ? "font-bold" : "text-[var(--muted-foreground)]"}`}
                          >
                            {formatLocalDateTime(m.timestamp, m.date_display)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  </React.Fragment>
                  );
                })}
                </>
                )}
              </section>
            )}

            {selectedMail && layoutMode !== "gmail" && !readingFull && (
              <div
                onMouseDown={startSplitDrag}
                title="Arrastrá para ajustar el tamaño del panel de lectura"
                className={`group shrink-0 flex items-center justify-center bg-[var(--border)]/40 hover:bg-[var(--primary)]/30 transition select-none ${
                  layoutMode === "outlook-bottom"
                    ? "h-2 w-full cursor-row-resize"
                    : "w-2 h-full cursor-col-resize"
                }`}
              >
                <div
                  className={`rounded-full bg-[var(--muted-foreground)]/50 group-hover:bg-[var(--primary)] ${
                    layoutMode === "outlook-bottom" ? "w-12 h-1" : "h-12 w-1"
                  }`}
                />
              </div>
            )}

            {selectedMail && (layoutMode !== "gmail" || readingFull) && (
              <section className="flex-1 min-h-0 min-w-0 bg-[var(--background)] overflow-y-auto p-5">
                {readingFull && (
                  <div className="sticky top-0 z-20 -mx-5 -mt-5 px-5 pt-3 pb-2 pointer-events-none">
                    <button
                      type="button"
                      onClick={() => {
                        if (Date.now() - openedFullAtRef.current < 350) return;
                        setReadingFullSafe(false);
                      }}
                      className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--primary-foreground)]/20 bg-[var(--primary)] text-[var(--primary-foreground)] hover:brightness-110 text-xs font-bold shadow-lg transition cursor-pointer"
                    >
                      ← Volver a la lista
                    </button>
                  </div>
                )}
                <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 space-y-4">
                  {isSuspicious(selectedMail) && (
                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-xs text-red-400 flex items-center justify-between gap-2 flex-wrap">
                      <span>⚠️ Alerta Anti-Phishing: {selectedMail.phishing_reasons.join(" • ")}</span>
                      <button
                        onClick={() => markSenderSafe(selectedMail.from_email)}
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0"
                      >
                        ✓ Marcar remitente como seguro
                      </button>
                    </div>
                  )}
                  {!currentLabel && currentFolder === "spam" && (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/40 text-xs flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-amber-300 font-medium">🚫 Este correo está en Spam. ¿Lo conocés?</span>
                      <button
                        onClick={() => handleNotSpam(selectedMail)}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0 transition"
                      >
                        ✓ No es spam (mover a Recibidos y lista blanca)
                      </button>
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <h1 className="text-base font-semibold">{selectedMail.subject}</h1>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        onClick={() => {
                          const folder = currentLabel || currentFolder;
                          setEmails((prev) => prev.map((x) => (x.uid === selectedMail.uid ? { ...x, unread: true } : x)));
                          if (isTauri()) {
                            setUnread(folder, selectedMail.uid, true)
                              .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
                              .catch((e: any) => notify(`Error actualizando estado: ${e}`));
                          }
                          if (layoutMode === "gmail") {
                            setReadingFullSafe(false);
                            setSelectedUid(null);
                          }
                          notify("📩 Marcado como no leído");
                        }}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs transition"
                        title="Marcar como no leído"
                      >
                        📩 No leído
                      </button>
                      <button
                        onClick={() => handleReply(selectedMail)}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs transition"
                        title="Responder"
                      >
                        ↩️ Responder
                      </button>
                      <button
                        onClick={() => handleReplyAll(selectedMail)}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs transition"
                        title="Responder a todos"
                      >
                        ↩️👥 A todos
                      </button>
                      <button
                        onClick={() => handleForward(selectedMail)}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs transition"
                        title="Reenviar"
                      >
                        ↪️ Reenviar
                      </button>
                      <button
                        onClick={() => handleForwardAsAttachment(selectedMail)}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs transition"
                        title="Reenviar como adjunto"
                      >
                        📎 Reenviar como adjunto
                      </button>
                      <button
                        onClick={() => createNoteFromMail(selectedMail)}
                        className="px-2.5 py-1 rounded border border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 font-semibold text-xs transition"
                        title="Crear Sticky Note vinculada a este correo"
                      >
                        📝 + Nota
                      </button>
                      {!(!currentLabel && currentFolder === "spam") && (
                        <button
                          onClick={() => handleMarkAsSpam(selectedMail)}
                          className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-amber-500 hover:bg-amber-500/10 text-amber-400 text-xs transition"
                          title="Marcar como Spam"
                        >
                          🚫 Spam
                        </button>
                      )}
                      <button
                        onClick={() => handlePrintMail(selectedMail)}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs flex items-center gap-1 transition"
                        title="Imprimir correo"
                      >
                        🖨️ Imprimir
                      </button>
                      <button
                        onClick={() => exportEml(selectedMail)}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs transition"
                      >
                        💾 Guardar (.eml)
                      </button>
                      <span
                        onPointerDown={(e) => {
                          const safeHtmlBody = selectedMail.body_html
                            ? sanitizeEmailHtml(selectedMail.body_html)
                            : `<pre style="font-family:sans-serif;white-space:pre-wrap;">${textToBasicHtml(selectedMail.body_text || selectedMail.snippet || "")}</pre>`;
                          const docHtml = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${selectedMail.subject}</title></head><body style="font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#111827;"><div style="border-bottom:1px solid #d1d5db;padding-bottom:12px;margin-bottom:16px;"><h2 style="margin:0 0 8px 0;">${selectedMail.subject}</h2><div style="font-size:13px;color:#4b5563;"><strong>De:</strong> ${selectedMail.from_name} &lt;${selectedMail.from_email}&gt;<br><strong>Para:</strong> ${selectedMail.to_email}<br><strong>Fecha:</strong> ${formatLocalDateTime(selectedMail.timestamp, selectedMail.date_display, true)}</div></div>${safeHtmlBody}</body></html>`;
                          const safeName = `${(selectedMail.subject || "correo").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48)}.html`;
                          startNativeDragPrep(e, () => prepareEmailDragFile(safeName, docHtml));
                        }}
                        onPointerMove={handleNativeDragMove}
                        onPointerUp={endNativeDrag}
                        onPointerCancel={endNativeDrag}
                        className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] text-xs transition cursor-grab active:cursor-grabbing select-none"
                        title="Mantené apretado y arrastrá hacia el Escritorio o una carpeta de Windows"
                      >
                        📤 Arrastrar al Escritorio
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)] border-b border-[var(--border)] pb-3 space-y-1">
                    <div>
                      De: <strong className="text-[var(--foreground)]">{selectedMail.from_name}</strong> &lt;{selectedMail.from_email}&gt; • {formatLocalDateTime(selectedMail.timestamp, selectedMail.date_display, true)}
                    </div>
                    {selectedMail.to_email && (
                      <div className="break-words">
                        Para: <span className="text-[var(--foreground)]">{selectedMail.to_email}</span>
                      </div>
                    )}
                    {selectedMail.cc_email && (
                      <div className="break-words">
                        CC: <span className="text-[var(--foreground)]">{selectedMail.cc_email}</span>
                      </div>
                    )}
                  </div>
                  {(() => {
                    const cacheKey = `${currentLabel || currentFolder}:${selectedMail.uid}`;
                    if (loadingMailUid === selectedMail.uid && !selectedMail.is_full && !fullLoadedRef.current.has(cacheKey)) {
                      return (
                        <div className="flex flex-col items-center justify-center py-14 gap-4">
                          <div className="relative w-14 h-14">
                            <div className="absolute inset-0 rounded-full border-4 border-[var(--border)]/40" />
                            <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[var(--primary)] border-r-[var(--primary)] animate-spin" />
                            <div
                              className="absolute inset-2 rounded-full border-2 border-transparent border-b-sky-400 animate-spin"
                              style={{ animationDirection: "reverse", animationDuration: "0.9s" }}
                            />
                            <div className="absolute inset-0 flex items-center justify-center text-sm">✉️</div>
                          </div>
                          <div className="text-center">
                            <div className="text-xs font-semibold text-[var(--foreground)]">Cargando contenido del correo...</div>
                            <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Descargando mensaje e imágenes desde el servidor</div>
                          </div>
                        </div>
                      );
                    }
                    const safeHtml = selectedMail.body_html ? sanitizeEmailHtml(selectedMail.body_html) : "";
                    const hasContent =
                      safeHtml.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim().length > 0 ||
                      safeHtml.includes("<img");
                    if (hasContent) {
                      return (
                        <div
                          className="rounded-lg bg-white text-[#18181b] p-4 border border-black/10 text-sm leading-relaxed overflow-x-auto [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded [&_img]:my-2 [&_a]:text-[#0f6cbd] [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600"
                          dangerouslySetInnerHTML={{ __html: safeHtml }}
                        />
                      );
                    }
                    return (
                      <div className="text-sm whitespace-pre-line leading-relaxed">
                        {selectedMail.body_text || selectedMail.snippet || "(Sin contenido de texto)"}
                      </div>
                    );
                  })()}
                  {selectedMail.attachments.length > 0 && (
                    <div className="pt-3 border-t border-[var(--border)] flex flex-wrap gap-2">
                      {selectedMail.attachments.map((a) => {
                        const isMacro =
                          a.is_dangerous &&
                          (/\.(xlsm|docm)$/i.test(a.filename) ||
                            (a.danger_reason || "").toLowerCase().includes("macro"));
                        const hardBlocked = a.is_dangerous && !isMacro;
                        return (
                          <button
                            key={a.filename}
                            type="button"
                            disabled={hardBlocked || previewLoading}
                            onPointerDown={(e) => {
                              if (hardBlocked) return;
                              const folder = currentLabel || currentFolder;
                              startNativeDragPrep(e, () =>
                                prepareAttachmentDragFile(folder, selectedMail.uid, a.filename)
                              );
                            }}
                            onPointerMove={handleNativeDragMove}
                            onPointerUp={endNativeDrag}
                            onPointerCancel={endNativeDrag}
                            onClick={() => {
                              if (suppressDragClickRef.current) {
                                suppressDragClickRef.current = false;
                                return;
                              }
                              if (hardBlocked) return;
                              if (isMacro) {
                                const ok = window.confirm(
                                  `⚠️ Advertencia de seguridad\n\nEl archivo "${a.filename}" contiene macros (.xlsm/.docm), que pueden ejecutar código en tu PC.\n\n¿Deseás abrirlo o descargarlo bajo tu propia responsabilidad?`
                                );
                                if (!ok) return;
                              }
                              handlePreviewAttachment(selectedMail, a.filename);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs transition select-none ${
                              hardBlocked
                                ? "border-red-500 text-red-400 bg-red-500/10 cursor-not-allowed"
                                : isMacro
                                ? "border-amber-500/70 text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 cursor-pointer"
                                : "border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] hover:bg-[var(--secondary)] cursor-pointer"
                            }`}
                            title={
                              hardBlocked
                                ? "Adjunto bloqueado por seguridad"
                                : isMacro
                                ? "Contiene macros: click para abrir bajo tu responsabilidad"
                                : "Click para previsualizar, o arrastrá hacia el Escritorio"
                            }
                          >
                            {hardBlocked
                              ? `🚫 ${a.filename} (Bloqueado: ${a.danger_reason})`
                              : isMacro
                              ? `⚠️ ${a.filename} (Con Macros — abrir bajo tu responsabilidad)`
                              : `📎 ${a.filename}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        </main>
        {showNotes && (
          <StickyNotesDrawer
            notes={stickyNotes}
            onOpenLinkedMail={openLinkedMail}
            onSaveNote={(note) => {
              setStickyNotes((prev) => {
                const exists = prev.some((n) => n.id === note.id);
                return exists ? prev.map((n) => (n.id === note.id ? note : n)) : [note, ...prev];
              });
              if (isTauri()) {
                saveStickyNote(note).catch(() => {});
              }
            }}
            onDeleteNote={(id) => {
              setStickyNotes((prev) => prev.filter((n) => n.id !== id));
              if (isTauri()) {
                deleteStickyNote(id).catch(() => {});
              }
            }}
            onImportNotes={(imported) => {
              setStickyNotes((prev) => {
                const map = new Map(prev.map((n) => [n.id, n]));
                imported.forEach((n) => map.set(n.id, n));
                return Array.from(map.values());
              });
              if (isTauri()) {
                importStickyNotes(imported).then(setStickyNotes).catch(() => {});
              }
            }}
            onSendNoteByEmail={(subject, body) => {
              openNewCompose("", subject, body);
            }}
            onClose={() => setShowNotes(false)}
            notify={notify}
          />
        )}
        {showCalculator && (
          <CasioCalculator onClose={() => setShowCalculator(false)} notify={notify} />
        )}

        {/* RIGHT SIDE DRAWER */}
        {sideApp && (
          <aside className="w-72 shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)] flex justify-between items-center text-sm font-semibold">
              <span>{sideApp === "calendar" ? "Google Calendar" : sideApp === "contacts" ? "Contactos" : "Google Tasks"}</span>
              <button onClick={() => setSideApp(null)}>✕</button>
            </div>
            <div className="p-3 overflow-y-auto space-y-2 text-xs">
              {sideApp === "contacts" && (
                <div className="space-y-2 pb-2 border-b border-[var(--border)]">
                  <button
                    onClick={async () => {
                      if (!isTauri()) return;
                      setProgressTask({ label: "Extrayendo contactos de Enviados...", pct: 50 });
                      try {
                        const list = await importContactsFromSent(200);
                        setContacts(list);
                        localStorage.setItem("pm_sent_contacts_imported", "1");
                        notify(`✓ ${list.length} contactos en memoria (incluyendo Enviados)`);
                      } catch (e: any) {
                        notify(`Error extrayendo de Enviados: ${e}`);
                      } finally {
                        setProgressTask(null);
                      }
                    }}
                    className="w-full py-1.5 px-2 rounded border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] font-medium"
                  >
                    📤 Extraer contactos de Enviados
                  </button>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        const blob = new Blob([JSON.stringify(contacts, null, 2)], { type: "application/json" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "contactos_putruele_backup.json";
                        a.click();
                        URL.revokeObjectURL(url);
                        notify(`✓ Backup de ${contacts.length} contactos descargado`);
                      }}
                      className="flex-1 py-1.5 px-2 rounded border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] font-medium"
                    >
                      💾 Backup (.json)
                    </button>
                    <label className="flex-1 py-1.5 px-2 rounded border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] font-medium text-center cursor-pointer" title="Importar backup .json o CSV exportado desde Google Contacts">
                      📂 Importar (.json/.csv)
                      <input
                        type="file"
                        accept=".json,.csv"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const reader = new FileReader();
                          reader.onload = async () => {
                            try {
                              const raw = String(reader.result || "");
                              let imported: ContactInfo[] = [];
                              if (f.name.toLowerCase().endsWith(".csv")) {
                                const parseCsvRow = (line: string) => {
                                  const cols: string[] = [];
                                  let cur = "", inQ = false;
                                  for (let i = 0; i < line.length; i++) {
                                    const ch = line[i];
                                    if (ch === '"') { inQ = !inQ; }
                                    else if (ch === "," && !inQ) { cols.push(cur.trim()); cur = ""; }
                                    else { cur += ch; }
                                  }
                                  cols.push(cur.trim());
                                  return cols;
                                };
                                const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
                                if (lines.length > 1) {
                                  const headers = parseCsvRow(lines[0]).map((h) => h.toLowerCase());
                                  const idxName = headers.findIndex((h) => h === "name" || h === "nombre");
                                  const idxFirst = headers.findIndex((h) => h.includes("first name") || h.includes("given name") || h === "nombre");
                                  const idxLast = headers.findIndex((h) => h.includes("last name") || h.includes("family name") || h === "apellido");
                                  const idxEmail = headers.findIndex((h) => h.includes("e-mail 1 - value") || h.includes("email 1 - value") || h.includes("e-mail address") || h === "email");
                                  for (let r = 1; r < lines.length; r++) {
                                    const cols = parseCsvRow(lines[r]);
                                    const emailRaw = idxEmail >= 0 ? cols[idxEmail] : cols.find((c) => c.includes("@")) || "";
                                    const email = emailRaw.split(":::")[0].trim();
                                    if (!email || !email.includes("@")) continue;
                                    const fullName = (idxName >= 0 && cols[idxName])
                                      ? cols[idxName]
                                      : `${idxFirst >= 0 ? cols[idxFirst] || "" : ""} ${idxLast >= 0 ? cols[idxLast] || "" : ""}`.trim();
                                    imported.push({ name: fullName || email, email, role: "Google CSV" });
                                  }
                                }
                              } else {
                                const parsed = JSON.parse(raw || "[]");
                                if (Array.isArray(parsed)) imported = parsed;
                              }

                              if (imported.length > 0) {
                                if (isTauri()) {
                                  setContacts(await importContactsBackup(imported));
                                } else {
                                  setContacts((prev) => [...imported, ...prev]);
                                }
                                notify(`✓ ${imported.length} contactos importados a la base local`);
                              } else {
                                notify("No se encontraron contactos válidos en el archivo");
                              }
                            } catch {
                              notify("Error leyendo el archivo (.json o .csv)");
                            }
                          };
                          reader.readAsText(f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const fd = new FormData(e.currentTarget);
                      const name = String(fd.get("cname") || "").trim();
                      const email = String(fd.get("cemail") || "").trim();
                      if (!email) return;
                      if (isTauri()) {
                        setContacts(await addLocalContact(name || email, email, "Local"));
                      } else {
                        setContacts((prev) => [{ name: name || email, email, role: "Local" }, ...prev]);
                      }
                      e.currentTarget.reset();
                      notify("✓ Contacto guardado en memoria local");
                    }}
                    className="space-y-1.5"
                  >
                    <input name="cname" placeholder="Nombre del contacto" className="w-full px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)]" />
                    <div className="flex gap-1">
                      <input name="cemail" type="email" required placeholder="correo@ejemplo.com" className="flex-1 px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)]" />
                      <button type="submit" className="px-2.5 py-1.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold">+</button>
                    </div>
                  </form>
                </div>
              )}
              {sideApp === "contacts" && (
                <div className="space-y-2 pb-2 border-b border-[var(--border)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                      👥 Grupos ({contactGroups.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGroup({
                          id: `local_${Date.now()}`,
                          name: "",
                          emails: [],
                          source: "local",
                        });
                        setEditingGroupText("");
                        setGroupSuggestOpen(false);
                      }}
                      className="px-2 py-0.5 rounded bg-[var(--primary)]/20 text-[var(--primary)] text-[11px] font-semibold cursor-pointer"
                    >
                      + Nuevo grupo
                    </button>
                  </div>

                  {editingGroup && (
                    <div className="p-2.5 rounded-lg bg-[var(--background)] border border-[var(--primary)]/50 space-y-2 relative">
                      <input
                        value={editingGroup.name}
                        onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })}
                        placeholder="Nombre del grupo (ej: Hortalizas)"
                        className="w-full px-2 py-1 rounded bg-[var(--card)] border border-[var(--border)] text-xs"
                      />
                      <div className="relative">
                        <textarea
                          value={editingGroupText}
                          onChange={(e) => {
                            setEditingGroupText(e.target.value);
                            setGroupSuggestOpen(true);
                          }}
                          onBlur={() => setTimeout(() => setGroupSuggestOpen(false), 180)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setGroupSuggestOpen(false);
                          }}
                          rows={3}
                          placeholder="Escribí nombre o correo (ej: juan)..."
                          className="w-full px-2 py-1 rounded bg-[var(--card)] border border-[var(--border)] text-xs focus:outline-none"
                        />
                        {groupSuggestOpen && (() => {
                          const lastSeg = editingGroupText.split(/[;,\n]/).pop() || "";
                          const spaceAfterEmail = lastSeg.match(/^\s*([^@\s]+@[^@\s]+\.[^@\s]+)\s+(.*)$/i);
                          const token = spaceAfterEmail
                            ? spaceAfterEmail[2].trim().toLowerCase()
                            : lastSeg.trim().toLowerCase();
                          const matches = !token
                            ? spaceAfterEmail
                              ? contacts.slice(0, 6)
                              : []
                            : contacts
                                .filter(
                                  (c) =>
                                    c.name.toLowerCase().includes(token) ||
                                    c.email.toLowerCase().includes(token)
                                )
                                .slice(0, 6);
                          if (matches.length === 0) return null;
                          return (
                            <div className="absolute left-0 right-0 top-full mt-1 z-[80] bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl py-1 max-h-44 overflow-y-auto">
                              {matches.map((c) => (
                                <button
                                  key={c.email}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    const parts = editingGroupText.split(/[;,\n]/);
                                    const prevLast = parts.pop() || "";
                                    const existing = parts.map((p) => p.trim()).filter(Boolean);
                                    const sp = prevLast.match(/^\s*([^@\s]+@[^@\s]+\.[^@\s]+)\s+(.*)$/i);
                                    if (sp) existing.push(sp[1].trim());
                                    const prefix = existing.join("; ");
                                    setEditingGroupText(
                                      prefix ? `${prefix}; ${c.email}; ` : `${c.email}; `
                                    );
                                    setGroupSuggestOpen(false);
                                  }}
                                  className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] flex items-center justify-between gap-2 text-xs cursor-pointer"
                                >
                                  <span className="font-semibold truncate">{c.name}</span>
                                  <span className="text-[var(--muted-foreground)] truncate">{c.email}</span>
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGroup(null);
                            setEditingGroupText("");
                          }}
                          className="px-2 py-1 rounded border border-[var(--border)] text-[11px] cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!editingGroup.name.trim()) return notify("Ingresá un nombre para el grupo");
                            const parsedEmails = Array.from(
                              new Set(
                                editingGroupText
                                  .split(/[;,\s\n]+/)
                                  .map((s) => s.trim().toLowerCase())
                                  .filter((s) => s.includes("@"))
                              )
                            );
                            const clean: ContactGroupInfo = {
                              ...editingGroup,
                              name: editingGroup.name.trim(),
                              emails: parsedEmails,
                            };
                            if (isTauri()) {
                              setContactGroups(await saveContactGroup(clean));
                            } else {
                              setContactGroups((prev) => [
                                clean,
                                ...prev.filter((x) => x.id !== clean.id),
                              ]);
                            }
                            setEditingGroup(null);
                            setEditingGroupText("");
                            notify(`✓ Grupo "${clean.name}" guardado (${parsedEmails.length} contactos)`);
                          }}
                          className="px-2.5 py-1 rounded bg-[var(--primary)] text-[var(--primary-foreground)] text-[11px] font-semibold cursor-pointer"
                        >
                          Guardar
                        </button>
                      </div>
                    </div>
                  )}

                  {contactGroups.map((g) => (
                    <div
                      key={g.id}
                      className="p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          👥 {g.name}{" "}
                          <span className="text-[10px] text-[var(--muted-foreground)] font-normal">
                            ({g.emails.length})
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--muted-foreground)] truncate">
                          {g.source === "google" ? "Google Contacts" : "Grupo local"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openNewCompose(g.emails.join("; "))}
                          className="px-1.5 py-1 border border-[var(--border)] rounded hover:border-[var(--primary)] cursor-pointer"
                          title="Enviar correo a todo el grupo"
                        >
                          ✉️
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGroup(g);
                            setEditingGroupText(g.emails.length ? `${g.emails.join("; ")}; ` : "");
                            setGroupSuggestOpen(false);
                          }}
                          className="px-1.5 py-1 border border-[var(--border)] rounded hover:border-[var(--primary)] cursor-pointer"
                          title="Editar grupo"
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (isTauri()) {
                              setContactGroups(await deleteContactGroup(g.id));
                            } else {
                              setContactGroups((prev) => prev.filter((x) => x.id !== g.id));
                            }
                          }}
                          className="px-1.5 py-1 border border-[var(--border)] rounded text-red-400 hover:border-red-400 cursor-pointer"
                          title="Eliminar grupo"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {sideApp === "contacts" && contacts.map((c) => (
                <div key={c.email} className="p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] flex justify-between items-center gap-1.5">
                  <div className="truncate min-w-0">
                    <div className="font-semibold truncate">{c.name}</div>
                    <div className="text-[var(--muted-foreground)] truncate">{c.email}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openMeetingModal({ attendees: c.email, title: `Reunión con ${c.name || c.email}` })}
                      className="px-2 py-1 border border-[var(--border)] hover:border-[var(--primary)] rounded cursor-pointer"
                      title="Agendar reunión con este contacto"
                    >
                      📅
                    </button>
                    <button onClick={() => openNewCompose(c.email)} className="px-2 py-1 border border-[var(--border)] hover:border-[var(--primary)] rounded cursor-pointer" title="Enviar correo">✉️</button>
                  </div>
                </div>
              ))}
              {sideApp === "calendar" && (
                <button
                  type="button"
                  onClick={() => openMeetingModal()}
                  className="w-full py-2 px-3 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:opacity-90 transition cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>📅</span>
                  <span>+ Nueva reunión</span>
                </button>
              )}
              {sideApp === "calendar" && calendarEvents.map((ev) => (
                <div key={ev.id} className="p-2 rounded-lg bg-[var(--background)] border border-[var(--border)]">
                  <div className="font-semibold">{ev.day} • {ev.time}</div>
                  <div>{ev.title}</div>
                </div>
              ))}
              {sideApp === "tasks" && tasks.map((t) => (
                <div key={t.id} className="p-2 rounded-lg bg-[var(--background)] border border-[var(--border)]">
                  <div className={t.done ? "line-through text-[var(--muted-foreground)]" : ""}>{t.title}</div>
                </div>
              ))}
              {((sideApp === "contacts" && !contacts.length) || (sideApp === "calendar" && !calendarEvents.length) || (sideApp === "tasks" && !tasks.length)) && (
                <div className="text-[var(--muted-foreground)]">Iniciá sesión con Google OAuth 2.0 en Configuración para sincronizar.</div>
              )}
            </div>
          </aside>
        )}

        {/* RIGHT VERTICAL RAIL */}
        {!sidebarCollapsed && (
        <aside className="w-11 shrink-0 flex flex-col items-center py-2 gap-3">
          <button
            onClick={() => openSideApp("calendar")}
            className={`relative w-9 h-9 rounded-full hover:bg-[var(--secondary)] flex items-center justify-center ${
              calendarBeacon ? "ring-2 ring-red-500/80 bg-red-500/15" : ""
            }`}
            title={calendarBeacon ? `¡Evento próximo!: ${calendarBeacon.title} (${calendarBeacon.whenTxt})` : "Google Calendar"}
          >
            <span>📅</span>
            {calendarBeacon && (
              <span className="absolute -top-0.5 -right-0.5 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-90" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)]" />
              </span>
            )}
          </button>
          <button onClick={() => openSideApp("contacts")} className="w-9 h-9 rounded-full hover:bg-[var(--secondary)] flex items-center justify-center" title="Contactos de Google">👤</button>
          <button onClick={() => openSideApp("tasks")} className="w-9 h-9 rounded-full hover:bg-[var(--secondary)] flex items-center justify-center" title="Google Tasks">✓</button>
          <button
            type="button"
            onClick={() => {
              if (isTauri()) {
                localStorage.setItem("pm_gchat_enabled", "1");
                openGoogleChatWindow(false).catch((e) => notify(`Error abriendo Google Chat: ${e}`));
              } else {
                window.open("https://chat.google.com", "_blank");
              }
            }}
            className="w-9 h-9 rounded-full hover:bg-[var(--secondary)] flex items-center justify-center transition"
            title="Google Chat (ventana integrada)"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
              <path d="M4 5.5A2.5 2.5 0 016.5 3h11A2.5 2.5 0 0120 5.5v7.5a2.5 2.5 0 01-2.5 2.5H8l-4 4V5.5z" fill="#00AC47" />
              <path d="M5.5 7.5A2 2 0 017.5 5.5h9a2 2 0 012 2v5a2 2 0 01-2 2h-9a2 2 0 01-2-2v-5z" fill="#38BDF8" opacity="0.35" />
              <path d="M9 10.2c.7 1.3 1.8 2 3 2s2.3-.7 3-2" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setShowCalculator((v) => !v)}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
              showCalculator ? "bg-sky-500/20 ring-1 ring-sky-400" : "hover:bg-[var(--secondary)]"
            }`}
            title="Calculadora"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
              <rect x="4" y="2" width="16" height="20" rx="3" fill="#232830" stroke="#64748b" strokeWidth="1.5" />
              <rect x="6.5" y="4.5" width="11" height="4" rx="1" fill="#a1b18a" />
              <rect x="6.5" y="10.5" width="2.5" height="2.2" rx="0.5" fill="#f97316" />
              <rect x="10.75" y="10.5" width="2.5" height="2.2" rx="0.5" fill="#94a3b8" />
              <rect x="15" y="10.5" width="2.5" height="2.2" rx="0.5" fill="#0ea5e9" />
              <rect x="6.5" y="14" width="2.5" height="2.2" rx="0.5" fill="#94a3b8" />
              <rect x="10.75" y="14" width="2.5" height="2.2" rx="0.5" fill="#94a3b8" />
              <rect x="15" y="14" width="2.5" height="2.2" rx="0.5" fill="#0ea5e9" />
              <rect x="6.5" y="17.5" width="6.75" height="2.2" rx="0.5" fill="#94a3b8" />
              <rect x="15" y="17.5" width="2.5" height="2.2" rx="0.5" fill="#10b981" />
            </svg>
          </button>
        </aside>
        )}
      </div>

      {/* FLOATING COMPOSE (Movable & Resizable Windows-style) */}
      {composeOpen && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const rawUid = e.dataTransfer.getData("text/plain");
            const droppedUid = Number(rawUid);
            const draggedMail = droppedUid ? emails.find((m) => m.uid === droppedUid) : undefined;
            if (draggedMail) {
              e.preventDefault();
              e.stopPropagation();
              attachEmailToCompose(draggedMail);
              return;
            }
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              e.preventDefault();
              handleAttachFiles(e.dataTransfer.files);
            }
          }}
          style={
            composeMin
              ? { right: 16, bottom: 0, width: 270 }
              : composeMax
              ? { inset: 24 }
              : { left: composeRect.x, top: composeRect.y, width: composeRect.w, height: composeRect.h }
          }
          className={`fixed z-50 flex flex-col bg-[var(--card)] border border-[var(--border)] shadow-2xl overflow-hidden ${
            composeMin ? "rounded-t-xl compose-min-amber" : "rounded-xl"
          }`}
        >
          <div
            onMouseDown={startComposeDrag}
            onClick={() => composeMin && setComposeMin(false)}
            className={`px-4 py-2 border-b border-[var(--border)] flex justify-between items-center cursor-move select-none ${
              composeMin ? "bg-transparent" : "bg-[var(--sidebar)]"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {composeMin && <span className="compose-min-dot" />}
              <span className="text-sm font-semibold truncate">{composeSubject || "Mensaje nuevo"}</span>
            </div>
            <div className="flex gap-2 text-xs">
              <button onClick={(e) => { e.stopPropagation(); setComposeMin(!composeMin); }} className="px-1.5 py-0.5 rounded hover:bg-[var(--secondary)]" title="Minimizar">_</button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (composeMin) {
                    setComposeMin(false);
                    setComposeMax(true);
                  } else {
                    setComposeMax(!composeMax);
                  }
                }}
                className="px-1.5 py-0.5 rounded hover:bg-[var(--secondary)]"
                title="Maximizar / Restaurar"
              >
                ⤢
              </button>
              <button onClick={(e) => { e.stopPropagation(); setComposeOpen(false); }} className="px-1.5 py-0.5 rounded hover:bg-red-500/20" title="Cerrar">✕</button>
            </div>
          </div>
          <div className={`flex-1 flex flex-col min-h-0 ${composeMin ? "hidden" : ""}`}>
              <div className="px-4 divide-y divide-[var(--border)] text-xs shrink-0 border-b border-[var(--border)]">
                {(config.extra_smtp_accounts || []).length > 0 ? (
                  <div className="py-1.5 flex items-center gap-2 text-[var(--muted-foreground)]">
                    <span className="shrink-0">De:</span>
                    <select
                      value={composeSmtpAccountId}
                      onChange={(e) => setComposeSmtpAccountId(e.target.value)}
                      style={{ colorScheme: COLOR_THEMES[activeTheme]?.["--input-bg"] ? "light" : undefined }}
                      className="flex-1 bg-[var(--input-bg,var(--background))] border border-[var(--input-border,var(--border))] rounded-md px-2 py-1 text-xs text-[var(--input-fg,var(--foreground))] focus:outline-none"
                    >
                      <option value="">
                        {config.smtp_email} (Principal • {config.smtp_port})
                      </option>
                      {(config.extra_smtp_accounts || []).map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.smtp_email} ({acc.label || acc.smtp_host} • {acc.smtp_port})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="py-1.5 text-[var(--muted-foreground)]">De: {config.smtp_email} (Allytech {config.smtp_port})</div>
                )}
                <div className="relative flex items-center gap-2 py-1.5">
                  <span className="text-[var(--muted-foreground)] shrink-0">Para</span>
                  <input
                    value={composeTo}
                    onBlur={() => setTimeout(() => setActiveRecipientField((f) => (f === "to" ? null : f)), 180)}
                    onChange={(e) => { setComposeTo(e.target.value); setActiveRecipientField("to"); setSuggestIdx(0); }}
                    onKeyDown={(e) => {
                      const list = activeRecipientField === "to" ? getContactSuggestions(composeTo) : [];
                      if (list.length > 0) {
                        if (e.key === "ArrowDown") {
                          e.preventDefault();
                          e.stopPropagation();
                          setSuggestIdx((i) => (i + 1) % list.length);
                          return;
                        }
                        if (e.key === "ArrowUp") {
                          e.preventDefault();
                          e.stopPropagation();
                          setSuggestIdx((i) => (i - 1 + list.length) % list.length);
                          return;
                        }
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.stopPropagation();
                          const pick = list[Math.min(suggestIdx, list.length - 1)];
                          if (pick) applyContactSuggestion("to", pick.email);
                          setSuggestIdx(0);
                          return;
                        }
                      }
                      if (e.key === "Escape") setActiveRecipientField(null);
                    }}
                    placeholder="Escribí nombre o correo..."
                    className={`flex-1 focus:outline-none text-sm min-w-0 text-[var(--input-fg,var(--foreground))] placeholder:text-[var(--input-placeholder,var(--muted-foreground))] ${
                      COLOR_THEMES[activeTheme]?.["--input-bg"]
                        ? "bg-[var(--input-bg)] border border-[var(--input-border)] rounded-md px-2.5 py-1 my-0.5"
                        : "bg-transparent"
                    }`}
                  />
                  {composeTo
                    .split(/[;,\s]+/)
                    .filter((s) => s.includes("@")).length >= 2 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const emailsList = Array.from(
                          new Set(
                            `${composeTo};${composeCc}`
                              .split(/[;,\s]+/)
                              .map((s) => s.trim().toLowerCase())
                              .filter((s) => s.includes("@"))
                          )
                        );
                        if (emailsList.length < 2) return;
                        const name = window.prompt("Nombre para guardar este grupo (ej: Hortalizas):");
                        if (!name || !name.trim()) return;
                        const clean: ContactGroupInfo = {
                          id: `local_${Date.now()}`,
                          name: name.trim(),
                          emails: emailsList,
                          source: "local",
                        };
                        if (isTauri()) {
                          setContactGroups(await saveContactGroup(clean));
                        } else {
                          setContactGroups((prev) => [clean, ...prev]);
                        }
                        notify(`✓ Grupo "${clean.name}" guardado con ${emailsList.length} contactos`);
                      }}
                      title="Guardar estos destinatarios como grupo"
                      className="shrink-0 px-2 py-0.5 rounded bg-[var(--primary)]/20 text-[var(--primary)] hover:bg-[var(--primary)]/30 text-[11px] font-semibold cursor-pointer"
                    >
                      👥+ Grupo
                    </button>
                  )}
                  <button type="button" onClick={() => setShowCc(!showCc)} className="shrink-0 hover:text-[var(--foreground)]">CC</button>
                  <button type="button" onClick={() => setShowBcc(!showBcc)} className="shrink-0 hover:text-[var(--foreground)]">CCO</button>
                  {activeRecipientField === "to" && getContactSuggestions(composeTo).length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-[70] bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl py-1 max-h-48 overflow-y-auto">
                      {getContactSuggestions(composeTo).map((c, idx) => (
                        <button
                          key={c.email}
                          type="button"
                          onMouseEnter={() => setSuggestIdx(idx)}
                          onMouseDown={(e) => { e.preventDefault(); applyContactSuggestion("to", c.email); setSuggestIdx(0); }}
                          className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 ${
                            idx === suggestIdx ? "bg-[var(--primary)]/20 text-[var(--foreground)]" : "hover:bg-[var(--secondary)]"
                          }`}
                        >
                          <span className="font-semibold truncate">{c.name}</span>
                          <span className="text-[var(--muted-foreground)] truncate">{c.email}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {showCc && (
                  <div className="relative">
                    <input
                      value={composeCc}
                      onBlur={() => setTimeout(() => setActiveRecipientField((f) => (f === "cc" ? null : f)), 180)}
                      onChange={(e) => { setComposeCc(e.target.value); setActiveRecipientField("cc"); setSuggestIdx(0); }}
                      onKeyDown={(e) => {
                        const list = activeRecipientField === "cc" ? getContactSuggestions(composeCc) : [];
                        if (list.length > 0) {
                          if (e.key === "ArrowDown") {
                            e.preventDefault();
                            e.stopPropagation();
                            setSuggestIdx((i) => (i + 1) % list.length);
                            return;
                          }
                          if (e.key === "ArrowUp") {
                            e.preventDefault();
                            e.stopPropagation();
                            setSuggestIdx((i) => (i - 1 + list.length) % list.length);
                            return;
                          }
                          if (e.key === "Enter") {
                            e.preventDefault();
                            e.stopPropagation();
                            const pick = list[Math.min(suggestIdx, list.length - 1)];
                            if (pick) applyContactSuggestion("cc", pick.email);
                            setSuggestIdx(0);
                            return;
                          }
                        }
                        if (e.key === "Escape") setActiveRecipientField(null);
                      }}
                      placeholder="CC"
                      className={`w-full focus:outline-none text-[var(--input-fg,var(--foreground))] placeholder:text-[var(--input-placeholder,var(--muted-foreground))] ${
                        COLOR_THEMES[activeTheme]?.["--input-bg"]
                          ? "bg-[var(--input-bg)] border border-[var(--input-border)] rounded-md px-2.5 py-1 my-1"
                          : "py-1.5 bg-transparent"
                      }`}
                    />
                    {activeRecipientField === "cc" && getContactSuggestions(composeCc).length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-[70] bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl py-1 max-h-48 overflow-y-auto">
                        {getContactSuggestions(composeCc).map((c, idx) => (
                          <button
                            key={c.email}
                            type="button"
                            onMouseEnter={() => setSuggestIdx(idx)}
                            onMouseDown={(e) => { e.preventDefault(); applyContactSuggestion("cc", c.email); setSuggestIdx(0); }}
                            className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 ${
                              idx === suggestIdx ? "bg-[var(--primary)]/20 text-[var(--foreground)]" : "hover:bg-[var(--secondary)]"
                            }`}
                          >
                            <span className="font-semibold truncate">{c.name}</span>
                            <span className="text-[var(--muted-foreground)] truncate">{c.email}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {showBcc && (
                  <div className="relative">
                    <input
                      value={composeBcc}
                      onBlur={() => setTimeout(() => setActiveRecipientField((f) => (f === "bcc" ? null : f)), 180)}
                      onChange={(e) => { setComposeBcc(e.target.value); setActiveRecipientField("bcc"); setSuggestIdx(0); }}
                      onKeyDown={(e) => {
                        const list = activeRecipientField === "bcc" ? getContactSuggestions(composeBcc) : [];
                        if (list.length > 0) {
                          if (e.key === "ArrowDown") {
                            e.preventDefault();
                            e.stopPropagation();
                            setSuggestIdx((i) => (i + 1) % list.length);
                            return;
                          }
                          if (e.key === "ArrowUp") {
                            e.preventDefault();
                            e.stopPropagation();
                            setSuggestIdx((i) => (i - 1 + list.length) % list.length);
                            return;
                          }
                          if (e.key === "Enter") {
                            e.preventDefault();
                            e.stopPropagation();
                            const pick = list[Math.min(suggestIdx, list.length - 1)];
                            if (pick) applyContactSuggestion("bcc", pick.email);
                            setSuggestIdx(0);
                            return;
                          }
                        }
                        if (e.key === "Escape") setActiveRecipientField(null);
                      }}
                      placeholder="CCO"
                      className={`w-full focus:outline-none text-[var(--input-fg,var(--foreground))] placeholder:text-[var(--input-placeholder,var(--muted-foreground))] ${
                        COLOR_THEMES[activeTheme]?.["--input-bg"]
                          ? "bg-[var(--input-bg)] border border-[var(--input-border)] rounded-md px-2.5 py-1 my-1"
                          : "py-1.5 bg-transparent"
                      }`}
                    />
                    {activeRecipientField === "bcc" && getContactSuggestions(composeBcc).length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-[70] bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl py-1 max-h-48 overflow-y-auto">
                        {getContactSuggestions(composeBcc).map((c, idx) => (
                          <button
                            key={c.email}
                            type="button"
                            onMouseEnter={() => setSuggestIdx(idx)}
                            onMouseDown={(e) => { e.preventDefault(); applyContactSuggestion("bcc", c.email); setSuggestIdx(0); }}
                            className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 ${
                              idx === suggestIdx ? "bg-[var(--primary)]/20 text-[var(--foreground)]" : "hover:bg-[var(--secondary)]"
                            }`}
                          >
                            <span className="font-semibold truncate">{c.name}</span>
                            <span className="text-[var(--muted-foreground)] truncate">{c.email}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex items-center min-h-[36px]">
                  <input value={composeSubject} onChange={(e) => setComposeSubject(e.target.value)} placeholder="Asunto" className={`w-full focus:outline-none text-sm text-[var(--input-fg,var(--foreground))] placeholder:text-[var(--input-placeholder,var(--muted-foreground))] ${COLOR_THEMES[activeTheme]?.["--input-bg"] ? "bg-[var(--input-bg)] border border-[var(--input-border)] rounded-md px-2.5 py-1 my-1" : "py-1.5 bg-transparent"}`} />
                </div>
              </div>
              {/* Gmail-style Rich Text Formatting Toolbar */}
              <div className="px-3 py-1.5 shrink-0 border-b border-[var(--border)] bg-[var(--sidebar)]/60 flex items-center gap-1 flex-wrap text-xs">
                <select
                  title="Tipografía"
                  defaultValue="Arial, sans-serif"
                  onMouseDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    composeEditorRef.current?.focus();
                    document.execCommand("fontName", false, e.target.value);
                    if (composeEditorRef.current) setComposeBodyHtml(composeEditorRef.current.innerHTML);
                  }}
                  className="px-2 py-1 rounded bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] text-[11px] focus:outline-none"
                >
                  <option value="Arial, sans-serif">Sans Serif</option>
                  <option value="Georgia, serif">Serif</option>
                  <option value="Consolas, monospace">Monospace</option>
                  <option value="Verdana, sans-serif">Verdana</option>
                  <option value="Tahoma, sans-serif">Tahoma</option>
                </select>
                <select
                  title="Tamaño de letra"
                  defaultValue="3"
                  onMouseDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    composeEditorRef.current?.focus();
                    document.execCommand("fontSize", false, e.target.value);
                    if (composeEditorRef.current) setComposeBodyHtml(composeEditorRef.current.innerHTML);
                  }}
                  className="px-1.5 py-1 rounded bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] text-[11px] focus:outline-none"
                >
                  <option value="2">Pequeña</option>
                  <option value="3">Normal</option>
                  <option value="5">Grande</option>
                  <option value="6">Enorme</option>
                </select>
                <span className="h-4 w-px bg-[var(--border)] mx-0.5" />
                {[
                  { cmd: "bold", label: "B", title: "Negrita", cls: "font-bold" },
                  { cmd: "italic", label: "I", title: "Cursiva", cls: "italic font-serif" },
                  { cmd: "underline", label: "U", title: "Subrayado", cls: "underline" },
                  { cmd: "strikeThrough", label: "S", title: "Tachado", cls: "line-through" },
                ].map((btn) => (
                  <button
                    key={btn.cmd}
                    type="button"
                    title={btn.title}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      composeEditorRef.current?.focus();
                      document.execCommand(btn.cmd, false);
                      if (composeEditorRef.current) {
                        setComposeBodyHtml(composeEditorRef.current.innerHTML);
                        setComposeBody(composeEditorRef.current.innerText);
                      }
                    }}
                    className={`w-6 h-6 rounded hover:bg-[var(--secondary)] flex items-center justify-center ${btn.cls}`}
                  >
                    {btn.label}
                  </button>
                ))}
                <div className="relative">
                  <button
                    type="button"
                    title="Color de texto"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      saveEditorSelection();
                      setShowColorPicker((v) => !v);
                    }}
                    className="w-6 h-6 rounded hover:bg-[var(--secondary)] flex items-center justify-center font-bold"
                    style={{ textDecoration: "underline", textDecorationColor: activeTextColor, textDecorationThickness: "2px" }}
                  >
                    A
                  </button>
                  {showColorPicker && (
                    <div
                      onMouseDown={(e) => e.preventDefault()}
                      className="absolute left-0 top-full mt-1 z-50 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl p-2 w-44"
                    >
                      <div className="text-[10px] text-[var(--muted-foreground)] mb-1.5 flex items-center justify-between">
                        <span>Color de texto</span>
                        <button type="button" onClick={() => setShowColorPicker(false)}>✕</button>
                      </div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {["#111827","#4b5563","#dc2626","#ea580c","#ca8a04","#16a34a","#0d9488","#2563eb","#7c3aed","#db2777","#f4f4f5","#38bdf8"].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyTextColor(c);
                            }}
                            className="w-5 h-5 rounded-full border border-[var(--border)] hover:scale-110 transition"
                            style={{ backgroundColor: c }}
                            title={c}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <span className="h-4 w-px bg-[var(--border)] mx-0.5" />
                {[
                  { cmd: "justifyLeft", label: "≡", title: "Alinear a la izquierda" },
                  { cmd: "justifyCenter", label: "≣", title: "Centrar" },
                  { cmd: "justifyRight", label: "⫸", title: "Alinear a la derecha" },
                  { cmd: "insertOrderedList", label: "1.", title: "Lista numerada" },
                  { cmd: "insertUnorderedList", label: "•", title: "Lista con viñetas" },
                  { cmd: "outdent", label: "⇤", title: "Disminuir sangría" },
                  { cmd: "indent", label: "⇥", title: "Aumentar sangría" },
                ].map((btn) => (
                  <button
                    key={btn.cmd}
                    type="button"
                    title={btn.title}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      composeEditorRef.current?.focus();
                      document.execCommand(btn.cmd, false);
                      if (composeEditorRef.current) {
                        setComposeBodyHtml(composeEditorRef.current.innerHTML);
                        setComposeBody(composeEditorRef.current.innerText);
                      }
                    }}
                    className="w-6 h-6 rounded hover:bg-[var(--secondary)] flex items-center justify-center text-[11px]"
                  >
                    {btn.label}
                  </button>
                ))}
                <button
                  type="button"
                  title="Cita"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    composeEditorRef.current?.focus();
                    document.execCommand("formatBlock", false, "blockquote");
                    if (composeEditorRef.current) setComposeBodyHtml(composeEditorRef.current.innerHTML);
                  }}
                  className="w-6 h-6 rounded hover:bg-[var(--secondary)] flex items-center justify-center font-serif"
                >
                  ”
                </button>
                <button
                  type="button"
                  title="Quitar formato"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    composeEditorRef.current?.focus();
                    document.execCommand("removeFormat", false);
                    if (composeEditorRef.current) setComposeBodyHtml(composeEditorRef.current.innerHTML);
                  }}
                  className="px-1.5 h-6 rounded hover:bg-[var(--secondary)] flex items-center justify-center text-[11px] text-[var(--muted-foreground)]"
                >
                  Tx
                </button>
                {(config.signatures || []).length > 0 && (
                  <select
                    title="Insertar o cambiar firma"
                    defaultValue=""
                    onChange={(e) => {
                      swapComposeSignature(e.target.value);
                      e.target.value = "";
                    }}
                    className="ml-auto px-2 py-0.5 rounded bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] text-[11px] focus:outline-none cursor-pointer"
                  >
                    <option value="" disabled>✍️ Firma...</option>
                    <option value="__none__">(Quitar firma)</option>
                    {(config.signatures || []).map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <div
                className="flex-1 min-h-0 p-4 overflow-y-auto bg-white text-[#18181b]"
                onClick={() => composeEditorRef.current?.focus()}
              >
                <div
                  ref={composeEditorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const rawUid = e.dataTransfer.getData("text/plain");
                    const droppedUid = Number(rawUid);
                    const draggedMail = droppedUid ? emails.find((m) => m.uid === droppedUid) : undefined;
                    if (draggedMail) {
                      e.preventDefault();
                      e.stopPropagation();
                      attachEmailToCompose(draggedMail);
                      return;
                    }
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      e.preventDefault();
                      e.stopPropagation();
                      handleAttachFiles(e.dataTransfer.files);
                    }
                  }}
                  onMouseUp={saveEditorSelection}
                  onKeyUp={saveEditorSelection}
                  onBlur={saveEditorSelection}
                  onInput={(e) => {
                    const el = e.currentTarget;
                    setComposeBody(el.innerText);
                    setComposeBodyHtml(el.innerHTML);
                    saveEditorSelection();
                  }}
                  data-placeholder="Escribí tu mensaje o arrastrá archivos aquí..."
                  className="min-h-full w-full bg-transparent text-sm text-[#18181b] focus:outline-none leading-relaxed [&_img]:max-w-full [&_img]:h-auto [&_a]:text-[#0f6cbd] [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
                />
              </div>
              {composeFiles.length > 0 && (
                <div className="shrink-0 px-4 py-2 border-t border-[var(--border)] bg-[var(--sidebar)]/70 max-h-24 overflow-y-auto flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[var(--muted-foreground)] mr-1 shrink-0">
                    📎 Adjuntos ({composeFiles.length}):
                  </span>
                  {composeFiles.map((f, i) => (
                    <span
                      key={i}
                      title="Doble clic para abrir el adjunto"
                      onDoubleClick={() => {
                        if (!f.content_base64) {
                          notify("El adjunto está vacío o no tiene contenido disponible");
                          return;
                        }
                        if (isTauri()) {
                          openAttachmentWithOs(f.filename, f.content_base64).catch((e) =>
                            notify(`Error abriendo "${f.filename}": ${e}`)
                          );
                        } else {
                          try {
                            const bin = atob(f.content_base64);
                            const arr = new Uint8Array(bin.length);
                            for (let idx = 0; idx < bin.length; idx++) arr[idx] = bin.charCodeAt(idx);
                            const blob = new Blob([arr], { type: f.content_type || "application/octet-stream" });
                            const url = URL.createObjectURL(blob);
                            window.open(url, "_blank");
                          } catch {
                            notify("No se pudo abrir el adjunto en el navegador");
                          }
                        }
                      }}
                      className="px-2 py-0.5 rounded-full bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)] text-xs cursor-pointer select-none inline-flex items-center gap-1 transition"
                    >
                      <span>📎 {f.filename}</span>
                      <button
                        type="button"
                        onDoubleClick={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setComposeFiles((prev) => prev.filter((_, idx) => idx !== i));
                        }}
                        className="hover:text-red-400 cursor-pointer ml-0.5"
                        title="Quitar adjunto"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="px-4 py-2.5 border-t border-[var(--border)] flex justify-between items-center relative">
                <div className="flex items-center gap-2">
                  <div ref={scheduleMenuRef} className="relative inline-flex rounded-full shadow-sm">
                    <button
                      onClick={handleSend}
                      disabled={sending}
                      className="group inline-flex items-center gap-1.5 pl-4 pr-3 py-1.5 rounded-l-full bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:brightness-110 transition cursor-pointer"
                    >
                      <span>{sending ? "Enviando..." : "Enviar"}</span>
                      {!sending && (
                        <svg className="anim-plane w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M22 2L11 13" />
                          <path d="M22 2L15 22L11 13L2 9L22 2Z" />
                        </svg>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => setShowScheduleMenu((v) => !v)}
                      title="Programar envío"
                      className="px-2 py-1.5 rounded-r-full bg-[var(--primary)] text-[var(--primary-foreground)] border-l border-[var(--primary-foreground)]/25 hover:brightness-110 text-xs font-bold transition cursor-pointer"
                    >
                      ▾
                    </button>
                    {showScheduleMenu && (
                      <div className="absolute left-0 bottom-full mb-2 z-50 w-60 rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-2xl py-1.5 text-xs">
                        <div className="px-3 py-1 text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wider">
                          ⏰ Programar envío
                        </div>
                        {(() => {
                          const now = new Date();
                          const today18 = new Date(now);
                          today18.setHours(18, 0, 0, 0);
                          if (today18.getTime() <= now.getTime()) today18.setDate(today18.getDate() + 1);
                          const tom0830 = new Date(now);
                          tom0830.setDate(tom0830.getDate() + 1);
                          tom0830.setHours(8, 30, 0, 0);
                          const mon0900 = new Date(now);
                          const daysUntilMon = ((8 - now.getDay()) % 7) || 7;
                          mon0900.setDate(mon0900.getDate() + daysUntilMon);
                          mon0900.setHours(9, 0, 0, 0);
                          return (
                            <>
                              <button
                                type="button"
                                onClick={() => handleScheduleSend(Math.floor(today18.getTime() / 1000))}
                                className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] flex justify-between cursor-pointer"
                              >
                                <span>Hoy / Próximo 18:00</span>
                                <span className="text-[var(--muted-foreground)]">{today18.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })} 18:00</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleScheduleSend(Math.floor(tom0830.getTime() / 1000))}
                                className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] flex justify-between cursor-pointer"
                              >
                                <span>Mañana a la mañana</span>
                                <span className="text-[var(--muted-foreground)]">08:30</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleScheduleSend(Math.floor(mon0900.getTime() / 1000))}
                                className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] flex justify-between cursor-pointer"
                              >
                                <span>Lunes temprano</span>
                                <span className="text-[var(--muted-foreground)]">09:00</span>
                              </button>
                            </>
                          );
                        })()}
                        <div className="border-t border-[var(--border)] my-1" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowScheduleMenu(false);
                            setShowCustomScheduleModal(true);
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-[var(--secondary)] text-[var(--primary)] font-semibold cursor-pointer"
                        >
                          📅 Elegir fecha y hora...
                        </button>
                      </div>
                    )}
                  </div>
                  <label className="group cursor-pointer p-1.5 rounded-full hover:bg-[var(--secondary)]" title="Adjuntar archivos">
                    <span className="anim-clip inline-block">📎</span>
                    <input type="file" multiple className="hidden" onChange={(e) => handleAttachFiles(e.target.files)} />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((v) => !v)}
                    className={`group p-1.5 rounded-full hover:bg-[var(--secondary)] text-sm transition ${showEmojiPicker ? "bg-[var(--secondary)]" : ""}`}
                    title="Insertar emoticón compatible"
                  >
                    <span className="anim-emoji inline-block">😊</span>
                  </button>
                </div>
                {showEmojiPicker && (
                  <div ref={composeEmojiRef} className="absolute left-3 bottom-full mb-2 z-50 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl p-2.5 w-72 space-y-2">
                    <div className="flex items-center justify-between border-b border-[var(--border)] pb-1.5">
                      <div className="flex gap-1">
                        {EMOJI_CATEGORIES.map((cat, idx) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setComposeEmojiCatIdx(idx)}
                            title={cat.label}
                            className={`px-2 py-1 rounded-lg text-sm cursor-pointer transition ${
                              composeEmojiCatIdx === idx ? "bg-[var(--primary)]/20 ring-1 ring-[var(--primary)]" : "hover:bg-[var(--secondary)]"
                            }`}
                          >
                            {cat.icon}
                          </button>
                        ))}
                      </div>
                      <button onClick={() => setShowEmojiPicker(false)} className="text-xs px-1.5 hover:text-[var(--foreground)] text-[var(--muted-foreground)]">✕</button>
                    </div>
                    <div className="text-[10px] text-[var(--muted-foreground)] px-1 font-semibold">
                      {EMOJI_CATEGORIES[composeEmojiCatIdx]?.label}
                    </div>
                    <div className="grid grid-cols-8 gap-1 max-h-44 overflow-y-auto">
                      {(EMOJI_CATEGORIES[composeEmojiCatIdx]?.items || []).map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            if (composeEditorRef.current) {
                              composeEditorRef.current.focus();
                              document.execCommand("insertText", false, em);
                              setComposeBody(composeEditorRef.current.innerText);
                              setComposeBodyHtml(composeEditorRef.current.innerHTML);
                            } else {
                              setComposeBody((prev) => prev + em);
                            }
                          }}
                          className="p-1 rounded hover:bg-[var(--secondary)] text-base leading-none text-center cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button onClick={discardActiveDraft} title="Descartar borrador y adjuntos" className="text-sm">🗑️</button>
              </div>
              {!composeMax && (
                <div
                  onMouseDown={startComposeResize}
                  title="Arrastrá para cambiar el tamaño"
                  className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-[10px] text-[var(--muted-foreground)] select-none"
                >
                  ◢
                </div>
              )}
            </div>
        </div>
      )}

      {/* SETTINGS MODAL */}
      {showSettings && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-[var(--border)] pb-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Configuración Híbrida (Gmail IMAP + Allytech SMTP)</h2>
                <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] border border-[var(--border)] text-[10px] font-mono text-[var(--muted-foreground)]">
                  v{APP_VERSION}
                </span>
              </div>
              <button
                onClick={() => {
                  setShowSettings(false);
                  setSettingsUnlocked(false);
                  setSettingsPinInput("");
                  setSettingsPinError("");
                }}
              >
                ✕
              </button>
            </div>
            <div className="flex flex-wrap gap-4 border-b border-[var(--border)]">
              <button onClick={() => setSettingsTab("gmail")} className={`pb-2 ${settingsTab === "gmail" ? "border-b-2 border-[var(--primary)] font-semibold" : ""}`}>🔒 1. Cuenta IMAP (Gmail / Otros)</button>
              <button onClick={() => setSettingsTab("smtp")} className={`pb-2 ${settingsTab === "smtp" ? "border-b-2 border-[var(--primary)] font-semibold" : ""}`}>🔒 2. Salida SMTP (Allytech)</button>
              <button onClick={() => setSettingsTab("sync")} className={`pb-2 ${settingsTab === "sync" ? "border-b-2 border-[var(--primary)] font-semibold" : ""}`}>3. 🔄 Sincronización IMAP</button>
              <button onClick={() => setSettingsTab("signatures")} className={`pb-2 ${settingsTab === "signatures" ? "border-b-2 border-[var(--primary)] font-semibold" : ""}`}>4. ✍️ Firmas Pro</button>
              <button onClick={() => setSettingsTab("chat")} className={`pb-2 ${settingsTab === "chat" ? "border-b-2 border-emerald-500 text-emerald-400 font-semibold" : ""}`}>🔒 5. 💬 Putruele Chat</button>
              <button onClick={() => setSettingsTab("rules")} className={`pb-2 ${settingsTab === "rules" ? "border-b-2 border-[var(--primary)] font-semibold" : ""}`}>6. ⚙️ Reglas</button>
            </div>

            {(settingsTab === "gmail" || settingsTab === "smtp" || settingsTab === "chat") && !settingsUnlocked && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (settingsPinInput.trim() === "5201") {
                    setSettingsUnlocked(true);
                    setSettingsPinInput("");
                    setSettingsPinError("");
                  } else {
                    setSettingsPinError("Clave incorrecta. Intentá nuevamente.");
                  }
                }}
                className="py-8 px-4 flex flex-col items-center justify-center text-center space-y-3 bg-[var(--background)] rounded-xl border border-[var(--border)]"
              >
                <div className="text-3xl">🔐</div>
                <div className="text-sm font-bold">Configuración de Cuenta Protegida</div>
                <div className="text-xs text-[var(--muted-foreground)] max-w-sm">
                  Ingresá la clave de administrador para ver o modificar las direcciones de correo, contraseñas y servidores.
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="password"
                    autoFocus
                    value={settingsPinInput}
                    onChange={(e) => {
                      setSettingsPinInput(e.target.value);
                      setSettingsPinError("");
                    }}
                    placeholder="Clave..."
                    className="px-3 py-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-center tracking-widest focus:border-[var(--primary)] focus:outline-none w-36"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer"
                  >
                    Desbloquear
                  </button>
                </div>
                {settingsPinError && (
                  <div className="text-xs text-red-400 font-medium">{settingsPinError}</div>
                )}
              </form>
            )}

            {settingsUnlocked && settingsTab === "gmail" && (() => {
              const hostVal = config.imap_host === undefined ? "imap.gmail.com" : config.imap_host;
              const isGmail = hostVal.toLowerCase().includes("gmail.com");
              return (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={
                      hostVal === "imap.gmail.com"
                        ? "imap.gmail.com"
                        : hostVal === "outlook.office365.com"
                        ? "outlook.office365.com"
                        : hostVal === "imap.mail.yahoo.com"
                        ? "imap.mail.yahoo.com"
                        : hostVal === "mail.putruele.com.ar"
                        ? "mail.putruele.com.ar"
                        : "custom"
                    }
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v !== "custom") {
                        setConfig({
                          ...config,
                          imap_host: v,
                          imap_port: 993,
                          auth_mode: v === "imap.gmail.com" ? config.auth_mode : "app_password",
                        });
                      } else {
                        setConfig({ ...config, imap_host: "", auth_mode: "app_password" });
                      }
                    }}
                    className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  >
                    <option value="imap.gmail.com">Gmail / Workspace</option>
                    <option value="outlook.office365.com">Outlook / Office 365</option>
                    <option value="imap.mail.yahoo.com">Yahoo Mail</option>
                    <option value="mail.putruele.com.ar">Allytech Corporativo</option>
                    <option value="custom">Otro proveedor IMAP</option>
                  </select>
                  <input
                    value={hostVal}
                    onChange={(e) => setConfig({ ...config, imap_host: e.target.value })}
                    placeholder="Servidor IMAP (ej: mail.tudominio.com)"
                    className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  />
                  <select
                    value={config.imap_port ?? 993}
                    onChange={(e) => setConfig({ ...config, imap_port: Number(e.target.value) })}
                    className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  >
                    <option value={993}>Puerto 993 — SSL/TLS</option>
                    <option value={143}>Puerto 143 — STARTTLS</option>
                  </select>
                </div>

                <input
                  value={config.gmail_email}
                  onChange={(e) => setConfig({ ...config, gmail_email: e.target.value })}
                  placeholder={isGmail ? "Tu correo @gmail.com o Workspace" : "Usuario / Correo IMAP (ej: usuario@dominio.com)"}
                  className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                />

                {isGmail ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={config.oauth_client_id}
                        onChange={(e) => setConfig({ ...config, oauth_client_id: e.target.value })}
                        placeholder="Google OAuth Client ID (opcional para login web)"
                        className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                      />
                      <input
                        type="password"
                        value={config.oauth_client_secret}
                        onChange={(e) => setConfig({ ...config, oauth_client_secret: e.target.value })}
                        placeholder="Google OAuth Client Secret"
                        className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                      />
                    </div>
                    <button
                      onClick={async () => {
                        try {
                          await saveConfig(config);
                          const updated = await googleOauthLogin();
                          setConfig(updated);
                          const pic = await getUserAvatar().catch(() => null);
                          if (pic) {
                            const email = (updated.gmail_email || updated.smtp_email || "").trim().toLowerCase();
                            setUserAvatarUrl(pic);
                            if (email) localStorage.setItem(`pm_avatar_${email}`, pic);
                          }
                          notify("✓ Login con Google completado");
                        } catch (e: any) {
                          notify(`Error OAuth2: ${e}`);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold"
                    >
                      Iniciar sesión con Google (OAuth 2.0)
                    </button>
                    <div className="pt-2 border-t border-[var(--border)] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[var(--muted-foreground)]">O usar Contraseña de Aplicación (16 dígitos) para prueba rápida:</span>
                        <button
                          type="button"
                          onClick={() => {
                            const url = "https://myaccount.google.com/apppasswords";
                            if (isTauri()) {
                              openExternalUrl(url).catch(() => openPathInOs(url, false).catch(() => window.open(url, "_blank")));
                            } else {
                              window.open(url, "_blank");
                            }
                          }}
                          className="text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          Obtener clave de 16 dígitos ↗
                        </button>
                      </div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        Requisito: la cuenta debe tener activada la <strong>verificación en 2 pasos</strong> en Google.
                      </div>
                      <input
                        type="password"
                        value={config.app_password}
                        onChange={(e) => setConfig({ ...config, app_password: e.target.value, auth_mode: "app_password" })}
                        placeholder="Contraseña de aplicación Gmail"
                        className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                      />
                    </div>
                    <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-full border border-[var(--border)] overflow-hidden flex items-center justify-center bg-gradient-to-br from-purple-600 to-blue-600 text-white text-xs font-bold shrink-0">
                          {userAvatarUrl ? (
                            <img src={userAvatarUrl} alt="Perfil" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <span>{((config.smtp_display_name || config.gmail_email || "P").trim()[0] || "P").toUpperCase()}</span>
                          )}
                        </div>
                        <div>
                          <div className="font-medium">Foto de perfil</div>
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            Se sincroniza automáticamente con Google OAuth2 o podés elegir una imagen.
                          </div>
                        </div>
                      </div>
                      <label className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] cursor-pointer text-xs shrink-0">
                        Cambiar foto
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              const dataUrl = String(reader.result || "");
                              const email = (config.gmail_email || config.smtp_email || "").trim().toLowerCase();
                              setUserAvatarUrl(dataUrl);
                              if (email) localStorage.setItem(`pm_avatar_${email}`, dataUrl);
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    <div className="text-[var(--muted-foreground)]">Contraseña de tu cuenta IMAP:</div>
                    <input
                      type="password"
                      value={config.app_password}
                      onChange={(e) => setConfig({ ...config, app_password: e.target.value, auth_mode: "app_password" })}
                      placeholder="Contraseña del correo"
                      className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    />
                  </div>
                )}

                <div className="flex items-center gap-3 pt-1">
                  <button
                    onClick={async () => {
                      try {
                        setImapTestMsg(await testImap(config));
                      } catch (e: any) {
                        setImapTestMsg(String(e));
                      }
                    }}
                    className="px-3 py-1.5 rounded border border-[var(--border)]"
                  >
                    Probar conexión IMAP
                  </button>
                  <span>{imapTestMsg}</span>
                </div>
              </div>
              );
            })()}

            {settingsUnlocked && settingsTab === "smtp" && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="text-[var(--muted-foreground)] font-medium">Nombre y Apellido (cómo aparecerán tus correos al enviar):</div>
                  <input
                    value={config.smtp_display_name}
                    onChange={(e) => setConfig({ ...config, smtp_display_name: e.target.value })}
                    placeholder="Ej: Matías Rivarola"
                    className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none"
                  />
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    Vista previa del remitente: <strong className="text-[var(--foreground)]">{config.smtp_display_name ? `${config.smtp_display_name} <${config.smtp_email}>` : config.smtp_email}</strong>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={config.smtp_host}
                    onChange={(e) => setConfig({ ...config, smtp_host: e.target.value })}
                    placeholder="Host SMTP (mail.putruele.com.ar)"
                    className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  />
                  <select
                    value={config.smtp_port}
                    onChange={(e) => setConfig({ ...config, smtp_port: Number(e.target.value) })}
                    className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  >
                    <option value={465}>Puerto 465 — SSL/TLS</option>
                    <option value={587}>Puerto 587 — STARTTLS</option>
                  </select>
                  <input
                    value={config.smtp_email}
                    onChange={(e) => setConfig({ ...config, smtp_email: e.target.value })}
                    placeholder="usuario@putruele.com.ar"
                    className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  />
                  <input
                    type="password"
                    value={config.smtp_password}
                    onChange={(e) => setConfig({ ...config, smtp_password: e.target.value })}
                    placeholder="Contraseña SMTP Allytech"
                    className="px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={async () => {
                      try {
                        setSmtpTestMsg(await testSmtp(config));
                      } catch (e: any) {
                        setSmtpTestMsg(String(e));
                      }
                    }}
                    className="px-3 py-1.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold"
                  >
                    Probar conexión SMTP Allytech
                  </button>
                  <span>{smtpTestMsg}</span>
                </div>

                <div className="pt-3 border-t border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold">Cuentas SMTP adicionales de salida (opcional)</div>
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        Agregá otros dominios/remitentes para elegir en <strong>De:</strong> al redactar (sigue bajando mails de tu cuenta principal).
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextAcc: ExtraSmtpAccount = {
                          id: `smtp_${Date.now()}`,
                          label: "",
                          smtp_host: config.smtp_host || "",
                          smtp_port: config.smtp_port || 465,
                          smtp_email: "",
                          smtp_password: "",
                          smtp_display_name: config.smtp_display_name || "",
                        };
                        setConfig({
                          ...config,
                          extra_smtp_accounts: [...(config.extra_smtp_accounts || []), nextAcc],
                        });
                      }}
                      className="px-2.5 py-1 rounded bg-[var(--secondary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      + Agregar cuenta SMTP
                    </button>
                  </div>
                  {(config.extra_smtp_accounts || []).map((acc, idx) => (
                    <div key={acc.id} className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--primary)]">
                          Cuenta salida #{idx + 2}{acc.label ? ` • ${acc.label}` : ""}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setConfig({
                                ...config,
                                extra_smtp_accounts: (config.extra_smtp_accounts || []).map((x) =>
                                  x.id === acc.id
                                    ? {
                                        ...x,
                                        label: x.label || "Gmail",
                                        smtp_host: "smtp.gmail.com",
                                        smtp_port: 465,
                                      }
                                    : x
                                ),
                              });
                              setExtraSmtpTestMsg((p) => ({
                                ...p,
                                [acc.id]: "💡 Cargado smtp.gmail.com (465). Pegá tu clave de aplicación de 16 letras en Contraseña SMTP.",
                              }));
                            }}
                            className="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] text-[10px] font-semibold cursor-pointer"
                            title="Completar datos de Gmail (smtp.gmail.com:465)"
                          >
                            ⚡ Usar Gmail
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!isTauri()) return setExtraSmtpTestMsg((p) => ({ ...p, [acc.id]: "OK en vista previa" }));
                              setExtraSmtpTestMsg((p) => ({ ...p, [acc.id]: "Probando..." }));
                              try {
                                const msg = await testCustomSmtp(acc.smtp_host, acc.smtp_port, acc.smtp_email, acc.smtp_password);
                                setExtraSmtpTestMsg((p) => ({ ...p, [acc.id]: msg }));
                              } catch (e: any) {
                                setExtraSmtpTestMsg((p) => ({ ...p, [acc.id]: String(e) }));
                              }
                            }}
                            className="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] text-[10px] font-semibold cursor-pointer"
                          >
                            Probar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfig({
                                ...config,
                                extra_smtp_accounts: (config.extra_smtp_accounts || []).filter((x) => x.id !== acc.id),
                              })
                            }
                            className="px-2 py-0.5 rounded hover:bg-red-500/20 text-red-400 text-[10px] cursor-pointer"
                            title="Eliminar esta cuenta SMTP"
                          >
                            🗑️ Quitar
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={acc.label}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              extra_smtp_accounts: (config.extra_smtp_accounts || []).map((x) =>
                                x.id === acc.id ? { ...x, label: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Alias corto (ej: Ventas, Otro Dominio)"
                          className="px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)] text-xs"
                        />
                        <input
                          value={acc.smtp_display_name}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              extra_smtp_accounts: (config.extra_smtp_accounts || []).map((x) =>
                                x.id === acc.id ? { ...x, smtp_display_name: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Nombre visible (opcional)"
                          className="px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)] text-xs"
                        />
                        <input
                          value={acc.smtp_host}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              extra_smtp_accounts: (config.extra_smtp_accounts || []).map((x) =>
                                x.id === acc.id ? { ...x, smtp_host: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Host SMTP (ej: mail.tudominio.com)"
                          className="px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)] text-xs"
                        />
                        <select
                          value={acc.smtp_port}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              extra_smtp_accounts: (config.extra_smtp_accounts || []).map((x) =>
                                x.id === acc.id ? { ...x, smtp_port: Number(e.target.value) } : x
                              ),
                            })
                          }
                          className="px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)] text-xs"
                        >
                          <option value={465}>465 (SSL/TLS)</option>
                          <option value={587}>587 (STARTTLS)</option>
                        </select>
                        <input
                          value={acc.smtp_email}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              extra_smtp_accounts: (config.extra_smtp_accounts || []).map((x) =>
                                x.id === acc.id ? { ...x, smtp_email: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Email remitente (ej: ventas@otro.com)"
                          className="px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)] text-xs"
                        />
                        <input
                          type="password"
                          value={acc.smtp_password}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              extra_smtp_accounts: (config.extra_smtp_accounts || []).map((x) =>
                                x.id === acc.id ? { ...x, smtp_password: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Contraseña SMTP"
                          className="px-2.5 py-1.5 rounded bg-[var(--background)] border border-[var(--border)] text-xs"
                        />
                      </div>
                      {extraSmtpTestMsg[acc.id] && (
                        <div className="text-[11px] text-[var(--muted-foreground)]">{extraSmtpTestMsg[acc.id]}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {settingsTab === "sync" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[var(--muted-foreground)] mb-1">Ventana de historial</label>
                    <select
                      value={config.sync_days}
                      onChange={(e) => setConfig({ ...config, sync_days: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    >
                      <option value={30}>Últimos 30 días (Ultra rápido)</option>
                      <option value={90}>Últimos 90 días (Recomendado)</option>
                      <option value={365}>Último año</option>
                      <option value={730}>Últimos 2 años</option>
                      <option value={1095}>Últimos 3 años</option>
                      <option value={0}>Todo el historial (Sin límite)</option>
                    </select>
                    <p className="text-[10px] text-[var(--muted-foreground)] mt-1">
                      💡 Recomendado <strong>90 días</strong> en cuentas grandes (los anteriores se buscan con <strong>🌐 Mails viejos</strong>).
                    </p>
                  </div>
                  <div>
                    <label className="block text-[var(--muted-foreground)] mb-1">Correos por carpeta</label>
                    <select
                      value={config.sync_limit ?? 100}
                      onChange={(e) => setConfig({ ...config, sync_limit: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    >
                      <option value={50}>Últimos 50</option>
                      <option value={100}>Últimos 100</option>
                      <option value={250}>Últimos 250</option>
                      <option value={500}>Últimos 500</option>
                      <option value={1000}>Últimos 1.000</option>
                      <option value={2500}>Últimos 2.500</option>
                      <option value={0}>Todos los del período</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1">Descarga de adjuntos</label>
                  <select
                    value={config.attachment_mode ?? "on_demand"}
                    onChange={(e) => setConfig({ ...config, attachment_mode: e.target.value })}
                    className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                  >
                    <option value="on_demand">Bajo demanda (al abrir el correo)</option>
                    <option value="auto">Automática en correos recientes</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1">
                    📅 Recordatorios de Google Calendar (Dirección secreta .ics, sin OAuth)
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={config.calendar_ics_url || ""}
                      onChange={(e) => setConfig({ ...config, calendar_ics_url: e.target.value })}
                      placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                      className="flex-1 px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!isTauri()) {
                          notify("La prueba de calendario funciona en la app de Windows");
                          return;
                        }
                        const parts: string[] = [];
                        if (config.oauth_access_token || config.oauth_refresh_token) {
                          try {
                            const oEvs = await getGoogleCalendar();
                            if (oEvs.length === 0) {
                              parts.push("OAuth 2.0: OK (0 próximos)");
                            } else {
                              parts.push(`OAuth 2.0: ${oEvs.length} evento(s) — Próximo: "${oEvs[0].title}" (${oEvs[0].day} ${oEvs[0].time})`);
                              sendNativeNotification("📅 Calendario OAuth OK", `${oEvs[0].title} (${oEvs[0].day} ${oEvs[0].time})`).catch(() => {});
                            }
                          } catch (e: any) {
                            parts.push(`OAuth Error: ${e}`);
                          }
                        }
                        const url = (config.calendar_ics_url || "").trim();
                        if (url) {
                          try {
                            const evs = await fetchIcsEvents(url);
                            if (evs.length === 0) {
                              parts.push(".ics: OK (0 en próximas 48 hs)");
                            } else {
                              const nextEv = evs[0];
                              const when = new Date(nextEv.start_ts * 1000).toLocaleString("es-AR", {
                                day: "2-digit",
                                month: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              });
                              parts.push(`.ics: ${evs.length} evento(s) — Próximo: "${nextEv.summary}" (${when})`);
                              sendNativeNotification("📅 Calendario .ics OK", `Próximo: ${nextEv.summary} (${when})`).catch(() => {});
                            }
                          } catch (e: any) {
                            parts.push(`.ics Error: ${e}`);
                          }
                        }
                        if (parts.length === 0) {
                          notify("Configurá OAuth 2.0 o pegá la dirección secreta .ics");
                        } else {
                          notify(`📅 ${parts.join(" | ")}`);
                        }
                      }}
                      className="px-3 py-2 rounded bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 border border-[var(--border)] text-xs font-medium whitespace-nowrap"
                    >
                      🧪 Probar calendario
                    </button>
                  </div>
                  <div className="text-[10px] text-[var(--muted-foreground)] mt-1">
                    En Google Calendar Web → Configuración de tu calendario → Integrar calendario → Dirección secreta en formato iCal. Te avisa 15 min antes en Windows.
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.sync_idle ?? true}
                    onChange={(e) => setConfig({ ...config, sync_idle: e.target.checked })}
                    className="accent-[var(--primary)]"
                  />
                  <span>Activar <strong>IMAP IDLE</strong> (sincronización espejo en tiempo real)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.background_sync ?? true}
                    onChange={(e) => setConfig({ ...config, background_sync: e.target.checked })}
                    className="accent-[var(--primary)]"
                  />
                  <span>Sincronización inteligente en segundo plano (cachea carpetas y cuerpos cuando estás inactivo)</span>
                </label>

                <div className="pt-2 border-t border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Etiquetas de Gmail a espejar:</span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!isTauri()) return;
                        try {
                          await saveConfig(config);
                          const lbls = await syncLabels();
                          setLabels(lbls);
                          notify(`✓ ${lbls.length} etiquetas cargadas desde Gmail`);
                        } catch (e: any) {
                          notify(`Error cargando etiquetas: ${e}`);
                        }
                      }}
                      className="px-2.5 py-1 rounded border border-[var(--border)] hover:border-[var(--primary)]"
                    >
                      Cargar mis etiquetas de Gmail
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto">
                    {labels.map((l) => (
                      <label key={l.id} className="flex items-center gap-2 p-2 rounded border border-[var(--border)] bg-[var(--background)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={l.synced}
                          onChange={() => {
                            const next = labels.map((x) => (x.id === l.id ? { ...x, synced: !x.synced } : x));
                            setLabels(next);
                            if (isTauri()) saveLabelsCache(next).catch(() => {});
                          }}
                          className="accent-[var(--primary)]"
                        />
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: l.color }} />
                        <span className="truncate">{l.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {settingsTab === "signatures" && (
              <SignatureSettings
                signatures={config.signatures || []}
                sigNewId={config.sig_new_id || ""}
                sigReplyId={config.sig_reply_id || ""}
                defaultName={config.smtp_display_name || ""}
                defaultEmail={config.smtp_email || config.gmail_email || ""}
                onChange={(next) =>
                  setConfig({
                    ...config,
                    signatures: next.signatures,
                    sig_new_id: next.sig_new_id,
                    sig_reply_id: next.sig_reply_id,
                  })
                }
              />
            )}

            {settingsUnlocked && settingsTab === "chat" && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                  <div className="font-bold text-emerald-400">💬 Putruele Chat (Estilo WhatsApp con Supabase)</div>
                  <div className="text-[11px] text-[var(--muted-foreground)] leading-relaxed">
                    1) Creá un proyecto gratis en <strong>supabase.com</strong>.<br />
                    2) Entrá a <strong>SQL Editor</strong>, pegá el script de abajo y tocá <strong>Run</strong>.<br />
                    3) Copiá tu <strong>Project URL</strong> y <strong>anon public key</strong> (desde <em>Project Settings → API</em>) y pegalas acá abajo.
                  </div>
                  <div className="flex flex-wrap gap-2 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(SUPABASE_CHAT_SQL);
                        notify("✓ Script SQL inicial copiado al portapapeles");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer"
                    >
                      📋 Copiar Script SQL inicial
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(SUPABASE_CHAT_STRICT_RLS_SQL);
                        notify("🔒 Script Candado RLS (Paso 2) copiado al portapapeles");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs cursor-pointer"
                      title="Ejecutar en Supabase SQL Editor SOLO cuando todas las PCs ya tengan v0.1.28+"
                    >
                      🔒 Copiar Candado RLS (Paso 2)
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="block space-y-1">
                    <span className="text-[var(--muted-foreground)]">Supabase Project URL:</span>
                    <input
                      value={config.supabase_url || ""}
                      onChange={(e) => setConfig({ ...config, supabase_url: e.target.value })}
                      placeholder="https://tuproyecto.supabase.co"
                      className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--muted-foreground)]">Supabase Anon Key:</span>
                    <input
                      type="password"
                      value={config.supabase_anon_key || ""}
                      onChange={(e) => setConfig({ ...config, supabase_anon_key: e.target.value })}
                      placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                      className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--muted-foreground)]">Dominios permitidos (separados por coma):</span>
                    <input
                      value={config.chat_allowed_domains ?? "putruele.com.ar, bodegaputruele.com"}
                      onChange={(e) => setConfig({ ...config, chat_allowed_domains: e.target.value })}
                      placeholder="putruele.com.ar, bodegaputruele.com"
                      className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--muted-foreground)]">Correos externos puntuales permitidos (opcional, separados por coma):</span>
                    <input
                      value={config.chat_allowed_emails || ""}
                      onChange={(e) => setConfig({ ...config, chat_allowed_emails: e.target.value })}
                      placeholder="ejemplo@gmail.com, otro@empresa.com"
                      className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)]"
                    />
                  </label>
                </div>
              </div>
            )}

            {settingsTab === "rules" && (
              <MailRulesSettings
                rules={config.rules || []}
                labels={labels}
                prefill={rulePrefill}
                onChange={(nextRules) => {
                  setRulePrefill(null);
                  setConfig({ ...config, rules: nextRules });
                }}
                onApplyNow={async (rule) => {
                  await applyRulesToIncoming(emails, [{ ...rule, enabled: true }], currentLabel || currentFolder);
                  notify(`✓ Regla "${rule.name}" aplicada sobre los correos visibles`);
                }}
              />
            )}

            <div className="flex justify-between items-center gap-2 pt-2 border-t border-[var(--border)]">
              <button
                onClick={() => runUpdateCheck(true)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] text-xs"
              >
                🔄 Buscar actualizaciones
              </button>
              <button
                onClick={async () => {
                  if (isTauri()) await saveConfig(config);
                  setShowSettings(false);
                  setSettingsUnlocked(false);
                  setSettingsPinInput("");
                  setSettingsPinError("");
                  notify("✓ Configuración guardada. Aplicando cambios...");
                  if (isTauri() && config.gmail_email) {
                    handleSync(currentLabel || currentFolder, config.sync_limit ?? 100);
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold"
              >
                Guardar y cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEW LABEL MODAL */}
      {showNewLabel && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 w-full max-w-sm space-y-3 text-xs">
            <h3 className="text-sm font-semibold">Nueva etiqueta</h3>
            <input
              value={newLabelName}
              onChange={(e) => setNewLabelName(e.target.value)}
              placeholder="Nombre de la etiqueta"
              className="w-full px-3 py-2 rounded bg-[var(--background)] border border-[var(--border)] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowNewLabel(false)} className="px-3 py-1.5 rounded border border-[var(--border)]">Cancelar</button>
              <button onClick={handleCreateLabel} className="px-4 py-1.5 rounded bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold">Crear</button>
            </div>
          </div>
        </div>
      )}

      {/* CONTEXT MENU */}
      {ctxMenu && (
        <div
          className="fixed z-50 w-56 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-2xl py-1 text-xs"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button onClick={() => { setComposeTo(ctxMenu.mail.from_email); setComposeSubject("Re: " + ctxMenu.mail.subject); setComposeOpen(true); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]">↩️ Responder</button>
          <button onClick={() => { handleReplyAll(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]">↩️👥 Responder a todos</button>
          <button onClick={() => { handleForward(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]">↪️ Reenviar</button>
          <button onClick={() => { handleForwardAsAttachment(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]">📎 Reenviar como adjunto</button>
          <button
            onClick={() => {
              const target = ctxMenu.mail;
              const nextUnread = !target.unread;
              const folder = currentLabel || currentFolder;
              setEmails((prev) => prev.map((x) => (x.uid === target.uid ? { ...x, unread: nextUnread } : x)));
              if (isTauri()) {
                setUnread(folder, target.uid, nextUnread)
                  .then(() => getUnreadCounts().then(setUnreadCounts).catch(() => {}))
                  .catch((e: any) => notify(`Error actualizando estado: ${e}`));
              }
              setCtxMenu(null);
              setCtxLabelOpen(false);
            }}
            className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]"
          >
            {ctxMenu.mail.unread ? "📖 Marcar como leído" : "📩 Marcar como no leído"}
          </button>
          <button onClick={() => { createNoteFromMail(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-amber-500/15 text-amber-500 font-semibold">📝 Crear Sticky Note...</button>
          {ctxMenu.mail.uid > 0 && currentFolder !== "scheduled" && (
            <button
              onClick={() => {
                openReminderModal(ctxMenu.mail);
                setCtxMenu(null);
                setCtxLabelOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-red-500/15 text-red-400 font-semibold"
            >
              🔔 {reminderByKey.has(`${currentLabel || currentFolder}:${ctxMenu.mail.uid}`) ? "Editar recordatorio..." : "Recordatorio..."}
            </button>
          )}
          <button
            onClick={() => {
              openMeetingModal({
                title: ctxMenu.mail.subject,
                attendees: ctxMenu.mail.from_email,
                description: `Sobre correo de ${ctxMenu.mail.from_name || ctxMenu.mail.from_email}`,
              });
              setCtxMenu(null);
              setCtxLabelOpen(false);
            }}
            className="w-full text-left px-3 py-2 hover:bg-sky-500/15 text-sky-400 font-semibold"
          >
            📅 Agendar reunión...
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setCtxLabelOpen((v) => !v)}
              className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)] flex items-center justify-between"
            >
              <span>
                🏷️ Mover{" "}
                {selectedUids.includes(ctxMenu.mail.uid) && selectedUids.length > 1
                  ? `(${selectedUids.length}) `
                  : ""}
                a etiqueta
              </span>
              <span>{ctxLabelOpen ? "▾" : "▸"}</span>
            </button>
            {ctxLabelOpen && (
              <div className="mx-2 my-1 max-h-44 overflow-y-auto rounded-lg bg-[var(--background)] border border-[var(--border)] py-1">
                {labels.filter((l) => l.synced).length === 0 ? (
                  <div className="px-2.5 py-1.5 text-[11px] text-[var(--muted-foreground)]">Sin etiquetas sincronizadas</div>
                ) : (
                  labels
                    .filter((l) => l.synced && l.id !== (currentLabel || currentFolder))
                    .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }))
                    .map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => {
                          const targets =
                            selectedUids.includes(ctxMenu.mail.uid) && selectedUids.length > 1
                              ? selectedUids
                              : [ctxMenu.mail.uid];
                          handleMoveUidsToLabel(targets, l.id, targets.length > 1);
                          setCtxMenu(null);
                          setCtxLabelOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 hover:bg-[var(--secondary)] flex items-center gap-2 truncate"
                        title={l.name}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: labelPrefs[l.id]?.color || l.color }} />
                        <span className="truncate">{l.name}</span>
                      </button>
                    ))
                )}
              </div>
            )}
          </div>
          {!currentLabel && currentFolder === "spam" ? (
            <button onClick={() => { handleNotSpam(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-emerald-600/20 text-emerald-400 font-semibold">✓ No es spam</button>
          ) : (
            <button onClick={() => { handleMarkAsSpam(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-amber-500/15 text-amber-400">🚫 Marcar como Spam</button>
          )}
          <button onClick={() => { handleArchive(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]">📦 Archivar</button>
          <button onClick={() => { handleDelete(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)] text-[var(--error)]">🗑️ Eliminar</button>
          <button onClick={() => { handlePrintMail(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]">🖨️ Imprimir</button>
          <button onClick={() => { exportEml(ctxMenu.mail); setCtxMenu(null); setCtxLabelOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]">💾 Guardar (.eml)</button>
          <button
            onClick={() => {
              setRulePrefill({
                from_contains: ctxMenu.mail.from_email,
                subject_contains: ctxMenu.mail.subject,
                scope: !currentLabel && currentFolder === "sent" ? "outgoing" : "incoming",
              });
              setSettingsTab("rules");
              setShowSettings(true);
              setCtxMenu(null);
            }}
            className="w-full text-left px-3 py-2 hover:bg-[var(--secondary)]"
          >
            ⚙️ Crear regla similar...
          </button>
        </div>
      )}

      {/* MODAL FUERA DE OFICINA */}
      {showVacationModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setShowVacationModal(false)}>
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-3 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5"><span>🏖️</span> Fuera de oficina (sin PC prendida)</h3>
              <button onClick={() => setShowVacationModal(false)} className="px-2 py-0.5 rounded hover:bg-[var(--secondary)]">✕</button>
            </div>
            {!(config.oauth_access_token || config.oauth_refresh_token) ? (
              <div className="space-y-3 py-2">
                <p className="text-[var(--muted-foreground)] leading-relaxed">
                  Tu cuenta no tiene sesión Google OAuth2 vinculada. Para que la respuesta automática funcione las 24 hs con la PC apagada, activala directo en Gmail Web (bajá hasta el final → <strong>Respuesta automática</strong>):
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const url = "https://mail.google.com/mail/u/0/#settings/general";
                    if (isTauri()) openExternalUrl(url).catch(() => window.open(url, "_blank"));
                    else window.open(url, "_blank");
                  }}
                  className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                >
                  🌐 Abrir Respuesta automática en Gmail Web
                </button>
              </div>
            ) : vacationLoading ? (
              <div className="py-8 text-center text-[var(--muted-foreground)]">Consultando configuración en Gmail...</div>
            ) : vacationNeedsAuth ? (
              <div className="space-y-3 py-2">
                <div className="p-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 leading-relaxed">
                  Para configurar la respuesta automática directo desde Putruele Mail necesitás autorizar el permiso de ajustes en Google (<strong>1 sola vez</strong>).
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const updated = await googleOauthLogin();
                      setConfig(updated);
                      openVacationModal(true);
                    } catch (err: any) {
                      notify(`Error OAuth2: ${err}`);
                    }
                  }}
                  className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold cursor-pointer"
                >
                  🔑 Autorizar en Google (1 vez)
                </button>
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const url = "https://mail.google.com/mail/u/0/#settings/general";
                      if (isTauri()) openExternalUrl(url).catch(() => window.open(url, "_blank"));
                      else window.open(url, "_blank");
                    }}
                    className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] underline cursor-pointer"
                  >
                    🌐 O abrir directo en Gmail Web
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {vacationError && (
                  <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 space-y-2">
                    <div>{vacationError}</div>
                  </div>
                )}
                <label className="flex items-center justify-between p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)] cursor-pointer">
                  <span className="font-semibold">Activar respuesta automática</span>
                  <input
                    type="checkbox"
                    checked={vacationForm.enable_auto_reply}
                    onChange={(e) => setVacationForm({ ...vacationForm, enable_auto_reply: e.target.checked })}
                    className="w-4 h-4 accent-[var(--primary)]"
                  />
                </label>
                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1">Asunto de la respuesta:</label>
                  <input
                    value={vacationForm.response_subject}
                    onChange={(e) => setVacationForm({ ...vacationForm, response_subject: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                    placeholder="Ej: Fuera de oficina"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1">Mensaje automático:</label>
                  <textarea
                    rows={4}
                    value={vacationForm.response_body}
                    onChange={(e) => setVacationForm({ ...vacationForm, response_body: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[var(--muted-foreground)] mb-1">Desde (opcional):</label>
                    <input
                      type="date"
                      value={vacationForm.start_time_ms ? new Date(vacationForm.start_time_ms).toISOString().slice(0, 10) : ""}
                      onChange={(e) =>
                        setVacationForm({
                          ...vacationForm,
                          start_time_ms: e.target.value ? new Date(`${e.target.value}T00:00:00`).getTime() : null,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--muted-foreground)] mb-1">Hasta (opcional):</label>
                    <input
                      type="date"
                      value={vacationForm.end_time_ms ? new Date(vacationForm.end_time_ms).toISOString().slice(0, 10) : ""}
                      onChange={(e) =>
                        setVacationForm({
                          ...vacationForm,
                          end_time_ms: e.target.value ? new Date(`${e.target.value}T23:59:59`).getTime() : null,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[var(--muted-foreground)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vacationForm.restrict_to_contacts}
                    onChange={(e) => setVacationForm({ ...vacationForm, restrict_to_contacts: e.target.checked })}
                    className="accent-[var(--primary)]"
                  />
                  <span>Responder solo a mis contactos</span>
                </label>
                <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
                  <button type="button" onClick={() => setShowVacationModal(false)} className="px-3 py-1.5 rounded-lg border border-[var(--border)]">Cancelar</button>
                  <button
                    type="button"
                    disabled={vacationSaving}
                    onClick={saveVacationModal}
                    className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {vacationSaving ? "Guardando..." : "Guardar en Gmail"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL NUEVA REUNIÓN (HÍBRIDO GOOGLE CALENDAR / ICS) */}
      {showMeetingModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setShowMeetingModal(false)}>
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-3 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5"><span>📅</span> Nueva reunión</h3>
              <button onClick={() => setShowMeetingModal(false)} className="px-2 py-0.5 rounded hover:bg-[var(--secondary)]">✕</button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block text-[var(--muted-foreground)] mb-1">Título de la reunión:</label>
                <input
                  value={meetingForm.title}
                  onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })}
                  placeholder="Ej: Revisión comercial"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1">Fecha:</label>
                  <input
                    type="date"
                    value={meetingForm.date}
                    onChange={(e) => setMeetingForm({ ...meetingForm, date: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1">Inicio:</label>
                  <input
                    type="time"
                    value={meetingForm.startTime}
                    onChange={(e) => setMeetingForm({ ...meetingForm, startTime: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted-foreground)] mb-1">Fin:</label>
                  <input
                    type="time"
                    value={meetingForm.endTime}
                    onChange={(e) => setMeetingForm({ ...meetingForm, endTime: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[var(--muted-foreground)] mb-1">Invitados (correos separados por coma):</label>
                <input
                  value={meetingForm.attendeesText}
                  onChange={(e) => setMeetingForm({ ...meetingForm, attendeesText: e.target.value })}
                  placeholder="juan@putruele.com.ar, maria@..."
                  className="w-full px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                />
              </div>
              <div>
                <label className="block text-[var(--muted-foreground)] mb-1">Lugar o link (opcional):</label>
                <input
                  value={meetingForm.location}
                  onChange={(e) => setMeetingForm({ ...meetingForm, location: e.target.value })}
                  placeholder="Ej: Sala de reuniones / Oficina"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                />
              </div>
              {(config.oauth_access_token || config.oauth_refresh_token) && (
                <label className="flex items-center gap-2 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={meetingForm.createMeetLink}
                    onChange={(e) => setMeetingForm({ ...meetingForm, createMeetLink: e.target.checked })}
                    className="accent-[var(--primary)]"
                  />
                  <span>🎥 Generar link automático de Google Meet</span>
                </label>
              )}
              <div>
                <label className="block text-[var(--muted-foreground)] mb-1">Notas (opcional):</label>
                <textarea
                  rows={2}
                  value={meetingForm.description}
                  onChange={(e) => setMeetingForm({ ...meetingForm, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                />
              </div>
              <div className="text-[11px] text-[var(--muted-foreground)]">
                {(config.oauth_access_token || config.oauth_refresh_token)
                  ? "Se agendará en tu Google Calendar y Google enviará la invitación oficial."
                  : "Se enviará una invitación estándar (.ics) por correo Allytech."}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
                <button type="button" onClick={() => setShowMeetingModal(false)} className="px-3 py-1.5 rounded-lg border border-[var(--border)]">Cancelar</button>
                <button
                  type="button"
                  disabled={meetingSaving}
                  onClick={handleCreateMeeting}
                  className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {meetingSaving ? "Agendando..." : "Enviar invitación"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PROGRAMAR ENVÍO PERSONALIZADO */}
      {showCustomScheduleModal && (
        <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4" onClick={() => setShowCustomScheduleModal(false)}>
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-sm space-y-3 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5"><span>⏰</span> Programar envío</h3>
              <button onClick={() => setShowCustomScheduleModal(false)} className="px-2 py-0.5 rounded hover:bg-[var(--secondary)]">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[var(--muted-foreground)] mb-1">Fecha:</label>
                <input
                  type="date"
                  value={customScheduleDate}
                  onChange={(e) => setCustomScheduleDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                />
              </div>
              <div>
                <label className="block text-[var(--muted-foreground)] mb-1">Hora:</label>
                <input
                  type="time"
                  value={customScheduleTime}
                  onChange={(e) => setCustomScheduleTime(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)]"
                />
              </div>
            </div>
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300">
              ⚠️ Requiere tener Putruele Mail abierto a esa hora (si la PC estaba apagada, sale apenas la abras).
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <button type="button" onClick={() => setShowCustomScheduleModal(false)} className="px-3 py-1.5 rounded-lg border border-[var(--border)]">Cancelar</button>
              <button
                type="button"
                onClick={() => {
                  const tsMs = new Date(`${customScheduleDate}T${customScheduleTime}:00`).getTime();
                  if (!Number.isFinite(tsMs) || tsMs <= Date.now()) {
                    return notify("Elegí una fecha y hora futura");
                  }
                  handleScheduleSend(Math.floor(tsMs / 1000));
                }}
                className="px-4 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer"
              >
                ⏰ Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ATTACHMENT PREVIEW MODAL */}
      {previewAtt && (
        <div
          ref={previewModalRef}
          tabIndex={-1}
          className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4 outline-none"
          onClick={() => setPreviewAtt(null)}
        >
          <div
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">📎 {previewAtt.filename}</div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  {previewAtt.content_type} • {(previewAtt.size_bytes / 1024).toFixed(1)} KB
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(previewAtt.content_type.startsWith("image/") ||
                  /\.(png|jpe?g|gif|webp|bmp)$/i.test(previewAtt.filename) ||
                  previewAtt.content_type.startsWith("text/") ||
                  /\.(txt|csv|json|xml|log)$/i.test(previewAtt.filename)) && (
                  <button
                    type="button"
                    onClick={() => {
                      const isImg =
                        previewAtt.content_type.startsWith("image/") ||
                        /\.(png|jpe?g|gif|webp|bmp)$/i.test(previewAtt.filename);
                      const iframe = document.createElement("iframe");
                      iframe.style.position = "fixed";
                      iframe.style.right = "0";
                      iframe.style.bottom = "0";
                      iframe.style.width = "0";
                      iframe.style.height = "0";
                      iframe.style.border = "0";
                      document.body.appendChild(iframe);
                      const doc = iframe.contentWindow?.document;
                      if (!doc) return;
                      doc.open();
                      if (isImg) {
                        doc.write(
                          `<!doctype html><html><head><title>${previewAtt.filename}</title><style>@page{margin:10mm;}body{margin:0;display:flex;justify-content:center;align-items:center;min-height:95vh;background:#fff;}img{max-width:100%;max-height:95vh;object-fit:contain;}</style></head><body><img src="data:${previewAtt.content_type};base64,${previewAtt.base64_data}" /></body></html>`
                        );
                      } else {
                        const escaped = atob(previewAtt.base64_data)
                          .replace(/&/g, "&amp;")
                          .replace(/</g, "&lt;")
                          .replace(/>/g, "&gt;");
                        doc.write(
                          `<!doctype html><html><head><title>${previewAtt.filename}</title><style>@page{margin:12mm;}body{font-family:monospace;font-size:12px;white-space:pre-wrap;color:#111;background:#fff;}</style></head><body>${escaped}</body></html>`
                        );
                      }
                      doc.close();
                      setTimeout(() => {
                        iframe.contentWindow?.focus();
                        iframe.contentWindow?.print();
                        setTimeout(() => iframe.remove(), 1500);
                      }, 250);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] text-xs font-medium cursor-pointer"
                  >
                    🖨️ Imprimir
                  </button>
                )}
                {isTauri() && (
                  <button
                    onClick={() => openAttachmentWithOs(previewAtt.filename, previewAtt.base64_data).catch((e) => notify(`Error: ${e}`))}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] text-xs font-medium"
                  >
                    📂 Abrir en Windows
                  </button>
                )}
                {isTauri() && (
                  <button
                    onClick={async () => {
                      try {
                        const dest = await saveFileDialog({ defaultPath: previewAtt.filename });
                        if (!dest) return;
                        await saveAttachmentToPath(dest, previewAtt.base64_data);
                        notify(`📁 Guardado en: ${dest}`);
                      } catch (e: any) {
                        notify(`Error guardando: ${e}`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] text-xs font-medium"
                  >
                    📁 Guardar como...
                  </button>
                )}
                <button
                  onClick={() => handleDownloadAttachment(previewAtt)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold"
                >
                  💾 Descargar
                </button>
                <button
                  onClick={() => setPreviewAtt(null)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-[var(--background)] flex flex-col items-center justify-center min-h-[300px]">
              {excelSheets.length > 0 ? (
                <div className="w-full h-[70vh] flex flex-col rounded-lg overflow-hidden border border-[#cbd5e1] bg-white text-[#111827]">
                  <div ref={excelTableContainerRef} className="flex-1 overflow-auto">
                    {(() => {
                      const activeSheet = excelSheets[activeSheetIdx];
                      const rows = (activeSheet?.rows || []).slice(0, excelVisibleRows);
                      const colWidths = activeSheet?.colWidths || [];
                      const colCount = Math.max(
                        colWidths.length,
                        rows.reduce((mx, r) => Math.max(mx, r.length), 1)
                      );
                      const colLabel = (idx: number) => {
                        let s = "";
                        let n = idx + 1;
                        while (n > 0) {
                          const rem = (n - 1) % 26;
                          s = String.fromCharCode(65 + rem) + s;
                          n = Math.floor((n - 1) / 26);
                        }
                        return s;
                      };
                      return (
                        <table className="border-collapse text-xs font-sans">
                          <thead className="sticky top-0 z-10">
                            <tr className="bg-[#f3f4f6] text-[#4b5563]">
                              <th className="w-10 min-w-[40px] px-1.5 py-1 border border-[#d1d5db] bg-[#e5e7eb] text-[11px] font-semibold text-center select-none" />
                              {Array.from({ length: colCount }).map((_, cIdx) => (
                                <th
                                  key={cIdx}
                                  style={{ minWidth: colWidths[cIdx] ? `${colWidths[cIdx]}px` : "90px" }}
                                  className="px-2.5 py-1 border border-[#d1d5db] bg-[#f3f4f6] text-[11px] font-semibold text-center select-none"
                                >
                                  {activeSheet?.colLabels?.[cIdx] || colLabel(cIdx)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-[#eff6ff]/60">
                                <td className="px-1.5 py-1 border border-[#d1d5db] bg-[#f3f4f6] text-[#6b7280] text-[11px] text-center font-mono select-none">
                                  {rIdx + 1}
                                </td>
                                {Array.from({ length: colCount }).map((_, cIdx) => {
                                  const cell = row[cIdx];
                                  if (cell?.skip) return null;
                                  const val = cell?.text ?? "";
                                  const isNumeric = /^-?\$?\s?[\d.,]+%?$/.test(val.trim()) && val.trim() !== "";
                                  const align = cell?.align || (isNumeric && rIdx > 0 ? "right" : "left");
                                  return (
                                    <td
                                      key={cIdx}
                                      colSpan={cell?.colSpan && cell.colSpan > 1 ? cell.colSpan : undefined}
                                      rowSpan={cell?.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined}
                                      style={{
                                        backgroundColor: cell?.bg || undefined,
                                        color: cell?.color || "#111827",
                                        fontWeight: cell?.bold ? 700 : undefined,
                                        fontStyle: cell?.italic ? "italic" : undefined,
                                        textAlign: align,
                                        borderColor: cell?.border ? "#94a3b8" : "#e5e7eb",
                                      }}
                                      className={`px-2.5 py-1 border whitespace-nowrap ${
                                        isNumeric ? "tabular-nums" : ""
                                      }`}
                                      title={val}
                                    >
                                      {val}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      );
                    })()}
                    {(excelSheets[activeSheetIdx]?.rows.length || 0) > excelVisibleRows && (
                      <div className="p-3 text-center border-t border-[#d1d5db] bg-[#f9fafb]">
                        <button
                          onClick={() => setExcelVisibleRows((v) => v + 150)}
                          className="px-4 py-1.5 rounded-lg bg-[#16a34a] text-white text-xs font-semibold hover:bg-[#15803d] transition cursor-pointer"
                        >
                          Mostrar más filas ({excelVisibleRows} de {excelSheets[activeSheetIdx]?.rows.length})
                        </button>
                      </div>
                    )}
                  </div>
                  {excelSheets.length > 0 && (
                    <div className="px-2 py-1.5 bg-[#f3f4f6] border-t border-[#d1d5db] flex items-center justify-between gap-2 shrink-0">
                      <div className="flex gap-1 overflow-x-auto">
                        {excelSheets.map((s, idx) => (
                          <button
                            key={s.name}
                            onClick={() => {
                              setActiveSheetIdx(idx);
                              setExcelVisibleRows(120);
                              if (excelTableContainerRef.current) excelTableContainerRef.current.scrollTop = 0;
                            }}
                            className={`px-3 py-1 rounded-t text-xs border cursor-pointer shrink-0 ${
                              activeSheetIdx === idx
                                ? "bg-white text-[#15803d] font-bold border-[#d1d5db] border-b-2 border-b-[#16a34a]"
                                : "bg-[#e5e7eb] text-[#4b5563] border-[#d1d5db] hover:bg-white/70"
                            }`}
                          >
                            {s.name}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const total = excelSheets[activeSheetIdx]?.rows.length || 0;
                          if (total > excelVisibleRows) setExcelVisibleRows(total);
                          setTimeout(() => {
                            if (excelTableContainerRef.current) {
                              excelTableContainerRef.current.scrollTop = excelTableContainerRef.current.scrollHeight;
                            }
                          }, 50);
                        }}
                        className="px-2.5 py-1 rounded bg-white border border-[#d1d5db] hover:border-[#16a34a] text-[#15803d] text-xs font-semibold shrink-0 cursor-pointer transition"
                        title="Saltar directo a las últimas filas cargadas"
                      >
                        ⬇ Ir al final ({excelSheets[activeSheetIdx]?.rows.length || 0})
                      </button>
                    </div>
                  )}
                </div>
              ) : previewAtt.content_type.startsWith("image/") ||
                /\.(png|jpe?g|gif|webp|bmp)$/i.test(previewAtt.filename) ? (
                <div
                  ref={previewStageRef}
                  className={`relative w-full h-[72vh] flex items-center justify-center overflow-hidden rounded-lg select-none touch-none ${
                    previewZoom > 1 ? (previewDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"
                  }`}
                  onPointerDown={(e) => {
                    if (previewZoom <= 1 || e.button !== 0) return;
                    if ((e.target as HTMLElement).closest("[data-preview-controls]")) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    previewDragRef.current = {
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: previewPan.x,
                      origY: previewPan.y,
                    };
                    setPreviewDragging(true);
                  }}
                  onPointerMove={(e) => {
                    const drag = previewDragRef.current;
                    if (!drag) return;
                    setPreviewPan({
                      x: drag.origX + (e.clientX - drag.startX),
                      y: drag.origY + (e.clientY - drag.startY),
                    });
                  }}
                  onPointerUp={() => {
                    previewDragRef.current = null;
                    setPreviewDragging(false);
                  }}
                  onPointerCancel={() => {
                    previewDragRef.current = null;
                    setPreviewDragging(false);
                  }}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).closest("[data-preview-controls]")) return;
                    if (previewZoom > 1) {
                      setPreviewZoom(1);
                      setPreviewPan({ x: 0, y: 0 });
                    } else {
                      setPreviewZoom(2);
                    }
                  }}
                >
                  <img
                    src={`data:${previewAtt.content_type};base64,${previewAtt.base64_data}`}
                    alt={previewAtt.filename}
                    draggable={false}
                    style={{
                      transform: `translate(${previewPan.x}px, ${previewPan.y}px) scale(${previewZoom}) rotate(${previewRotate}deg)`,
                    }}
                    className={`max-w-full max-h-[68vh] object-contain rounded shadow ${
                      previewDragging ? "transition-none" : "transition-transform duration-150 ease-out"
                    }`}
                  />
                  <div
                    data-preview-controls="true"
                    className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-black/75 text-white border border-white/15 backdrop-blur-sm shadow-xl text-xs"
                  >
                    <button
                      type="button"
                      title="Alejar (−)"
                      disabled={previewZoom <= 1}
                      onClick={() =>
                        setPreviewZoom((z) => {
                          const next = Math.max(1, Math.round((z - 0.25) * 100) / 100);
                          if (next <= 1) setPreviewPan({ x: 0, y: 0 });
                          return next;
                        })
                      }
                      className="w-6 h-6 rounded-full hover:bg-white/15 disabled:opacity-35 flex items-center justify-center font-bold cursor-pointer"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      title="Volver a 100%"
                      onClick={() => {
                        setPreviewZoom(1);
                        setPreviewPan({ x: 0, y: 0 });
                      }}
                      className="min-w-[46px] px-1.5 py-0.5 rounded-full hover:bg-white/15 font-mono text-[11px] font-semibold cursor-pointer tabular-nums"
                    >
                      {Math.round(previewZoom * 100)}%
                    </button>
                    <button
                      type="button"
                      title="Acercar (+)"
                      disabled={previewZoom >= 5}
                      onClick={() => setPreviewZoom((z) => Math.min(5, Math.round((z + 0.25) * 100) / 100))}
                      className="w-6 h-6 rounded-full hover:bg-white/15 disabled:opacity-35 flex items-center justify-center font-bold cursor-pointer"
                    >
                      +
                    </button>
                    <span className="w-px h-4 bg-white/20 mx-0.5" />
                    <button
                      type="button"
                      title="Rotar 90° izquierda"
                      onClick={() => setPreviewRotate((r) => (r - 90) % 360)}
                      className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                    >
                      ↺
                    </button>
                    <button
                      type="button"
                      title="Rotar 90° derecha"
                      onClick={() => setPreviewRotate((r) => (r + 90) % 360)}
                      className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                    >
                      ↻
                    </button>
                    {(previewZoom !== 1 || previewPan.x !== 0 || previewPan.y !== 0 || previewRotate !== 0) && (
                      <>
                        <span className="w-px h-4 bg-white/20 mx-0.5" />
                        <button
                          type="button"
                          title="Restablecer vista"
                          onClick={() => {
                            setPreviewZoom(1);
                            setPreviewPan({ x: 0, y: 0 });
                            setPreviewRotate(0);
                          }}
                          className="px-2 py-0.5 rounded-full hover:bg-white/15 text-[11px] font-medium cursor-pointer"
                        >
                          Reset
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : previewAtt.content_type === "application/pdf" ||
                previewAtt.filename.toLowerCase().endsWith(".pdf") ? (
                <iframe
                  src={`data:application/pdf;base64,${previewAtt.base64_data}`}
                  title={previewAtt.filename}
                  className="w-full h-[70vh] rounded border border-[var(--border)] bg-white"
                />
              ) : previewAtt.content_type.startsWith("text/") ||
                /\.(txt|csv|json|xml|log)$/i.test(previewAtt.filename) ? (
                <pre className="w-full h-[65vh] overflow-auto p-3 rounded bg-[var(--card)] border border-[var(--border)] text-xs whitespace-pre-wrap">
                  {atob(previewAtt.base64_data)}
                </pre>
              ) : (
                <div className="text-center space-y-3 text-sm text-[var(--muted-foreground)]">
                  <div>Vista previa no disponible para este tipo de archivo ({previewAtt.content_type}).</div>
                  <button
                    onClick={() => handleDownloadAttachment(previewAtt)}
                    className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold"
                  >
                    💾 Descargar archivo
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* OUTLOOK-STYLE BOTTOM STATUS & PROGRESS BAR */}
      <footer className="h-7 shrink-0 bg-[var(--sidebar)] border-t border-[var(--border)] px-3 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
        <div className="flex items-center gap-3 min-w-0">
          <span>{filteredEmails.length} elementos • {filteredEmails.filter(e => e.unread).length} sin leer</span>
          {progressTask ? (
            <div className="flex items-center gap-2 text-[var(--foreground)]">
              <span className="truncate max-w-[240px]">{progressTask.label}</span>
              <div className="w-28 h-2 rounded-full bg-[var(--border)] overflow-hidden">
                <div
                  className="h-full bg-[var(--primary)] transition-all duration-300"
                  style={{ width: `${progressTask.pct}%` }}
                />
              </div>
              <span className="font-mono">
                {progressTask.pct}%
                {(() => {
                  if (progressTask.pct >= 10 && progressTask.pct < 100) {
                    const start = progressStartRef.current || Date.now();
                    const elapsed = Math.max(1000, Date.now() - start);
                    const remSec = Math.max(1, Math.round(((elapsed / progressTask.pct) * (100 - progressTask.pct)) / 1000));
                    return remSec >= 60
                      ? ` (~${Math.floor(remSec / 60)}m ${remSec % 60}s restantes)`
                      : ` (~${remSec}s restantes)`;
                  }
                  return "";
                })()}
              </span>
            </div>
          ) : bgStatus ? (
            <span className="text-[var(--primary)] truncate max-w-[300px]">{bgStatus}</span>
          ) : syncing ? (
            <span className="text-[var(--primary)] truncate max-w-[300px]">🔄 Sincronizando correos...</span>
          ) : loadingMailDetail ? (
            <span className="text-[var(--primary)] truncate max-w-[300px]">🔄 Cargando contenido del correo...</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`w-2 h-2 rounded-full ${config.gmail_email ? "bg-[var(--success)]" : "bg-[var(--warning)]"}`} />
          <span>{syncing || progressTask || bgStatus || loadingMailDetail ? "Trabajando..." : "Actualizado"} • {config.smtp_host} • <strong className="text-[var(--foreground)]">v{APP_VERSION}</strong></span>
        </div>
      </footer>

      {/* GMAIL / CHROME-STYLE TOP-RIGHT DOWNLOAD BUBBLE */}
      {downloadBubble && (
        <div
          onClick={() => openPathInOs(downloadBubble.path, false).catch((e) => notify(`Error abriendo: ${e}`))}
          className="fixed top-14 right-4 z-[60] w-80 bg-[var(--card)] border border-[var(--primary)] rounded-xl shadow-2xl p-3 flex items-center gap-3 cursor-pointer hover:bg-[var(--secondary)]/60 transition"
          title="Click para abrir el archivo"
        >
          <span className="text-xl shrink-0">📄</span>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold truncate">{downloadBubble.filename}</div>
            <div className="text-[11px] text-emerald-400">Descarga finalizada • Click para abrir</div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              openPathInOs(downloadBubble.path, true).catch((err) => notify(`Error abriendo carpeta: ${err}`));
            }}
            className="p-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] text-xs shrink-0"
            title="Abrir carpeta Descargas"
          >
            📁
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setDownloadBubble(null);
            }}
            className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0"
            title="Cerrar"
          >
            ✕
          </button>
        </div>
      )}

      {newMailAlert && (
        <div
          onClick={() => {
            const target = emails.find((m) => m.uid === newMailAlert.uid);
            if (target) {
              setCurrentFolder("inbox");
              setCurrentLabel(null);
              handleOpenMail(target, layoutMode === "gmail");
            }
            setNewMailAlert(null);
          }}
          className="fixed bottom-12 right-4 z-[65] w-80 bg-[var(--card)] border-2 border-[var(--primary)] rounded-2xl shadow-2xl p-3.5 flex items-start gap-3 cursor-pointer hover:bg-[var(--secondary)]/80 transition animate-[splashFadeUp_0.25s_ease-out]"
          title="Click para abrir el correo"
        >
          <div className="relative shrink-0 mt-0.5">
            <span className="w-9 h-9 rounded-full bg-[var(--primary)]/20 text-[var(--primary)] flex items-center justify-center text-lg">
              🔔
            </span>
            <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
            <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">
              {newMailAlert.count === 1 ? "Nuevo correo recibido" : `${newMailAlert.count} correos nuevos`}
            </div>
            <div className="text-xs font-semibold truncate mt-0.5">{newMailAlert.sender}</div>
            <div className="text-[11px] text-[var(--muted-foreground)] truncate">{newMailAlert.subject}</div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setNewMailAlert(null);
            }}
            className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] shrink-0"
            title="Cerrar"
          >
            ✕
          </button>
        </div>
      )}

      {showPrintPreview && printingMail && (
        <div
          className="fixed inset-0 z-[72] bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowPrintPreview(false)}
        >
          <div
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <span>🖨️ Vista previa de impresión</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90"
                >
                  🖨️ Imprimir / Guardar PDF
                </button>
                <button
                  onClick={() => setShowPrintPreview(false)}
                  className="w-7 h-7 rounded-lg hover:bg-[var(--secondary)] text-sm flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  title="Cerrar vista previa"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 bg-white text-zinc-900">
              <div className="border-b border-zinc-200 pb-3 mb-4">
                <h1 className="text-lg font-bold mb-1.5">{printingMail.subject}</h1>
                <div className="text-xs text-zinc-600">
                  <strong>De:</strong> {printingMail.from_name} &lt;{printingMail.from_email}&gt;
                </div>
                {printingMail.to_email && (
                  <div className="text-xs text-zinc-600">
                    <strong>Para:</strong> {printingMail.to_email}
                  </div>
                )}
                <div className="text-xs text-zinc-600">
                  <strong>Fecha:</strong> {printingMail.date_display}
                </div>
              </div>
              {printingMail.body_html ? (
                <div
                  className="text-sm leading-relaxed [&_img]:max-w-full [&_img]:h-auto"
                  dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(printingMail.body_html) }}
                />
              ) : (
                <div className="text-sm leading-relaxed whitespace-pre-line">
                  {printingMail.body_text || printingMail.snippet}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {printingMail && (
        <div id="print-email-sheet">
          <div style={{ borderBottom: "2px solid #e5e7eb", paddingBottom: 12, marginBottom: 16 }}>
            <h1 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px 0" }}>{printingMail.subject}</h1>
            <div style={{ fontSize: 12, color: "#4b5563" }}>
              <strong>De:</strong> {printingMail.from_name} &lt;{printingMail.from_email}&gt;
            </div>
            {printingMail.to_email && (
              <div style={{ fontSize: 12, color: "#4b5563" }}>
                <strong>Para:</strong> {printingMail.to_email}
              </div>
            )}
            <div style={{ fontSize: 12, color: "#4b5563" }}>
              <strong>Fecha:</strong> {printingMail.date_display}
            </div>
          </div>
          {printingMail.body_html ? (
            <div
              style={{ fontSize: 13, lineHeight: 1.6 }}
              dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(printingMail.body_html) }}
            />
          ) : (
            <div style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: "pre-line" }}>
              {printingMail.body_text || printingMail.snippet}
            </div>
          )}
        </div>
      )}

      {busyOverlay && !previewLoading && (
        <div className="fixed inset-0 z-[74] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl px-7 py-6 flex flex-col items-center gap-4 max-w-xs w-full text-center">
            <div className="relative w-14 h-14">
              <div className="absolute inset-0 rounded-full border-4 border-[var(--border)]/40" />
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[var(--primary)] border-r-[var(--primary)] animate-spin" />
              <div
                className="absolute inset-2 rounded-full border-2 border-transparent border-b-sky-400 animate-spin"
                style={{ animationDirection: "reverse", animationDuration: "0.9s" }}
              />
              <div className="absolute inset-0 flex items-center justify-center text-sm">⚡</div>
            </div>
            <div className="w-full space-y-2">
              <div className="text-xs font-semibold text-[var(--foreground)]">{busyOverlay.title}</div>
              {busyOverlay.detail && (
                <div className="text-[11px] text-[var(--muted-foreground)] truncate">{busyOverlay.detail}</div>
              )}
              {typeof busyOverlay.pct === "number" && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--border)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--primary)] transition-all duration-200"
                      style={{ width: `${busyOverlay.pct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-[var(--muted-foreground)]">{busyOverlay.pct}%</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {previewLoading && (
        <div className="fixed inset-0 z-[75] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl px-7 py-6 flex flex-col items-center gap-4 max-w-xs w-full text-center">
            <div className="relative w-14 h-14">
              <div className="absolute inset-0 rounded-full border-4 border-[var(--border)]/40" />
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[var(--primary)] border-r-[var(--primary)] animate-spin" />
              <div
                className="absolute inset-2 rounded-full border-2 border-transparent border-b-sky-400 animate-spin"
                style={{ animationDirection: "reverse", animationDuration: "0.9s" }}
              />
              <div className="absolute inset-0 flex items-center justify-center text-sm">📎</div>
            </div>
            <div className="w-full">
              <div className="text-xs font-semibold text-[var(--foreground)]">Abriendo adjunto...</div>
              {previewLoadingName && (
                <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-1">{previewLoadingName}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {showHelp && (
        <div
          className="fixed inset-0 z-[92] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowHelp(false)}
        >
          <div
            className="w-full max-w-6xl h-[88vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-[var(--border)] flex items-center justify-between bg-[var(--sidebar)]">
              <div className="font-bold text-sm flex items-center gap-2">
                <span>❓</span>
                <span>Manual de Ayuda — Putruele Mail v{APP_VERSION}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-semibold cursor-pointer"
              >
                ✕ Cerrar
              </button>
            </div>
            <iframe
              src="/ayuda.html"
              title="Manual de Ayuda Putruele Mail"
              className="flex-1 w-full border-0 bg-[#0b1120]"
            />
          </div>
        </div>
      )}

      {availableUpdate && (
        <div className="fixed bottom-12 left-4 z-[66] w-80 bg-[var(--card)] border-2 border-emerald-500 rounded-2xl shadow-2xl p-3.5 text-xs space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-bold text-emerald-400">✨ Nueva versión v{availableUpdate.version}</div>
              <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                {availableUpdate.body || "Hay mejoras y correcciones listas para instalar."}
              </div>
            </div>
            {!updatingApp && (
              <button onClick={() => setAvailableUpdate(null)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                ✕
              </button>
            )}
          </div>
          <button
            onClick={handleInstallUpdate}
            disabled={updatingApp}
            className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition disabled:opacity-60 cursor-pointer"
          >
            {updatingApp
              ? updatePct !== null && updatePct < 100
                ? `Descargando ${updatePct}%...`
                : "Instalando y reiniciando..."
              : "Actualizar y reiniciar ahora"}
          </button>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const url = "https://github.com/putruele/putruele-mail-releases/releases/latest";
                if (isTauri()) {
                  openExternalUrl(url).catch(() => openPathInOs(url, false).catch(() => window.open(url, "_blank")));
                } else {
                  window.open(url, "_blank");
                }
              }}
              className="text-[11px] text-[var(--primary)] hover:underline cursor-pointer"
            >
              Si se demora, descargar manual ↗
            </button>
          </div>
        </div>
      )}

      {pendingSend && (
        <div
          style={{
            background: "#1a1405",
            border: "2px solid #facc15",
            boxShadow: "0 0 22px rgba(250,204,21,0.38)",
          }}
          className="fixed top-14 left-1/2 -translate-x-1/2 z-[95] w-[92vw] max-w-lg rounded-xl p-3 flex items-center justify-between gap-3 text-white"
        >
          <div className="flex-1 min-w-0">
            <div className="font-bold text-xs sm:text-sm flex items-center gap-2 truncate">
              <span style={{ color: "#facc15" }}>📤</span>
              <span className="truncate">
                Enviando correo a{" "}
                {pendingSend.req.to
                  ? pendingSend.req.to
                  : pendingSend.req.cc
                  ? `CC: ${pendingSend.req.cc}`
                  : `CCO: ${pendingSend.req.bcc}`}
                ...
              </span>
              <span style={{ color: "#facc15" }} className="font-mono shrink-0">
                ({pendingSend.secondsLeft}s)
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/15 mt-2 overflow-hidden">
              <div
                style={{
                  width: `${(pendingSend.secondsLeft / 5) * 100}%`,
                  background: "#facc15",
                  boxShadow: "0 0 8px #facc15",
                }}
                className="h-full rounded-full transition-all duration-1000 linear"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={cancelPendingSend}
            style={{ background: "#ef4444" }}
            className="px-3.5 py-2 rounded-lg text-white font-bold text-xs shrink-0 flex items-center gap-1.5 shadow cursor-pointer hover:brightness-110"
          >
            ✕ Cancelar envío
          </button>
        </div>
      )}

      {reminderModalMail && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReminderModalMail(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--card)] border border-[var(--border)] shadow-2xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--sidebar)]/60">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base">🔔</span>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-[var(--foreground)]">Recordatorio de correo</div>
                  <div className="text-[11px] text-[var(--muted-foreground)] truncate">
                    {reminderModalMail.mail.subject || "(Sin asunto)"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReminderModalMail(null)}
                className="px-2 py-1 rounded hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
                title="Cerrar (Esc)"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <div className="text-[11px] font-semibold text-[var(--muted-foreground)] mb-1.5">
                  Opciones rápidas (horario laboral 08:30–18:30)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {getSmartReminderPresets().map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => saveMailReminder(p.tsSec)}
                      className="px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/50 hover:bg-[var(--primary)]/15 hover:border-[var(--primary)] text-left flex items-center gap-1.5 transition font-medium"
                    >
                      <span>{p.icon}</span>
                      <span className="truncate">{p.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--muted-foreground)] mb-1">
                  Fecha y hora personalizada
                </label>
                <input
                  type="datetime-local"
                  value={reminderDtInput}
                  onChange={(e) => setReminderDtInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--input)] border border-[var(--border)] text-xs text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--muted-foreground)] mb-1">
                  Nota opcional (qué hacer con este correo)
                </label>
                <input
                  type="text"
                  value={reminderNoteInput}
                  onChange={(e) => setReminderNoteInput(e.target.value)}
                  placeholder="Ej: Confirmar pago o responder presupuesto..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--input)] border border-[var(--border)] text-xs text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && reminderDtInput) {
                      const ts = Math.floor(new Date(reminderDtInput).getTime() / 1000);
                      if (Number.isFinite(ts) && ts > 0) saveMailReminder(ts);
                    }
                  }}
                />
              </div>
            </div>
            <div className="px-4 py-3 border-t border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--sidebar)]/40">
              {reminderByKey.has(`${reminderModalMail.folder}:${reminderModalMail.mail.uid}`) ? (
                <button
                  type="button"
                  onClick={() => {
                    removeMailReminder(reminderModalMail.folder, reminderModalMail.mail.uid);
                    setReminderModalMail(null);
                    notify("🗑️ Recordatorio quitado");
                  }}
                  className="px-2.5 py-1.5 rounded-lg hover:bg-red-500/15 text-red-400 font-semibold"
                >
                  🗑️ Quitar recordatorio
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReminderModalMail(null)}
                  className="px-3 py-1.5 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!reminderDtInput) return;
                    const ts = Math.floor(new Date(reminderDtInput).getTime() / 1000);
                    if (!Number.isFinite(ts) || ts <= 0) {
                      notify("Fecha u hora inválida");
                      return;
                    }
                    saveMailReminder(ts);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:brightness-110"
                >
                  🔔 Guardar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {dueReminders.length > 0 && (
        <div
          className="fixed bottom-14 right-4 z-[85] w-[92vw] max-w-sm rounded-2xl bg-[var(--card)] border-2 border-red-500 shadow-2xl p-3 text-xs"
          style={{ boxShadow: "0 8px 28px rgba(239,68,68,0.32)" }}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5 font-extrabold text-red-500 tracking-wide text-[11px]">
              <span className="animate-pulse">🔔</span>
              <span>RECORDATORIO DE CORREO</span>
              {dueReminders.length > 1 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-400 font-bold">
                  +{dueReminders.length - 1} pendientes
                </span>
              )}
            </div>
            <span className="text-[10px] text-[var(--muted-foreground)] font-mono">
              {formatReminderShort(dueReminders[0].remindAt)}
            </span>
          </div>
          <div className="font-bold text-[var(--foreground)] truncate">{dueReminders[0].subject}</div>
          <div className="text-[11px] text-[var(--muted-foreground)] truncate">
            {dueReminders[0].sender}
          </div>
          {dueReminders[0].note && (
            <div className="mt-1.5 px-2 py-1 rounded bg-red-500/10 border border-red-500/25 text-[11px] text-[var(--foreground)]">
              {dueReminders[0].note}
            </div>
          )}
          <div className="mt-2.5 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => goToReminder(dueReminders[0])}
              className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold hover:brightness-110"
            >
              👁️ Ir al correo
            </button>
            <button
              type="button"
              onClick={() => snoozeMailReminder(dueReminders[0], 15)}
              className="px-2.5 py-1 rounded-lg bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 font-semibold"
            >
              🔔 +15m
            </button>
            <button
              type="button"
              onClick={() => {
                removeMailReminder(dueReminders[0].folder, dueReminders[0].uid);
                notify("✓ Recordatorio completado");
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
            >
              ✓ Listo
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-9 right-4 bg-[var(--card)] border border-[var(--primary)] px-4 py-2 rounded-lg shadow-lg text-xs z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
