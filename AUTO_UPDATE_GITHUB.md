# Auto-actualización con GitHub Releases (`putruele/putruele-mail-releases`)

Todo el sistema de actualización automática ya está integrado en el código. Para activarlo una única vez:

## 1. Crear el repositorio en GitHub
1. Entrá a `https://github.com/new` con tu usuario **`putruele`**.
2. Creá el repositorio **`putruele-mail-releases`** (público para que las 60 PCs puedan descargar las actualizaciones sin pedir login; si querés mantener el código privado, podés subir solo los Releases acá o usar un repo aparte para el código).

## 2. Generar tu clave de firma criptográfica (una sola vez)
En PowerShell dentro de `putruele-mail`:
```powershell
npx tauri signer generate -w .tauri/putruele.key
```
- Te va a mostrar una **clave pública** (copiala y pegala en `src-tauri/tauri.conf.json` reemplazando `"REEMPLAZAR_CON_TU_CLAVE_PUBLICA"`).
- El archivo `.tauri/putruele.key` es tu **clave privada** (nunca la subas al código).

## 3. Cargar la clave privada en GitHub Secrets (si compilás automático en la nube)
En tu repo de GitHub → **Settings → Secrets and variables → Actions → New repository secret**:
- `TAURI_SIGNING_PRIVATE_KEY`: pegá el contenido de `.tauri/putruele.key`.
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: la contraseña que elegiste (o vacío si no pusiste).

## 4. Publicar una nueva versión
Subís la versión en `package.json` y `src-tauri/tauri.conf.json` (ej. `"0.1.1"`), y creás el tag:
```powershell
git add .
git commit -m "v0.1.1"
git tag v0.1.1
git push origin main --tags
```
GitHub compila, firma y publica `latest.json` + `.exe` automáticamente, y las 60 PCs reciben el aviso al abrir Putruele Mail.
