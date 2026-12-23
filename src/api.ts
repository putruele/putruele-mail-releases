import { invoke } from "@tauri-apps/api/core";
import type {
  AccountConfig,
  CalendarEventInfo,
  ContactInfo,
  EmailRecord,
  LabelInfo,
  SendEmailRequest,
  TaskItemInfo,
} from "./types";

export const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function getConfig(): Promise<AccountConfig> {
  return invoke("get_config");
}

export async function saveConfig(config: AccountConfig): Promise<void> {
  return invoke("save_config", { config });
}

export async function testSmtp(config: AccountConfig): Promise<string> {
  return invoke("test_smtp", { config });
}

export async function testCustomSmtp(
  host: string,
  port: number,
  email: string,
  password: string
): Promise<string> {
  return invoke("test_custom_smtp", { host, port, email, password });
}

export async function saveLabelsCache(labels: LabelInfo[]): Promise<void> {
  return invoke("save_labels_cache", { labels });
}

export async function testImap(config: AccountConfig): Promise<string> {
  return invoke("test_imap", { config });
}

export async function loadCachedFolder(folder: string): Promise<EmailRecord[]> {
  return invoke("load_cached_folder", { folder });
}

export async function getUnreadCounts(): Promise<Record<string, number>> {
  return invoke("get_unread_counts");
}

export async function syncFolder(folder: string, limit = 50): Promise<EmailRecord[]> {
  return invoke("sync_folder", { folder, limit });
}

export async function checkNewInboxEmails(
  knownMaxUid: number,
  recentUids: number[]
): Promise<import("./types").IncrementalSyncResult> {
  return invoke("check_new_inbox_emails", { knownMaxUid, recentUids });
}

export async function checkFolderIncremental(
  folder: string,
  knownMaxUid: number,
  recentUids: number[]
): Promise<import("./types").IncrementalSyncResult> {
  return invoke("check_folder_incremental", { folder, knownMaxUid, recentUids });
}

export async function fetchEmailDetail(folder: string, uid: number): Promise<EmailRecord> {
  return invoke("fetch_email_detail", { folder, uid });
}

export async function fetchAttachmentData(
  folder: string,
  uid: number,
  filename: string
): Promise<import("./types").AttachmentData> {
  return invoke("fetch_attachment_data", { folder, uid, filename });
}

export async function saveAttachmentToDownloads(
  filename: string,
  base64Data: string
): Promise<string> {
  return invoke("save_attachment_to_downloads", { filename, base64Data });
}

export async function saveAttachmentToPath(
  path: string,
  base64Data: string
): Promise<string> {
  return invoke("save_attachment_to_path", { path, base64Data });
}

export interface AttachmentSearchResult {
  matched_uids: number[];
  cached_searchable: number;
  total_searchable: number;
  missing: [number, string][];
}

export async function searchCachedAttachments(
  folder: string,
  candidates: [number, string[]][],
  query: string
): Promise<AttachmentSearchResult> {
  return invoke("search_cached_attachments", { folder, candidates, query });
}

export async function fetchAndSearchAttachmentsBatch(
  folder: string,
  items: [number, string][],
  query: string
): Promise<number[]> {
  return invoke("fetch_and_search_attachments_batch", { folder, items, query });
}

export async function openAttachmentWithOs(
  filename: string,
  base64Data: string
): Promise<void> {
  return invoke("open_attachment_with_os", { filename, base64Data });
}

export async function openPathInOs(
  path: string,
  revealInFolder = false
): Promise<void> {
  return invoke("open_path_in_os", { path, revealInFolder });
}

export interface DragFileResult {
  file_path: string;
  icon_path: string;
}

export async function prepareAttachmentDragFile(
  folder: string,
  uid: number,
  filename: string
): Promise<DragFileResult> {
  return invoke("prepare_attachment_drag_file", { folder, uid, filename });
}

export async function prepareEmailDragFile(
  filename: string,
  htmlContent: string
): Promise<DragFileResult> {
  return invoke("prepare_email_drag_file", { filename, htmlContent });
}

export async function loadCachedLabels(): Promise<LabelInfo[]> {
  return invoke("load_cached_labels");
}

export async function syncLabels(): Promise<LabelInfo[]> {
  return invoke("sync_labels");
}

export async function createGmailLabel(name: string): Promise<void> {
  return invoke("create_gmail_label", { name });
}

export async function renameGmailLabel(oldName: string, newName: string): Promise<void> {
  return invoke("rename_gmail_label", { oldName, newName });
}

export async function deleteGmailLabel(name: string): Promise<void> {
  return invoke("delete_gmail_label", { name });
}

export async function moveEmailToLabel(
  sourceFolder: string,
  uid: number,
  targetLabel: string
): Promise<void> {
  return invoke("move_email_to_label", { sourceFolder, uid, targetLabel });
}

export async function moveEmailsToLabelBatch(
  sourceFolder: string,
  uids: number[],
  targetLabel: string
): Promise<void> {
  return invoke("move_emails_to_label_batch", { sourceFolder, uids, targetLabel });
}

export async function archiveEmail(sourceFolder: string, uid: number): Promise<void> {
  return invoke("archive_email", { sourceFolder, uid });
}

export async function archiveEmailsBatch(sourceFolder: string, uids: number[]): Promise<void> {
  return invoke("archive_emails_batch", { sourceFolder, uids });
}

export async function deleteEmail(sourceFolder: string, uid: number): Promise<void> {
  return invoke("delete_email", { sourceFolder, uid });
}

export async function deleteEmailsBatch(sourceFolder: string, uids: number[]): Promise<void> {
  return invoke("delete_emails_batch", { sourceFolder, uids });
}

export async function setUnread(
  folder: string,
  uid: number,
  unread: boolean
): Promise<void> {
  return invoke("set_unread", { folder, uid, unread });
}

export async function setUnreadBatch(
  folder: string,
  uids: number[],
  unread: boolean
): Promise<void> {
  return invoke("set_unread_batch", { folder, uids, unread });
}

export async function setStarred(
  folder: string,
  uid: number,
  starred: boolean
): Promise<void> {
  return invoke("set_starred", { folder, uid, starred });
}

export async function sendEmail(req: SendEmailRequest): Promise<string> {
  return invoke("send_email", { req });
}

export async function googleOauthLogin(): Promise<AccountConfig> {
  return invoke("google_oauth_login");
}

export async function loadLocalContacts(): Promise<ContactInfo[]> {
  return invoke("load_local_contacts");
}

export async function addLocalContact(
  name: string,
  email: string,
  role = "Local"
): Promise<ContactInfo[]> {
  return invoke("add_local_contact", { name, email, role });
}

export async function importContactsBackup(contacts: ContactInfo[]): Promise<ContactInfo[]> {
  return invoke("import_contacts_backup", { contacts });
}

export async function importContactsFromSent(limit = 200): Promise<ContactInfo[]> {
  return invoke("import_contacts_from_sent", { limit });
}

export async function getGoogleContacts(): Promise<ContactInfo[]> {
  return invoke("get_google_contacts");
}

export async function getGoogleCalendar(): Promise<CalendarEventInfo[]> {
  return invoke("get_google_calendar");
}

export async function getGoogleTasks(): Promise<TaskItemInfo[]> {
  return invoke("get_google_tasks");
}

export async function getUserAvatar(): Promise<string | null> {
  return invoke("get_user_avatar");
}

export async function sendNativeNotification(title: string, body: string): Promise<void> {
  return invoke("send_native_notification", { title, body });
}

export async function loadContactGroups(): Promise<import("./types").ContactGroupInfo[]> {
  return invoke("load_contact_groups");
}

export async function saveContactGroup(
  group: import("./types").ContactGroupInfo
): Promise<import("./types").ContactGroupInfo[]> {
  return invoke("save_contact_group", { group });
}

export async function deleteContactGroup(
  id: string
): Promise<import("./types").ContactGroupInfo[]> {
  return invoke("delete_contact_group", { id });
}

export async function openGoogleChatWindow(hidden = false): Promise<void> {
  return invoke("open_google_chat_window", { hidden });
}

export async function fetchIcsEvents(url: string): Promise<import("./types").IcsEventInfo[]> {
  return invoke("fetch_ics_events", { url });
}

export async function prefetchAttachmentIfNeeded(
  folder: string,
  uid: number,
  filename: string
): Promise<boolean> {
  return invoke("prefetch_attachment_if_needed", { folder, uid, filename });
}

export async function getGmailQuota(): Promise<import("./types").QuotaInfo> {
  return invoke("get_gmail_quota");
}

export async function openGoogleCalendarWindow(): Promise<void> {
  return invoke("open_google_calendar_window");
}

export async function loadStickyNotes(): Promise<import("./types").StickyNote[]> {
  return invoke("load_sticky_notes");
}

export async function saveStickyNote(
  note: import("./types").StickyNote
): Promise<import("./types").StickyNote[]> {
  return invoke("save_sticky_note", { note });
}

export async function deleteStickyNote(
  id: string
): Promise<import("./types").StickyNote[]> {
  return invoke("delete_sticky_note", { id });
}

export async function importStickyNotes(
  notes: import("./types").StickyNote[]
): Promise<import("./types").StickyNote[]> {
  return invoke("import_sticky_notes", { notes });
}

export async function setTaskbarUnreadBadge(
  hasUnread: boolean,
  chatUnread = false
): Promise<void> {
  return invoke("set_taskbar_unread_badge", { hasUnread, chatUnread });
}

export interface OutboxItem {
  id: string;
  req: import("./types").SendEmailRequest;
  created_at: number;
}

export async function loadOutbox(): Promise<OutboxItem[]> {
  return invoke("load_outbox");
}

export async function enqueueOutbox(item: OutboxItem): Promise<OutboxItem[]> {
  return invoke("enqueue_outbox", { item });
}

export async function removeOutbox(id: string): Promise<OutboxItem[]> {
  return invoke("remove_outbox", { id });
}

export interface ScheduledItem {
  id: string;
  req: import("./types").SendEmailRequest;
  scheduled_at: number;
  created_at: number;
}

export async function loadScheduled(): Promise<ScheduledItem[]> {
  return invoke("load_scheduled");
}

export async function enqueueScheduled(item: ScheduledItem): Promise<ScheduledItem[]> {
  return invoke("enqueue_scheduled", { item });
}

export async function removeScheduled(id: string): Promise<ScheduledItem[]> {
  return invoke("remove_scheduled", { id });
}

export async function getGmailVacation(): Promise<import("./types").VacationSettings> {
  return invoke("get_gmail_vacation");
}

export async function setGmailVacation(
  settings: import("./types").VacationSettings
): Promise<void> {
  return invoke("set_gmail_vacation", { settings });
}

export async function createMeetingInvite(
  req: import("./types").CreateMeetingRequest
): Promise<string> {
  return invoke("create_meeting_invite", { req });
}

export async function searchServerEmails(
  folder: string,
  query: string,
  limit = 50
): Promise<EmailRecord[]> {
  return invoke("search_server_emails", { folder, query, limit });
}





