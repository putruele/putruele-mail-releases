use crate::models::{AccountConfig, CalendarEventInfo, ContactInfo, TaskItemInfo};
use reqwest::Client;
use serde_json::Value;
use std::io::{Read, Write};
use std::net::TcpListener;

const SCOPES: &str = "https://mail.google.com/ https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/contacts.readonly https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks";

pub fn start_google_oauth(cfg: &mut AccountConfig) -> Result<String, String> {
    if cfg.oauth_client_id.trim().is_empty() {
        return Err("Ingresá tu Google OAuth Client ID en Configuración primero.".to_string());
    }
    let listener = TcpListener::bind("127.0.0.1:48123")
        .map_err(|e| format!("No se pudo abrir puerto local OAuth2 (48123): {e}"))?;

    let redirect_uri = "http://127.0.0.1:48123/callback";
    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&access_type=offline&prompt=consent",
        url_encode(&cfg.oauth_client_id),
        url_encode(redirect_uri),
        url_encode(SCOPES)
    );

    // Abrir navegador del sistema en Windows/Linux/Mac
    #[cfg(target_os = "windows")]
    let _ = std::process::Command::new("cmd").args(["/C", "start", "", &auth_url]).spawn();
    #[cfg(not(target_os = "windows"))]
    let _ = std::process::Command::new("xdg-open").arg(&auth_url).spawn();

    // Esperar el callback del navegador
    let (mut stream, _) = listener
        .accept()
        .map_err(|e| format!("Error esperando respuesta de Google: {e}"))?;
    let mut buf = [0u8; 4096];
    let n = stream.read(&mut buf).map_err(|e| e.to_string())?;
    let req_str = String::from_utf8_lossy(&buf[..n]);

    let code = req_str
        .split_whitespace()
        .nth(1)
        .and_then(|path| path.split("code=").nth(1))
        .map(|rest| rest.split('&').next().unwrap_or("").to_string())
        .ok_or_else(|| "Google no devolvió un código de autorización.".to_string())?;

    let html_ok = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<html><body style='font-family:sans-serif;text-align:center;padding:40px'><h2>✓ Sesión iniciada en Putruele Mail</h2><p>Ya podés cerrar esta pestaña y volver a la aplicación.</p></body></html>";
    let _ = stream.write_all(html_ok.as_bytes());

    Ok(code)
}

pub async fn exchange_code_for_tokens(cfg: &mut AccountConfig, code: &str) -> Result<(), String> {
    let client = Client::new();
    let params = [
        ("code", code),
        ("client_id", cfg.oauth_client_id.as_str()),
        ("client_secret", cfg.oauth_client_secret.as_str()),
        ("redirect_uri", "http://127.0.0.1:48123/callback"),
        ("grant_type", "authorization_code"),
    ];
    let resp: Value = client
        .post("https://oauth2.googleapis.com/token")
        .form(&params)
        .send()
        .await
        .map_err(|e| format!("Error intercambiando token: {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let access = resp["access_token"]
        .as_str()
        .ok_or_else(|| format!("Google rechazó el token: {resp}"))?;
    cfg.oauth_access_token = access.to_string();
    if let Some(rt) = resp["refresh_token"].as_str() {
        cfg.oauth_refresh_token = rt.to_string();
    }
    cfg.auth_mode = "oauth2".to_string();
    Ok(())
}

pub async fn refresh_access_token(cfg: &mut AccountConfig) -> Result<bool, String> {
    if cfg.oauth_refresh_token.is_empty() || cfg.oauth_client_id.is_empty() {
        return Ok(false);
    }
    let client = Client::new();
    let params = [
        ("client_id", cfg.oauth_client_id.as_str()),
        ("client_secret", cfg.oauth_client_secret.as_str()),
        ("refresh_token", cfg.oauth_refresh_token.as_str()),
        ("grant_type", "refresh_token"),
    ];
    let resp: Value = client
        .post("https://oauth2.googleapis.com/token")
        .form(&params)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    if let Some(access) = resp["access_token"].as_str() {
        cfg.oauth_access_token = access.to_string();
        Ok(true)
    } else {
        Ok(false)
    }
}

pub async fn fetch_google_contacts(access_token: &str) -> Result<Vec<ContactInfo>, String> {
    if access_token.is_empty() {
        return Ok(Vec::new());
    }
    let client = Client::new();
    let resp: Value = client
        .get("https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses&pageSize=100")
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    if let Some(conns) = resp["connections"].as_array() {
        for c in conns {
            let email = c["emailAddresses"][0]["value"].as_str().unwrap_or("");
            if email.is_empty() {
                continue;
            }
            let name = c["names"][0]["displayName"].as_str().unwrap_or(email);
            out.push(ContactInfo {
                name: name.to_string(),
                email: email.to_string(),
                role: "Google".to_string(),
            });
        }
    }
    Ok(out)
}

pub async fn fetch_google_calendar(access_token: &str) -> Result<Vec<CalendarEventInfo>, String> {
    if access_token.is_empty() {
        return Ok(Vec::new());
    }
    let client = Client::new();
    let now = chrono::Utc::now().to_rfc3339();
    let url = format!(
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin={}&maxResults=15&singleEvents=true&orderBy=startTime",
        url_encode(&now)
    );
    let resp: Value = client
        .get(&url)
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    if let Some(items) = resp["items"].as_array() {
        for item in items {
            let id = item["id"].as_str().unwrap_or("").to_string();
            let title = item["summary"].as_str().unwrap_or("(Sin título)").to_string();
            let start = item["start"]["dateTime"]
                .as_str()
                .or_else(|| item["start"]["date"].as_str())
                .unwrap_or("");
            let (day, time) = if start.len() >= 16 {
                (start[..10].to_string(), start[11..16].to_string())
            } else {
                (start.to_string(), "Todo el día".to_string())
            };
            out.push(CalendarEventInfo {
                id,
                day,
                time,
                title,
                color: "#3b82f6".to_string(),
            });
        }
    }
    Ok(out)
}

pub async fn fetch_google_tasks(access_token: &str) -> Result<Vec<TaskItemInfo>, String> {
    if access_token.is_empty() {
        return Ok(Vec::new());
    }
    let client = Client::new();
    let resp: Value = client
        .get("https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?maxResults=30")
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    if let Some(items) = resp["items"].as_array() {
        for item in items {
            out.push(TaskItemInfo {
                id: item["id"].as_str().unwrap_or("").to_string(),
                title: item["title"].as_str().unwrap_or("").to_string(),
                done: item["status"].as_str() == Some("completed"),
                due: item["due"].as_str().unwrap_or("Sin fecha").chars().take(10).collect(),
            });
        }
    }
    Ok(out)
}

pub async fn fetch_google_profile_photo(access_token: &str) -> Result<Option<String>, String> {
    if access_token.is_empty() {
        return Ok(None);
    }
    let client = Client::new();
    let resp = client
        .get("https://openidconnect.googleapis.com/v1/userinfo")
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Ok(None);
    }
    let v: Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(v["picture"].as_str().map(|s| s.to_string()))
}

fn url_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}
