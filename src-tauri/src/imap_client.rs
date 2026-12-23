use crate::models::{AccountConfig, AttachmentData, AttachmentMeta, EmailFlagState, EmailRecord, IncrementalSyncResult, LabelInfo};
use imap::Authenticator;
use mailparse::{parse_mail, MailHeaderMap};
use native_tls::TlsStream;
use std::net::TcpStream;

struct XOAuth2 {
    user: String,
    access_token: String,
}

impl Authenticator for XOAuth2 {
    type Response = String;
    fn process(&self, _data: &[u8]) -> Self::Response {
        format!("user={}\x01auth=Bearer {}\x01\x01", self.user, self.access_token)
    }
}

pub type ImapSession = imap::Session<TlsStream<TcpStream>>;

pub fn connect_imap(cfg: &AccountConfig) -> Result<ImapSession, String> {
    if cfg.gmail_email.trim().is_empty() {
        return Err("Falta configurar el correo IMAP.".to_string());
    }
    let host = if cfg.imap_host.trim().is_empty() {
        "imap.gmail.com"
    } else {
        cfg.imap_host.trim()
    };
    let port = if cfg.imap_port == 0 { 993 } else { cfg.imap_port };
    let tls = native_tls::TlsConnector::builder()
        .build()
        .map_err(|e| format!("Error TLS: {e}"))?;
    let client = if port == 143 {
        imap::connect_starttls((host, port), host, &tls)
            .map_err(|e| format!("No se pudo conectar (STARTTLS) a {host}:{port}: {e}"))?
    } else {
        imap::connect((host, port), host, &tls)
            .map_err(|e| format!("No se pudo conectar (SSL/TLS) a {host}:{port}: {e}"))?
    };

    let is_gmail = host.contains("gmail.com");
    if is_gmail && cfg.auth_mode == "oauth2" && (!cfg.oauth_access_token.is_empty() || !cfg.oauth_refresh_token.is_empty()) {
        let mut active_token = cfg.oauth_access_token.clone();
        if active_token.is_empty() && !cfg.oauth_refresh_token.is_empty() && !cfg.oauth_client_id.is_empty() {
            let mut refreshed_cfg = cfg.clone();
            if let Ok(true) = crate::oauth::refresh_access_token_blocking(&mut refreshed_cfg) {
                active_token = refreshed_cfg.oauth_access_token;
            }
        }
        if !active_token.is_empty() {
            let auth = XOAuth2 {
                user: cfg.gmail_email.clone(),
                access_token: active_token,
            };
            match client.authenticate("XOAUTH2", &auth) {
                Ok(sess) => return Ok(sess),
                Err((e, _)) => {
                    if !cfg.oauth_refresh_token.is_empty() && !cfg.oauth_client_id.is_empty() {
                        let mut refreshed_cfg = cfg.clone();
                        if let Ok(true) = crate::oauth::refresh_access_token_blocking(&mut refreshed_cfg) {
                            if let Ok(client_refreshed) = if port == 143 {
                                imap::connect_starttls((host, port), host, &tls)
                            } else {
                                imap::connect((host, port), host, &tls)
                            } {
                                let auth2 = XOAuth2 {
                                    user: refreshed_cfg.gmail_email.clone(),
                                    access_token: refreshed_cfg.oauth_access_token.clone(),
                                };
                                if let Ok(sess) = client_refreshed.authenticate("XOAUTH2", &auth2) {
                                    return Ok(sess);
                                }
                            }
                        }
                    }
                    if cfg.app_password.trim().is_empty() {
                        return Err(format!("Error OAuth2 IMAP: {e}"));
                    }
                    // Fallback automático a contraseña de aplicación / contraseña IMAP
                    let client2 = imap::connect((host, port), host, &tls)
                        .map_err(|e2| format!("Error reconectando IMAP: {e2}"))?;
                    let clean_pass: String = cfg.app_password.chars().filter(|c| !c.is_whitespace()).collect();
                    return client2
                        .login(&cfg.gmail_email, &clean_pass)
                        .map_err(|(e2, _)| format!("Error IMAP (OAuth2 y AppPassword): {e2}"));
                }
            }
        }
    }

    if cfg.app_password.trim().is_empty() {
        return Err("Falta la contraseña de aplicación de Gmail o iniciar sesión con Google.".to_string());
    }
    let clean_pass: String = cfg.app_password.chars().filter(|c| !c.is_whitespace()).collect();
    client
        .login(&cfg.gmail_email, &clean_pass)
        .map_err(|(e, _)| format!("Error de login IMAP Gmail: {e}"))
}

pub fn resolve_imap_folder(session: &mut ImapSession, folder: &str) -> Result<String, String> {
    match folder {
        "inbox" => return Ok("INBOX".to_string()),
        "sent" | "drafts" | "trash" | "archived" | "starred" | "spam" => {}
        other => return Ok(other.to_string()),
    }

    if let Ok(list) = session.list(Some(""), Some("*")) {
        if folder == "archived" {
            for item in list.iter() {
                let is_no_select = item.attributes().iter().any(|a| {
                    matches!(a, imap::types::NameAttribute::NoSelect)
                        || format!("{a:?}").to_lowercase().contains("noselect")
                });
                if !is_no_select && item.name().eq_ignore_ascii_case("archivados") {
                    return Ok(item.name().to_string());
                }
            }
        }
        // Pasada 1: priorizar atributos IMAP oficiales (\Sent, \Drafts, \Trash, \All, \Flagged, \Junk)
        // para que ninguna etiqueta personalizada (ej. "Clientes Enviados") pise la carpeta oficial de Gmail.
        for item in list.iter() {
            let is_no_select = item.attributes().iter().any(|a| {
                matches!(a, imap::types::NameAttribute::NoSelect)
                    || format!("{a:?}").to_lowercase().contains("noselect")
            });
            if is_no_select {
                continue;
            }
            let attrs: Vec<String> = item
                .attributes()
                .iter()
                .map(|a| format!("{a:?}").to_lowercase())
                .collect();
            let name = item.name().to_string();
            let lower = name.to_lowercase();
            let matched_attr = match folder {
                "sent" => attrs.iter().any(|a| a.contains("sent")),
                "drafts" => attrs.iter().any(|a| a.contains("drafts")),
                "trash" => attrs.iter().any(|a| a.contains("trash")),
                "archived" => lower == "archivados" || attrs.iter().any(|a| a.contains("all")),
                "starred" => attrs.iter().any(|a| a.contains("flagged")),
                "spam" => attrs.iter().any(|a| a.contains("junk") || a.contains("spam")),
                _ => false,
            };
            if matched_attr {
                return Ok(name);
            }
        }
        // Pasada 2: fallback por nombre de carpeta
        for item in list.iter() {
            let is_no_select = item.attributes().iter().any(|a| {
                matches!(a, imap::types::NameAttribute::NoSelect)
                    || format!("{a:?}").to_lowercase().contains("noselect")
            });
            if is_no_select {
                continue;
            }
            let name = item.name().to_string();
            let lower = name.to_lowercase();
            let matched_name = match folder {
                "sent" => lower.ends_with("enviados") || lower.ends_with("sent mail") || lower == "sent",
                "drafts" => lower.ends_with("borradores") || lower.ends_with("drafts"),
                "trash" => lower.ends_with("papelera") || lower.ends_with("trash"),
                "archived" => lower.ends_with("todos") || lower.ends_with("all mail") || lower.ends_with("todos los mensajes"),
                "starred" => lower.ends_with("destacados") || lower.ends_with("starred"),
                "spam" => lower.ends_with("spam") || lower.ends_with("junk") || lower.ends_with("correo no deseado") || lower.ends_with("correo electrónico no deseado"),
                _ => false,
            };
            if matched_name {
                return Ok(name);
            }
        }
    }

    let friendly = match folder {
        "sent" => "Enviados",
        "drafts" => "Borradores",
        "trash" => "Papelera",
        "archived" => "Todos / Archivados",
        "starred" => "Destacados",
        "spam" => "Spam",
        other => other,
    };
    Err(format!("La carpeta '{friendly}' está oculta para IMAP en tu cuenta de Gmail (Ajustes de Gmail > Reenvío y correo POP/IMAP > Mostrar en IMAP)."))
}

pub fn list_labels(cfg: &AccountConfig) -> Result<Vec<LabelInfo>, String> {
    let mut session = connect_imap(cfg)?;
    let list = session
        .list(Some(""), Some("*"))
        .map_err(|e| format!("Error listando etiquetas: {e}"))?;
    let palette = ["#10b981", "#3b82f6", "#8b5cf6", "#ef4444", "#14b8a6", "#f59e0b"];
    let mut out = Vec::new();
    for (idx, name) in list.iter().enumerate() {
        let n = name.name().to_string();
        if n.starts_with("[Gmail]") || n.eq_ignore_ascii_case("INBOX") {
            continue;
        }
        let is_no_select = name.attributes().iter().any(|a| {
            matches!(a, imap::types::NameAttribute::NoSelect)
                || format!("{a:?}").to_lowercase().contains("noselect")
        });
        if is_no_select {
            continue;
        }
        let is_system_attr = name.attributes().iter().any(|a| {
            let s = format!("{a:?}").to_lowercase();
            s.contains("sent")
                || s.contains("drafts")
                || s.contains("trash")
                || s.contains("junk")
                || s.contains("spam")
                || s.contains("archive")
                || s.contains("flagged")
                || s.contains("all")
        });
        if is_system_attr {
            continue;
        }
        let decoded = decode_mutf7(&n);
        let stripped = decoded
            .strip_prefix("INBOX.")
            .or_else(|| decoded.strip_prefix("INBOX/"))
            .or_else(|| decoded.strip_prefix("inbox."))
            .or_else(|| decoded.strip_prefix("inbox/"))
            .unwrap_or(&decoded)
            .to_string();
        let low = stripped.trim().to_lowercase();
        if matches!(
            low.as_str(),
            "sent"
                | "sent mail"
                | "sent messages"
                | "sent items"
                | "enviados"
                | "drafts"
                | "borradores"
                | "trash"
                | "deleted"
                | "deleted items"
                | "deleted messages"
                | "papelera"
                | "junk"
                | "spam"
                | "correo no deseado"
                | "archive"
                | "archivados"
                | "all mail"
                | "todos"
        ) {
            continue;
        }
        out.push(LabelInfo {
            id: n.clone(),
            name: stripped,
            color: palette[idx % palette.len()].to_string(),
            synced: true,
        });
    }
    let _ = session.logout();
    Ok(out)
}

fn decode_mutf7(input: &str) -> String {
    use base64::Engine;
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '&' {
            let mut b64 = String::new();
            while let Some(&nc) = chars.peek() {
                chars.next();
                if nc == '-' {
                    break;
                }
                b64.push(if nc == ',' { '/' } else { nc });
            }
            if b64.is_empty() {
                out.push('&');
            } else {
                while b64.len() % 4 != 0 {
                    b64.push('=');
                }
                if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(&b64) {
                    let utf16: Vec<u16> = bytes
                        .chunks_exact(2)
                        .map(|ch| u16::from_be_bytes([ch[0], ch[1]]))
                        .collect();
                    if let Ok(s) = String::from_utf16(&utf16) {
                        out.push_str(&s);
                    }
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

pub fn create_label(cfg: &AccountConfig, label_name: &str) -> Result<(), String> {
    let mut session = connect_imap(cfg)?;
    session
        .create(label_name)
        .map_err(|e| format!("No se pudo crear la etiqueta '{label_name}' en Gmail: {e}"))?;
    let _ = session.logout();
    Ok(())
}

pub fn rename_label(cfg: &AccountConfig, old_name: &str, new_name: &str) -> Result<(), String> {
    let mut session = connect_imap(cfg)?;
    session
        .rename(old_name, new_name)
        .map_err(|e| format!("No se pudo renombrar la etiqueta '{old_name}': {e}"))?;
    let _ = session.logout();
    Ok(())
}

pub fn delete_label(cfg: &AccountConfig, label_name: &str) -> Result<(), String> {
    let mut session = connect_imap(cfg)?;
    session
        .delete(label_name)
        .map_err(|e| format!("No se pudo eliminar la etiqueta '{label_name}': {e}"))?;
    let _ = session.logout();
    Ok(())
}

fn quote_imap_mailbox(name: &str) -> String {
    if name.starts_with('"') && name.ends_with('"') {
        name.to_string()
    } else {
        let escaped = name.replace('\\', "\\\\").replace('"', "\\\"");
        format!("\"{escaped}\"")
    }
}

pub fn move_email_to_label(
    cfg: &AccountConfig,
    source_folder: &str,
    uid: u32,
    target_label: &str,
) -> Result<(), String> {
    move_emails_to_label_batch(cfg, source_folder, &[uid], target_label)
}

pub fn move_emails_to_label_batch(
    cfg: &AccountConfig,
    source_folder: &str,
    uids: &[u32],
    target_label: &str,
) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, source_folder)?;
    let target_key = if target_label.eq_ignore_ascii_case("inbox") {
        "INBOX"
    } else {
        target_label
    };
    let target = resolve_imap_folder(&mut session, target_key).unwrap_or_else(|_| target_key.to_string());
    if resolved.eq_ignore_ascii_case(&target) {
        let _ = session.logout();
        return Ok(());
    }
    let quoted_target = quote_imap_mailbox(&target);
    session
        .select(&resolved)
        .map_err(|e| format!("Error seleccionando '{resolved}': {e}"))?;
    for chunk in uids.chunks(100) {
        let uid_list = chunk.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
        session
            .uid_copy(&uid_list, &quoted_target)
            .map_err(|e| format!("Error copiando a '{target}': {e}"))?;
        session
            .uid_store(&uid_list, "+FLAGS (\\Deleted)")
            .map_err(|e| format!("Error quitando de '{resolved}': {e}"))?;
    }
    session
        .expunge()
        .map_err(|e| format!("Error en expunge: {e}"))?;
    let _ = session.logout();
    Ok(())
}

pub fn archive_email(cfg: &AccountConfig, source_folder: &str, uid: u32) -> Result<(), String> {
    archive_emails_batch(cfg, source_folder, &[uid])
}

pub fn archive_emails_batch(cfg: &AccountConfig, source_folder: &str, uids: &[u32]) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, source_folder)?;
    let existing_archivados = session
        .list(Some(""), Some("Archivados"))
        .ok()
        .and_then(|l| l.iter().next().map(|i| i.name().to_string()));
    let archive_target = if let Some(name) = existing_archivados {
        name
    } else {
        let _ = session.create("Archivados");
        "Archivados".to_string()
    };
    let quoted_archive = quote_imap_mailbox(&archive_target);
    session
        .select(&resolved)
        .map_err(|e| format!("Error seleccionando '{resolved}': {e}"))?;
    let uid_list = uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
    if !resolved.eq_ignore_ascii_case(&archive_target) {
        session
            .uid_copy(&uid_list, &quoted_archive)
            .map_err(|e| format!("Error copiando a '{archive_target}': {e}"))?;
        session
            .uid_store(&uid_list, "+FLAGS (\\Deleted)")
            .map_err(|e| format!("Error archivando correo(s): {e}"))?;
        session.expunge().map_err(|e| e.to_string())?;
    }
    let _ = session.logout();
    Ok(())
}

pub fn delete_email(cfg: &AccountConfig, source_folder: &str, uid: u32) -> Result<(), String> {
    delete_emails_batch(cfg, source_folder, &[uid])
}

pub fn delete_emails_batch(cfg: &AccountConfig, source_folder: &str, uids: &[u32]) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, source_folder)?;
    let trash_folder = resolve_imap_folder(&mut session, "trash").ok();
    session
        .select(&resolved)
        .map_err(|e| format!("Error seleccionando '{resolved}': {e}"))?;
    let is_already_trash = source_folder == "trash"
        || trash_folder.as_deref() == Some(resolved.as_str());
    for chunk in uids.chunks(100) {
        let uid_list = chunk.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
        if !is_already_trash {
            if let Some(ref tf) = trash_folder {
                let _ = session.uid_copy(&uid_list, &quote_imap_mailbox(tf));
            } else if session.uid_copy(&uid_list, &quote_imap_mailbox("[Gmail]/Papelera")).is_err() {
                let _ = session.uid_copy(&uid_list, &quote_imap_mailbox("[Gmail]/Trash"));
            }
        }
        session
            .uid_store(&uid_list, "+FLAGS (\\Deleted)")
            .map_err(|e| e.to_string())?;
    }
    session.expunge().map_err(|e| e.to_string())?;
    let _ = session.logout();
    Ok(())
}

pub fn set_unread(
    cfg: &AccountConfig,
    folder: &str,
    uid: u32,
    unread: bool,
) -> Result<(), String> {
    set_unread_batch(cfg, folder, &[uid], unread)
}

pub fn set_unread_batch(
    cfg: &AccountConfig,
    folder: &str,
    uids: &[u32],
    unread: bool,
) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    session.select(&resolved).map_err(|e| e.to_string())?;
    let uid_list = uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
    let flag_cmd = if unread { "-FLAGS (\\Seen)" } else { "+FLAGS (\\Seen)" };
    session
        .uid_store(&uid_list, flag_cmd)
        .map_err(|e| e.to_string())?;
    let _ = session.logout();
    Ok(())
}

pub fn set_starred(
    cfg: &AccountConfig,
    folder: &str,
    uid: u32,
    starred: bool,
) -> Result<(), String> {
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    session.select(&resolved).map_err(|e| e.to_string())?;
    let flag_cmd = if starred { "+FLAGS (\\Flagged)" } else { "-FLAGS (\\Flagged)" };
    session
        .uid_store(uid.to_string(), flag_cmd)
        .map_err(|e| e.to_string())?;
    let _ = session.logout();
    Ok(())
}

pub fn append_to_sent(cfg: &AccountConfig, raw_rfc822: &[u8]) -> Result<(), String> {
    let mut session = connect_imap(cfg)?;
    let mut candidates: Vec<String> = Vec::new();
    if let Ok(resolved) = resolve_imap_folder(&mut session, "sent") {
        candidates.push(resolved);
    }
    for fallback in ["[Gmail]/Enviados", "[Gmail]/Sent Mail", "Sent"] {
        if !candidates.iter().any(|c| c == fallback) {
            candidates.push(fallback.to_string());
        }
    }
    let mut last_err = String::new();
    for folder in candidates {
        match session.append_with_flags(&folder, raw_rfc822, &[imap::types::Flag::Seen]) {
            Ok(_) => {
                let _ = session.logout();
                return Ok(());
            }
            Err(e) => last_err = e.to_string(),
        }
    }
    let _ = session.logout();
    Err(format!("No se pudo guardar copia en Enviados: {last_err}"))
}

fn check_dangerous_extension(filename: &str) -> (bool, Option<String>) {
    let lower = filename.to_lowercase();
    let bad_exts = [".exe", ".bat", ".cmd", ".vbs", ".js", ".ps1", ".scr", ".lnk", ".iso"];
    for ext in bad_exts {
        if lower.ends_with(ext) {
            return (
                true,
                Some(format!("Extensión ejecutable peligrosa ({ext}) bloqueada por seguridad.")),
            );
        }
    }
    if lower.ends_with(".xlsm") || lower.ends_with(".docm") {
        return (
            true,
            Some("Documento de Office con Macros habilitadas (.xlsm/.docm).".to_string()),
        );
    }
    (false, None)
}

fn check_magic_bytes(filename: &str, bytes: &[u8]) -> Option<String> {
    let lower = filename.to_lowercase();
    if bytes.len() >= 2 && &bytes[0..2] == b"MZ" && !lower.ends_with(".exe") {
        return Some("Alerta Magic Bytes: el archivo dice ser documento pero es un ejecutable Win32 (MZ).".to_string());
    }
    if lower.ends_with(".pdf") && bytes.len() >= 4 && &bytes[0..4] != b"%PDF" {
        return Some("Alerta Magic Bytes: el archivo .pdf no tiene cabecera PDF válida.".to_string());
    }
    None
}

pub fn fetch_emails(
    cfg: &AccountConfig,
    folder: &str,
    limit: usize,
) -> Result<Vec<EmailRecord>, String> {
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    let mailbox = session
        .select(&resolved)
        .map_err(|e| format!("No se pudo abrir '{resolved}': {e}"))?;
    let total = mailbox.exists;
    if total == 0 {
        let _ = session.logout();
        return Ok(Vec::new());
    }
    let effective_limit = if limit == 0 { 5000 } else { limit };
    let start = if total as usize > effective_limit {
        total - (effective_limit as u32) + 1
    } else {
        1
    };

    let is_standard_folder = matches!(
        folder.to_lowercase().as_str(),
        "inbox" | "sent" | "drafts" | "trash" | "spam" | "archive" | "all"
    );
    let cutoff = if is_standard_folder && cfg.sync_days > 0 {
        Some(chrono::Utc::now().timestamp() - (cfg.sync_days as i64) * 86400)
    } else {
        None
    };

    const QUERY: &str = "(UID FLAGS BODYSTRUCTURE BODY.PEEK[HEADER] BODY.PEEK[TEXT]<0.2048>)";
    const CHUNK_SIZE: u32 = 25;
    let mut records = Vec::new();
    let mut cursor_end = total;

    while cursor_end >= start {
        let cursor_start = if cursor_end >= start + CHUNK_SIZE - 1 {
            cursor_end - CHUNK_SIZE + 1
        } else {
            start
        };
        let seq_range = format!("{cursor_start}:{cursor_end}");
        let mut chunk_msgs = session.fetch(&seq_range, QUERY);

        if chunk_msgs.is_err() {
            // Reconnect once if Gmail dropped the connection mid-stream (Connection Lost)
            let _ = session.logout();
            if let Ok(mut new_sess) = connect_imap(cfg) {
                if new_sess.select(&resolved).is_ok() {
                    session = new_sess;
                    chunk_msgs = session.fetch(&seq_range, QUERY);
                }
            }
        }

        let mut chunk_records = Vec::new();
        match chunk_msgs {
            Ok(messages) => {
                for msg in messages.iter() {
                    if let Some(rec) = parse_fetched_message(msg, folder) {
                        chunk_records.push(rec);
                    }
                }
            }
            Err(e) => {
                // If even a 25-message chunk fails, fallback to 5-message sub-chunks so one bad/huge message doesn't break the folder
                let mut sub_end = cursor_end;
                let mut any_ok = false;
                while sub_end >= cursor_start {
                    let sub_start = if sub_end >= cursor_start + 4 { sub_end - 4 } else { cursor_start };
                    let sub_range = format!("{sub_start}:{sub_end}");
                    let mut sub_res = session.fetch(&sub_range, QUERY);
                    if sub_res.is_err() {
                        let _ = session.logout();
                        if let Ok(mut new_sess) = connect_imap(cfg) {
                            if new_sess.select(&resolved).is_ok() {
                                session = new_sess;
                                sub_res = session.fetch(&sub_range, QUERY);
                            }
                        }
                    }
                    if let Ok(sub_msgs) = sub_res {
                        any_ok = true;
                        for msg in sub_msgs.iter() {
                            if let Some(rec) = parse_fetched_message(msg, folder) {
                                chunk_records.push(rec);
                            }
                        }
                    }
                    if sub_start <= 1 || sub_start <= cursor_start {
                        break;
                    }
                    sub_end = sub_start - 1;
                }
                if !any_ok {
                    return Err(format!("Error descargando correos: {e}"));
                }
            }
        }

        let allow_early_stop = matches!(folder.to_lowercase().as_str(), "inbox" | "sent");
        let all_older_than_margin = allow_early_stop
            && cutoff.map_or(false, |c| {
                !chunk_records.is_empty()
                    && chunk_records
                        .iter()
                        .all(|r| r.timestamp > 0 && r.timestamp < c - 7 * 86400)
            });

        records.extend(chunk_records);

        if all_older_than_margin || cursor_start <= 1 || cursor_start <= start {
            break;
        }
        cursor_end = cursor_start - 1;
    }

    if let Some(c) = cutoff {
        records.retain(|r| r.timestamp == 0 || r.timestamp >= c);
    }
    records.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));
    let _ = session.logout();
    Ok(records)
}

fn parse_fetched_message(msg: &imap::types::Fetch, folder: &str) -> Option<EmailRecord> {
    let uid = msg.uid.unwrap_or(msg.message);
    let flags: Vec<String> = msg.flags().iter().map(|f| format!("{f:?}")).collect();
    let unread = !flags.iter().any(|f| f.contains("Seen"));
    let starred = flags.iter().any(|f| f.contains("Flagged"));
    let mut bs_atts = Vec::new();
    if let Some(bs) = msg.bodystructure() {
        extract_bodystructure_attachments(bs, &mut bs_atts);
    }

    let hdr = msg.header().unwrap_or_default();
    let txt = msg.text().unwrap_or_default();
    if hdr.is_empty() {
        return None;
    }
    let mut combined = Vec::with_capacity(hdr.len() + txt.len() + 4);
    combined.extend_from_slice(hdr);
    if !hdr.ends_with(b"\r\n\r\n") {
        combined.extend_from_slice(b"\r\n");
    }
    combined.extend_from_slice(txt);

    let parsed = parse_mail(&combined).ok()?;

    let from_raw = parsed.headers.get_first_value("From").unwrap_or_default();
    let (from_name, from_email) = parse_address(&from_raw);
    let to_email = parsed.headers.get_first_value("To").unwrap_or_default();
    let cc_email = parsed.headers.get_first_value("Cc").unwrap_or_default();
    let subject = parsed
        .headers
        .get_first_value("Subject")
        .unwrap_or_else(|| "(Sin asunto)".to_string());
    let date_raw = parsed.headers.get_first_value("Date").unwrap_or_default();
    let auth_res = parsed
        .headers
        .get_first_value("Authentication-Results")
        .unwrap_or_default()
        .to_lowercase();

    let mut phishing_reasons = Vec::new();
    if auth_res.contains("spf=fail") || auth_res.contains("spf=softfail") {
        phishing_reasons.push("Falló verificación SPF del dominio remitente".to_string());
    }
    if auth_res.contains("dkim=fail") {
        phishing_reasons.push("Falló firma digital DKIM".to_string());
    }
    if auth_res.contains("dmarc=fail") {
        phishing_reasons.push("Falló política DMARC".to_string());
    }

    let mut body_text = String::new();
    let mut body_html = String::new();
    let mut attachments = Vec::new();
    extract_parts(&parsed, &mut body_text, &mut body_html, &mut attachments, &mut Vec::new());

    if body_text.is_empty() && !body_html.is_empty() {
        body_text = strip_html_tags(&body_html);
    }
    let snippet: String = body_text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(120).collect();

    let ts = mailparse::dateparse(&date_raw).unwrap_or(0);
    let date_display = chrono::DateTime::from_timestamp(ts, 0)
        .map(|dt| dt.format("%d %b %Y").to_string())
        .unwrap_or_else(|| date_raw.chars().take(12).collect());

    if attachments.is_empty() && !bs_atts.is_empty() {
        attachments = bs_atts;
    }
    let has_att = !attachments.is_empty();

    Some(EmailRecord {
        uid,
        folder: folder.to_string(),
        labels: Vec::new(),
        from_name,
        from_email,
        to_email,
        cc_email,
        subject,
        snippet,
        body_text,
        body_html: String::new(),
        date_display,
        timestamp: ts,
        unread,
        starred,
        phishing_alert: !phishing_reasons.is_empty(),
        phishing_reasons,
        attachments,
        has_attachments: has_att,
        is_full: false,
    })
}

pub fn fetch_inbox_incremental(
    cfg: &AccountConfig,
    known_max_uid: u32,
    recent_uids: &[u32],
) -> Result<IncrementalSyncResult, String> {
    fetch_folder_incremental(cfg, "inbox", known_max_uid, recent_uids)
}

pub fn fetch_folder_incremental(
    cfg: &AccountConfig,
    folder: &str,
    known_max_uid: u32,
    recent_uids: &[u32],
) -> Result<IncrementalSyncResult, String> {
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    let mailbox = session
        .select(&resolved)
        .map_err(|e| format!("No se pudo abrir '{resolved}': {e}"))?;

    let mut new_emails = Vec::new();
    if mailbox.exists > 0 {
        if known_max_uid > 0 {
            let query = format!("UID {}:*", known_max_uid.saturating_add(1));
            if let Ok(uids) = session.uid_search(&query) {
                let mut new_uids: Vec<u32> = uids.into_iter().filter(|&u| u > known_max_uid).collect();
                new_uids.sort_unstable();
                if !new_uids.is_empty() {
                    let uid_list = new_uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
                    if let Ok(msgs) = session.uid_fetch(
                        uid_list,
                        "(UID FLAGS BODYSTRUCTURE BODY.PEEK[HEADER] BODY.PEEK[TEXT]<0.2048>)",
                    ) {
                        for msg in msgs.iter() {
                            if let Some(rec) = parse_fetched_message(msg, folder) {
                                new_emails.push(rec);
                            }
                        }
                    }
                }
            }
        } else {
            let total = mailbox.exists;
            let start = if total > 30 { total - 29 } else { 1 };
            if let Ok(msgs) = session.fetch(
                format!("{start}:{total}"),
                "(UID FLAGS BODYSTRUCTURE BODY.PEEK[HEADER] BODY.PEEK[TEXT]<0.2048>)",
            ) {
                for msg in msgs.iter() {
                    if let Some(rec) = parse_fetched_message(msg, folder) {
                        new_emails.push(rec);
                    }
                }
            }
        }
    }
    new_emails.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));

    let mut updated_flags = Vec::new();
    let mut removed_uids = Vec::new();
    if !recent_uids.is_empty() {
        let check_slice: Vec<u32> = recent_uids.iter().copied().take(60).collect();
        let uid_list = check_slice.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
        if let Ok(msgs) = session.uid_fetch(uid_list, "(UID FLAGS)") {
            let mut seen = std::collections::HashSet::new();
            for msg in msgs.iter() {
                if let Some(uid) = msg.uid {
                    seen.insert(uid);
                    let flags: Vec<String> = msg.flags().iter().map(|f| format!("{f:?}")).collect();
                    updated_flags.push(EmailFlagState {
                        uid,
                        unread: !flags.iter().any(|f| f.contains("Seen")),
                        starred: flags.iter().any(|f| f.contains("Flagged")),
                    });
                }
            }
            for uid in check_slice {
                if !seen.contains(&uid) {
                    removed_uids.push(uid);
                }
            }
        }
    }

    let _ = session.logout();
    Ok(IncrementalSyncResult {
        new_emails,
        updated_flags,
        removed_uids,
    })
}

fn extract_bodystructure_attachments(
    bs: &imap_proto::types::BodyStructure,
    out: &mut Vec<AttachmentMeta>,
) {
    use imap_proto::types::BodyStructure;
    match bs {
        BodyStructure::Multipart { bodies, .. } => {
            for b in bodies {
                extract_bodystructure_attachments(b, out);
            }
        }
        BodyStructure::Basic { common, other, .. }
        | BodyStructure::Text { common, other, .. } => {
            let ty = common.ty.ty.to_lowercase();
            let sub = common.ty.subtype.to_lowercase();
            let ctype = format!("{ty}/{sub}");
            if sub.contains("pgp-signature") || sub.contains("pkcs7-signature") {
                return;
            }
            let disp_ty = common
                .disposition
                .as_ref()
                .map(|d| d.ty.to_lowercase())
                .unwrap_or_default();
            let disp_fname = common.disposition.as_ref().and_then(|d| {
                d.params.as_ref().and_then(|ps| {
                    ps.iter()
                        .find(|(k, _)| k.eq_ignore_ascii_case("filename") || k.to_lowercase().starts_with("filename*"))
                        .map(|(_, v)| v.trim().trim_matches('"').trim().to_string())
                })
            });
            let ctype_name = common.ty.params.as_ref().and_then(|ps| {
                ps.iter()
                    .find(|(k, _)| k.eq_ignore_ascii_case("name"))
                    .map(|(_, v)| v.trim().trim_matches('"').trim().to_string())
            });
            let is_att = disp_ty == "attachment"
                || (disp_ty != "inline"
                    && (disp_fname.is_some() || (ty == "application" && ctype_name.is_some())));
            if is_att {
                let raw_fname = disp_fname
                    .or(ctype_name)
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| format!("adjunto.{sub}"));
                let fname = decode_rfc2047(&raw_fname);
                let (is_danger, reason) = check_dangerous_extension(&fname);
                out.push(AttachmentMeta {
                    filename: fname,
                    content_type: ctype,
                    size_bytes: other.octets as usize,
                    is_dangerous: is_danger,
                    danger_reason: reason,
                });
            }
        }
        BodyStructure::Message { body, .. } => {
            extract_bodystructure_attachments(body, out);
        }
    }
}

fn extract_parts(
    part: &mailparse::ParsedMail,
    text_out: &mut String,
    html_out: &mut String,
    atts: &mut Vec<AttachmentMeta>,
    inline_cids: &mut Vec<(String, String, Vec<u8>, Option<String>)>,
) {
    let ctype = part.ctype.mimetype.to_lowercase();
    let disp = part.get_content_disposition();
    let filename = disp
        .params
        .get("filename")
        .or_else(|| part.ctype.params.get("name"))
        .or_else(|| {
            disp.params
                .iter()
                .find(|(k, _)| k.to_lowercase().starts_with("filename"))
                .map(|(_, v)| v)
        })
        .map(|s| s.trim().trim_matches('"').trim().to_string())
        .filter(|s| !s.is_empty());

    let is_explicit_att = disp.disposition == mailparse::DispositionType::Attachment;
    let cid_opt = part
        .headers
        .get_first_value("Content-ID")
        .map(|raw| raw.trim().trim_matches(|c| c == '<' || c == '>').to_string())
        .filter(|s| !s.is_empty());

    // Recolectar imágenes con Content-ID (tanto inline como las marcadas attachment por Outlook/ERPs)
    if ctype.starts_with("image/") {
        if let Some(ref cid) = cid_opt {
            if let Ok(raw_bytes) = part.get_body_raw() {
                let att_fname = if is_explicit_att { filename.clone() } else { None };
                inline_cids.push((cid.clone(), ctype.clone(), raw_bytes, att_fname));
            }
        }
    }

    if let Some(fname) = filename {
        // Si es inline con Content-ID y no vino explícita como attachment, no duplicarla como adjunto
        if ctype.starts_with("image/") && !is_explicit_att && cid_opt.is_some() {
            return;
        }
        let raw_bytes = part.get_body_raw().unwrap_or_default();
        let (mut is_danger, mut reason) = check_dangerous_extension(&fname);
        if let Some(mb_reason) = check_magic_bytes(&fname, &raw_bytes) {
            is_danger = true;
            reason = Some(mb_reason);
        }
        atts.push(AttachmentMeta {
            filename: fname,
            content_type: ctype,
            size_bytes: raw_bytes.len(),
            is_dangerous: is_danger,
            danger_reason: reason,
        });
        return;
    } else if is_explicit_att && !ctype.starts_with("multipart/") {
        let ext = ctype.split('/').nth(1).unwrap_or("bin");
        let fname = format!("adjunto.{ext}");
        let raw_bytes = part.get_body_raw().unwrap_or_default();
        atts.push(AttachmentMeta {
            filename: fname,
            content_type: ctype,
            size_bytes: raw_bytes.len(),
            is_dangerous: false,
            danger_reason: None,
        });
        return;
    }

    if part.subparts.is_empty() {
        if ctype == "text/plain" && text_out.is_empty() {
            if let Ok(t) = part.get_body() {
                *text_out = t;
            }
        } else if ctype == "text/html" {
            if let Ok(h) = part.get_body() {
                if html_out.is_empty() {
                    *html_out = h;
                } else if !h.trim().is_empty() {
                    html_out.push_str("<hr style=\"border:none;border-top:1px solid rgba(148,163,184,0.3);margin:14px 0;\"/>");
                    html_out.push_str(&h);
                }
            }
        }
    } else {
        for sub in &part.subparts {
            extract_parts(sub, text_out, html_out, atts, inline_cids);
        }
    }
}

fn parse_address(raw: &str) -> (String, String) {
    if let Some(idx) = raw.find('<') {
        let name = raw[..idx].trim().trim_matches('"').to_string();
        let email = raw[idx + 1..].trim_end_matches('>').trim().to_string();
        let final_name = if name.is_empty() { email.clone() } else { name };
        (final_name, email)
    } else {
        let e = raw.trim().to_string();
        (e.clone(), e)
    }
}

fn strip_html_tags(html: &str) -> String {
    let lower = html.to_lowercase();
    let mut clean = String::with_capacity(html.len());
    let mut i = 0;
    let bytes = html.as_bytes();
    while i < bytes.len() {
        if lower[i..].starts_with("<style") {
            if let Some(end) = lower[i..].find("</style>") {
                i += end + 8;
                continue;
            }
        }
        if lower[i..].starts_with("<script") {
            if let Some(end) = lower[i..].find("</script>") {
                i += end + 9;
                continue;
            }
        }
        if let Some(ch) = html[i..].chars().next() {
            clean.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }

    let mut out = String::with_capacity(clean.len());
    let mut in_tag = false;
    for ch in clean.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out
}

pub fn fetch_single_email(
    cfg: &AccountConfig,
    folder: &str,
    uid: u32,
) -> Result<EmailRecord, String> {
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    session
        .select(&resolved)
        .map_err(|e| format!("No se pudo abrir '{resolved}': {e}"))?;
    let messages = session
        .uid_fetch(uid.to_string(), "(UID FLAGS BODY.PEEK[])")
        .map_err(|e| format!("Error leyendo correo {uid}: {e}"))?;
    let msg = messages
        .iter()
        .next()
        .ok_or_else(|| "Correo no encontrado en el servidor".to_string())?;
    let flags: Vec<String> = msg.flags().iter().map(|f| format!("{f:?}")).collect();
    let unread = !flags.iter().any(|f| f.contains("Seen"));
    let starred = flags.iter().any(|f| f.contains("Flagged"));
    let raw = msg.body().ok_or_else(|| "Cuerpo vacío".to_string())?;
    let parsed = parse_mail(raw).map_err(|e| e.to_string())?;

    let from_raw = parsed.headers.get_first_value("From").unwrap_or_default();
    let (from_name, from_email) = parse_address(&from_raw);
    let to_email = parsed.headers.get_first_value("To").unwrap_or_default();
    let cc_email = parsed.headers.get_first_value("Cc").unwrap_or_default();
    let subject = parsed
        .headers
        .get_first_value("Subject")
        .unwrap_or_else(|| "(Sin asunto)".to_string());
    let date_raw = parsed.headers.get_first_value("Date").unwrap_or_default();
    let auth_res = parsed
        .headers
        .get_first_value("Authentication-Results")
        .unwrap_or_default()
        .to_lowercase();

    let mut phishing_reasons = Vec::new();
    if auth_res.contains("spf=fail") || auth_res.contains("spf=softfail") {
        phishing_reasons.push("Falló verificación SPF del dominio remitente".to_string());
    }
    if auth_res.contains("dkim=fail") {
        phishing_reasons.push("Falló firma digital DKIM".to_string());
    }
    if auth_res.contains("dmarc=fail") {
        phishing_reasons.push("Falló política DMARC".to_string());
    }

    let mut body_text = String::new();
    let mut body_html = String::new();
    let mut attachments = Vec::new();
    let mut inline_cids = Vec::new();
    extract_parts(&parsed, &mut body_text, &mut body_html, &mut attachments, &mut inline_cids);
    if !body_html.is_empty() && !inline_cids.is_empty() {
        use base64::Engine;
        let replace_ci = |haystack: &str, needle: &str, repl: &str| -> (String, bool) {
            let h_low = haystack.to_lowercase();
            let n_low = needle.to_lowercase();
            if n_low.is_empty() || !h_low.contains(&n_low) {
                return (haystack.to_string(), false);
            }
            let mut out = String::with_capacity(haystack.len());
            let mut pos = 0;
            while let Some(found) = h_low[pos..].find(&n_low) {
                let abs = pos + found;
                out.push_str(&haystack[pos..abs]);
                out.push_str(repl);
                pos = abs + n_low.len();
            }
            out.push_str(&haystack[pos..]);
            (out, true)
        };
        let html_low_check = body_html.to_lowercase();
        for (cid, mime, bytes, att_fname) in inline_cids {
            let cid_low = cid.to_lowercase();
            let cid_pct = cid.replace('@', "%40");
            let cid_pct_low = cid_pct.to_lowercase();
            if !html_low_check.contains(&format!("cid:{cid_low}"))
                && !html_low_check.contains(&format!("cid:{cid_pct_low}"))
            {
                continue;
            }
            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
            let data_uri = format!("data:{mime};base64,{b64}");
            let (next_html, matched1) = replace_ci(&body_html, &format!("cid:{cid}"), &data_uri);
            let (next_html2, matched2) = if cid_pct != cid {
                replace_ci(&next_html, &format!("cid:{cid_pct}"), &data_uri)
            } else {
                (next_html, false)
            };
            body_html = next_html2;
            if matched1 || matched2 {
                if let Some(fname) = att_fname {
                    if let Some(idx) = attachments.iter().position(|a| a.filename == fname) {
                        attachments.remove(idx);
                    }
                }
            }
        }
    }
    if body_text.is_empty() && !body_html.is_empty() {
        body_text = strip_html_tags(&body_html);
    }
    let snippet: String = body_text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(120)
        .collect();
    let ts = mailparse::dateparse(&date_raw).unwrap_or(0);
    let date_display = chrono::DateTime::from_timestamp(ts, 0)
        .map(|dt| dt.format("%d %b %Y").to_string())
        .unwrap_or_else(|| date_raw.chars().take(12).collect());
    let has_att = !attachments.is_empty();

    let _ = session.logout();
    Ok(EmailRecord {
        uid,
        folder: folder.to_string(),
        labels: Vec::new(),
        from_name,
        from_email,
        to_email,
        cc_email,
        subject,
        snippet,
        body_text,
        body_html,
        date_display,
        timestamp: ts,
        unread,
        starred,
        phishing_alert: !phishing_reasons.is_empty(),
        phishing_reasons,
        attachments,
        has_attachments: has_att,
        is_full: true,
    })
}

fn decode_rfc2047(s: &str) -> String {
    let trimmed = s.trim().trim_matches('"').trim();
    if !trimmed.contains("=?") {
        return trimmed.to_string();
    }
    let fake_hdr = format!("X-Name: {trimmed}\r\n");
    if let Ok((hdr, _)) = mailparse::parse_header(fake_hdr.as_bytes()) {
        return hdr.get_value().trim().trim_matches('"').trim().to_string();
    }
    trimmed.to_string()
}

fn find_attachment_bytes(part: &mailparse::ParsedMail, target_filename: &str) -> Option<(String, Vec<u8>)> {
    let disp = part.get_content_disposition();
    let ctype = part.ctype.mimetype.to_lowercase();
    let clean_target = decode_rfc2047(target_filename);
    let candidates = [
        disp.params.get("filename"),
        part.ctype.params.get("name"),
    ];
    for cand in candidates.into_iter().flatten() {
        let clean_cand = decode_rfc2047(cand);
        if clean_cand == clean_target || clean_cand.eq_ignore_ascii_case(&clean_target) {
            if let Ok(raw) = part.get_body_raw() {
                return Some((ctype, raw));
            }
        }
    }
    for sub in &part.subparts {
        if let Some(found) = find_attachment_bytes(sub, target_filename) {
            return Some(found);
        }
    }
    None
}

pub fn fetch_attachment_data(
    cfg: &AccountConfig,
    folder: &str,
    uid: u32,
    filename: &str,
) -> Result<AttachmentData, String> {
    use base64::Engine;
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    session
        .select(&resolved)
        .map_err(|e| format!("No se pudo abrir '{resolved}': {e}"))?;
    let messages = session
        .uid_fetch(uid.to_string(), "(UID BODY.PEEK[])")
        .map_err(|e| format!("Error leyendo correo {uid}: {e}"))?;
    let msg = messages
        .iter()
        .next()
        .ok_or_else(|| "Correo no encontrado en el servidor".to_string())?;
    let raw = msg.body().ok_or_else(|| "Cuerpo vacío".to_string())?;
    let parsed = parse_mail(raw).map_err(|e| e.to_string())?;
    let (content_type, bytes) = find_attachment_bytes(&parsed, filename)
        .ok_or_else(|| format!("Adjunto '{filename}' no encontrado"))?;
    let size_bytes = bytes.len();
    let base64_data = base64::engine::general_purpose::STANDARD.encode(&bytes);
    let _ = session.logout();
    Ok(AttachmentData {
        filename: filename.to_string(),
        content_type,
        base64_data,
        size_bytes,
    })
}

pub fn fetch_attachments_batch(
    cfg: &AccountConfig,
    folder: &str,
    grouped: &[(u32, Vec<String>)],
) -> Result<Vec<(u32, AttachmentData)>, String> {
    use base64::Engine;
    if grouped.is_empty() {
        return Ok(Vec::new());
    }
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    session
        .select(&resolved)
        .map_err(|e| format!("No se pudo abrir '{resolved}': {e}"))?;

    let mut results = Vec::new();
    for (uid, filenames) in grouped {
        let messages = match session.uid_fetch(uid.to_string(), "(UID BODY.PEEK[])") {
            Ok(m) => m,
            Err(_) => continue,
        };
        let Some(msg) = messages.iter().next() else { continue };
        let Some(raw) = msg.body() else { continue };
        let Ok(parsed) = parse_mail(raw) else { continue };
        for fname in filenames {
            if let Some((content_type, bytes)) = find_attachment_bytes(&parsed, fname) {
                let size_bytes = bytes.len();
                let base64_data = base64::engine::general_purpose::STANDARD.encode(&bytes);
                let data = AttachmentData {
                    filename: fname.clone(),
                    content_type,
                    base64_data,
                    size_bytes,
                };
                crate::db::save_cached_attachment(folder, *uid, &data);
                results.push((*uid, data));
            }
        }
    }
    let _ = session.logout();
    Ok(results)
}

pub fn extract_contacts_from_sent(
    cfg: &AccountConfig,
    limit: usize,
) -> Result<Vec<crate::models::ContactInfo>, String> {
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, "sent")?;
    let mailbox = session
        .select(&resolved)
        .map_err(|e| format!("No se pudo abrir '{resolved}': {e}"))?;
    let total = mailbox.exists;
    if total == 0 {
        let _ = session.logout();
        return Ok(Vec::new());
    }
    let start = if total as usize > limit {
        total - (limit as u32) + 1
    } else {
        1
    };
    let seq_range = format!("{start}:{total}");
    let messages = session
        .fetch(seq_range, "(BODY.PEEK[HEADER.FIELDS (TO CC)])")
        .map_err(|e| format!("Error leyendo cabeceras de Enviados: {e}"))?;

    let mut map: std::collections::HashMap<String, crate::models::ContactInfo> =
        std::collections::HashMap::new();

    for msg in messages.iter() {
        let hdr = msg.header().unwrap_or_default();
        if hdr.is_empty() {
            continue;
        }
        if let Ok(parsed) = parse_mail(hdr) {
            for hname in ["To", "Cc"] {
                if let Some(raw_val) = parsed.headers.get_first_value(hname) {
                    if let Ok(addrs) = mailparse::addrparse(&raw_val) {
                        for addr in addrs.iter() {
                            match addr {
                                mailparse::MailAddr::Single(s) => {
                                    let email = s.addr.trim().to_lowercase();
                                    if email.contains('@') {
                                        let name = s
                                            .display_name
                                            .clone()
                                            .filter(|n| !n.trim().is_empty())
                                            .unwrap_or_else(|| email.clone());
                                        map.entry(email.clone()).or_insert(crate::models::ContactInfo {
                                            name,
                                            email,
                                            role: "Enviado reciente".to_string(),
                                        });
                                    }
                                }
                                mailparse::MailAddr::Group(g) => {
                                    for s in &g.addrs {
                                        let email = s.addr.trim().to_lowercase();
                                        if email.contains('@') {
                                            let name = s
                                                .display_name
                                                .clone()
                                                .filter(|n| !n.trim().is_empty())
                                                .unwrap_or_else(|| email.clone());
                                            map.entry(email.clone()).or_insert(crate::models::ContactInfo {
                                                name,
                                                email,
                                                role: "Enviado reciente".to_string(),
                                            });
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let _ = session.logout();
    Ok(map.into_values().collect())
}

pub fn fetch_imap_quota(cfg: &AccountConfig) -> Result<crate::models::QuotaInfo, String> {
    let mut session = connect_imap(cfg)?;
    let raw = session
        .run_command_and_read_response("GETQUOTAROOT \"INBOX\"")
        .map_err(|e| format!("Error consultando cuota IMAP: {e}"))?;
    let _ = session.logout();
    let text = String::from_utf8_lossy(&raw);
    let upper = text.to_uppercase();
    if let Some(pos) = upper.find("STORAGE") {
        let rest = &text[pos + "STORAGE".len()..];
        let nums: Vec<u64> = rest
            .split(|c: char| !c.is_ascii_digit())
            .filter(|s| !s.is_empty())
            .filter_map(|s| s.parse::<u64>().ok())
            .take(2)
            .collect();
        if nums.len() >= 2 {
            return Ok(crate::models::QuotaInfo {
                used_kb: nums[0],
                limit_kb: nums[1],
            });
        }
    }
    Err("El servidor no informó la cuota de almacenamiento".to_string())
}

pub fn append_to_label(
    cfg: &AccountConfig,
    label_folder: &str,
    raw_rfc822: &[u8],
) -> Result<(), String> {
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, label_folder)?;
    session
        .append_with_flags(&resolved, raw_rfc822, &[imap::types::Flag::Seen])
        .map_err(|e| format!("No se pudo etiquetar en '{resolved}': {e}"))?;
    let _ = session.logout();
    Ok(())
}

pub fn search_server_emails(
    cfg: &AccountConfig,
    folder: &str,
    query: &str,
    limit: usize,
) -> Result<Vec<EmailRecord>, String> {
    let q = query.trim().replace('\\', " ").replace('"', " ");
    let q = q.trim().to_string();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let mut session = connect_imap(cfg)?;
    let resolved = resolve_imap_folder(&mut session, folder)?;
    session
        .select(&resolved)
        .map_err(|e| format!("No se pudo abrir '{resolved}': {e}"))?;

    let is_gmail = {
        let host = cfg.imap_host.to_lowercase();
        host.contains("gmail") || host.contains("googlemail")
    };
    let imap_fallback = format!("OR (OR SUBJECT \"{q}\" FROM \"{q}\") TEXT \"{q}\"");

    // En Gmail, X-GM-RAW usa el motor de búsqueda de Gmail Web (incluye contenido de .xls, .xlsx, .pdf, .docx).
    // Si la consulta contiene guiones (ej. remito 0001-00007712), se envuelve en comillas escapadas para que Gmail no interprete '-' como exclusión.
    let uids_set = if is_gmail {
        let gm_term = if q.contains('-') {
            format!("\\\"{q}\\\"")
        } else {
            q.clone()
        };
        let gm_query = if gm_term.is_ascii() {
            format!("X-GM-RAW \"{gm_term}\"")
        } else {
            format!("CHARSET UTF-8 X-GM-RAW \"{gm_term}\"")
        };
        match session.uid_search(&gm_query) {
            Ok(set) => set,
            Err(_) => session
                .uid_search(&imap_fallback)
                .map_err(|e| format!("Error buscando en el servidor: {e}"))?,
        }
    } else {
        session
            .uid_search(&imap_fallback)
            .map_err(|e| format!("Error buscando en el servidor: {e}"))?
    };
    let mut uids: Vec<u32> = uids_set.into_iter().collect();
    uids.sort_unstable();
    let cap = if limit == 0 { 50 } else { limit };
    let target_uids: Vec<u32> = uids.into_iter().rev().take(cap).collect();
    if target_uids.is_empty() {
        let _ = session.logout();
        return Ok(Vec::new());
    }

    let mut records = Vec::new();
    const QUERY: &str = "(UID FLAGS BODYSTRUCTURE BODY.PEEK[HEADER] BODY.PEEK[TEXT]<0.2048>)";
    for chunk in target_uids.chunks(25) {
        let uid_list = chunk.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
        if let Ok(msgs) = session.uid_fetch(uid_list, QUERY) {
            for msg in msgs.iter() {
                if let Some(rec) = parse_fetched_message(msg, folder) {
                    records.push(rec);
                }
            }
        }
    }
    records.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));
    let _ = session.logout();
    Ok(records)
}

