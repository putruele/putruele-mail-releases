mod db;
mod imap_client;
mod models;
mod oauth;
mod smtp_client;

use models::{
    AccountConfig, AttachmentData, CalendarEventInfo, ContactInfo, EmailRecord, LabelInfo,
    SendEmailRequest, TaskItemInfo,
};

#[tauri::command]
fn get_config() -> Result<AccountConfig, String> {
    db::load_config()
}

#[tauri::command]
fn save_config(config: AccountConfig) -> Result<(), String> {
    db::save_config(&config)
}

#[tauri::command]
async fn test_smtp(config: AccountConfig) -> Result<String, String> {
    smtp_client::test_smtp(&config).await
}

#[tauri::command]
fn test_imap(config: AccountConfig) -> Result<String, String> {
    let mut sess = imap_client::connect_imap(&config)?;
    let _ = sess.logout();
    Ok(format!("Conexión IMAP exitosa con {}", config.gmail_email))
}

#[tauri::command]
fn load_cached_folder(folder: String) -> Result<Vec<EmailRecord>, String> {
    db::load_emails_cache(&folder)
}

#[tauri::command]
fn get_unread_counts() -> Result<std::collections::HashMap<String, usize>, String> {
    db::get_unread_counts()
}

static ATTACHMENT_PRIORITY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

struct AttachmentPriorityGuard;
impl AttachmentPriorityGuard {
    fn acquire() -> Self {
        ATTACHMENT_PRIORITY.store(true, std::sync::atomic::Ordering::SeqCst);
        Self
    }
}
impl Drop for AttachmentPriorityGuard {
    fn drop(&mut self) {
        ATTACHMENT_PRIORITY.store(false, std::sync::atomic::Ordering::SeqCst);
    }
}

fn wait_if_attachment_priority() {
    let mut waited = 0u32;
    while ATTACHMENT_PRIORITY.load(std::sync::atomic::Ordering::SeqCst) && waited < 300 {
        std::thread::sleep(std::time::Duration::from_millis(100));
        waited += 1;
    }
}

#[tauri::command]
async fn sync_folder(folder: String, limit: usize) -> Result<Vec<EmailRecord>, String> {
    tokio::task::spawn_blocking(move || {
        wait_if_attachment_priority();
        let cfg = db::load_config()?;
        let items = match imap_client::fetch_emails(&cfg, &folder, limit) {
            Ok(list) => list,
            Err(e) => {
                if folder == "starred" && e.contains("oculta para IMAP") {
                    let inbox = db::load_emails_cache("inbox").unwrap_or_default();
                    return Ok(inbox.into_iter().filter(|m| m.starred).collect());
                }
                if (folder == "drafts" || folder == "archived" || folder == "spam") && e.contains("oculta para IMAP") {
                    return Ok(db::load_emails_cache(&folder).unwrap_or_default());
                }
                return Err(e);
            }
        };
        let _ = db::save_emails_cache(&folder, &items);
        let extracted_contacts: Vec<ContactInfo> = items
            .iter()
            .filter(|m| !m.from_email.is_empty() && m.from_email.contains('@'))
            .map(|m| ContactInfo {
                name: m.from_name.clone(),
                email: m.from_email.clone(),
                role: "Correo reciente".to_string(),
            })
            .collect();
        let _ = db::save_contacts_cache(&extracted_contacts);
        Ok(items)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn search_server_emails(
    folder: String,
    query: String,
    limit: usize,
) -> Result<Vec<EmailRecord>, String> {
    tokio::task::spawn_blocking(move || {
        wait_if_attachment_priority();
        let cfg = db::load_config()?;
        imap_client::search_server_emails(&cfg, &folder, &query, limit)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn check_new_inbox_emails(
    known_max_uid: u32,
    recent_uids: Vec<u32>,
) -> Result<models::IncrementalSyncResult, String> {
    check_folder_incremental("inbox".to_string(), known_max_uid, recent_uids).await
}

#[tauri::command]
async fn check_folder_incremental(
    folder: String,
    known_max_uid: u32,
    recent_uids: Vec<u32>,
) -> Result<models::IncrementalSyncResult, String> {
    tokio::task::spawn_blocking(move || {
        wait_if_attachment_priority();
        let cfg = db::load_config()?;
        let res = imap_client::fetch_folder_incremental(&cfg, &folder, known_max_uid, &recent_uids)?;
        for rec in &res.new_emails {
            let _ = db::upsert_single_email_cache(&folder, rec);
        }
        if !res.updated_flags.is_empty() {
            let flag_updates: Vec<(u32, Option<bool>, Option<bool>)> = res
                .updated_flags
                .iter()
                .map(|f| (f.uid, Some(f.unread), Some(f.starred)))
                .collect();
            let _ = db::update_email_flags_in_cache(&folder, &flag_updates);
        }
        if !res.removed_uids.is_empty() {
            let _ = db::delete_emails_from_cache(&folder, &res.removed_uids);
        }
        Ok(res)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fetch_email_detail(folder: String, uid: u32) -> Result<EmailRecord, String> {
    tokio::task::spawn_blocking(move || {
        wait_if_attachment_priority();
        let cfg = db::load_config()?;
        let rec = imap_client::fetch_single_email(&cfg, &folder, uid)?;
        let _ = db::upsert_single_email_cache(&folder, &rec);
        Ok(rec)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fetch_attachment_data(
    folder: String,
    uid: u32,
    filename: String,
) -> Result<AttachmentData, String> {
    if let Some(cached) = db::load_cached_attachment(&folder, uid, &filename) {
        return Ok(cached);
    }
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let data = imap_client::fetch_attachment_data(&cfg, &folder, uid, &filename)?;
        db::save_cached_attachment(&folder, uid, &data);
        Ok(data)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn prefetch_attachment_if_needed(
    folder: String,
    uid: u32,
    filename: String,
) -> Result<bool, String> {
    if db::is_attachment_cached(&folder, uid, &filename) {
        return Ok(false);
    }
    if ATTACHMENT_PRIORITY.load(std::sync::atomic::Ordering::SeqCst) {
        return Ok(false);
    }
    tokio::task::spawn_blocking(move || {
        if ATTACHMENT_PRIORITY.load(std::sync::atomic::Ordering::SeqCst) {
            return Ok(false);
        }
        let cfg = db::load_config()?;
        let data = imap_client::fetch_attachment_data(&cfg, &folder, uid, &filename)?;
        db::save_cached_attachment(&folder, uid, &data);
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn save_attachment_to_downloads(filename: String, base64_data: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(|e| format!("Error decodificando adjunto: {e}"))?;
    let mut dir = dirs::download_dir()
        .or_else(dirs::desktop_dir)
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    let safe_name = std::path::Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("adjunto");
    dir.push(safe_name);
    std::fs::write(&dir, &bytes).map_err(|e| format!("No se pudo guardar archivo: {e}"))?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
fn save_attachment_to_path(path: String, base64_data: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(|e| format!("Error decodificando adjunto: {e}"))?;
    std::fs::write(&path, &bytes).map_err(|e| format!("No se pudo guardar archivo: {e}"))?;
    Ok(path)
}

fn is_searchable_attachment(filename: &str) -> bool {
    let lower = filename.to_lowercase();
    lower.ends_with(".xls")
        || lower.ends_with(".xlsx")
        || lower.ends_with(".xlsm")
        || lower.ends_with(".ods")
        || lower.ends_with(".pdf")
        || lower.ends_with(".docx")
        || lower.ends_with(".txt")
        || lower.ends_with(".csv")
        || lower.ends_with(".json")
        || lower.ends_with(".xml")
        || lower.ends_with(".html")
        || lower.ends_with(".htm")
        || lower.ends_with(".md")
        || lower.ends_with(".log")
}

fn strip_markup_to_text(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len() / 2);
    let mut in_tag = false;
    for ch in raw.chars() {
        if ch == '<' {
            in_tag = true;
            out.push(' ');
        } else if ch == '>' {
            in_tag = false;
        } else if !in_tag {
            out.push(ch);
        }
    }
    out.to_lowercase()
}

fn text_matches_query(text: &str, q: &str) -> bool {
    if text.contains(q) {
        return true;
    }
    // Normalización tolerante para números de remito/factura/CUIT (solo si hay >= 4 dígitos para evitar falsos positivos)
    let q_digits: String = q.chars().filter(|c| c.is_ascii_digit()).collect();
    if q_digits.len() >= 4 {
        let q_alnum: String = q
            .chars()
            .filter(|c| c.is_alphanumeric())
            .collect();
        let text_compact: String = text
            .chars()
            .filter(|c| !matches!(c, '.' | '-' | ',' | '/' | ' ' | '\t' | '\n' | '\r'))
            .collect();
        if !q_alnum.is_empty() && text_compact.contains(&q_alnum) {
            return true;
        }
        if text_compact.contains(&q_digits) {
            return true;
        }
        // También tolerar ceros a la izquierda (ej. buscar "0001-00007712" cuando Excel guarda "7712" o viceversa)
        let q_no_zeros = q_digits.trim_start_matches('0');
        if q_no_zeros.len() >= 4 && text_compact.contains(q_no_zeros) {
            return true;
        }
    }
    false
}

fn extract_attachment_text(filename: &str, bytes: &[u8]) -> String {
    let lower = filename.to_lowercase();
    if lower.ends_with(".txt")
        || lower.ends_with(".csv")
        || lower.ends_with(".json")
        || lower.ends_with(".xml")
        || lower.ends_with(".html")
        || lower.ends_with(".htm")
        || lower.ends_with(".md")
        || lower.ends_with(".log")
    {
        return String::from_utf8_lossy(bytes).to_lowercase();
    }
    if lower.ends_with(".docx") {
        if let Ok(mut archive) = zip::ZipArchive::new(std::io::Cursor::new(bytes)) {
            if let Ok(mut file) = archive.by_name("word/document.xml") {
                use std::io::Read;
                let mut xml = String::new();
                if file.read_to_string(&mut xml).is_ok() {
                    return strip_markup_to_text(&xml);
                }
            }
        }
        return String::new();
    }
    if lower.ends_with(".xlsx") || lower.ends_with(".xlsm") || lower.ends_with(".xls") || lower.ends_with(".ods") {
        use calamine::Reader;
        if let Ok(mut wb) = calamine::open_workbook_auto_from_rs(std::io::Cursor::new(bytes)) {
            let mut out = String::new();
            for name in wb.sheet_names().to_vec() {
                if let Ok(range) = wb.worksheet_range(&name) {
                    for row in range.rows() {
                        for cell in row {
                            out.push_str(&cell.to_string());
                            out.push(' ');
                        }
                    }
                }
            }
            if !out.trim().is_empty() {
                return out.to_lowercase();
            }
        }
        // Fallback para .xls exportados por sistemas ERP/facturación que por dentro son HTML, XML Spreadsheet o texto/TSV
        let raw = String::from_utf8_lossy(bytes);
        if raw.contains('<') && raw.contains('>') {
            return strip_markup_to_text(&raw);
        }
        return raw.to_lowercase();
    }
    if lower.ends_with(".pdf") {
        if let Ok(txt) = std::panic::catch_unwind(|| pdf_extract::extract_text_from_mem(bytes)) {
            if let Ok(s) = txt {
                return s.to_lowercase();
            }
        }
        return String::new();
    }
    String::new()
}

#[derive(serde::Serialize)]
struct AttachmentSearchResult {
    matched_uids: Vec<u32>,
    cached_searchable: usize,
    total_searchable: usize,
    missing: Vec<(u32, String)>,
}

#[tauri::command]
async fn search_cached_attachments(
    folder: String,
    candidates: Vec<(u32, Vec<String>)>,
    query: String,
) -> Result<AttachmentSearchResult, String> {
    tokio::task::spawn_blocking(move || {
        use base64::Engine;
        let q = query.trim().to_lowercase();
        if q.is_empty() {
            return Ok(AttachmentSearchResult {
                matched_uids: Vec::new(),
                cached_searchable: 0,
                total_searchable: 0,
                missing: Vec::new(),
            });
        }
        let mut matched_uids = Vec::new();
        let mut cached_searchable = 0usize;
        let mut total_searchable = 0usize;
        let mut missing: Vec<(u32, String)> = Vec::new();

        for (uid, filenames) in candidates {
            let mut hit = false;
            for fname in filenames {
                let searchable = is_searchable_attachment(&fname);
                if text_matches_query(&fname.to_lowercase(), &q) {
                    hit = true;
                }
                if !searchable {
                    continue;
                }
                total_searchable += 1;
                if let Some(cached) = db::load_cached_attachment(&folder, uid, &fname) {
                    cached_searchable += 1;
                    if !hit {
                        if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(&cached.base64_data) {
                            let text = extract_attachment_text(&cached.filename, &bytes);
                            if text_matches_query(&text, &q) {
                                hit = true;
                            }
                        }
                    }
                } else {
                    missing.push((uid, fname));
                }
            }
            if hit {
                matched_uids.push(uid);
            }
        }
        Ok(AttachmentSearchResult {
            matched_uids,
            cached_searchable,
            total_searchable,
            missing,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fetch_and_search_attachments_batch(
    folder: String,
    items: Vec<(u32, String)>,
    query: String,
) -> Result<Vec<u32>, String> {
    tokio::task::spawn_blocking(move || {
        use base64::Engine;
        use std::collections::HashMap;
        let q = query.trim().to_lowercase();
        if q.is_empty() || items.is_empty() {
            return Ok(Vec::new());
        }
        let mut matched: Vec<u32> = Vec::new();
        let mut to_fetch_map: HashMap<u32, Vec<String>> = HashMap::new();
        let mut uid_order: Vec<u32> = Vec::new();

        for (uid, fname) in items {
            if let Some(cached) = db::load_cached_attachment(&folder, uid, &fname) {
                if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(&cached.base64_data) {
                    let text = extract_attachment_text(&cached.filename, &bytes);
                    if text_matches_query(&text, &q) && !matched.contains(&uid) {
                        matched.push(uid);
                    }
                }
            } else {
                if !to_fetch_map.contains_key(&uid) {
                    uid_order.push(uid);
                }
                to_fetch_map.entry(uid).or_default().push(fname);
            }
        }

        if !to_fetch_map.is_empty() {
            let grouped: Vec<(u32, Vec<String>)> = uid_order
                .into_iter()
                .filter_map(|uid| to_fetch_map.remove(&uid).map(|f| (uid, f)))
                .collect();
            let cfg = db::load_config()?;
            let fetched = imap_client::fetch_attachments_batch(&cfg, &folder, &grouped)?;
            for (uid, att) in fetched {
                if matched.contains(&uid) {
                    continue;
                }
                if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(&att.base64_data) {
                    let text = extract_attachment_text(&att.filename, &bytes);
                    if text_matches_query(&text, &q) {
                        matched.push(uid);
                    }
                }
            }
        }
        Ok(matched)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_attachment_with_os(filename: String, base64_data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&base64_data)
        .map_err(|e| format!("Error decodificando adjunto: {e}"))?;
    let mut dir = std::env::temp_dir();
    let safe_name = std::path::Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("adjunto");
    dir.push(safe_name);
    std::fs::write(&dir, &bytes).map_err(|e| format!("No se pudo escribir archivo temporal: {e}"))?;
    let path_str = dir.to_string_lossy().to_string();
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path_str])
            .spawn()
            .map_err(|e| format!("No se pudo abrir en Windows: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = std::process::Command::new("xdg-open").arg(&path_str).spawn();
    }
    Ok(())
}

#[derive(serde::Serialize)]
struct DragFileResult {
    file_path: String,
    icon_path: String,
}

fn ensure_drag_dir_and_icon() -> Result<(std::path::PathBuf, String), String> {
    let mut dir = std::env::temp_dir();
    dir.push("putruele_drag");
    std::fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear carpeta temporal: {e}"))?;
    let icon_path = dir.join("_drag_icon.png");
    if !icon_path.exists() {
        let icon_bytes = include_bytes!("../icons/32x32.png");
        let _ = std::fs::write(&icon_path, icon_bytes);
    }
    Ok((dir, icon_path.to_string_lossy().to_string()))
}

#[tauri::command]
fn prepare_attachment_drag_file(folder: String, uid: u32, filename: String) -> Result<DragFileResult, String> {
    use base64::Engine;
    let att = if let Some(cached) = db::load_cached_attachment(&folder, uid, &filename) {
        cached
    } else {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if folder == "inbox" { "INBOX" } else { folder.as_str() };
        let fetched = imap_client::fetch_attachment_data(&cfg, src, uid, &filename)?;
        let _ = db::save_cached_attachment(&folder, uid, &fetched);
        fetched
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&att.base64_data)
        .map_err(|e| format!("Error decodificando adjunto: {e}"))?;
    let (dir, icon_path) = ensure_drag_dir_and_icon()?;
    let safe_name = std::path::Path::new(&att.filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("adjunto");
    let dest = dir.join(safe_name);
    std::fs::write(&dest, &bytes).map_err(|e| format!("No se pudo preparar archivo: {e}"))?;
    Ok(DragFileResult {
        file_path: dest.to_string_lossy().to_string(),
        icon_path,
    })
}

#[tauri::command]
fn prepare_email_drag_file(filename: String, html_content: String) -> Result<DragFileResult, String> {
    let (dir, icon_path) = ensure_drag_dir_and_icon()?;
    let safe_name = std::path::Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("correo.html");
    let dest = dir.join(safe_name);
    std::fs::write(&dest, html_content.as_bytes()).map_err(|e| format!("No se pudo preparar correo: {e}"))?;
    Ok(DragFileResult {
        file_path: dest.to_string_lossy().to_string(),
        icon_path,
    })
}

#[tauri::command]
fn open_path_in_os(path: String, reveal_in_folder: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if reveal_in_folder {
            std::process::Command::new("explorer")
                .args(["/select,", &path])
                .spawn()
                .map_err(|e| format!("No se pudo abrir Explorador: {e}"))?;
        } else {
            std::process::Command::new("cmd")
                .args(["/C", "start", "", &path])
                .spawn()
                .map_err(|e| format!("No se pudo abrir archivo: {e}"))?;
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let target = if reveal_in_folder {
            std::path::Path::new(&path)
                .parent()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or(path)
        } else {
            path
        };
        let _ = std::process::Command::new("xdg-open").arg(&target).spawn();
    }
    Ok(())
}

#[tauri::command]
fn load_cached_labels() -> Result<Vec<LabelInfo>, String> {
    db::load_labels_cache()
}

#[tauri::command]
fn save_labels_cache(labels: Vec<LabelInfo>) -> Result<(), String> {
    db::save_labels_cache(&labels)
}

#[tauri::command]
async fn test_custom_smtp(
    host: String,
    port: u16,
    email: String,
    password: String,
) -> Result<String, String> {
    smtp_client::test_custom_smtp(&host, port, &email, &password).await
}

#[tauri::command]
async fn sync_labels() -> Result<Vec<LabelInfo>, String> {
    tokio::task::spawn_blocking(move || {
        let cfg = db::load_config()?;
        let mut list = imap_client::list_labels(&cfg)?;
        if let Ok(existing) = db::load_labels_cache() {
            let map: std::collections::HashMap<String, LabelInfo> =
                existing.into_iter().map(|l| (l.id.clone(), l)).collect();
            for item in &mut list {
                if let Some(prev) = map.get(&item.id) {
                    item.synced = prev.synced;
                    if !prev.color.trim().is_empty() {
                        item.color = prev.color.clone();
                    }
                }
            }
        }
        let _ = db::save_labels_cache(&list);
        Ok(list)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn create_gmail_label(name: String) -> Result<(), String> {
    let cfg = db::load_config()?;
    imap_client::create_label(&cfg, &name)
}

#[tauri::command]
fn rename_gmail_label(old_name: String, new_name: String) -> Result<(), String> {
    let cfg = db::load_config()?;
    imap_client::rename_label(&cfg, &old_name, &new_name)
}

#[tauri::command]
fn delete_gmail_label(name: String) -> Result<(), String> {
    let cfg = db::load_config()?;
    imap_client::delete_label(&cfg, &name)
}

#[tauri::command]
async fn move_email_to_label(source_folder: String, uid: u32, target_label: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if source_folder == "inbox" { "INBOX" } else { source_folder.as_str() };
        imap_client::move_email_to_label(&cfg, src, uid, &target_label)?;
        let _ = db::delete_emails_from_cache(&source_folder, &[uid]);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn move_emails_to_label_batch(
    source_folder: String,
    uids: Vec<u32>,
    target_label: String,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if source_folder.eq_ignore_ascii_case("inbox") {
            "INBOX"
        } else {
            source_folder.as_str()
        };
        imap_client::move_emails_to_label_batch(&cfg, src, &uids, &target_label)?;
        let _ = db::delete_emails_from_cache(&source_folder, &uids);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn archive_email(source_folder: String, uid: u32) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if source_folder == "inbox" { "INBOX" } else { source_folder.as_str() };
        imap_client::archive_email(&cfg, src, uid)?;
        let _ = db::delete_emails_from_cache(&source_folder, &[uid]);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn archive_emails_batch(source_folder: String, uids: Vec<u32>) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if source_folder == "inbox" { "INBOX" } else { source_folder.as_str() };
        imap_client::archive_emails_batch(&cfg, src, &uids)?;
        let _ = db::delete_emails_from_cache(&source_folder, &uids);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn delete_email(source_folder: String, uid: u32) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if source_folder == "inbox" { "INBOX" } else { source_folder.as_str() };
        imap_client::delete_email(&cfg, src, uid)?;
        let _ = db::delete_emails_from_cache(&source_folder, &[uid]);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn delete_emails_batch(source_folder: String, uids: Vec<u32>) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if source_folder == "inbox" { "INBOX" } else { source_folder.as_str() };
        imap_client::delete_emails_batch(&cfg, src, &uids)?;
        let _ = db::delete_emails_from_cache(&source_folder, &uids);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_unread(folder: String, uid: u32, unread: bool) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if folder == "inbox" { "INBOX" } else { folder.as_str() };
        imap_client::set_unread(&cfg, src, uid, unread)?;
        let _ = db::update_email_flags_in_cache(&folder, &[(uid, Some(unread), None)]);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_unread_batch(folder: String, uids: Vec<u32>, unread: bool) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let _guard = AttachmentPriorityGuard::acquire();
        let cfg = db::load_config()?;
        let src = if folder == "inbox" { "INBOX" } else { folder.as_str() };
        imap_client::set_unread_batch(&cfg, src, &uids, unread)?;
        let updates: Vec<(u32, Option<bool>, Option<bool>)> =
            uids.iter().map(|&u| (u, Some(unread), None)).collect();
        let _ = db::update_email_flags_in_cache(&folder, &updates);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_starred(folder: String, uid: u32, starred: bool) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let cfg = db::load_config()?;
        let src = if folder == "inbox" { "INBOX" } else { folder.as_str() };
        imap_client::set_starred(&cfg, src, uid, starred)?;
        let _ = db::update_email_flags_in_cache(&folder, &[(uid, None, Some(starred))]);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn send_email(req: SendEmailRequest) -> Result<String, String> {
    let _guard = AttachmentPriorityGuard::acquire();
    let cfg = db::load_config()?;
    let raw = smtp_client::send_via_allytech(&cfg, &req).await?;
    if !cfg.gmail_email.is_empty() {
        let outgoing_labels: Vec<String> = cfg
            .rules
            .iter()
            .filter(|r| r.enabled && (r.scope == "outgoing" || r.scope == "both") && !r.label_id.trim().is_empty())
            .filter(|r| {
                let to_all = format!("{} {} {}", req.to, req.cc, req.bcc).to_lowercase();
                let subj = req.subject.to_lowercase();
                let to_ok = r.to_contains.trim().is_empty() || to_all.contains(&r.to_contains.trim().to_lowercase());
                let subj_ok = r.subject_contains.trim().is_empty() || subj.contains(&r.subject_contains.trim().to_lowercase());
                let att_ok = !r.has_attachments || !req.attachments.is_empty();
                to_ok && subj_ok && att_ok
            })
            .map(|r| r.label_id.clone())
            .collect();
        let save_sent = cfg.save_copy_to_sent;
        if save_sent || !outgoing_labels.is_empty() {
            let cfg_c = cfg.clone();
            let raw_c = raw.clone();
            let _ = tokio::task::spawn_blocking(move || {
                if save_sent {
                    let _ = imap_client::append_to_sent(&cfg_c, &raw_c);
                }
                for lbl in outgoing_labels {
                    let _ = imap_client::append_to_label(&cfg_c, &lbl, &raw_c);
                }
            })
            .await;
        }
    }
    // Auto-save any new recipients to local contacts cache
    let existing = db::load_contacts_cache().unwrap_or_default();
    let existing_emails: std::collections::HashSet<String> = existing
        .iter()
        .map(|c| c.email.trim().to_lowercase())
        .collect();
    for field in [&req.to, &req.cc, &req.bcc] {
        for part in field.split([',', ';']) {
            let trimmed = part.trim();
            if trimmed.is_empty() {
                continue;
            }
            let (name, email) = if let (Some(a), Some(b)) = (trimmed.find('<'), trimmed.rfind('>')) {
                (
                    trimmed[..a].trim().trim_matches('"').to_string(),
                    trimmed[a + 1..b].trim().to_lowercase(),
                )
            } else {
                (String::new(), trimmed.to_lowercase())
            };
            if email.contains('@') && !existing_emails.contains(&email) {
                let display = if name.is_empty() {
                    email.split('@').next().unwrap_or(&email).to_string()
                } else {
                    name
                };
                let _ = db::upsert_contact(&ContactInfo {
                    name: display,
                    email,
                    role: "Enviado".to_string(),
                });
            }
        }
    }
    Ok("Correo enviado por Allytech SMTP".to_string())
}

#[tauri::command]
fn send_native_notification(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(&title)
        .body(&body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn google_oauth_login() -> Result<AccountConfig, String> {
    let mut cfg = db::load_config()?;
    let code = tokio::task::spawn_blocking({
        let mut c = cfg.clone();
        move || oauth::start_google_oauth(&mut c)
    })
    .await
    .map_err(|e| e.to_string())??;

    oauth::exchange_code_for_tokens(&mut cfg, &code).await?;
    db::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn load_local_contacts() -> Result<Vec<ContactInfo>, String> {
    db::load_contacts_cache()
}

#[tauri::command]
fn add_local_contact(name: String, email: String, role: String) -> Result<Vec<ContactInfo>, String> {
    db::upsert_contact(&ContactInfo { name, email, role })?;
    db::load_contacts_cache()
}

#[tauri::command]
fn import_contacts_backup(contacts: Vec<ContactInfo>) -> Result<Vec<ContactInfo>, String> {
    db::save_contacts_cache(&contacts)?;
    db::load_contacts_cache()
}

#[tauri::command]
async fn import_contacts_from_sent(limit: usize) -> Result<Vec<ContactInfo>, String> {
    tokio::task::spawn_blocking(move || {
        let cfg = db::load_config()?;
        let found = imap_client::extract_contacts_from_sent(&cfg, limit)?;
        if !found.is_empty() {
            db::save_contacts_cache(&found)?;
        }
        db::load_contacts_cache()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_google_contacts() -> Result<Vec<ContactInfo>, String> {
    let mut cfg = db::load_config()?;
    if !cfg.oauth_access_token.is_empty() {
        let _ = oauth::refresh_access_token(&mut cfg).await;
        let _ = db::save_config(&cfg);
        if let Ok((remote, groups)) = oauth::fetch_google_contacts_and_groups(&cfg.oauth_access_token).await {
            if !remote.is_empty() {
                let _ = db::save_contacts_cache(&remote);
            }
            if !groups.is_empty() {
                let _ = db::save_contact_groups_bulk(&groups);
            }
        }
    }
    db::load_contacts_cache()
}

#[tauri::command]
fn load_contact_groups() -> Result<Vec<models::ContactGroupInfo>, String> {
    db::load_contact_groups()
}

#[tauri::command]
fn save_contact_group(group: models::ContactGroupInfo) -> Result<Vec<models::ContactGroupInfo>, String> {
    db::save_contact_group(&group)?;
    db::load_contact_groups()
}

#[tauri::command]
fn delete_contact_group(id: String) -> Result<Vec<models::ContactGroupInfo>, String> {
    db::delete_contact_group(&id)?;
    db::load_contact_groups()
}

#[tauri::command]
fn load_sticky_notes() -> Result<Vec<models::StickyNote>, String> {
    db::load_sticky_notes()
}

#[tauri::command]
fn save_sticky_note(note: models::StickyNote) -> Result<Vec<models::StickyNote>, String> {
    db::save_sticky_note(&note)?;
    db::load_sticky_notes()
}

#[tauri::command]
fn delete_sticky_note(id: String) -> Result<Vec<models::StickyNote>, String> {
    db::delete_sticky_note(&id)?;
    db::load_sticky_notes()
}

#[tauri::command]
fn import_sticky_notes(notes: Vec<models::StickyNote>) -> Result<Vec<models::StickyNote>, String> {
    db::import_sticky_notes(&notes)?;
    db::load_sticky_notes()
}

#[tauri::command]
async fn open_google_chat_window(app: tauri::AppHandle, hidden: Option<bool>) -> Result<(), String> {
    use tauri::Manager;
    let start_hidden = hidden.unwrap_or(false);
    if let Some(win) = app.get_webview_window("google_chat") {
        if !start_hidden {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
        return Ok(());
    }
    let url: tauri::Url = "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fchat.google.com%2F"
        .parse()
        .map_err(|e| format!("{e}"))?;
    let win = tauri::WebviewWindowBuilder::new(&app, "google_chat", tauri::WebviewUrl::External(url))
        .title("Google Chat — Putruele Mail")
        .inner_size(1100.0, 760.0)
        .center()
        .visible(!start_hidden)
        .build()
        .map_err(|e| e.to_string())?;
    let w_clone = win.clone();
    win.on_window_event(move |ev| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
            api.prevent_close();
            let _ = w_clone.hide();
        }
    });
    Ok(())
}

fn parse_ics_timestamp(val: &str) -> Option<i64> {
    let clean = val.trim();
    if let Ok(dt) = chrono::NaiveDateTime::parse_from_str(clean, "%Y%m%dT%H%M%SZ") {
        return Some(dt.and_utc().timestamp());
    }
    if let Ok(dt) = chrono::NaiveDateTime::parse_from_str(clean, "%Y%m%dT%H%M%S") {
        use chrono::TimeZone;
        if let Some(local_dt) = chrono::Local.from_local_datetime(&dt).single() {
            return Some(local_dt.timestamp());
        }
        return Some(dt.and_utc().timestamp());
    }
    if let Ok(d) = chrono::NaiveDate::parse_from_str(clean, "%Y%m%d") {
        if let Some(dt) = d.and_hms_opt(9, 0, 0) {
            use chrono::TimeZone;
            if let Some(local_dt) = chrono::Local.from_local_datetime(&dt).single() {
                return Some(local_dt.timestamp());
            }
        }
    }
    None
}

#[tauri::command]
async fn fetch_ics_events(url: String) -> Result<Vec<models::IcsEventInfo>, String> {
    let clean_url = url.trim();
    if clean_url.is_empty() {
        return Ok(Vec::new());
    }
    let body = reqwest::get(clean_url)
        .await
        .map_err(|e| format!("Error leyendo calendario .ics: {e}"))?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    let unfolded = body.replace("\r\n ", "").replace("\r\n\t", "").replace("\n ", "").replace("\n\t", "");
    let now = chrono::Utc::now().timestamp();
    let max_ts = now + 2 * 86400;
    let min_ts = now - 3600;
    let mut events = Vec::new();
    let mut in_event = false;
    let mut uid = String::new();
    let mut summary = String::new();
    let mut location = String::new();
    let mut start_ts: Option<i64> = None;

    for raw_line in unfolded.lines() {
        let line = raw_line.trim();
        if line == "BEGIN:VEVENT" {
            in_event = true;
            uid.clear();
            summary.clear();
            location.clear();
            start_ts = None;
        } else if line == "END:VEVENT" {
            if in_event {
                if let Some(ts) = start_ts {
                    if ts >= min_ts && ts <= max_ts && !summary.is_empty() {
                        events.push(models::IcsEventInfo {
                            uid: if uid.is_empty() { format!("{ts}_{summary}") } else { uid.clone() },
                            summary: summary.clone(),
                            start_ts: ts,
                            location: location.clone(),
                        });
                    }
                }
            }
            in_event = false;
        } else if in_event {
            if let Some(rest) = line.strip_prefix("UID:") {
                uid = rest.trim().to_string();
            } else if line.starts_with("SUMMARY") {
                if let Some((_, rest)) = line.split_once(':') {
                    summary = rest.trim().replace("\\,", ",").replace("\\n", " ").replace("\\;", ";");
                }
            } else if line.starts_with("LOCATION") {
                if let Some((_, rest)) = line.split_once(':') {
                    location = rest.trim().replace("\\,", ",").replace("\\;", ";");
                }
            } else if line.starts_with("DTSTART") {
                if let Some((_, val)) = line.split_once(':') {
                    start_ts = parse_ics_timestamp(val);
                }
            }
        }
    }
    events.sort_by_key(|e| e.start_ts);
    Ok(events)
}

#[tauri::command]
async fn open_google_calendar_window(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    if let Some(win) = app.get_webview_window("google_calendar") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }
    let url: tauri::Url = "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fcalendar.google.com%2F"
        .parse()
        .map_err(|e| format!("{e}"))?;
    tauri::WebviewWindowBuilder::new(&app, "google_calendar", tauri::WebviewUrl::External(url))
        .title("Google Calendar — Putruele Mail")
        .inner_size(1150.0, 780.0)
        .center()
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn get_gmail_quota() -> Result<models::QuotaInfo, String> {
    tokio::task::spawn_blocking(move || {
        let cfg = db::load_config()?;
        imap_client::fetch_imap_quota(&cfg)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_google_calendar() -> Result<Vec<CalendarEventInfo>, String> {
    let mut cfg = db::load_config()?;
    let _ = oauth::refresh_access_token(&mut cfg).await;
    oauth::fetch_google_calendar(&cfg.oauth_access_token).await
}

#[tauri::command]
async fn get_gmail_vacation() -> Result<models::VacationSettings, String> {
    let mut cfg = db::load_config()?;
    let _ = oauth::refresh_access_token(&mut cfg).await;
    oauth::fetch_gmail_vacation(&cfg.oauth_access_token).await
}

#[tauri::command]
async fn set_gmail_vacation(settings: models::VacationSettings) -> Result<(), String> {
    let mut cfg = db::load_config()?;
    let _ = oauth::refresh_access_token(&mut cfg).await;
    oauth::update_gmail_vacation(&cfg.oauth_access_token, &settings).await
}

#[tauri::command]
async fn create_meeting_invite(req: models::CreateMeetingRequest) -> Result<String, String> {
    let mut cfg = db::load_config()?;
    let has_oauth = !cfg.oauth_access_token.is_empty() || !cfg.oauth_refresh_token.is_empty();
    if has_oauth {
        let _ = oauth::refresh_access_token(&mut cfg).await;
        if !cfg.oauth_access_token.is_empty() {
            let link = oauth::create_google_calendar_event(&cfg.oauth_access_token, &req).await?;
            return Ok(format!("google:{link}"));
        }
    }

    // Fallback sin OAuth2: enviar invitación estándar .ics por Allytech SMTP
    let recipients: Vec<String> = req
        .attendees
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.contains('@'))
        .collect();
    if recipients.is_empty() {
        return Err("Ingresá al menos un invitado con correo válido.".to_string());
    }
    let start_utc = chrono::DateTime::parse_from_rfc3339(&req.start_iso)
        .map(|dt| dt.with_timezone(&chrono::Utc).format("%Y%m%dT%H%M%SZ").to_string())
        .unwrap_or_else(|_| chrono::Utc::now().format("%Y%m%dT%H%M%SZ").to_string());
    let end_utc = chrono::DateTime::parse_from_rfc3339(&req.end_iso)
        .map(|dt| dt.with_timezone(&chrono::Utc).format("%Y%m%dT%H%M%SZ").to_string())
        .unwrap_or_else(|_| chrono::Utc::now().format("%Y%m%dT%H%M%SZ").to_string());
    let now_utc = chrono::Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
    let uid = format!("pm-{}@putruele", chrono::Utc::now().timestamp_millis());
    let organizer = if !cfg.smtp_email.is_empty() { &cfg.smtp_email } else { &cfg.gmail_email };
    let mut attendee_lines = String::new();
    for r in &recipients {
        attendee_lines.push_str(&format!("ATTENDEE;RSVP=TRUE;PARTSTAT=NEEDS-ACTION:mailto:{r}\r\n"));
    }
    let clean_desc = req.description.replace('\r', "").replace('\n', "\\n");
    let ics = format!(
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Putruele Mail//ES\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:{now_utc}\r\nDTSTART:{start_utc}\r\nDTEND:{end_utc}\r\nSUMMARY:{}\r\nLOCATION:{}\r\nDESCRIPTION:{clean_desc}\r\nORGANIZER:mailto:{organizer}\r\n{attendee_lines}END:VEVENT\r\nEND:VCALENDAR\r\n",
        req.title.replace(['\r', '\n'], " "),
        req.location.replace(['\r', '\n'], " "),
    );
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD.encode(ics.as_bytes());
    let body = format!(
        "Te invito a la reunión: {}\nFecha/Hora: {} a {}\n{}\n\n{}",
        req.title,
        req.start_iso,
        req.end_iso,
        if req.location.trim().is_empty() { String::new() } else { format!("Lugar/Link: {}", req.location) },
        req.description
    );
    let send_req = SendEmailRequest {
        to: recipients.join(", "),
        cc: String::new(),
        bcc: String::new(),
        subject: format!("Invitación: {}", req.title),
        body,
        body_html: None,
        attachments: vec![models::SendAttachmentInput {
            filename: "invitacion.ics".to_string(),
            content_base64: b64,
            content_type: "text/calendar; charset=utf-8; method=REQUEST".to_string(),
        }],
        smtp_account_id: None,
    };
    let _ = smtp_client::send_via_allytech(&cfg, &send_req).await?;
    Ok("ics".to_string())
}

#[tauri::command]
async fn get_google_tasks() -> Result<Vec<TaskItemInfo>, String> {
    let mut cfg = db::load_config()?;
    let _ = oauth::refresh_access_token(&mut cfg).await;
    oauth::fetch_google_tasks(&cfg.oauth_access_token).await
}

#[tauri::command]
async fn get_user_avatar() -> Result<Option<String>, String> {
    let mut cfg = db::load_config()?;
    if cfg.oauth_access_token.is_empty() {
        return Ok(None);
    }
    let _ = oauth::refresh_access_token(&mut cfg).await;
    oauth::fetch_google_profile_photo(&cfg.oauth_access_token).await
}

#[tauri::command]
fn set_taskbar_unread_badge(
    app: tauri::AppHandle,
    has_unread: bool,
    chat_unread: Option<bool>,
) -> Result<(), String> {
    let has_chat = chat_unread.unwrap_or(false);
    #[cfg(target_os = "windows")]
    {
        use tauri::Manager;
        if let Some(win) = app.get_webview_window("main") {
            if !has_unread && !has_chat {
                let _ = win.set_overlay_icon(None);
            } else {
                let size: usize = 32;
                let mut rgba = vec![0u8; size * size * 4];
                if has_chat {
                    // Opción 3: Mini globito verde de Chat (#10b981) con 3 puntitos blancos
                    let cx = 15.5_f32;
                    let cy = 14.5_f32;
                    for y in 0..size {
                        for x in 0..size {
                            let dx = (x as f32 - cx) / 13.0;
                            let dy = (y as f32 - cy) / 11.0;
                            let d = (dx * dx + dy * dy).sqrt();
                            let in_tail = x >= 5 && x <= 12 && y >= 22 && y <= 28 && (y as i32 - 22) <= (12 - x as i32);
                            let idx = (y * size + x) * 4;
                            if d <= 0.88 || in_tail {
                                // 3 white dots inside bubble
                                let is_dot = ((x as f32 - 10.5).hypot(y as f32 - 14.5) <= 1.7)
                                    || ((x as f32 - 15.5).hypot(y as f32 - 14.5) <= 1.7)
                                    || ((x as f32 - 20.5).hypot(y as f32 - 14.5) <= 1.7);
                                if is_dot && !in_tail {
                                    rgba[idx] = 255;
                                    rgba[idx + 1] = 255;
                                    rgba[idx + 2] = 255;
                                    rgba[idx + 3] = 255;
                                } else {
                                    rgba[idx] = 16;
                                    rgba[idx + 1] = 185;
                                    rgba[idx + 2] = 129;
                                    rgba[idx + 3] = 255;
                                }
                            } else if d <= 1.05 {
                                rgba[idx] = 15;
                                rgba[idx + 1] = 23;
                                rgba[idx + 2] = 42;
                                rgba[idx + 3] = 255;
                            }
                        }
                    }
                } else {
                    // Draw a crisp 32x32 glowing orange dot (#f97316) with dark border
                    let center = 15.5_f32;
                    for y in 0..size {
                        for x in 0..size {
                            let dx = x as f32 - center;
                            let dy = y as f32 - center;
                            let dist = (dx * dx + dy * dy).sqrt();
                            let idx = (y * size + x) * 4;
                            if dist <= 11.5 {
                                rgba[idx] = 249;
                                rgba[idx + 1] = 115;
                                rgba[idx + 2] = 22;
                                rgba[idx + 3] = 255;
                            } else if dist <= 14.5 {
                                rgba[idx] = 20;
                                rgba[idx + 1] = 23;
                                rgba[idx + 2] = 31;
                                rgba[idx + 3] = 255;
                            }
                        }
                    }
                }
                let img = tauri::image::Image::new_owned(rgba, size as u32, size as u32);
                let _ = win.set_overlay_icon(Some(img));
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, has_unread, has_chat);
    }
    Ok(())
}

#[tauri::command]
fn load_outbox() -> Result<Vec<models::OutboxItem>, String> {
    db::load_outbox()
}

#[tauri::command]
fn enqueue_outbox(item: models::OutboxItem) -> Result<Vec<models::OutboxItem>, String> {
    db::enqueue_outbox(&item)?;
    db::load_outbox()
}

#[tauri::command]
fn remove_outbox(id: String) -> Result<Vec<models::OutboxItem>, String> {
    db::remove_outbox(&id)?;
    db::load_outbox()
}

#[tauri::command]
fn load_scheduled() -> Result<Vec<models::ScheduledItem>, String> {
    db::load_scheduled()
}

#[tauri::command]
fn enqueue_scheduled(item: models::ScheduledItem) -> Result<Vec<models::ScheduledItem>, String> {
    db::enqueue_scheduled(&item)?;
    db::load_scheduled()
}

#[tauri::command]
fn remove_scheduled(id: String) -> Result<Vec<models::ScheduledItem>, String> {
    db::remove_scheduled(&id)?;
    db::load_scheduled()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_drag::init())
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            test_smtp,
            test_custom_smtp,
            test_imap,
            save_labels_cache,
            load_cached_folder,
            get_unread_counts,
            sync_folder,
            search_server_emails,
            check_new_inbox_emails,
            check_folder_incremental,
            fetch_email_detail,
            fetch_attachment_data,
            prefetch_attachment_if_needed,
            save_attachment_to_downloads,
            save_attachment_to_path,
            search_cached_attachments,
            fetch_and_search_attachments_batch,
            open_attachment_with_os,
            prepare_attachment_drag_file,
            prepare_email_drag_file,
            open_path_in_os,
            load_cached_labels,
            sync_labels,
            create_gmail_label,
            rename_gmail_label,
            delete_gmail_label,
            move_email_to_label,
            move_emails_to_label_batch,
            archive_email,
            archive_emails_batch,
            delete_email,
            delete_emails_batch,
            set_unread,
            set_unread_batch,
            set_starred,
            send_email,
            send_native_notification,
            google_oauth_login,
            load_local_contacts,
            add_local_contact,
            import_contacts_backup,
            import_contacts_from_sent,
            get_google_contacts,
            load_contact_groups,
            save_contact_group,
            delete_contact_group,
            load_sticky_notes,
            save_sticky_note,
            delete_sticky_note,
            import_sticky_notes,
            load_outbox,
            enqueue_outbox,
            remove_outbox,
            load_scheduled,
            enqueue_scheduled,
            remove_scheduled,
            open_google_chat_window,
            open_google_calendar_window,
            fetch_ics_events,
            get_gmail_quota,
            get_google_calendar,
            get_gmail_vacation,
            set_gmail_vacation,
            create_meeting_invite,
            get_google_tasks,
            get_user_avatar,
            set_taskbar_unread_badge
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Putruele Mail");
}
