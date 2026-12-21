import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AccountConfig, ChatChannel, ChatMessage, ChatUser } from "../types";
import { EMOJI_CATEGORIES } from "../data/emojis";

export const SUPABASE_CHAT_SQL = `-- Copiá y pegá esto en Supabase -> SQL Editor -> Run
CREATE TABLE IF NOT EXISTS chat_users (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_dm BOOLEAN NOT NULL DEFAULT false,
  participants TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_type TEXT,
  ADD COLUMN IF NOT EXISTS attachment_path TEXT;

CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_time
  ON chat_messages (channel_id, created_at DESC);

INSERT INTO chat_channels (id, name, is_dm, participants)
VALUES ('general', 'General Putruele', false, '{}')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE chat_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_all_users" ON chat_users;
CREATE POLICY "allow_all_users" ON chat_users FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_channels" ON chat_channels;
CREATE POLICY "allow_all_channels" ON chat_channels FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_messages" ON chat_messages;
CREATE POLICY "allow_all_messages" ON chat_messages FOR ALL USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.chat_users TO anon, authenticated;
GRANT ALL ON TABLE public.chat_channels TO anon, authenticated;
GRANT ALL ON TABLE public.chat_messages TO anon, authenticated;

-- Recordá crear el bucket público "chat-attachments" en Storage -> New bucket
CREATE POLICY "chat_attachments_select" ON storage.objects FOR SELECT USING (bucket_id = 'chat-attachments');
CREATE POLICY "chat_attachments_insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'chat-attachments');
CREATE POLICY "chat_attachments_delete" ON storage.objects FOR DELETE USING (bucket_id = 'chat-attachments');`;

export const SUPABASE_CHAT_STRICT_RLS_SQL = `-- PASO 2: Ejecutar en Supabase -> SQL Editor SOLO cuando todas las PCs ya actualizaron a v0.1.28+
DROP POLICY IF EXISTS "allow_all_users" ON chat_users;
DROP POLICY IF EXISTS "allow_all_channels" ON chat_channels;
DROP POLICY IF EXISTS "allow_all_messages" ON chat_messages;

CREATE POLICY "auth_read_users" ON chat_users FOR SELECT TO authenticated
  USING (lower(auth.jwt()->>'email') LIKE '%@putruele.com.ar' OR lower(auth.jwt()->>'email') LIKE '%@bodegaputruele.com');
CREATE POLICY "auth_upsert_own_user" ON chat_users FOR INSERT TO authenticated
  WITH CHECK (lower(email) = lower(auth.jwt()->>'email'));
CREATE POLICY "auth_update_own_user" ON chat_users FOR UPDATE TO authenticated
  USING (lower(email) = lower(auth.jwt()->>'email'))
  WITH CHECK (lower(email) = lower(auth.jwt()->>'email'));

CREATE POLICY "auth_read_channels" ON chat_channels FOR SELECT TO authenticated
  USING (NOT is_dm OR cardinality(participants) = 0 OR lower(auth.jwt()->>'email') = ANY(participants));
CREATE POLICY "auth_insert_channels" ON chat_channels FOR INSERT TO authenticated
  WITH CHECK (lower(auth.jwt()->>'email') = ANY(participants) OR cardinality(participants) = 0);
DROP POLICY IF EXISTS "auth_update_channels" ON chat_channels;
CREATE POLICY "auth_update_channels" ON chat_channels FOR UPDATE TO authenticated
  USING (NOT is_dm AND (cardinality(participants) = 0 OR lower(auth.jwt()->>'email') = ANY(participants)))
  WITH CHECK (NOT is_dm AND (cardinality(participants) = 0 OR lower(auth.jwt()->>'email') = ANY(participants)));

CREATE POLICY "auth_read_my_messages" ON chat_messages FOR SELECT TO authenticated
  USING (
    (channel_id NOT LIKE 'dm:%' AND EXISTS (
      SELECT 1 FROM chat_channels c WHERE c.id = channel_id
        AND (cardinality(c.participants) = 0 OR lower(auth.jwt()->>'email') = ANY(c.participants))
    ))
    OR (channel_id LIKE 'dm:%' AND (
      lower(channel_id) LIKE 'dm:' || lower(auth.jwt()->>'email') || '__%'
      OR lower(channel_id) LIKE '%__' || lower(auth.jwt()->>'email')
    ))
  );
CREATE POLICY "auth_insert_own_messages" ON chat_messages FOR INSERT TO authenticated
  WITH CHECK (lower(sender_email) = lower(auth.jwt()->>'email'));
DROP POLICY IF EXISTS "auth_delete_own_messages" ON chat_messages;
CREATE POLICY "auth_delete_own_messages" ON chat_messages FOR DELETE TO authenticated
  USING (lower(sender_email) = lower(auth.jwt()->>'email'));`;

const DEFAULT_SUPABASE_URL = "https://tztlgmwmllhjhhzengrp.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR6dGxnbXdtbGxoamhoemVuZ3JwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNDM0NDUsImV4cCI6MjExMTYxOTQ0NX0.EVjPHEHVVAIypxZagN3SzXTbF1V5s5H78jB60682lHI";

interface PutrueleChatProps {
  config: AccountConfig;
  isVisible?: boolean;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
  onNewChatMessage?: (sender: string, body: string) => void;
  onUnreadChange?: (count: number) => void;
  onPollOtpCode?: () => Promise<string | null>;
}

function isEmailAllowed(email: string, domainsCsv: string, emailsCsv: string): boolean {
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return false;
  const domain = e.split("@")[1] || "";
  const effectiveDomainsCsv =
    domainsCsv.trim().toLowerCase() === "putruele.com.ar"
      ? "putruele.com.ar, bodegaputruele.com"
      : domainsCsv;
  const allowedDomains = effectiveDomainsCsv
    .split(/[,\s;]+/)
    .map((s) => s.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  const allowedEmails = emailsCsv
    .split(/[,\s;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowedDomains.length === 0 && allowedEmails.length === 0) return true;
  return allowedDomains.includes(domain) || allowedEmails.includes(e);
}

function makeDmId(a: string, b: string): string {
  const sorted = [a.trim().toLowerCase(), b.trim().toLowerCase()].sort();
  return `dm:${sorted[0]}__${sorted[1]}`;
}

export const PutrueleChat: React.FC<PutrueleChatProps> = ({
  config,
  isVisible = true,
  onOpenSettings,
  onNotify,
  onNewChatMessage,
  onUnreadChange,
  onPollOtpCode,
}) => {
  const myEmail = (config.smtp_email || config.gmail_email || "").trim().toLowerCase();
  const myName = (config.smtp_display_name || myEmail.split("@")[0] || "Usuario").trim();
  const supaUrl = (config.supabase_url || DEFAULT_SUPABASE_URL)
    .trim()
    .replace(/\/rest\/v1\/?$/i, "")
    .replace(/\/+$/, "");
  const supaKey = (config.supabase_anon_key || DEFAULT_SUPABASE_ANON_KEY).trim();
  const configured = Boolean(supaUrl && supaKey && myEmail);

  const [supaSession, setSupaSession] = useState<{
    access_token: string;
    refresh_token: string;
    expires_at: number;
  } | null>(() => {
    if (!myEmail) return null;
    try {
      const raw = localStorage.getItem(`pm_supa_auth_${myEmail}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [otpStep, setOtpStep] = useState<"idle" | "sending" | "waiting" | "verifying">("idle");
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);

  const [users, setUsers] = useState<ChatUser[]>([]);
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>("general");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lastMsgByChannel, setLastMsgByChannel] = useState<Record<string, ChatMessage>>({});
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const chatEmojiRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showEmoji) return;
    const onDown = (e: MouseEvent) => {
      if (chatEmojiRef.current && !chatEmojiRef.current.contains(e.target as Node)) {
        setShowEmoji(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showEmoji]);
  const [emojiCatIdx, setEmojiCatIdx] = useState(0);
  const [pendingFile, setPendingFile] = useState<{ file: File; previewUrl?: string } | null>(null);
  const [zoomImgUrl, setZoomImgUrl] = useState<string | null>(null);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelPrivate, setNewChannelPrivate] = useState(false);
  const [newChannelMembers, setNewChannelMembers] = useState<string[]>([]);
  const [showNewChannel, setShowNewChannel] = useState(false);
  const [showGroupMembers, setShowGroupMembers] = useState(false);
  const [editingMembers, setEditingMembers] = useState<string[]>([]);
  const [savingMembers, setSavingMembers] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function compressImageIfNeeded(file: File): Promise<File> {
    if (!file.type.startsWith("image/") || file.size <= 250 * 1024) return file;
    return new Promise((resolve) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(file);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) return resolve(file);
            const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
            resolve(new File([blob], name, { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.82
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(file);
      };
      img.src = objUrl;
    });
  }

  const bottomRef = useRef<HTMLDivElement>(null);
  const lastSeenMsgTsRef = useRef<string>(
    (myEmail && localStorage.getItem(`pm_chat_last_seen_${myEmail}`)) || new Date().toISOString()
  );
  const activeChannelRef = useRef(activeChannelId);
  activeChannelRef.current = activeChannelId;
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;
  const activeLastTsRef = useRef<string>("");
  const lastMetaFetchRef = useRef<number>(0);
  const channelsCacheRef = useRef<ChatChannel[]>([]);
  const supaSessionRef = useRef(supaSession);
  supaSessionRef.current = supaSession;

  function saveSupaSession(sess: { access_token: string; refresh_token: string; expires_at: number } | null) {
    setSupaSession(sess);
    supaSessionRef.current = sess;
    if (!myEmail) return;
    try {
      if (sess) localStorage.setItem(`pm_supa_auth_${myEmail}`, JSON.stringify(sess));
      else localStorage.removeItem(`pm_supa_auth_${myEmail}`);
    } catch {}
  }

  // Cargar sesión guardada en cuanto myEmail esté disponible (getConfig es asíncrono al iniciar)
  useEffect(() => {
    if (!myEmail) return;
    try {
      const raw = localStorage.getItem(`pm_supa_auth_${myEmail}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.access_token) {
          supaSessionRef.current = parsed;
          setSupaSession(parsed);
          setErrorMsg(null);
        }
      }
    } catch {}
  }, [myEmail]);

  async function sendOtpCode() {
    if (!configured || otpStep === "sending") return;
    setOtpStep("sending");
    setOtpError(null);
    try {
      const res = await fetch(`${supaUrl}/auth/v1/otp`, {
        method: "POST",
        headers: { apikey: supaKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email: myEmail, create_user: true }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(txt || `HTTP ${res.status}`);
      }
      setOtpStep("waiting");
      onNotify(`📧 Código de verificación enviado a ${myEmail}`);
    } catch (e: any) {
      setOtpStep("idle");
      setOtpError(`No se pudo enviar el código: ${e?.message || e}`);
    }
  }

  async function verifyOtpCode(rawCode: string) {
    const token = rawCode.trim();
    if (!token || !configured || otpStep === "verifying") return;
    setOtpStep("verifying");
    setOtpError(null);
    try {
      const res = await fetch(`${supaUrl}/auth/v1/verify`, {
        method: "POST",
        headers: { apikey: supaKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email: myEmail, token, type: "email" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.msg || `Código inválido (${res.status})`);
      }
      saveSupaSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
      });
      setOtpStep("idle");
      setOtpCode("");
      onNotify("🔒 Sesión segura del Chat activada");
    } catch (e: any) {
      setOtpStep("waiting");
      setOtpError(String(e?.message || e));
    }
  }

  // Auto-refresh Supabase JWT session when close to expiry
  useEffect(() => {
    if (!configured || !supaSession?.refresh_token) return;
    const checkRefresh = async () => {
      const sess = supaSessionRef.current;
      if (!sess?.refresh_token) return;
      const nowSec = Math.floor(Date.now() / 1000);
      if (sess.expires_at - nowSec > 300) return;
      try {
        const res = await fetch(`${supaUrl}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: { apikey: supaKey, "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: sess.refresh_token }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.access_token) {
          saveSupaSession({
            access_token: data.access_token,
            refresh_token: data.refresh_token || sess.refresh_token,
            expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
          });
        }
      } catch {
        // silent retry
      }
    };
    checkRefresh();
    const iv = setInterval(checkRefresh, 120_000);
    return () => clearInterval(iv);
  }, [configured, supaUrl, supaKey, myEmail, supaSession?.refresh_token]);

  // Auto-poll inbox for 6-digit OTP code while waiting
  useEffect(() => {
    if (otpStep !== "waiting" || !onPollOtpCode) return;
    let cancelled = false;
    const iv = setInterval(async () => {
      if (cancelled) return;
      try {
        const found = await onPollOtpCode();
        if (!cancelled && found) {
          await verifyOtpCode(found);
        }
      } catch {}
    }, 3500);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [otpStep, onPollOtpCode]);

  async function supaFetch(path: string, init: RequestInit = {}) {
    const doReq = (token: string) =>
      fetch(`${supaUrl}/rest/v1/${path}`, {
        ...init,
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(init.headers || {}),
        },
      });
    const bearer = supaSessionRef.current?.access_token || supaKey;
    let res = await doReq(bearer);
    if (res.status === 401 && supaSessionRef.current?.refresh_token) {
      try {
        const refRes = await fetch(`${supaUrl}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: { apikey: supaKey, "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: supaSessionRef.current.refresh_token }),
        });
        const refData = await refRes.json().catch(() => ({}));
        if (refRes.ok && refData?.access_token) {
          saveSupaSession({
            access_token: refData.access_token,
            refresh_token: refData.refresh_token || supaSessionRef.current.refresh_token,
            expires_at: Math.floor(Date.now() / 1000) + Number(refData.expires_in || 3600),
          });
          res = await doReq(refData.access_token);
        }
      } catch {
        // fall through to normal error handling
      }
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(txt || `HTTP ${res.status}`);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  // Heartbeat / register current user
  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    const heartbeat = async () => {
      try {
        const domain = myEmail.split("@")[1] || "";
        await supaFetch("chat_users?on_conflict=email", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify({
            email: myEmail,
            name: myName,
            domain,
            last_seen: new Date().toISOString(),
          }),
        });
        if (!cancelled) setErrorMsg(null);
      } catch (e: any) {
        const msg = String(e?.message || e);
        if (!cancelled) {
          if (msg.includes("42501") && !supaSessionRef.current) {
            setErrorMsg("🔒 Verificá tu correo arriba con 'Enviar código' para activar el chat seguro.");
          } else {
            setErrorMsg(`Error conectando a Supabase: ${msg}`);
          }
        }
      }
    };
    heartbeat();
    let lastBeat = Date.now();
    const iv = setInterval(() => {
      const elapsed = Date.now() - lastBeat;
      const minMs = isVisibleRef.current && !document.hidden ? 25000 : 60000;
      if (elapsed >= minMs) {
        lastBeat = Date.now();
        heartbeat();
      }
    }, 15000);
    const onWake = () => {
      if (!document.hidden) {
        lastBeat = Date.now();
        heartbeat();
      }
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      cancelled = true;
      clearInterval(iv);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [configured, supaUrl, supaKey, myEmail, myName, supaSession?.access_token]);

  // Poll users/channels (every 120s) and incremental recent messages (8s visible / 30s hidden)
  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    let initialDone = false;
    let pollCursor = lastSeenMsgTsRef.current || "";
    let lastPollAt = 0;

    const isChannelForMe = (channelId: string, allChannels: ChatChannel[]): boolean => {
      if (!channelId) return false;
      if (channelId.startsWith("dm:")) {
        const parts = channelId.slice(3).toLowerCase().split("__");
        return parts.includes(myEmail);
      }
      const ch = allChannels.find((c) => c.id === channelId);
      if (!ch) return false;
      if (ch.is_dm) {
        return (ch.participants || []).map((p) => p.toLowerCase()).includes(myEmail);
      }
      return (
        !ch.participants ||
        ch.participants.length === 0 ||
        ch.participants.map((p) => p.toLowerCase()).includes(myEmail)
      );
    };

    const poll = async (forceMeta = false) => {
      if (cancelled) return;
      lastPollAt = Date.now();
      try {
        const needMeta =
          forceMeta ||
          lastMetaFetchRef.current === 0 ||
          Date.now() - lastMetaFetchRef.current >= 120_000;

        let allChannels = channelsCacheRef.current;
        if (needMeta) {
          const [uData, cData] = await Promise.all([
            supaFetch("chat_users?select=*&order=name.asc"),
            supaFetch("chat_channels?select=*&order=created_at.asc"),
          ]);
          if (cancelled) return;
          lastMetaFetchRef.current = Date.now();
          const allowedUsers = ((uData || []) as ChatUser[]).filter((u) =>
            isEmailAllowed(u.email, config.chat_allowed_domains || "", config.chat_allowed_emails || "")
          );
          allChannels = (cData || []) as ChatChannel[];
          channelsCacheRef.current = allChannels;
          setUsers(allowedUsers);
          setChannels(allChannels);
        }

        const msgFields = "id,channel_id,sender_email,sender_name,body,created_at";
        const msgQuery =
          !initialDone || !pollCursor
            ? `chat_messages?select=${msgFields}&order=created_at.desc&limit=40`
            : `chat_messages?select=${msgFields}&created_at=gt.${encodeURIComponent(pollCursor)}&order=created_at.asc&limit=50`;

        const recentMsgs = (await supaFetch(msgQuery)) as ChatMessage[];
        if (cancelled) return;
        const rows = recentMsgs || [];

        if (!initialDone) {
          initialDone = true;
          const latestMap: Record<string, ChatMessage> = {};
          for (const m of rows) {
            if (isChannelForMe(m.channel_id, allChannels) && !latestMap[m.channel_id]) {
              latestMap[m.channel_id] = m;
            }
          }
          if (Object.keys(latestMap).length > 0) {
            setLastMsgByChannel((prev) => ({ ...latestMap, ...prev }));
          }
          if (rows.length > 0 && rows[0].created_at > pollCursor) {
            pollCursor = rows[0].created_at;
          }
          return;
        }

        if (rows.length === 0) return;
        const newestTs = rows[rows.length - 1].created_at;
        if (newestTs > pollCursor) pollCursor = newestTs;

        const relevant = rows.filter((m) => isChannelForMe(m.channel_id, allChannels));
        if (relevant.length === 0) return;

        setLastMsgByChannel((prev) => {
          const next = { ...prev };
          for (const m of relevant) {
            const cur = next[m.channel_id];
            if (!cur || m.created_at >= cur.created_at) {
              next[m.channel_id] = m;
            }
          }
          return next;
        });

        const newestIncoming = relevant
          .filter((m) => m.sender_email.toLowerCase() !== myEmail && m.created_at > lastSeenMsgTsRef.current)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        if (newestIncoming.length > 0) {
          lastSeenMsgTsRef.current = newestIncoming[newestIncoming.length - 1].created_at;
          if (isVisibleRef.current && myEmail) {
            localStorage.setItem(`pm_chat_last_seen_${myEmail}`, lastSeenMsgTsRef.current);
          }
          setUnreadByChannel((prev) => {
            const next = { ...prev };
            for (const m of newestIncoming) {
              if (!isVisibleRef.current || m.channel_id !== activeChannelRef.current) {
                next[m.channel_id] = (next[m.channel_id] || 0) + 1;
              }
            }
            return next;
          });
          const last = newestIncoming[newestIncoming.length - 1];
          onNewChatMessage?.(last.sender_name, last.body);
        }
      } catch {
        // silent retry next tick
      }
    };

    poll(false);
    const iv = setInterval(() => {
      const elapsed = Date.now() - lastPollAt;
      const minMs = isVisibleRef.current && !document.hidden ? 8000 : 30000;
      if (elapsed >= minMs) {
        poll(false);
      }
    }, 4000);
    const onWake = () => {
      if (!document.hidden && Date.now() - lastPollAt >= 5000) {
        poll(false);
      }
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      cancelled = true;
      clearInterval(iv);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [configured, supaUrl, supaKey, myEmail, config.chat_allowed_domains, config.chat_allowed_emails, supaSession?.access_token]);

  // Clear unread for active channel when chat becomes visible or channel switches
  useEffect(() => {
    if (!isVisible || !activeChannelId) return;
    if (myEmail) {
      localStorage.setItem(`pm_chat_last_seen_${myEmail}`, lastSeenMsgTsRef.current);
    }
    setUnreadByChannel((prev) => {
      if (!prev[activeChannelId]) return prev;
      const next = { ...prev };
      delete next[activeChannelId];
      return next;
    });
  }, [isVisible, activeChannelId, myEmail]);

  // Load active channel messages: full fetch once per channel, then incremental delta when visible
  useEffect(() => {
    activeLastTsRef.current = "";
    if (!configured || !activeChannelId) return;
    let cancelled = false;
    const chId = activeChannelId;

    const loadFull = async () => {
      try {
        const data = (await supaFetch(
          `chat_messages?channel_id=eq.${encodeURIComponent(chId)}&select=*&order=created_at.desc&limit=150`
        )) as ChatMessage[];
        if (!cancelled && activeChannelRef.current === chId && data) {
          const asc = [...data].reverse();
          setMessages(asc);
          if (asc.length > 0) {
            activeLastTsRef.current = asc[asc.length - 1].created_at;
          }
        }
      } catch {
        // ignore
      }
    };

    loadFull();
    return () => {
      cancelled = true;
    };
  }, [configured, supaUrl, supaKey, activeChannelId]);

  useEffect(() => {
    if (!configured || !activeChannelId || !isVisible) return;
    let cancelled = false;
    const chId = activeChannelId;
    let lastDeleteSyncAt = Date.now();

    const loadDelta = async () => {
      if (cancelled || !isVisibleRef.current || document.hidden) return;
      try {
        if (!activeLastTsRef.current) {
          const data = (await supaFetch(
            `chat_messages?channel_id=eq.${encodeURIComponent(chId)}&select=*&order=created_at.desc&limit=150`
          )) as ChatMessage[];
          if (!cancelled && activeChannelRef.current === chId && data) {
            const asc = [...data].reverse();
            setMessages(asc);
            if (asc.length > 0) activeLastTsRef.current = asc[asc.length - 1].created_at;
          }
          return;
        }
        const since = activeLastTsRef.current;
        const fresh = (await supaFetch(
          `chat_messages?channel_id=eq.${encodeURIComponent(chId)}&created_at=gt.${encodeURIComponent(since)}&select=*&order=created_at.asc&limit=100`
        )) as ChatMessage[];
        if (!cancelled && activeChannelRef.current === chId && fresh && fresh.length > 0) {
          const latestTs = fresh[fresh.length - 1].created_at;
          if (latestTs > activeLastTsRef.current) {
            activeLastTsRef.current = latestTs;
          }
          setMessages((prev) => {
            const existingIds = new Set(prev.map((x) => x.id));
            const toAdd = fresh.filter((m) => !existingIds.has(m.id));
            if (toAdd.length === 0) return prev;
            return [...prev, ...toAdd];
          });
        }

        // Lightweight deletion check every 60s (IDs only, ~5 KB)
        if (Date.now() - lastDeleteSyncAt >= 60_000) {
          lastDeleteSyncAt = Date.now();
          const ids = (await supaFetch(
            `chat_messages?channel_id=eq.${encodeURIComponent(chId)}&select=id&order=created_at.desc&limit=150`
          )) as { id: string }[];
          if (!cancelled && activeChannelRef.current === chId && ids) {
            const idSet = new Set(ids.map((r) => r.id));
            setMessages((prev) => {
              const filtered = prev.filter((m) => idSet.has(m.id));
              return filtered.length === prev.length ? prev : filtered;
            });
          }
        }
      } catch {
        // ignore
      }
    };

    loadDelta();
    const iv = setInterval(loadDelta, 5000);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [configured, supaUrl, supaKey, activeChannelId, isVisible]);

  useEffect(() => {
    const total = Object.values(unreadByChannel).reduce((a, b) => a + b, 0);
    onUnreadChange?.(total);
  }, [unreadByChannel, onUnreadChange]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeChannelId]);

  useEffect(() => {
    if (!configured) return;
    const cleanupExpired = async () => {
      try {
        const cutoffIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
        const expired = (await supaFetch(
          `chat_messages?attachment_path=not.is.null&created_at=lt.${encodeURIComponent(cutoffIso)}&select=id,attachment_path&limit=30`
        )) as { id: string; attachment_path: string }[];
        if (!expired || expired.length === 0) return;
        for (const row of expired) {
          if (row.attachment_path) {
            await fetch(`${supaUrl}/storage/v1/object/chat-attachments/${row.attachment_path}`, {
              method: "DELETE",
              headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` },
            }).catch(() => {});
          }
          await supaFetch(`chat_messages?id=eq.${encodeURIComponent(row.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ attachment_url: null, attachment_path: null }),
          }).catch(() => {});
        }
      } catch {
        // silent
      }
    };
    const t = setTimeout(cleanupExpired, 8000);
    return () => clearTimeout(t);
  }, [configured, supaUrl, supaKey]);

  async function handleAttachFile(rawFile: File) {
    if (rawFile.size > 5 * 1024 * 1024) {
      onNotify("El archivo supera el límite de 5 MB para el chat");
      return;
    }
    const processed = await compressImageIfNeeded(rawFile);
    const previewUrl = processed.type.startsWith("image/") ? URL.createObjectURL(processed) : undefined;
    setPendingFile({ file: processed, previewUrl });
  }

  async function handleSend() {
    const text = draft.trim();
    if ((!text && !pendingFile) || sending || !configured) return;
    setSending(true);
    const fileSnapshot = pendingFile;
    setDraft("");
    setPendingFile(null);
    try {
      let attachment_url: string | null = null;
      let attachment_name: string | null = null;
      let attachment_type: string | null = null;
      let attachment_path: string | null = null;

      if (fileSnapshot) {
        const safeName = fileSnapshot.file.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
        const objPath = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;
        const uploadRes = await fetch(`${supaUrl}/storage/v1/object/chat-attachments/${objPath}`, {
          method: "POST",
          headers: {
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`,
            "Content-Type": fileSnapshot.file.type || "application/octet-stream",
            "cache-control": "604800",
            "x-upsert": "true",
          },
          body: fileSnapshot.file,
        });
        if (!uploadRes.ok) {
          const errTxt = await uploadRes.text().catch(() => "");
          throw new Error(`No se pudo subir el adjunto (${uploadRes.status}): ${errTxt}`);
        }
        attachment_path = objPath;
        attachment_url = `${supaUrl}/storage/v1/object/public/chat-attachments/${objPath}`;
        attachment_name = fileSnapshot.file.name;
        attachment_type = fileSnapshot.file.type || "application/octet-stream";
        if (fileSnapshot.previewUrl) URL.revokeObjectURL(fileSnapshot.previewUrl);
      }

      const inserted = (await supaFetch("chat_messages", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          channel_id: activeChannelId,
          sender_email: myEmail,
          sender_name: myName,
          body: text || (attachment_name ? `📎 ${attachment_name}` : ""),
          attachment_url,
          attachment_name,
          attachment_type,
          attachment_path,
        }),
      })) as ChatMessage[];
      if (inserted && inserted[0]) {
        const msg = inserted[0];
        if (msg.created_at > activeLastTsRef.current) {
          activeLastTsRef.current = msg.created_at;
        }
        setMessages((prev) => (prev.some((x) => x.id === msg.id) ? prev : [...prev, msg]));
        setLastMsgByChannel((prev) => ({ ...prev, [activeChannelId]: msg }));
      }
      supaFetch("chat_users?on_conflict=email", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          email: myEmail,
          name: myName,
          domain: myEmail.split("@")[1] || "",
          last_seen: new Date().toISOString(),
        }),
      }).catch(() => {});
    } catch (e: any) {
      setDraft(text);
      if (fileSnapshot) setPendingFile(fileSnapshot);
      onNotify(`Error enviando mensaje: ${e?.message || e}`);
    } finally {
      setSending(false);
    }
  }

  async function handleCreateChannel() {
    const clean = newChannelName.trim();
    if (!clean) return;
    const id = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `canal-${Date.now()}`;
    const already = channels.find(
      (c) => !c.is_dm && (c.id === id || c.name.trim().toLowerCase() === clean.toLowerCase())
    );
    if (already) {
      onNotify(`Ya existe un grupo llamado "${already.name}"`);
      return;
    }
    const participants = newChannelPrivate
      ? Array.from(new Set([myEmail, ...newChannelMembers.map((e) => e.toLowerCase())]))
      : [];
    try {
      await supaFetch("chat_channels", {
        method: "POST",
        body: JSON.stringify({ id, name: clean, is_dm: false, participants }),
      });
      setChannels((prev) => (prev.some((c) => c.id === id) ? prev : [...prev, { id, name: clean, is_dm: false, participants }]));
      setActiveChannelId(id);
      setNewChannelName("");
      setNewChannelPrivate(false);
      setNewChannelMembers([]);
      setShowNewChannel(false);
    } catch (e: any) {
      const msg = String(e?.message || e || "");
      if (msg.includes("23505") || msg.toLowerCase().includes("duplicate") || msg.includes("409")) {
        onNotify(`Ya existe un grupo con ese nombre ("${clean}")`);
      } else {
        onNotify(`Error creando canal: ${msg}`);
      }
    }
  }

  async function handleSaveGroupMembers(channelId: string, nextMembers: string[], isPrivate: boolean) {
    setSavingMembers(true);
    const participants = isPrivate
      ? Array.from(new Set([myEmail, ...nextMembers.map((e) => e.toLowerCase())]))
      : [];
    try {
      await supaFetch(`chat_channels?id=eq.${encodeURIComponent(channelId)}`, {
        method: "PATCH",
        body: JSON.stringify({ participants }),
      });
      setChannels((prev) => prev.map((c) => (c.id === channelId ? { ...c, participants } : c)));
      setShowGroupMembers(false);
      onNotify(isPrivate ? `✓ Integrantes actualizados (${participants.length})` : "✓ Grupo cambiado a público");
    } catch (e: any) {
      onNotify(`Error actualizando integrantes: ${e?.message || e}`);
    } finally {
      setSavingMembers(false);
    }
  }

  async function openDirectChat(user: ChatUser) {
    const dmId = makeDmId(myEmail, user.email);
    if (!channels.some((c) => c.id === dmId)) {
      try {
        await supaFetch("chat_channels?on_conflict=id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify({
            id: dmId,
            name: user.name,
            is_dm: true,
            participants: [myEmail, user.email],
          }),
        });
      } catch {
        // ignore if already exists
      }
    }
    setActiveChannelId(dmId);
  }

  const groupChannels = useMemo(
    () =>
      channels
        .filter(
          (c) =>
            !c.is_dm &&
            (!c.participants ||
              c.participants.length === 0 ||
              c.participants.map((p) => p.toLowerCase()).includes(myEmail)) &&
            (!search.trim() || c.name.toLowerCase().includes(search.toLowerCase()))
        )
        .sort((a, b) => (a.id === "general" ? -1 : b.id === "general" ? 1 : a.name.localeCompare(b.name))),
    [channels, myEmail, search]
  );

  const otherUsers = useMemo(
    () =>
      users
        .filter((u) => u.email !== myEmail && (!search.trim() || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase())))
        .sort((a, b) => b.last_seen.localeCompare(a.last_seen)),
    [users, myEmail, search]
  );

  const activeTitle = useMemo(() => {
    if (activeChannelId.startsWith("dm:")) {
      const otherEmail = activeChannelId.replace(/^dm:/, "").split("__").find((e) => e !== myEmail) || "";
      const u = users.find((x) => x.email === otherEmail);
      return u ? u.name : otherEmail;
    }
    const ch = channels.find((c) => c.id === activeChannelId);
    return ch ? `# ${ch.name}` : "# General Putruele";
  }, [activeChannelId, channels, users, myEmail]);

  const activePeerOnline = useMemo(() => {
    if (!activeChannelId.startsWith("dm:")) return false;
    const otherEmail = activeChannelId.replace(/^dm:/, "").split("__").find((e) => e !== myEmail) || "";
    const u = users.find((x) => x.email === otherEmail);
    if (!u) return false;
    return Date.now() - new Date(u.last_seen).getTime() < 120000;
  }, [activeChannelId, users, myEmail]);

  if (!configured) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 text-center space-y-4 shadow-xl">
          <div className="text-4xl">💬</div>
          <div className="text-lg font-bold">Putruele Chat (Estilo WhatsApp)</div>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            Para activar el chat interno en tiempo real entre usuarios de Putruele (y otros dominios permitidos), conectá tu proyecto gratuito de <strong>Supabase</strong> en Configuración.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
          >
            ⚙️ Configurar Supabase ahora
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex min-h-0 rounded-xl overflow-hidden border border-[var(--border)] bg-[#111b21]">
      {/* LEFT PANE: WHATSAPP-STYLE SIDEBAR */}
      <aside className="w-80 shrink-0 flex flex-col border-r border-[#222e35] bg-[#111b21]">
        <div className="px-4 py-3 bg-[#202c33] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#e9edef] truncate flex items-center gap-1.5">
              <span>Putruele Chat</span>
              {supaSession && <span title="Sesión verificada con Supabase Auth" className="text-[11px] text-emerald-400">🔒</span>}
            </div>
            <div className="text-[11px] text-[#8696a0] truncate">{myName} • 🟢 En línea</div>
          </div>
          <button
            type="button"
            onClick={() => setShowNewChannel((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-[#00a884]/20 hover:bg-[#00a884]/30 text-[#00a884] text-xs font-semibold cursor-pointer"
            title="Crear canal o grupo"
          >
            + Grupo
          </button>
        </div>

        {!supaSession && (
          <div className="px-3 py-2 bg-amber-500/10 border-b border-amber-500/30 text-[11px] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-300">🔐 Verificación segura (1 sola vez)</span>
              {otpStep === "idle" && (
                <button
                  type="button"
                  onClick={sendOtpCode}
                  className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold cursor-pointer"
                >
                  Enviar código
                </button>
              )}
              {otpStep === "sending" && <span className="text-amber-200">Enviando...</span>}
              {otpStep === "verifying" && <span className="text-emerald-300">Validando...</span>}
            </div>
            {otpStep === "waiting" && (
              <div className="space-y-1">
                <div className="text-[10px] text-[#cfd8dc]">
                  Revisando tu bandeja automáticamente... o pegá el código del correo:
                </div>
                <div className="flex gap-1">
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && verifyOtpCode(otpCode)}
                    placeholder="Código de verificación"
                    className="flex-1 px-2 py-1 rounded bg-[#2a3942] text-xs text-[#e9edef] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => verifyOtpCode(otpCode)}
                    className="px-2.5 py-1 rounded bg-[#00a884] text-[#111b21] font-bold cursor-pointer"
                  >
                    Validar
                  </button>
                </div>
              </div>
            )}
            {otpError && <div className="text-[10px] text-red-400">{otpError}</div>}
          </div>
        )}

        {showNewChannel && (
          <div className="p-2.5 bg-[#182229] border-b border-[#222e35] space-y-2">
            <div className="flex gap-1.5">
              <input
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleCreateChannel()}
                placeholder="Ej: Depósito, Hortalizas..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#2a3942] text-xs text-[#e9edef] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCreateChannel}
                className="px-3 py-1.5 rounded-lg bg-[#00a884] text-[#111b21] text-xs font-bold cursor-pointer"
              >
                Crear
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[#e9edef] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={newChannelPrivate}
                onChange={(e) => setNewChannelPrivate(e.target.checked)}
                className="accent-[#00a884]"
              />
              <span>🔒 Grupo privado (solo integrantes elegidos)</span>
            </label>
            {newChannelPrivate && (
              <div className="max-h-36 overflow-y-auto rounded-lg bg-[#111b21] border border-[#222e35] p-1.5 space-y-1">
                {users.filter((u) => u.email.toLowerCase() !== myEmail).length === 0 ? (
                  <div className="text-[10px] text-[#8696a0] px-1 py-0.5">No hay otros usuarios conectados aún.</div>
                ) : (
                  users
                    .filter((u) => u.email.toLowerCase() !== myEmail)
                    .map((u) => {
                      const mailLower = u.email.toLowerCase();
                      const checked = newChannelMembers.includes(mailLower);
                      return (
                        <label
                          key={u.email}
                          className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-[#202c33] text-[11px] text-[#e9edef] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setNewChannelMembers((prev) =>
                                e.target.checked ? [...prev, mailLower] : prev.filter((x) => x !== mailLower)
                              );
                            }}
                            className="accent-[#00a884]"
                          />
                          <span className="truncate">{u.name || u.email}</span>
                          <span className="text-[10px] text-[#8696a0] truncate ml-auto">{u.email}</span>
                        </label>
                      );
                    })
                )}
              </div>
            )}
          </div>
        )}

        <div className="p-2 border-b border-[#222e35]">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 Buscar chat o compañero..."
            className="w-full px-3 py-1.5 rounded-lg bg-[#202c33] text-xs text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
          />
        </div>

        {errorMsg && (
          <div className="px-3 py-2 bg-red-500/15 text-red-300 text-[11px] border-b border-red-500/30">
            {errorMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[#222e35]/60">
          {/* Canales / Grupos */}
          <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#00a884] font-semibold bg-[#111b21]">
            Canales / Grupos
          </div>
          {groupChannels.map((ch) => {
            const last = lastMsgByChannel[ch.id];
            const unread = unreadByChannel[ch.id] || 0;
            const active = activeChannelId === ch.id;
            const isPriv = (ch.participants?.length || 0) > 0;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setActiveChannelId(ch.id);
                  setShowGroupMembers(false);
                }}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition cursor-pointer ${
                  active ? "bg-[#2a3942]" : "hover:bg-[#202c33]"
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-[#00a884]/20 text-[#00a884] flex items-center justify-center font-bold text-sm shrink-0">
                  {isPriv ? "🔒" : "#"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[#e9edef] truncate">{ch.name}</span>
                    {last && (
                      <span className="text-[10px] text-[#8696a0] shrink-0">
                        {new Date(last.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="text-[11px] text-[#8696a0] truncate">
                      {last ? `${last.sender_name}: ${last.body}` : "Sin mensajes aún"}
                    </span>
                    {unread > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#00a884] text-[#111b21] text-[10px] font-bold shrink-0">
                        {unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {/* Compañeros */}
          <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#8696a0] font-semibold bg-[#111b21]">
            Compañeros ({otherUsers.length})
          </div>
          {otherUsers.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[#8696a0]">
              Todavía no hay otros usuarios conectados. Cuando tus compañeros abran Putruele Mail con Supabase configurado, aparecerán aquí automáticamente.
            </div>
          ) : (
            otherUsers.map((u) => {
              const dmId = makeDmId(myEmail, u.email);
              const last = lastMsgByChannel[dmId];
              const unread = unreadByChannel[dmId] || 0;
              const online = Date.now() - new Date(u.last_seen).getTime() < 120000;
              const active = activeChannelId === dmId;
              return (
                <button
                  key={u.email}
                  type="button"
                  onClick={() => openDirectChat(u)}
                  className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition cursor-pointer ${
                    active ? "bg-[#2a3942]" : "hover:bg-[#202c33]"
                  }`}
                >
                  <div className="relative w-10 h-10 rounded-full bg-[#374248] text-[#e9edef] flex items-center justify-center font-bold text-sm shrink-0">
                    {(u.name || u.email).charAt(0).toUpperCase()}
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#111b21] ${
                        online ? "bg-[#00a884]" : "bg-[#667781]"
                      }`}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[#e9edef] truncate">{u.name}</span>
                      {last && (
                        <span className="text-[10px] text-[#8696a0] shrink-0">
                          {new Date(last.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 mt-0.5">
                      <span className="text-[11px] text-[#8696a0] truncate">
                        {last ? last.body : u.email}
                      </span>
                      {unread > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#00a884] text-[#111b21] text-[10px] font-bold shrink-0">
                          {unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* RIGHT PANE: WHATSAPP-STYLE CONVERSATION */}
      <section className="flex-1 flex flex-col min-w-0 bg-[#0b141a]">
        {(() => {
          const activeCh = channels.find((c) => c.id === activeChannelId);
          const isGroup = !activeChannelId.startsWith("dm:");
          const isPrivGroup = isGroup && (activeCh?.participants?.length || 0) > 0;
          const canManageMembers = isGroup && activeChannelId !== "general" && Boolean(activeCh);
          return (
            <div className="relative">
              <div className="px-4 py-3 bg-[#202c33] border-b border-[#222e35] flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#00a884]/25 text-[#00a884] flex items-center justify-center font-bold text-sm shrink-0">
                    {activeChannelId.startsWith("dm:") ? activeTitle.charAt(0).toUpperCase() : isPrivGroup ? "🔒" : "#"}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#e9edef] truncate">{activeTitle}</div>
                    <div className="text-[11px] text-[#8696a0]">
                      {activeChannelId.startsWith("dm:")
                        ? activePeerOnline
                          ? "🟢 En línea"
                          : "Última conexión reciente"
                        : isPrivGroup
                        ? `🔒 Grupo privado • ${activeCh?.participants?.length || 0} integrantes`
                        : "Canal público interno"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canManageMembers && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMembers((activeCh?.participants || []).map((p) => p.toLowerCase()));
                        setShowGroupMembers((v) => !v);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#2a3942] hover:bg-[#374248] text-[11px] text-[#e9edef] font-medium cursor-pointer transition"
                      title="Agregar o quitar integrantes del grupo"
                    >
                      👥 Integrantes
                    </button>
                  )}
                </div>
              </div>
              {showGroupMembers && canManageMembers && activeCh && (
                <div className="absolute right-4 top-14 z-30 w-72 bg-[#202c33] border border-[#2a3942] rounded-xl shadow-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#e9edef]">👥 Integrantes de {activeCh.name}</span>
                    <button
                      type="button"
                      onClick={() => setShowGroupMembers(false)}
                      className="text-xs text-[#8696a0] hover:text-[#e9edef] cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded-lg bg-[#111b21] border border-[#222e35] p-1.5 space-y-1">
                    {users
                      .filter((u) => u.email.toLowerCase() !== myEmail)
                      .map((u) => {
                        const mailLower = u.email.toLowerCase();
                        const checked = editingMembers.includes(mailLower);
                        return (
                          <label
                            key={u.email}
                            className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-[#202c33] text-[11px] text-[#e9edef] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setEditingMembers((prev) =>
                                  e.target.checked ? [...prev, mailLower] : prev.filter((x) => x !== mailLower)
                                );
                              }}
                              className="accent-[#00a884]"
                            />
                            <span className="truncate">{u.name || u.email}</span>
                            <span className="text-[10px] text-[#8696a0] truncate ml-auto">{u.email}</span>
                          </label>
                        );
                      })}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {isPrivGroup ? (
                      <button
                        type="button"
                        disabled={savingMembers}
                        onClick={() => handleSaveGroupMembers(activeCh.id, [], false)}
                        className="px-2 py-1 rounded bg-[#2a3942] hover:bg-[#374248] text-[10px] text-[#e9edef] cursor-pointer disabled:opacity-50"
                      >
                        🌐 Hacer público
                      </button>
                    ) : (
                      <span className="text-[10px] text-[#8696a0]">Se guardará como privado</span>
                    )}
                    <button
                      type="button"
                      disabled={savingMembers}
                      onClick={() => handleSaveGroupMembers(activeCh.id, editingMembers, true)}
                      className="px-3 py-1 rounded bg-[#00a884] text-[#111b21] text-[11px] font-bold cursor-pointer disabled:opacity-50 ml-auto"
                    >
                      {savingMembers ? "Guardando..." : "Guardar"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* MESSAGES */}
        <div
          className="flex-1 overflow-y-auto px-6 py-4 space-y-2"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.03) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          }}
        >
          {messages.length === 0 && (
            <div className="h-full flex items-center justify-center text-xs text-[#8696a0]">
              Todavía no hay mensajes en esta conversación. ¡Escribí el primero!
            </div>
          )}
          {messages.map((m) => {
            const mine = m.sender_email === myEmail;
            const isExpired =
              Boolean(m.attachment_name) &&
              (!m.attachment_url || Date.now() - new Date(m.created_at).getTime() > 7 * 86400 * 1000);
            const isImg = Boolean(m.attachment_url && m.attachment_type?.startsWith("image/"));
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`group max-w-[72%] rounded-xl px-3 py-1.5 shadow text-xs leading-relaxed ${
                    mine
                      ? "bg-[#005c4b] text-[#e9edef] rounded-tr-none"
                      : "bg-[#202c33] text-[#e9edef] rounded-tl-none"
                  }`}
                >
                  {!mine && !activeChannelId.startsWith("dm:") && (
                    <div className="text-[11px] font-semibold text-[#53bdeb] mb-0.5">
                      {m.sender_name}
                    </div>
                  )}
                  {isExpired ? (
                    <div className="mb-1 px-2.5 py-1.5 rounded-lg bg-black/25 text-[#8696a0] italic text-[11px]">
                      ⏳ Adjunto expirado (7 días): {m.attachment_name}
                    </div>
                  ) : m.attachment_url ? (
                    isImg ? (
                      <div className="mb-1.5">
                        <img
                          src={m.attachment_url}
                          alt={m.attachment_name || "Captura"}
                          onClick={() => setZoomImgUrl(m.attachment_url || null)}
                          className="max-h-56 rounded-lg border border-white/10 cursor-zoom-in hover:brightness-105 transition"
                        />
                      </div>
                    ) : (
                      <a
                        href={m.attachment_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mb-1.5 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 hover:bg-black/40 border border-white/10 text-xs font-medium transition"
                      >
                        <span>📎</span>
                        <span className="truncate max-w-[200px]">{m.attachment_name || "Archivo"}</span>
                        <span className="text-[10px] text-[#53bdeb]">Descargar</span>
                      </a>
                    )
                  ) : null}
                  {m.body && <div className="whitespace-pre-wrap break-words">{m.body}</div>}
                  <div className="text-[10px] text-[#8696a0] text-right mt-0.5 flex items-center justify-end gap-1.5">
                    {mine && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm("¿Eliminar este mensaje para todos?")) return;
                          try {
                            await supaFetch(`chat_messages?id=eq.${m.id}`, { method: "DELETE" });
                            setMessages((prev) => prev.filter((x) => x.id !== m.id));
                            onNotify("✓ Mensaje eliminado");
                          } catch (e: any) {
                            onNotify(`No se pudo eliminar: ${e?.message || e}`);
                          }
                        }}
                        title="Eliminar mensaje para todos"
                        className="opacity-0 group-hover:opacity-100 text-red-300 hover:text-red-200 transition cursor-pointer"
                      >
                        🗑️
                      </button>
                    )}
                    <span>
                      {new Date(m.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {mine && <span className="text-[#53bdeb]">✓✓</span>}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {/* PENDING ATTACHMENT PREVIEW */}
        {pendingFile && (
          <div className="px-3 py-2 bg-[#182229] border-t border-[#222e35] flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {pendingFile.previewUrl ? (
                <img src={pendingFile.previewUrl} alt="Vista previa" className="h-10 w-10 object-cover rounded border border-white/15" />
              ) : (
                <span className="text-lg">📎</span>
              )}
              <div className="truncate">
                <div className="font-semibold text-[#e9edef] truncate">{pendingFile.file.name}</div>
                <div className="text-[10px] text-[#8696a0]">
                  {(pendingFile.file.size / 1024).toFixed(0)} KB • Se borra automáticamente en 7 días
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (pendingFile.previewUrl) URL.revokeObjectURL(pendingFile.previewUrl);
                setPendingFile(null);
              }}
              className="px-2 py-1 rounded hover:bg-[#2a3942] text-[#8696a0] hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        {/* INPUT BAR (TEXT + EMOJI + ATTACH / PASTE SCREENSHOT) */}
        <div className="relative px-3 py-2.5 bg-[#202c33] border-t border-[#222e35] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowEmoji((v) => !v)}
            className="w-9 h-9 rounded-full hover:bg-[#2a3942] flex items-center justify-center text-lg cursor-pointer"
            title="Insertar emoji"
          >
            😊
          </button>
          <label
            className="w-9 h-9 rounded-full hover:bg-[#2a3942] flex items-center justify-center text-lg cursor-pointer"
            title="Adjuntar archivo o imagen (máx. 5 MB, expira a los 7 días)"
          >
            📎
            <input
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleAttachFile(f);
                e.target.value = "";
              }}
            />
          </label>
          {showEmoji && (
            <div ref={chatEmojiRef} className="absolute bottom-14 left-3 z-30 bg-[#233138] border border-[#32434c] rounded-xl p-2 shadow-2xl w-72 space-y-2">
              <div className="flex gap-1 border-b border-[#32434c] pb-1.5">
                {EMOJI_CATEGORIES.map((cat, idx) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setEmojiCatIdx(idx)}
                    title={cat.label}
                    className={`px-2 py-1 rounded-lg text-sm cursor-pointer transition ${
                      emojiCatIdx === idx ? "bg-[#00a884]/25 ring-1 ring-[#00a884]" : "hover:bg-[#2a3942]"
                    }`}
                  >
                    {cat.icon}
                  </button>
                ))}
              </div>
              <div className="text-[10px] text-[#8696a0] px-1 font-semibold">
                {EMOJI_CATEGORIES[emojiCatIdx]?.label}
              </div>
              <div className="flex flex-wrap gap-1 max-h-44 overflow-y-auto">
                {(EMOJI_CATEGORIES[emojiCatIdx]?.items || []).map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setDraft((d) => d + em);
                    }}
                    className="w-8 h-8 rounded hover:bg-[#2a3942] flex items-center justify-center text-base cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          )}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              for (let i = 0; i < items.length; i++) {
                if (items[i].type.startsWith("image/")) {
                  const f = items[i].getAsFile();
                  if (f) {
                    e.preventDefault();
                    const named = new File([f], `captura_${Date.now()}.png`, { type: f.type });
                    handleAttachFile(named);
                    break;
                  }
                }
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Escribí un mensaje o pegá una captura (Ctrl+V)..."
            className="flex-1 px-4 py-2 rounded-xl bg-[#2a3942] text-sm text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
          />
          <button
            type="button"
            disabled={(!draft.trim() && !pendingFile) || sending}
            onClick={handleSend}
            className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] disabled:opacity-40 text-[#111b21] text-xs font-bold cursor-pointer"
          >
            {sending ? "Subiendo..." : "Enviar ➤"}
          </button>
        </div>
      </section>

      {zoomImgUrl && (
        <div
          onClick={() => setZoomImgUrl(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6 cursor-zoom-out"
        >
          <img src={zoomImgUrl} alt="Captura ampliada" className="max-w-full max-h-full rounded-xl shadow-2xl" />
        </div>
      )}
    </div>
  );
};
