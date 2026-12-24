use crate::models::{AccountConfig, SendEmailRequest};
use base64::Engine;
use lettre::message::{Attachment, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};

fn build_transport(cfg: &AccountConfig) -> Result<AsyncSmtpTransport<Tokio1Executor>, String> {
    if cfg.smtp_host.trim().is_empty() || cfg.smtp_email.trim().is_empty() {
        return Err("Falta configurar el servidor SMTP o el correo de dominio propio.".to_string());
    }
    let creds = Credentials::new(cfg.smtp_email.clone(), cfg.smtp_password.clone());
    if cfg.smtp_port == 465 {
        Ok(AsyncSmtpTransport::<Tokio1Executor>::relay(&cfg.smtp_host)
            .map_err(|e| format!("Error configurando SMTP SSL 465: {e}"))?
            .port(465)
            .credentials(creds)
            .build())
    } else {
        Ok(AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&cfg.smtp_host)
            .map_err(|e| format!("Error configurando SMTP STARTTLS 587: {e}"))?
            .port(cfg.smtp_port)
            .credentials(creds)
            .build())
    }
}

pub async fn test_smtp(cfg: &AccountConfig) -> Result<String, String> {
    let mailer = build_transport(cfg)?;
    let ok = mailer
        .test_connection()
        .await
        .map_err(|e| format!("Falló conexión SMTP a {}:{}: {e}", cfg.smtp_host, cfg.smtp_port))?;
    if ok {
        Ok(format!(
            "Conexión exitosa a {}:{} ({})",
            cfg.smtp_host,
            cfg.smtp_port,
            if cfg.smtp_port == 465 { "SSL/TLS" } else { "STARTTLS" }
        ))
    } else {
        Err("El servidor SMTP no respondió positivamente al saludo.".to_string())
    }
}

pub async fn test_custom_smtp(
    host: &str,
    port: u16,
    email: &str,
    password: &str,
) -> Result<String, String> {
    let mut tmp = AccountConfig::default();
    tmp.smtp_host = host.trim().to_string();
    tmp.smtp_port = port;
    tmp.smtp_email = email.trim().to_string();
    tmp.smtp_password = password.to_string();
    test_smtp(&tmp).await
}

pub async fn send_via_allytech(
    cfg: &AccountConfig,
    req: &SendEmailRequest,
) -> Result<Vec<u8>, String> {
    let effective_cfg = if let Some(ref acc_id) = req.smtp_account_id {
        if let Some(extra) = cfg.extra_smtp_accounts.iter().find(|a| &a.id == acc_id) {
            let mut cloned = cfg.clone();
            cloned.smtp_host = extra.smtp_host.clone();
            cloned.smtp_port = extra.smtp_port;
            cloned.smtp_email = extra.smtp_email.clone();
            cloned.smtp_password = extra.smtp_password.clone();
            cloned.smtp_display_name = if extra.smtp_display_name.trim().is_empty() {
                cfg.smtp_display_name.clone()
            } else {
                extra.smtp_display_name.clone()
            };
            cloned
        } else {
            cfg.clone()
        }
    } else {
        cfg.clone()
    };
    let cfg = &effective_cfg;

    let from_addr: lettre::Address = cfg
        .smtp_email
        .trim()
        .parse()
        .map_err(|e| format!("Remitente inválido: {e}"))?;
    let from_mbox = lettre::message::Mailbox::new(
        if cfg.smtp_display_name.trim().is_empty() {
            None
        } else {
            Some(cfg.smtp_display_name.trim().to_string())
        },
        from_addr,
    );

    let mut builder = Message::builder()
        .from(from_mbox)
        .subject(&req.subject);

    let to_addrs: Vec<&str> = req
        .to
        .split(|c| c == ';' || c == ',')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();
    let cc_addrs: Vec<&str> = req
        .cc
        .split(|c| c == ';' || c == ',')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();
    let bcc_addrs: Vec<&str> = req
        .bcc
        .split(|c| c == ';' || c == ',')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();

    if to_addrs.is_empty() && cc_addrs.is_empty() && bcc_addrs.is_empty() {
        return Err("Ingresá al menos un destinatario válido (Para, CC o CCO).".to_string());
    }
    for addr in to_addrs {
        builder = builder.to(addr.parse().map_err(|e| format!("Destinatario inválido '{addr}': {e}"))?);
    }
    for addr in cc_addrs {
        builder = builder.cc(addr.parse().map_err(|e| format!("CC inválido '{addr}': {e}"))?);
    }
    for addr in bcc_addrs {
        builder = builder.bcc(addr.parse().map_err(|e| format!("CCO inválido '{addr}': {e}"))?);
    }

fn extract_inline_data_images(html: &str) -> (String, Vec<(String, String, Vec<u8>)>) {
    let mut out = String::with_capacity(html.len());
    let mut images: Vec<(String, String, Vec<u8>)> = Vec::new();
    let mut rest = html;
    let mut idx = 0usize;

    while let Some(pos) = rest.find("data:image/") {
        out.push_str(&rest[..pos]);
        let after_prefix = &rest[pos..];
        let end_pos = after_prefix
            .find(|c: char| c == '"' || c == '\'' || c == ')' || c.is_whitespace() || c == '>')
            .unwrap_or(after_prefix.len());
        let data_uri = &after_prefix[..end_pos];
        let mut replaced = false;

        if let Some(b64_marker) = data_uri.find(";base64,") {
            let mime = data_uri[5..b64_marker].to_string();
            let b64_raw: String = data_uri[b64_marker + 8..]
                .chars()
                .filter(|c| !c.is_whitespace())
                .collect();
            if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(&b64_raw) {
                if !bytes.is_empty() {
                    idx += 1;
                    let cid = format!("inline_img_{idx}@putruele.mail");
                    out.push_str("cid:");
                    out.push_str(&cid);
                    images.push((cid, mime, bytes));
                    replaced = true;
                }
            }
        }

        if !replaced {
            out.push_str(data_uri);
        }
        rest = &after_prefix[end_pos..];
    }
    out.push_str(rest);
    (out, images)
}

    let body_part = if let Some(ref html) = req.body_html {
        if !html.trim().is_empty() {
            let (processed_html, inline_images) = extract_inline_data_images(html);
            if inline_images.is_empty() {
                Some(MultiPart::alternative_plain_html(req.body.clone(), processed_html))
            } else {
                let mut related = MultiPart::related().singlepart(SinglePart::html(processed_html));
                for (cid, mime, bytes) in inline_images {
                    let ct = mime
                        .parse()
                        .unwrap_or_else(|_| "image/png".parse().unwrap());
                    related = related.singlepart(Attachment::new_inline(cid).body(bytes, ct));
                }
                Some(
                    MultiPart::alternative()
                        .singlepart(SinglePart::plain(req.body.clone()))
                        .multipart(related),
                )
            }
        } else {
            None
        }
    } else {
        None
    };

    let message = if req.attachments.is_empty() {
        if let Some(alt) = body_part {
            builder
                .multipart(alt)
                .map_err(|e| format!("Error armando mensaje HTML: {e}"))?
        } else {
            builder
                .singlepart(SinglePart::plain(req.body.clone()))
                .map_err(|e| format!("Error armando mensaje: {e}"))?
        }
    } else {
        let mut mp = if let Some(alt) = body_part {
            MultiPart::mixed().multipart(alt)
        } else {
            MultiPart::mixed().singlepart(SinglePart::plain(req.body.clone()))
        };
        for att in &req.attachments {
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(&att.content_base64)
                .map_err(|e| format!("Error decodificando adjunto {}: {e}", att.filename))?;
            let ct = att
                .content_type
                .parse()
                .unwrap_or_else(|_| "application/octet-stream".parse().unwrap());
            mp = mp.singlepart(Attachment::new(att.filename.clone()).body(bytes, ct));
        }
        builder
            .multipart(mp)
            .map_err(|e| format!("Error armando mensaje con adjuntos: {e}"))?
    };

    let raw_bytes = message.formatted();
    let mailer = build_transport(cfg)?;
    mailer
        .send(message)
        .await
        .map_err(|e| format!("Error enviando por SMTP Allytech: {e}"))?;

    Ok(raw_bytes)
}
