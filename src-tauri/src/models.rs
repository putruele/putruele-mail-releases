use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccountConfig {
    pub gmail_email: String,
    #[serde(default = "default_imap_host")]
    pub imap_host: String,
    #[serde(default = "default_imap_port")]
    pub imap_port: u16,
    pub auth_mode: String, // "oauth2" | "app_password"
    pub app_password: String,
    pub oauth_client_id: String,
    pub oauth_client_secret: String,
    pub oauth_access_token: String,
    pub oauth_refresh_token: String,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub smtp_email: String,
    pub smtp_password: String,
    pub smtp_display_name: String,
    pub save_copy_to_sent: bool,
    pub sync_days: u32,
    #[serde(default = "default_sync_limit")]
    pub sync_limit: usize,
    #[serde(default = "default_true")]
    pub sync_idle: bool,
    #[serde(default = "default_true")]
    pub background_sync: bool,
    #[serde(default = "default_att_mode")]
    pub attachment_mode: String,
    #[serde(default)]
    pub synced_labels: Vec<String>,
    #[serde(default)]
    pub signatures: Vec<SignatureItem>,
    #[serde(default)]
    pub sig_new_id: String,
    #[serde(default)]
    pub sig_reply_id: String,
    #[serde(default = "default_supabase_url")]
    pub supabase_url: String,
    #[serde(default = "default_supabase_anon_key")]
    pub supabase_anon_key: String,
    #[serde(default = "default_chat_domains")]
    pub chat_allowed_domains: String,
    #[serde(default)]
    pub chat_allowed_emails: String,
    #[serde(default)]
    pub rules: Vec<MailRule>,
    #[serde(default)]
    pub calendar_ics_url: String,
    #[serde(default)]
    pub extra_smtp_accounts: Vec<ExtraSmtpAccount>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtraSmtpAccount {
    pub id: String,
    #[serde(default)]
    pub label: String,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub smtp_email: String,
    pub smtp_password: String,
    #[serde(default)]
    pub smtp_display_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IcsEventInfo {
    pub uid: String,
    pub summary: String,
    pub start_ts: i64,
    pub location: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MailRule {
    pub id: String,
    pub name: String,
    #[serde(default = "default_rule_scope")]
    pub scope: String, // "incoming" | "outgoing" | "both"
    #[serde(default)]
    pub from_contains: String,
    #[serde(default)]
    pub to_contains: String,
    #[serde(default)]
    pub subject_contains: String,
    #[serde(default)]
    pub has_attachments: bool,
    #[serde(default)]
    pub label_id: String,
    #[serde(default)]
    pub mark_read: bool,
    #[serde(default)]
    pub star: bool,
    #[serde(default)]
    pub archive: bool,
    #[serde(default)]
    pub delete_msg: bool,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuotaInfo {
    pub used_kb: u64,
    pub limit_kb: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignatureItem {
    pub id: String,
    pub name: String,
    pub html: String,
}

fn default_imap_host() -> String { "imap.gmail.com".to_string() }
fn default_imap_port() -> u16 { 993 }
fn default_sync_limit() -> usize { 100 }
fn default_true() -> bool { true }
fn default_att_mode() -> String { "on_demand".to_string() }
fn default_chat_domains() -> String { "putruele.com.ar".to_string() }
fn default_rule_scope() -> String { "incoming".to_string() }
fn default_supabase_url() -> String { "https://tztlgmwmllhjhhzengrp.supabase.co".to_string() }
fn default_supabase_anon_key() -> String {
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR6dGxnbXdtbGxoamhoemVuZ3JwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNDM0NDUsImV4cCI6MjExMTYxOTQ0NX0.EVjPHEHVVAIypxZagN3SzXTbF1V5s5H78jB60682lHI".to_string()
}

impl Default for AccountConfig {
    fn default() -> Self {
        Self {
            gmail_email: String::new(),
            imap_host: "imap.gmail.com".to_string(),
            imap_port: 993,
            auth_mode: "app_password".to_string(),
            app_password: String::new(),
            oauth_client_id: String::new(),
            oauth_client_secret: String::new(),
            oauth_access_token: String::new(),
            oauth_refresh_token: String::new(),
            smtp_host: "mail.putruele.com.ar".to_string(),
            smtp_port: 465,
            smtp_email: String::new(),
            smtp_password: String::new(),
            smtp_display_name: String::new(),
            save_copy_to_sent: true,
            sync_days: 90,
            sync_limit: 100,
            sync_idle: true,
            background_sync: true,
            attachment_mode: "on_demand".to_string(),
            synced_labels: Vec::new(),
            signatures: Vec::new(),
            sig_new_id: String::new(),
            sig_reply_id: String::new(),
            supabase_url: default_supabase_url(),
            supabase_anon_key: default_supabase_anon_key(),
            chat_allowed_domains: "putruele.com.ar, bodegaputruele.com".to_string(),
            chat_allowed_emails: String::new(),
            rules: Vec::new(),
            calendar_ics_url: String::new(),
            extra_smtp_accounts: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachmentMeta {
    pub filename: String,
    pub content_type: String,
    pub size_bytes: usize,
    pub is_dangerous: bool,
    pub danger_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachmentData {
    pub filename: String,
    pub content_type: String,
    pub base64_data: String,
    pub size_bytes: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmailRecord {
    pub uid: u32,
    pub folder: String,
    pub labels: Vec<String>,
    pub from_name: String,
    pub from_email: String,
    pub to_email: String,
    #[serde(default)]
    pub cc_email: String,
    pub subject: String,
    pub snippet: String,
    pub body_text: String,
    pub body_html: String,
    pub date_display: String,
    pub timestamp: i64,
    pub unread: bool,
    pub starred: bool,
    pub phishing_alert: bool,
    pub phishing_reasons: Vec<String>,
    pub attachments: Vec<AttachmentMeta>,
    #[serde(default)]
    pub has_attachments: bool,
    #[serde(default)]
    pub is_full: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabelInfo {
    pub id: String,
    pub name: String,
    pub color: String,
    pub synced: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContactInfo {
    pub name: String,
    pub email: String,
    pub role: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContactGroupInfo {
    pub id: String,
    pub name: String,
    pub emails: Vec<String>,
    #[serde(default)]
    pub source: String, // "google" | "local"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarEventInfo {
    pub id: String,
    pub day: String,
    pub time: String,
    pub title: String,
    pub color: String,
    #[serde(default)]
    pub start_ts: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskItemInfo {
    pub id: String,
    pub title: String,
    pub done: bool,
    pub due: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SendAttachmentInput {
    pub filename: String,
    pub content_base64: String,
    pub content_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SendEmailRequest {
    pub to: String,
    pub cc: String,
    pub bcc: String,
    pub subject: String,
    pub body: String,
    #[serde(default)]
    pub body_html: Option<String>,
    pub attachments: Vec<SendAttachmentInput>,
    #[serde(default)]
    pub smtp_account_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmailFlagState {
    pub uid: u32,
    pub unread: bool,
    pub starred: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IncrementalSyncResult {
    pub new_emails: Vec<EmailRecord>,
    pub updated_flags: Vec<EmailFlagState>,
    pub removed_uids: Vec<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StickyNote {
    pub id: String,
    pub title: String,
    pub content: String,
    pub color: String,
    pub pinned: bool,
    pub updated_at: i64,
    #[serde(default)]
    pub mail_uid: Option<u32>,
    #[serde(default)]
    pub mail_folder: Option<String>,
    #[serde(default)]
    pub mail_subject: Option<String>,
    #[serde(default)]
    pub remind_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OutboxItem {
    pub id: String,
    pub req: SendEmailRequest,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VacationSettings {
    #[serde(default)]
    pub enable_auto_reply: bool,
    #[serde(default)]
    pub response_subject: String,
    #[serde(default)]
    pub response_body: String,
    #[serde(default)]
    pub restrict_to_contacts: bool,
    #[serde(default)]
    pub start_time_ms: Option<i64>,
    #[serde(default)]
    pub end_time_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateMeetingRequest {
    pub title: String,
    pub start_iso: String, // e.g. "2026-12-04T10:00:00-03:00"
    pub end_iso: String,   // e.g. "2026-12-04T11:00:00-03:00"
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub attendees: Vec<String>,
    #[serde(default)]
    pub create_meet_link: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScheduledItem {
    pub id: String,
    pub req: SendEmailRequest,
    pub scheduled_at: i64,
    pub created_at: i64,
}
