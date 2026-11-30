# Putruele Mail — Guía para probar y generar el `.exe` en Windows 10/11

## 1. Requisitos en tu PC con Windows (una sola vez)
1. **Node.js (v20 o superior):** Descargar de https://nodejs.org (instalador LTS).
2. **Rust:** Descargar `rustup-init.exe` de https://rustup.rs y seguir con *Enter* (opción 1 por defecto).
3. **Visual Studio Build Tools (C++):** Descargar de https://visualstudio.microsoft.com/visual-cpp-build-tools/ y marcar **"Desarrollo para el escritorio con C++"**.
*(WebView2 ya viene instalado en Windows 10/11).*

## 2. Cómo probarlo en modo desarrollo (en vivo)
Abrí una terminal (PowerShell o CMD) dentro de la carpeta `putruele-mail` y ejecutá:

```powershell
npm install
npm run tauri dev
```

Se abrirá la ventana nativa de **Putruele Mail**.

## 3. Cómo generar el instalador `.exe` y `.msi` para tus 60 PCs
```powershell
npm run tauri build
```
Los instaladores quedan en:
- `src-tauri\target\release\bundle\nsis\Putruele Mail_0.1.0_x64-setup.exe`
- `src-tauri\target\release\bundle\msi\Putruele Mail_0.1.0_x64_en-US.msi`

## 4. Primera prueba operativa (IMAP Gmail + SMTP Allytech)
1. Abrí **Configurar** en la esquina superior derecha.
2. En **1. Gmail (IMAP)**:
   - Poné tu correo `@gmail.com` de prueba.
   - Podés usar **Iniciar sesión con Google (OAuth 2.0)** (cargando tu Client ID/Secret de Google Cloud) o, para probar en 1 minuto, pegar una **Contraseña de Aplicación** y tocar **Probar conexión IMAP**.
3. En **2. Salida SMTP (Allytech)**:
   - Ya viene pre-cargado `mail.putruele.com.ar` y puerto `465 (SSL/TLS)`.
   - Poné tu usuario `@putruele.com.ar`, tu contraseña SMTP y tocá **Probar conexión SMTP Allytech**.
4. Tocá **Guardar y cerrar** y luego **🔄 Sincronizar**.
