use crate::models::{AccountConfig, CalendarEventInfo, ContactInfo, TaskItemInfo};
use reqwest::Client;
use serde_json::Value;
use std::io::{Read, Write};
use std::net::TcpListener;

const SCOPES: &str = "https://mail.google.com/ https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/contacts.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/tasks https://www.googleapis.com/auth/gmail.settings.basic";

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
    let _ = std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", &auth_url])
        .spawn();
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
        if let Some(rt) = resp["refresh_token"].as_str() {
            if !rt.trim().is_empty() {
                cfg.oauth_refresh_token = rt.to_string();
            }
        }
        let _ = crate::db::save_config(cfg);
        Ok(true)
    } else {
        Ok(false)
    }
}

pub fn refresh_access_token_blocking(cfg: &mut AccountConfig) -> Result<bool, String> {
    if let Ok(handle) = tokio::runtime::Handle::try_current() {
        handle.block_on(refresh_access_token(cfg))
    } else {
        let rt = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
        rt.block_on(refresh_access_token(cfg))
    }
}

pub async fn fetch_google_contacts_and_groups(
    access_token: &str,
) -> Result<(Vec<ContactInfo>, Vec<crate::models::ContactGroupInfo>), String> {
    if access_token.is_empty() {
        return Ok((Vec::new(), Vec::new()));
    }
    let client = Client::new();

    // 1) Fetch user-created contact groups (labels like "hortalizas")
    let mut group_names: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    let mut group_members: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
    if let Ok(gresp) = client
        .get("https://people.googleapis.com/v1/contactGroups?groupFields=name,groupType&pageSize=200")
        .bearer_auth(access_token)
        .send()
        .await
    {
        if let Ok(gval) = gresp.json::<Value>().await {
            if let Some(arr) = gval["contactGroups"].as_array() {
                for g in arr {
                    let gtype = g["groupType"].as_str().unwrap_or("");
                    let res = g["resourceName"].as_str().unwrap_or("");
                    let name = g["name"].as_str().unwrap_or("");
                    if gtype == "USER_CONTACT_GROUP" && !res.is_empty() && !name.is_empty() {
                        group_names.insert(res.to_string(), name.to_string());
                        group_members.entry(res.to_string()).or_default();
                    }
                }
            }
        }
    }

    // 2) Fetch contacts with memberships (paginated up to 2000)
    let mut out = Vec::new();
    let mut page_token: Option<String> = None;
    for _ in 0..3 {
        let mut url = "https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,memberships&pageSize=1000".to_string();
        if let Some(ref pt) = page_token {
            url.push_str("&pageToken=");
            url.push_str(pt);
        }
        let resp: Value = client
            .get(&url)
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;

        if let Some(conns) = resp["connections"].as_array() {
            for c in conns {
                let email = c["emailAddresses"][0]["value"].as_str().unwrap_or("").trim().to_lowercase();
                if email.is_empty() {
                    continue;
                }
                let name = c["names"][0]["displayName"].as_str().unwrap_or(&email);
                let mut member_labels = Vec::new();
                if let Some(mems) = c["memberships"].as_array() {
                    for m in mems {
                        if let Some(res) = m["contactGroupMembership"]["contactGroupResourceName"].as_str() {
                            if let Some(gname) = group_names.get(res) {
                                member_labels.push(gname.clone());
                                let list = group_members.entry(res.to_string()).or_default();
                                if !list.contains(&email) {
                                    list.push(email.clone());
                                }
                            }
                        }
                    }
                }
                let role = if member_labels.is_empty() {
                    "Google".to_string()
                } else {
                    member_labels.join(", ")
                };
                out.push(ContactInfo {
                    name: name.to_string(),
                    email,
                    role,
                });
            }
        }
        match resp["nextPageToken"].as_str() {
            Some(tok) if !tok.is_empty() => page_token = Some(tok.to_string()),
            _ => break,
        }
    }

    let mut groups_out = Vec::new();
    for (res, gname) in group_names {
        let emails = group_members.remove(&res).unwrap_or_default();
        groups_out.push(crate::models::ContactGroupInfo {
            id: format!("google:{res}"),
            name: gname,
            emails,
            source: "google".to_string(),
        });
    }
    groups_out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok((out, groups_out))
}

pub async fn fetch_google_contacts(access_token: &str) -> Result<Vec<ContactInfo>, String> {
    let (contacts, _) = fetch_google_contacts_and_groups(access_token).await?;
    Ok(contacts)
}

pub async fn fetch_google_calendar(access_token: &str) -> Result<Vec<CalendarEventInfo>, String> {
    if access_token.is_empty() {
        return Ok(Vec::new());
    }
    let client = Client::new();
    let now = (chrono::Utc::now() - chrono::Duration::minutes(15)).to_rfc3339();

    // Fetch all calendars (Matias, Liquidaciones, Familia, etc.)
    let mut cal_ids: Vec<(String, String)> = Vec::new();
    if let Ok(cal_resp) = client
        .get("https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader")
        .bearer_auth(access_token)
        .send()
        .await
    {
        if let Ok(cal_json) = cal_resp.json::<Value>().await {
            if let Some(err) = cal_json.get("error") {
                let msg = err["message"].as_str().unwrap_or("Error consultando Google Calendar");
                return Err(format!("Google Calendar API: {msg}"));
            }
            if let Some(cals) = cal_json["items"].as_array() {
                for c in cals {
                    if let Some(cid) = c["id"].as_str() {
                        if c["selected"].as_bool() == Some(false) {
                            continue;
                        }
                        let bg = c["backgroundColor"].as_str().unwrap_or("#3b82f6").to_string();
                        cal_ids.push((cid.to_string(), bg));
                    }
                }
            }
        }
    }
    if cal_ids.is_empty() {
        cal_ids.push(("primary".to_string(), "#3b82f6".to_string()));
    }

    let mut out = Vec::new();
    for (cal_id, cal_color) in cal_ids.into_iter().take(12) {
        let url = format!(
            "https://www.googleapis.com/calendar/v3/calendars/{}/events?timeMin={}&maxResults=15&singleEvents=true&orderBy=startTime",
            url_encode(&cal_id),
            url_encode(&now)
        );
        let Ok(resp_raw) = client.get(&url).bearer_auth(access_token).send().await else {
            continue;
        };
        let Ok(resp) = resp_raw.json::<Value>().await else {
            continue;
        };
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
                let start_ts = chrono::DateTime::parse_from_rfc3339(start)
                    .map(|dt| dt.timestamp())
                    .unwrap_or(0);
                out.push(CalendarEventInfo {
                    id: format!("{cal_id}_{id}"),
                    day,
                    time,
                    title,
                    color: cal_color.clone(),
                    start_ts,
                });
            }
        }
    }
    out.sort_by_key(|e| if e.start_ts > 0 { e.start_ts } else { i64::MAX });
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

pub async fn fetch_gmail_vacation(
    access_token: &str,
) -> Result<crate::models::VacationSettings, String> {
    if access_token.is_empty() {
        return Err("No hay sesión Google OAuth2 activa.".to_string());
    }
    let client = Client::new();
    let resp = client
        .get("https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation")
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let txt = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("HTTP {}: {}", status.as_u16(), txt));
    }
    let v: Value = serde_json::from_str(&txt).map_err(|e| e.to_string())?;
    Ok(crate::models::VacationSettings {
        enable_auto_reply: v["enableAutoReply"].as_bool().unwrap_or(false),
        response_subject: v["responseSubject"].as_str().unwrap_or("").to_string(),
        response_body: v["responseBodyPlainText"]
            .as_str()
            .or_else(|| v["responseBodyHtml"].as_str())
            .unwrap_or("")
            .to_string(),
        restrict_to_contacts: v["restrictToContacts"].as_bool().unwrap_or(false),
        start_time_ms: v["startTime"].as_str().and_then(|s| s.parse::<i64>().ok()).or_else(|| v["startTime"].as_i64()),
        end_time_ms: v["endTime"].as_str().and_then(|s| s.parse::<i64>().ok()).or_else(|| v["endTime"].as_i64()),
    })
}

pub async fn update_gmail_vacation(
    access_token: &str,
    settings: &crate::models::VacationSettings,
) -> Result<(), String> {
    if access_token.is_empty() {
        return Err("No hay sesión Google OAuth2 activa.".to_string());
    }
    let mut payload = serde_json::json!({
        "enableAutoReply": settings.enable_auto_reply,
        "responseSubject": settings.response_subject,
        "responseBodyPlainText": settings.response_body,
        "restrictToContacts": settings.restrict_to_contacts,
    });
    if let Some(st) = settings.start_time_ms {
        payload["startTime"] = serde_json::json!(st.to_string());
    }
    if let Some(et) = settings.end_time_ms {
        payload["endTime"] = serde_json::json!(et.to_string());
    }
    let client = Client::new();
    let resp = client
        .put("https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation")
        .bearer_auth(access_token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    if !status.is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("HTTP {}: {}", status.as_u16(), txt));
    }
    Ok(())
}

pub async fn create_google_calendar_event(
    access_token: &str,
    req: &crate::models::CreateMeetingRequest,
) -> Result<String, String> {
    if access_token.is_empty() {
        return Err("No hay sesión Google OAuth2 activa.".to_string());
    }
    let attendees: Vec<Value> = req
        .attendees
        .iter()
        .map(|e| e.trim())
        .filter(|e| !e.is_empty() && e.contains('@'))
        .map(|e| serde_json::json!({ "email": e }))
        .collect();

    let mut payload = serde_json::json!({
        "summary": req.title,
        "location": req.location,
        "description": req.description,
        "start": { "dateTime": req.start_iso },
        "end": { "dateTime": req.end_iso },
        "attendees": attendees,
    });

    if req.create_meet_link {
        let req_id = format!("pm_{}", chrono::Utc::now().timestamp_millis());
        payload["conferenceData"] = serde_json::json!({
            "createRequest": {
                "requestId": req_id,
                "conferenceSolutionKey": { "type": "hangoutsMeet" }
            }
        });
    }

    let url = if req.create_meet_link {
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all"
    } else {
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all"
    };

    let client = Client::new();
    let resp = client
        .post(url)
        .bearer_auth(access_token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let txt = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("HTTP {}: {}", status.as_u16(), txt));
    }
    let v: Value = serde_json::from_str(&txt).unwrap_or_default();
    let meet_link = v["hangoutLink"]
        .as_str()
        .or_else(|| v["htmlLink"].as_str())
        .unwrap_or("");
    Ok(meet_link.to_string())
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
