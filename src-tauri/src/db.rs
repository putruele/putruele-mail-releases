use crate::models::{AccountConfig, ContactGroupInfo, ContactInfo, EmailRecord, LabelInfo};
use rusqlite::{params, Connection};
use std::path::PathBuf;

pub fn db_path() -> PathBuf {
    let mut dir = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    dir.push("PutrueleMail");
    let _ = std::fs::create_dir_all(&dir);
    dir.push("putruele_mail.db");
    dir
}

pub fn init_db() -> Result<Connection, String> {
    let conn = Connection::open(db_path()).map_err(|e| format!("Error abriendo SQLite: {e}"))?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS config (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS emails (
            uid INTEGER NOT NULL,
            folder TEXT NOT NULL,
            json TEXT NOT NULL,
            timestamp INTEGER NOT NULL,
            PRIMARY KEY (uid, folder)
        );
        CREATE TABLE IF NOT EXISTS labels (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            color TEXT NOT NULL,
            synced INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS contacts (
            email TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'Local'
        );
        CREATE TABLE IF NOT EXISTS contact_groups (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            emails_json TEXT NOT NULL DEFAULT '[]',
            source TEXT NOT NULL DEFAULT 'local'
        );
        CREATE TABLE IF NOT EXISTS sticky_notes (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT '',
            content TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT 'amber',
            pinned INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS outbox (
            id TEXT PRIMARY KEY,
            req_json TEXT NOT NULL,
            created_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS scheduled_emails (
            id TEXT PRIMARY KEY,
            req_json TEXT NOT NULL,
            scheduled_at INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL DEFAULT 0
        );
        ",
    )
    .map_err(|e| format!("Error creando tablas SQLite: {e}"))?;
    let _ = conn.execute("ALTER TABLE sticky_notes ADD COLUMN mail_uid INTEGER", []);
    let _ = conn.execute("ALTER TABLE sticky_notes ADD COLUMN mail_folder TEXT", []);
    let _ = conn.execute("ALTER TABLE sticky_notes ADD COLUMN mail_subject TEXT", []);
    let _ = conn.execute("ALTER TABLE sticky_notes ADD COLUMN remind_at INTEGER", []);
    Ok(conn)
}

#[cfg(target_os = "windows")]
fn dpapi_protect(plain: &str) -> String {
    if plain.is_empty() || plain.starts_with("dpapi:") {
        return plain.to_string();
    }
    use base64::Engine;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};
    let bytes = plain.as_bytes();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    let ok = unsafe {
        CryptProtectData(
            &in_blob,
            null(),
            null(),
            null_mut(),
            null_mut(),
            0,
            &mut out_blob,
        )
    };
    if ok != 0 && !out_blob.pbData.is_null() {
        let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
        let b64 = base64::engine::general_purpose::STANDARD.encode(slice);
        unsafe {
            LocalFree(out_blob.pbData as _);
        }
        format!("dpapi:{b64}")
    } else {
        plain.to_string()
    }
}

#[cfg(not(target_os = "windows"))]
fn dpapi_protect(plain: &str) -> String {
    plain.to_string()
}

#[cfg(target_os = "windows")]
fn dpapi_unprotect(stored: &str) -> (String, bool) {
    if !stored.starts_with("dpapi:") {
        return (stored.to_string(), !stored.is_empty());
    }
    use base64::Engine;
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};
    let b64 = &stored[6..];
    let Ok(raw) = base64::engine::general_purpose::STANDARD.decode(b64) else {
        return (String::new(), false);
    };
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: raw.len() as u32,
        pbData: raw.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    let ok = unsafe {
        CryptUnprotectData(
            &in_blob,
            null_mut(),
            std::ptr::null(),
            null_mut(),
            null_mut(),
            0,
            &mut out_blob,
        )
    };
    if ok != 0 && !out_blob.pbData.is_null() {
        let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
        let text = String::from_utf8_lossy(slice).to_string();
        unsafe {
            LocalFree(out_blob.pbData as _);
        }
        (text, false)
    } else {
        // Si el .db se copió desde otra PC, limpiar credenciales ilegibles sin romper el inicio
        (String::new(), false)
    }
}

#[cfg(not(target_os = "windows"))]
fn dpapi_unprotect(stored: &str) -> (String, bool) {
    (stored.to_string(), false)
}

pub fn load_config() -> Result<AccountConfig, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT json FROM config WHERE id = 1")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let json: String = row.get(0).map_err(|e| e.to_string())?;
        let mut cfg: AccountConfig = serde_json::from_str(&json).map_err(|e| e.to_string())?;
        let (p1, m1) = dpapi_unprotect(&cfg.app_password);
        let (p2, m2) = dpapi_unprotect(&cfg.smtp_password);
        let (p3, m3) = dpapi_unprotect(&cfg.oauth_client_secret);
        let (p4, m4) = dpapi_unprotect(&cfg.oauth_access_token);
        let (p5, m5) = dpapi_unprotect(&cfg.oauth_refresh_token);
        cfg.app_password = p1;
        cfg.smtp_password = p2;
        cfg.oauth_client_secret = p3;
        cfg.oauth_access_token = p4;
        cfg.oauth_refresh_token = p5;
        let mut extra_migrated = false;
        for acc in &mut cfg.extra_smtp_accounts {
            let (ep, em) = dpapi_unprotect(&acc.smtp_password);
            acc.smtp_password = ep;
            if em {
                extra_migrated = true;
            }
        }
        if m1 || m2 || m3 || m4 || m5 || extra_migrated {
            // Migrar automáticamente claves viejas en texto plano a DPAPI cifrado
            let _ = save_config(&cfg);
        }
        Ok(cfg)
    } else {
        Ok(AccountConfig::default())
    }
}

pub fn save_config(cfg: &AccountConfig) -> Result<(), String> {
    let conn = init_db()?;
    let mut protected = cfg.clone();
    protected.app_password = dpapi_protect(&protected.app_password);
    protected.smtp_password = dpapi_protect(&protected.smtp_password);
    protected.oauth_client_secret = dpapi_protect(&protected.oauth_client_secret);
    protected.oauth_access_token = dpapi_protect(&protected.oauth_access_token);
    protected.oauth_refresh_token = dpapi_protect(&protected.oauth_refresh_token);
    for acc in &mut protected.extra_smtp_accounts {
        acc.smtp_password = dpapi_protect(&acc.smtp_password);
    }
    let json = serde_json::to_string(&protected).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO config (id, json) VALUES (1, ?1)
         ON CONFLICT(id) DO UPDATE SET json = excluded.json",
        params![json],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn save_emails_cache(folder: &str, items: &[EmailRecord]) -> Result<(), String> {
    let mut conn = init_db()?;
    let mut existing_full: std::collections::HashMap<u32, EmailRecord> = std::collections::HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT uid, json FROM emails WHERE folder = ?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![folder], |row| {
                let uid: u32 = row.get(0)?;
                let json: String = row.get(1)?;
                Ok((uid, json))
            })
            .map_err(|e| e.to_string())?;
        for row in rows.flatten() {
            if let Ok(rec) = serde_json::from_str::<EmailRecord>(&row.1) {
                if rec.is_full {
                    existing_full.insert(row.0, rec);
                }
            }
        }
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM emails WHERE folder = ?1", params![folder])
        .map_err(|e| e.to_string())?;
    for item in items {
        let mut to_save = item.clone();
        if !to_save.is_full {
            if let Some(old) = existing_full.get(&to_save.uid) {
                to_save.body_text = old.body_text.clone();
                to_save.body_html = old.body_html.clone();
                to_save.attachments = old.attachments.clone();
                to_save.has_attachments = old.has_attachments;
                if to_save.snippet.is_empty() {
                    to_save.snippet = old.snippet.clone();
                }
                if to_save.labels.is_empty() && !old.labels.is_empty() {
                    to_save.labels = old.labels.clone();
                }
                to_save.is_full = true;
            }
        }
        let json = serde_json::to_string(&to_save).map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT OR REPLACE INTO emails (uid, folder, json, timestamp) VALUES (?1, ?2, ?3, ?4)",
            params![to_save.uid, folder, json, to_save.timestamp],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn upsert_single_email_cache(folder: &str, item: &EmailRecord) -> Result<(), String> {
    let conn = init_db()?;
    let mut to_save = item.clone();
    if !to_save.is_full {
        let existing: Option<String> = conn
            .query_row(
                "SELECT json FROM emails WHERE folder = ?1 AND uid = ?2",
                params![folder, to_save.uid],
                |row| row.get(0),
            )
            .ok();
        if let Some(json_str) = existing {
            if let Ok(old) = serde_json::from_str::<EmailRecord>(&json_str) {
                if old.is_full {
                    to_save.body_text = old.body_text;
                    to_save.body_html = old.body_html;
                    to_save.attachments = old.attachments;
                    to_save.has_attachments = old.has_attachments;
                    if to_save.snippet.is_empty() {
                        to_save.snippet = old.snippet;
                    }
                    if to_save.labels.is_empty() && !old.labels.is_empty() {
                        to_save.labels = old.labels;
                    }
                    to_save.is_full = true;
                }
            }
        }
    }
    let json = serde_json::to_string(&to_save).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR REPLACE INTO emails (uid, folder, json, timestamp) VALUES (?1, ?2, ?3, ?4)",
        params![to_save.uid, folder, json, to_save.timestamp],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn update_email_flags_in_cache(
    folder: &str,
    updates: &[(u32, Option<bool>, Option<bool>)],
) -> Result<(), String> {
    if updates.is_empty() {
        return Ok(());
    }
    let mut conn = init_db()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for &(uid, unread_opt, starred_opt) in updates {
        let existing: Option<String> = tx
            .query_row(
                "SELECT json FROM emails WHERE folder = ?1 AND uid = ?2",
                params![folder, uid],
                |row| row.get(0),
            )
            .ok();
        if let Some(json_str) = existing {
            if let Ok(mut rec) = serde_json::from_str::<EmailRecord>(&json_str) {
                if let Some(u) = unread_opt {
                    rec.unread = u;
                }
                if let Some(s) = starred_opt {
                    rec.starred = s;
                }
                if let Ok(new_json) = serde_json::to_string(&rec) {
                    let _ = tx.execute(
                        "UPDATE emails SET json = ?1 WHERE folder = ?2 AND uid = ?3",
                        params![new_json, folder, uid],
                    );
                }
            }
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_emails_from_cache(folder: &str, uids: &[u32]) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    let mut conn = init_db()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for &uid in uids {
        tx.execute(
            "DELETE FROM emails WHERE folder = ?1 AND uid = ?2",
            params![folder, uid],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_emails_cache(folder: &str) -> Result<Vec<EmailRecord>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT json FROM emails WHERE folder = ?1 ORDER BY timestamp DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![folder], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(j) = r {
            if let Ok(rec) = serde_json::from_str::<EmailRecord>(&j) {
                out.push(rec);
            }
        }
    }
    Ok(out)
}

pub fn save_labels_cache(items: &[LabelInfo]) -> Result<(), String> {
    let mut conn = init_db()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM labels", []).map_err(|e| e.to_string())?;
    for l in items {
        tx.execute(
            "INSERT INTO labels (id, name, color, synced) VALUES (?1, ?2, ?3, ?4)",
            params![l.id, l.name, l.color, if l.synced { 1 } else { 0 }],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_labels_cache() -> Result<Vec<LabelInfo>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT id, name, color, synced FROM labels ORDER BY name COLLATE NOCASE ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(LabelInfo {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
                synced: row.get::<_, i64>(3)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn save_contacts_cache(items: &[ContactInfo]) -> Result<(), String> {
    let mut conn = init_db()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for c in items {
        let email = c.email.trim().to_lowercase();
        if email.is_empty() {
            continue;
        }
        tx.execute(
            "INSERT INTO contacts (email, name, role) VALUES (?1, ?2, ?3)
             ON CONFLICT(email) DO UPDATE SET name = excluded.name",
            params![email, c.name, c.role],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn upsert_contact(c: &ContactInfo) -> Result<(), String> {
    save_contacts_cache(std::slice::from_ref(c))
}

pub fn load_contacts_cache() -> Result<Vec<ContactInfo>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT name, email, role FROM contacts ORDER BY name ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(ContactInfo {
                name: row.get(0)?,
                email: row.get(1)?,
                role: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(c) = r {
            out.push(c);
        }
    }
    Ok(out)
}

pub fn get_unread_counts() -> Result<std::collections::HashMap<String, usize>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT folder, json FROM emails")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    let mut counts = std::collections::HashMap::new();
    for r in rows {
        if let Ok((folder, json)) = r {
            if folder == "trash" {
                *counts.entry("__trash_total".to_string()).or_insert(0) += 1;
            }
            if let Ok(rec) = serde_json::from_str::<EmailRecord>(&json) {
                if rec.unread {
                    *counts.entry(folder).or_insert(0) += 1;
                }
            }
        }
    }
    Ok(counts)
}

pub fn load_contact_groups() -> Result<Vec<ContactGroupInfo>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT id, name, emails_json, source FROM contact_groups ORDER BY name ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            let emails_json: String = row.get(2)?;
            let emails: Vec<String> = serde_json::from_str(&emails_json).unwrap_or_default();
            Ok(ContactGroupInfo {
                id: row.get(0)?,
                name: row.get(1)?,
                emails,
                source: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(g) = r {
            out.push(g);
        }
    }
    Ok(out)
}

pub fn save_contact_group(group: &ContactGroupInfo) -> Result<(), String> {
    let conn = init_db()?;
    let emails_json = serde_json::to_string(&group.emails).map_err(|e| e.to_string())?;
    let src = if group.source.is_empty() { "local" } else { &group.source };
    conn.execute(
        "INSERT INTO contact_groups (id, name, emails_json, source) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, emails_json = excluded.emails_json, source = excluded.source",
        params![group.id, group.name, emails_json, src],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn save_contact_groups_bulk(groups: &[ContactGroupInfo]) -> Result<(), String> {
    let mut conn = init_db()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for group in groups {
        let emails_json = serde_json::to_string(&group.emails).map_err(|e| e.to_string())?;
        let src = if group.source.is_empty() { "local" } else { &group.source };
        tx.execute(
            "INSERT INTO contact_groups (id, name, emails_json, source) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, emails_json = excluded.emails_json, source = excluded.source",
            params![group.id, group.name, emails_json, src],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_contact_group(id: &str) -> Result<(), String> {
    let conn = init_db()?;
    conn.execute("DELETE FROM contact_groups WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn attachment_cache_path(folder: &str, uid: u32, filename: &str) -> PathBuf {
    let mut dir = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    dir.push("PutrueleMail");
    dir.push("attachments_cache");
    let _ = std::fs::create_dir_all(&dir);
    let safe_folder: String = folder
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let safe_name: String = filename
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' })
        .collect();
    dir.push(format!("{safe_folder}_{uid}_{safe_name}.json"));
    dir
}

pub fn is_attachment_cached(folder: &str, uid: u32, filename: &str) -> bool {
    attachment_cache_path(folder, uid, filename).exists()
}

pub fn load_cached_attachment(
    folder: &str,
    uid: u32,
    filename: &str,
) -> Option<crate::models::AttachmentData> {
    let path = attachment_cache_path(folder, uid, filename);
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn save_cached_attachment(
    folder: &str,
    uid: u32,
    data: &crate::models::AttachmentData,
) {
    let path = attachment_cache_path(folder, uid, &data.filename);
    if let Ok(json) = serde_json::to_string(data) {
        let _ = std::fs::write(path, json);
    }
}

fn notes_backup_path() -> PathBuf {
    let mut dir = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    dir.push("PutrueleMail");
    let _ = std::fs::create_dir_all(&dir);
    dir.push("notes_backup.json");
    dir
}

fn mirror_notes_backup(conn: &Connection) {
    if let Ok(mut stmt) = conn.prepare(
        "SELECT id, title, content, color, pinned, updated_at, mail_uid, mail_folder, mail_subject, remind_at FROM sticky_notes ORDER BY pinned DESC, updated_at DESC",
    ) {
        if let Ok(rows) = stmt.query_map([], |row| {
            Ok(crate::models::StickyNote {
                id: row.get(0)?,
                title: row.get(1)?,
                content: row.get(2)?,
                color: row.get(3)?,
                pinned: row.get::<_, i64>(4)? != 0,
                updated_at: row.get(5)?,
                mail_uid: row.get(6).ok(),
                mail_folder: row.get(7).ok(),
                mail_subject: row.get(8).ok(),
                remind_at: row.get(9).ok(),
            })
        }) {
            let mut list = Vec::new();
            for r in rows {
                if let Ok(n) = r {
                    list.push(n);
                }
            }
            if let Ok(json) = serde_json::to_string_pretty(&list) {
                let _ = std::fs::write(notes_backup_path(), json);
            }
        }
    }
}

pub fn load_sticky_notes() -> Result<Vec<crate::models::StickyNote>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT id, title, content, color, pinned, updated_at, mail_uid, mail_folder, mail_subject, remind_at FROM sticky_notes ORDER BY pinned DESC, updated_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(crate::models::StickyNote {
                id: row.get(0)?,
                title: row.get(1)?,
                content: row.get(2)?,
                color: row.get(3)?,
                pinned: row.get::<_, i64>(4)? != 0,
                updated_at: row.get(5)?,
                mail_uid: row.get(6).ok(),
                mail_folder: row.get(7).ok(),
                mail_subject: row.get(8).ok(),
                remind_at: row.get(9).ok(),
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(n) = r {
            out.push(n);
        }
    }
    Ok(out)
}

pub fn save_sticky_note(note: &crate::models::StickyNote) -> Result<(), String> {
    let conn = init_db()?;
    conn.execute(
        "INSERT INTO sticky_notes (id, title, content, color, pinned, updated_at, mail_uid, mail_folder, mail_subject, remind_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, content = excluded.content, color = excluded.color, pinned = excluded.pinned, updated_at = excluded.updated_at, mail_uid = excluded.mail_uid, mail_folder = excluded.mail_folder, mail_subject = excluded.mail_subject, remind_at = excluded.remind_at",
        params![
            note.id,
            note.title,
            note.content,
            note.color,
            if note.pinned { 1 } else { 0 },
            note.updated_at,
            note.mail_uid,
            note.mail_folder,
            note.mail_subject,
            note.remind_at
        ],
    )
    .map_err(|e| e.to_string())?;
    mirror_notes_backup(&conn);
    Ok(())
}

pub fn delete_sticky_note(id: &str) -> Result<(), String> {
    let conn = init_db()?;
    conn.execute("DELETE FROM sticky_notes WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    mirror_notes_backup(&conn);
    Ok(())
}

pub fn import_sticky_notes(notes: &[crate::models::StickyNote]) -> Result<(), String> {
    let mut conn = init_db()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for note in notes {
        tx.execute(
            "INSERT INTO sticky_notes (id, title, content, color, pinned, updated_at, mail_uid, mail_folder, mail_subject, remind_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, content = excluded.content, color = excluded.color, pinned = excluded.pinned, updated_at = excluded.updated_at, mail_uid = excluded.mail_uid, mail_folder = excluded.mail_folder, mail_subject = excluded.mail_subject, remind_at = excluded.remind_at",
            params![
                note.id,
                note.title,
                note.content,
                note.color,
                if note.pinned { 1 } else { 0 },
                note.updated_at,
                note.mail_uid,
                note.mail_folder,
                note.mail_subject,
                note.remind_at
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    mirror_notes_backup(&conn);
    Ok(())
}

pub fn load_outbox() -> Result<Vec<crate::models::OutboxItem>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT id, req_json, created_at FROM outbox ORDER BY created_at ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let req_json: String = row.get(1)?;
            let created_at: i64 = row.get(2)?;
            Ok((id, req_json, created_at))
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok((id, req_json, created_at)) = r {
            if let Ok(req) = serde_json::from_str(&req_json) {
                out.push(crate::models::OutboxItem { id, req, created_at });
            }
        }
    }
    Ok(out)
}

pub fn enqueue_outbox(item: &crate::models::OutboxItem) -> Result<(), String> {
    let conn = init_db()?;
    let json = serde_json::to_string(&item.req).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR REPLACE INTO outbox (id, req_json, created_at) VALUES (?1, ?2, ?3)",
        params![item.id, json, item.created_at],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn remove_outbox(id: &str) -> Result<(), String> {
    let conn = init_db()?;
    conn.execute("DELETE FROM outbox WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_scheduled() -> Result<Vec<crate::models::ScheduledItem>, String> {
    let conn = init_db()?;
    let mut stmt = conn
        .prepare("SELECT id, req_json, scheduled_at, created_at FROM scheduled_emails ORDER BY scheduled_at ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let req_json: String = row.get(1)?;
            let scheduled_at: i64 = row.get(2)?;
            let created_at: i64 = row.get(3)?;
            Ok((id, req_json, scheduled_at, created_at))
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows.flatten() {
        if let Ok(req) = serde_json::from_str::<crate::models::SendEmailRequest>(&r.1) {
            out.push(crate::models::ScheduledItem {
                id: r.0,
                req,
                scheduled_at: r.2,
                created_at: r.3,
            });
        }
    }
    Ok(out)
}

pub fn enqueue_scheduled(item: &crate::models::ScheduledItem) -> Result<(), String> {
    let conn = init_db()?;
    let json = serde_json::to_string(&item.req).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR REPLACE INTO scheduled_emails (id, req_json, scheduled_at, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![item.id, json, item.scheduled_at, item.created_at],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn remove_scheduled(id: &str) -> Result<(), String> {
    let conn = init_db()?;
    conn.execute("DELETE FROM scheduled_emails WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}


