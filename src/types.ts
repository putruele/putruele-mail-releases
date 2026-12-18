export interface AccountConfig {
  gmail_email: string;
  imap_host?: string;
  imap_port?: number;
  auth_mode: "oauth2" | "app_password";
  app_password: string;
  oauth_client_id: string;
  oauth_client_secret: string;
  oauth_access_token: string;
  oauth_refresh_token: string;
  smtp_host: string;
  smtp_port: number;
  smtp_email: string;
  smtp_password: string;
  smtp_display_name: string;
  save_copy_to_sent: boolean;
  sync_days: number;
  sync_limit?: number;
  sync_idle?: boolean;
  background_sync?: boolean;
  attachment_mode?: string;
  synced_labels?: string[];
  signatures?: SignatureItem[];
  sig_new_id?: string;
  sig_reply_id?: string;
  supabase_url?: string;
  supabase_anon_key?: string;
  chat_allowed_domains?: string;
  chat_allowed_emails?: string;
  rules?: MailRule[];
  calendar_ics_url?: string;
  extra_smtp_accounts?: ExtraSmtpAccount[];
}

export interface ExtraSmtpAccount {
  id: string;
  label: string;
  smtp_host: string;
  smtp_port: number;
  smtp_email: string;
  smtp_password: string;
  smtp_display_name: string;
}

export interface IcsEventInfo {
  uid: string;
  summary: string;
  start_ts: number;
  location: string;
}

export interface MailRule {
  id: string;
  name: string;
  scope: "incoming" | "outgoing" | "both";
  from_contains: string;
  to_contains: string;
  subject_contains: string;
  has_attachments: boolean;
  label_id: string;
  mark_read: boolean;
  star: boolean;
  archive: boolean;
  delete_msg: boolean;
  enabled: boolean;
}

export interface QuotaInfo {
  used_kb: number;
  limit_kb: number;
}

export interface SignatureItem {
  id: string;
  name: string;
  html: string;
}

export interface ContactGroupInfo {
  id: string;
  name: string;
  emails: string[];
  source?: string;
}

export interface ChatUser {
  email: string;
  name: string;
  domain: string;
  last_seen: string;
}

export interface ChatChannel {
  id: string;
  name: string;
  is_dm: boolean;
  participants: string[];
  created_at?: string;
}

export interface ChatMessage {
  id: string;
  channel_id: string;
  sender_email: string;
  sender_name: string;
  body: string;
  created_at: string;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  attachment_path?: string | null;
}

export interface AttachmentMeta {
  filename: string;
  content_type: string;
  size_bytes: number;
  is_dangerous: boolean;
  danger_reason?: string | null;
}

export interface EmailRecord {
  uid: number;
  folder: string;
  labels: string[];
  from_name: string;
  from_email: string;
  to_email: string;
  cc_email?: string;
  subject: string;
  snippet: string;
  body_text: string;
  body_html: string;
  date_display: string;
  timestamp: number;
  unread: boolean;
  starred: boolean;
  phishing_alert: boolean;
  phishing_reasons: string[];
  attachments: AttachmentMeta[];
  has_attachments?: boolean;
  is_full?: boolean;
  checked?: boolean;
}

export interface AttachmentData {
  filename: string;
  content_type: string;
  base64_data: string;
  size_bytes: number;
}

export interface LabelInfo {
  id: string;
  name: string;
  color: string;
  synced: boolean;
}

export interface ContactInfo {
  name: string;
  email: string;
  role: string;
}

export interface CalendarEventInfo {
  id: string;
  day: string;
  time: string;
  title: string;
  color: string;
  start_ts?: number;
}

export interface TaskItemInfo {
  id: string;
  title: string;
  done: boolean;
  due: string;
}

export interface SendEmailRequest {
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  body_html?: string;
  attachments: {
    filename: string;
    content_base64: string;
    content_type: string;
  }[];
  smtp_account_id?: string;
}

export interface IncrementalSyncResult {
  new_emails: EmailRecord[];
  updated_flags: { uid: number; unread: boolean; starred: boolean }[];
  removed_uids: number[];
}

export interface StickyNote {
  id: string;
  title: string;
  content: string;
  color: "amber" | "sky" | "emerald" | "rose" | "violet" | string;
  pinned: boolean;
  updated_at: number;
  mail_uid?: number | null;
  mail_folder?: string | null;
  mail_subject?: string | null;
  remind_at?: number | null;
}

export interface VacationSettings {
  enable_auto_reply: boolean;
  response_subject: string;
  response_body: string;
  restrict_to_contacts: boolean;
  start_time_ms?: number | null;
  end_time_ms?: number | null;
}

export interface CreateMeetingRequest {
  title: string;
  start_iso: string;
  end_iso: string;
  location: string;
  description: string;
  attendees: string[];
  create_meet_link: boolean;
}
