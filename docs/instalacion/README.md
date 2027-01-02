# Instalar y mantener actualizado el puente Eloísa → HHR en Chrome

## Forma recomendada (sin copiar ZIPs a mano)

Cada publicación oficial incluye actualizadores verificados por huella criptográfica (`SHA-256` + `manifest.key`, sin dependencias externas). Al activar la auto-actualización, el equipo queda al día automáticamente al iniciar sesión en Windows o macOS **antes de abrir Chrome**.

### Windows (10 / 11) — una sola vez por computador

1. Descarga [actualizar-eloisa-hhr.ps1](https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/actualizar-eloisa-hhr.ps1) (y opcionalmente [Actualizar-Eloisa-HHR.cmd](https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/Actualizar-Eloisa-HHR.cmd) para doble clic).
2. Para instalar la carpeta en `Documentos\Extensión HHR Hospitalizados` **y activar la actualización automática al iniciar sesión** (no requiere permisos de administrador), abre PowerShell en la carpeta de descargas y ejecuta:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\actualizar-eloisa-hhr.ps1 -InstallAutoUpdate
   ```

3. Solo la primera vez: abre `chrome://extensions`, activa **Modo Desarrollador**, pulsa **Cargar descomprimida** y selecciona `Documentos\Extensión HHR Hospitalizados`. Fija **Rayen → HHR** con la chincheta en la barra de Chrome.
4. En adelante, el computador actualizará la extensión automáticamente al iniciar sesión. Si quieres actualizar en medio del turno, haz doble clic en `Actualizar-Eloisa-HHR.cmd` y luego pulsa **Recargar (`↻`)** en `chrome://extensions`.

### macOS — una sola vez por Mac

1. Descarga [actualizar-eloisa-hhr.sh](https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/actualizar-eloisa-hhr.sh) y ejecuta en Terminal:

   ```bash
   bash ~/Downloads/actualizar-eloisa-hhr.sh --install-autoupdate
   ```

2. Solo la primera vez: carga `~/Documentos/Extensión HHR Hospitalizados` desde `chrome://extensions` (Modo Desarrollador → Cargar descomprimida).
3. El agente de usuario (`cl.hospitalhangaroa.eloisahhr.updater`) mantiene la carpeta al día al iniciar sesión y cada 6 horas. Para desactivarlo: `bash ~/Downloads/actualizar-eloisa-hhr.sh --uninstall-autoupdate` (o `-UninstallAutoUpdate` en Windows).

---

## Instalación manual desde ZIP (respaldo)

1. [Descarga la extensión (.zip) desde GitHub](https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/eloisa-hhr.zip).
2. **Extrae el ZIP.** En Windows, haz clic derecho y elige **Extraer todo**. En macOS, haz doble clic. Deja la carpeta extraída en un lugar fijo (`Documentos/Extensión HHR Hospitalizados`).

   ![Del archivo eloisa-hhr.zip se obtiene la carpeta eloisa-hhr. Dentro se encuentra manifest.json.](../../extension/installation/carpeta-extraida.webp)

3. **Abre Extensiones de Chrome.** Escribe `chrome://extensions` en la barra de direcciones y pulsa **Enter**.
4. Activa **Modo Desarrollador** en la esquina superior derecha.
5. Pulsa **Cargar descomprimida**, arriba a la izquierda.

   ![Pantalla Extensiones de Chrome en español. Modo Desarrollador está activado arriba a la derecha y Cargar descomprimida aparece debajo a la izquierda.](../../extension/installation/chrome-extensions.webp)

6. **Selecciona la carpeta extraída** que contiene directamente `manifest.json` y confirma. Fija **Rayen → HHR** con la chincheta en la barra de Chrome.

## Deshabilitar o volver a habilitar

Desde el icono naranjo, elige **Deshabilitar en Chrome**. Se abrirá la ficha del puente. Apaga el interruptor de la extensión. Para volver a habilitarla, entra en `chrome://extensions` y enciende el interruptor de **Rayen → HHR**.

---

## Distribución institucional nativa (sin Modo Desarrollador)

Para eliminar el Modo Desarrollador en el futuro y que Chrome actualice en segundo plano sin intervención:

1. **Chrome Web Store en modo *No listado* (recomendado si los PCs no tienen GPO):**
   Genera el paquete limpio sin orígenes de desarrollo (`localhost`, `127.0.0.1` ni `*.netlify.app/*`):
   ```bash
   npm run build:store -- --strip-key   # primera subida en CWS
   npm run build:store                  # actualizaciones posteriores
   ```
   Sube el ZIP resultante en Chrome Web Store con visibilidad **No listado**; todos los PCs Windows y macOS que instalen ese enlace recibirán actualizaciones silenciosas nativas de Chrome.
2. **GPO / MDM / Chrome Enterprise Core (si Informática HHR gestiona Chrome):**
   Usar `ExtensionInstallForcelist` apuntando al ID de Chrome Web Store (o a un `.crx` firmado + `update.xml` en PCs unidos a Active Directory / MDM / Chrome Enterprise Core).
