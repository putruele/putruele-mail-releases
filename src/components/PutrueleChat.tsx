import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AccountConfig, ChatChannel, ChatMessage, ChatUser } from "../types";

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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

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
GRANT ALL ON TABLE public.chat_messages TO anon, authenticated;`;

const DEFAULT_SUPABASE_URL = "https://tztlgmwmllhjhhzengrp.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR6dGxnbXdtbGxoamhoemVuZ3JwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNDM0NDUsImV4cCI6MjExMTYxOTQ0NX0.EVjPHEHVVAIypxZagN3SzXTbF1V5s5H78jB60682lHI";

const CHAT_EMOJIS = ["😀", "😂", "👍", "🙏", "🔥", "🎉", "✅", "⚠️", "📦", "🚚", "🧾", "🍅", "🍇", "❤️", "👌", "🤝"];

interface PutrueleChatProps {
  config: AccountConfig;
  isVisible?: boolean;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
  onNewChatMessage?: (sender: string, body: string) => void;
  onUnreadChange?: (count: number) => void;
}

function isEmailAllowed(email: string, domainsCsv: string, emailsCsv: string): boolean {
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return false;
  const domain = e.split("@")[1] || "";
  const allowedDomains = domainsCsv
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
}) => {
  const myEmail = (config.smtp_email || config.gmail_email || "").trim().toLowerCase();
  const myName = (config.smtp_display_name || myEmail.split("@")[0] || "Usuario").trim();
  const supaUrl = (config.supabase_url || DEFAULT_SUPABASE_URL)
    .trim()
    .replace(/\/rest\/v1\/?$/i, "")
    .replace(/\/+$/, "");
  const supaKey = (config.supabase_anon_key || DEFAULT_SUPABASE_ANON_KEY).trim();
  const configured = Boolean(supaUrl && supaKey && myEmail);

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
  const [newChannelName, setNewChannelName] = useState("");
  const [showNewChannel, setShowNewChannel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const lastSeenMsgTsRef = useRef<string>(
    (myEmail && localStorage.getItem(`pm_chat_last_seen_${myEmail}`)) || new Date().toISOString()
  );
  const activeChannelRef = useRef(activeChannelId);
  activeChannelRef.current = activeChannelId;
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;

  async function supaFetch(path: string, init: RequestInit = {}) {
    const res = await fetch(`${supaUrl}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: supaKey,
        Authorization: `Bearer ${supaKey}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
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
        if (!cancelled) setErrorMsg(`Error conectando a Supabase: ${e?.message || e}`);
      }
    };
    heartbeat();
    const iv = setInterval(heartbeat, 25000);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [configured, supaUrl, supaKey, myEmail, myName]);

  // Poll users, channels, and recent messages
  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const [uData, cData, recentMsgs] = await Promise.all([
          supaFetch("chat_users?select=*&order=name.asc"),
          supaFetch("chat_channels?select=*&order=created_at.asc"),
          supaFetch("chat_messages?select=*&order=created_at.desc&limit=80"),
        ]);
        if (cancelled) return;
        const allowedUsers = ((uData || []) as ChatUser[]).filter((u) =>
          isEmailAllowed(u.email, config.chat_allowed_domains || "", config.chat_allowed_emails || "")
        );
        setUsers(allowedUsers);
        setChannels((cData || []) as ChatChannel[]);

        const recent = (recentMsgs || []) as ChatMessage[];
        const latestMap: Record<string, ChatMessage> = {};
        for (const m of recent) {
          if (!latestMap[m.channel_id]) latestMap[m.channel_id] = m;
        }
        setLastMsgByChannel(latestMap);

        // Detect newly arrived messages from others
        const newestIncoming = recent
          .filter((m) => m.sender_email !== myEmail && m.created_at > lastSeenMsgTsRef.current)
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
    poll();
    const iv = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [configured, supaUrl, supaKey, myEmail, config.chat_allowed_domains, config.chat_allowed_emails]);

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

  // Load active channel messages
  useEffect(() => {
    if (!configured || !activeChannelId) return;
    let cancelled = false;
    const loadActive = async () => {
      try {
        const data = (await supaFetch(
          `chat_messages?channel_id=eq.${encodeURIComponent(activeChannelId)}&select=*&order=created_at.asc&limit=150`
        )) as ChatMessage[];
        if (!cancelled && data) {
          setMessages(data);
        }
      } catch {
        // ignore
      }
    };
    loadActive();
    const iv = setInterval(loadActive, 2200);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [configured, supaUrl, supaKey, activeChannelId]);

  useEffect(() => {
    const total = Object.values(unreadByChannel).reduce((a, b) => a + b, 0);
    onUnreadChange?.(total);
  }, [unreadByChannel, onUnreadChange]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeChannelId]);

  async function handleSend() {
    const text = draft.trim();
    if (!text || sending || !configured) return;
    setSending(true);
    setDraft("");
    try {
      const inserted = (await supaFetch("chat_messages", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          channel_id: activeChannelId,
          sender_email: myEmail,
          sender_name: myName,
          body: text,
        }),
      })) as ChatMessage[];
      if (inserted && inserted[0]) {
        setMessages((prev) => [...prev, inserted[0]]);
        setLastMsgByChannel((prev) => ({ ...prev, [activeChannelId]: inserted[0] }));
      }
    } catch (e: any) {
      setDraft(text);
      onNotify(`Error enviando mensaje: ${e?.message || e}`);
    } finally {
      setSending(false);
    }
  }

  async function handleCreateChannel() {
    const clean = newChannelName.trim();
    if (!clean) return;
    const id = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `canal-${Date.now()}`;
    try {
      await supaFetch("chat_channels?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({ id, name: clean, is_dm: false, participants: [] }),
      });
      setChannels((prev) => (prev.some((c) => c.id === id) ? prev : [...prev, { id, name: clean, is_dm: false, participants: [] }]));
      setActiveChannelId(id);
      setNewChannelName("");
      setShowNewChannel(false);
    } catch (e: any) {
      onNotify(`Error creando canal: ${e?.message || e}`);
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
        .filter((c) => !c.is_dm && (!search.trim() || c.name.toLowerCase().includes(search.toLowerCase())))
        .sort((a, b) => (a.id === "general" ? -1 : b.id === "general" ? 1 : a.name.localeCompare(b.name))),
    [channels, search]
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
    return Date.now() - new Date(u.last_seen).getTime() < 75000;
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
            <div className="text-sm font-bold text-[#e9edef] truncate">Putruele Chat</div>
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

        {showNewChannel && (
          <div className="p-2.5 bg-[#182229] border-b border-[#222e35] flex gap-1.5">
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
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setActiveChannelId(ch.id)}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition cursor-pointer ${
                  active ? "bg-[#2a3942]" : "hover:bg-[#202c33]"
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-[#00a884]/20 text-[#00a884] flex items-center justify-center font-bold text-sm shrink-0">
                  #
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
              const online = Date.now() - new Date(u.last_seen).getTime() < 75000;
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
        <div className="px-4 py-3 bg-[#202c33] border-b border-[#222e35] flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#00a884]/25 text-[#00a884] flex items-center justify-center font-bold text-sm shrink-0">
              {activeChannelId.startsWith("dm:") ? activeTitle.charAt(0).toUpperCase() : "#"}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#e9edef] truncate">{activeTitle}</div>
              <div className="text-[11px] text-[#8696a0]">
                {activeChannelId.startsWith("dm:")
                  ? activePeerOnline
                    ? "🟢 En línea"
                    : "Última conexión reciente"
                  : "Canal de texto interno • Solo mensajes"}
              </div>
            </div>
          </div>
          <span className="text-[11px] text-[#8696a0]">Solo texto (sin adjuntos)</span>
        </div>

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
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[72%] rounded-xl px-3 py-1.5 shadow text-xs leading-relaxed ${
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
                  <div className="whitespace-pre-wrap break-words">{m.body}</div>
                  <div className="text-[10px] text-[#8696a0] text-right mt-0.5 flex items-center justify-end gap-1">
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

        {/* INPUT BAR (TEXT + EMOJI ONLY) */}
        <div className="relative px-3 py-2.5 bg-[#202c33] border-t border-[#222e35] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowEmoji((v) => !v)}
            className="w-9 h-9 rounded-full hover:bg-[#2a3942] flex items-center justify-center text-lg cursor-pointer"
            title="Insertar emoji"
          >
            😊
          </button>
          {showEmoji && (
            <div className="absolute bottom-14 left-3 z-30 bg-[#233138] border border-[#32434c] rounded-xl p-2 shadow-2xl flex flex-wrap gap-1 w-64">
              {CHAT_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setDraft((d) => d + em);
                    setShowEmoji(false);
                  }}
                  className="w-8 h-8 rounded hover:bg-[#2a3942] flex items-center justify-center text-base cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          )}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Escribí un mensaje..."
            className="flex-1 px-4 py-2 rounded-xl bg-[#2a3942] text-sm text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
          />
          <button
            type="button"
            disabled={!draft.trim() || sending}
            onClick={handleSend}
            className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] disabled:opacity-40 text-[#111b21] text-xs font-bold cursor-pointer"
          >
            Enviar ➤
          </button>
        </div>
      </section>
    </div>
  );
};
