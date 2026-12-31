#!/usr/bin/env bash
# Instalador y actualizador verificado (SHA-256 + manifest.key) de la extensión Eloísa HHR para macOS.
# Cero dependencias externas: usa solo curl, shasum, unzip y /usr/bin/plutil incluidos en macOS.
set -euo pipefail

EXPECTED_REPO="DanielOpazoD/extensioneloisahhr"
BASE_URL="https://github.com/${EXPECTED_REPO}/releases/latest/download"
TARGET_DIR="${HOME}/Documents/Extensión HHR Hospitalizados"
PLIST_LABEL="cl.hospitalhangaroa.eloisahhr.updater"
PLIST_PATH="${HOME}/Library/LaunchAgents/${PLIST_LABEL}.plist"
APP_SUPPORT_DIR="${HOME}/Library/Application Support/EloisaHHR"

INSTALL_AUTO=0
UNINSTALL_AUTO=0
SILENT=0
ALLOW_INSECURE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET_DIR="${2:?Falta ruta para --target}"; shift 2 ;;
    --base-url) BASE_URL="${2:?Falta URL para --base-url}"; shift 2 ;;
    --install-autoupdate) INSTALL_AUTO=1; shift ;;
    --uninstall-autoupdate) UNINSTALL_AUTO=1; shift ;;
    --silent) SILENT=1; shift ;;
    --allow-insecure-base-url) ALLOW_INSECURE=1; shift ;;
    -h|--help)
      echo "Uso: bash actualizar-eloisa-hhr.sh [--target DIR] [--install-autoupdate | --uninstall-autoupdate] [--silent]"
      exit 0
      ;;
    *) echo "Opción no reconocida: $1" >&2; exit 2 ;;
  esac
done

log() {
  if [[ "$SILENT" -eq 0 ]]; then
    printf '%s\n' "$1"
  fi
}

fail() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

json_field() {
  local file="$1"
  local key="$2"
  /usr/bin/plutil -extract "$key" raw -o - "$file" 2>/dev/null || true
}

compare_semver() {
  local a="$1" b="$2"
  local IFS='.'
  read -r a1 a2 a3 <<< "$a"
  read -r b1 b2 b3 <<< "$b"
  for pair in "$a1:$b1" "$a2:$b2" "$a3:$b3"; do
    local l="${pair%%:*}" r="${pair##*:}"
    if (( 10#$l > 10#$r )); then echo 1; return; fi
    if (( 10#$l < 10#$r )); then echo -1; return; fi
  done
  echo 0
}

prune_backups() {
  local parent="$1"
  local keep="${2:-}"
  local kept=0
  while IFS= read -r dir; do
    [[ -z "$dir" ]] && continue
    [[ -L "$dir" ]] && continue
    [[ -f "${dir}/anterior/manifest.json" ]] || continue
    if [[ -n "$keep" && "$dir" == "$keep" ]]; then
      continue
    fi
    kept=$((kept + 1))
    if (( kept > 2 )); then
      rm -rf "$dir" 2>/dev/null || true
    fi
  done < <(ls -1dt "${parent}"/.hhr-sync-* 2>/dev/null || true)
}

uninstall_autoupdate() {
  local uid
  uid="$(id -u)"
  launchctl bootout "gui/${uid}" "$PLIST_PATH" 2>/dev/null || launchctl unload -w "$PLIST_PATH" 2>/dev/null || true
  rm -f "$PLIST_PATH"
  log "Auto-actualización desactivada (${PLIST_LABEL})."
}

install_autoupdate() {
  local self_path=""
  if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
    self_path="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
  fi
  mkdir -p "$APP_SUPPORT_DIR" "$(dirname "$PLIST_PATH")"
  local installed_script="${APP_SUPPORT_DIR}/actualizar-eloisa-hhr.sh"
  if [[ -n "$self_path" && "$self_path" != "$installed_script" ]]; then
    cp "$self_path" "$installed_script"
  elif [[ -z "$self_path" ]]; then
    curl -fsSL --max-time 20 "${BASE_URL%/}/actualizar-eloisa-hhr.sh" -o "$installed_script"
  fi
  chmod 700 "$installed_script"
  cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${PLIST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${installed_script}</string>
    <string>--target</string>
    <string>${TARGET_DIR}</string>
    <string>--silent</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>21600</integer>
</dict>
</plist>
EOF
  local uid
  uid="$(id -u)"
  launchctl bootout "gui/${uid}" "$PLIST_PATH" 2>/dev/null || true
  launchctl bootstrap "gui/${uid}" "$PLIST_PATH" 2>/dev/null || launchctl load -w "$PLIST_PATH" 2>/dev/null || true
  log "Auto-actualización activada (${PLIST_LABEL}) al iniciar sesión y cada 6 horas."
}

if [[ "$UNINSTALL_AUTO" -eq 1 ]]; then
  uninstall_autoupdate
  exit 0
fi

if [[ "$ALLOW_INSECURE" -eq 0 && "$BASE_URL" != https://* ]]; then
  fail "BASE_URL debe usar HTTPS."
fi

if [[ "$INSTALL_AUTO" -eq 1 ]]; then
  install_autoupdate
fi

PARENT_DIR="$(dirname "$TARGET_DIR")"
mkdir -p "$PARENT_DIR"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/hhr-dl-XXXXXX")"
WORK_DIR=""
STAGE_DIR=""
BACKUP_DIR=""

cleanup() {
  rm -rf "$TMP_DIR" 2>/dev/null || true
  if [[ -n "$STAGE_DIR" && -d "$STAGE_DIR" ]]; then
    rm -rf "$STAGE_DIR" 2>/dev/null || true
  fi
  if [[ -n "$WORK_DIR" && -d "$WORK_DIR" && ! -d "$BACKUP_DIR" ]]; then
    rmdir "$WORK_DIR" 2>/dev/null || true
  fi
}
trap cleanup EXIT

RELEASE_JSON="${TMP_DIR}/release.json"
ZIP_FILE="${TMP_DIR}/eloisa-hhr.zip"

log "Consultando última publicación oficial de Eloísa HHR..."
curl -fsSL --max-time 20 "${BASE_URL%/}/release.json" -o "$RELEASE_JSON"

SOURCE_REPO="$(json_field "$RELEASE_JSON" sourceRepository)"
NEXT_VERSION="$(json_field "$RELEASE_JSON" version)"
NEXT_BUILD_ID="$(json_field "$RELEASE_JSON" buildId | tr '[:upper:]' '[:lower:]')"
EXPECTED_SHA="$(json_field "$RELEASE_JSON" sha256 | tr '[:upper:]' '[:lower:]')"
ASSET_NAME="$(json_field "$RELEASE_JSON" assetName)"

[[ "$SOURCE_REPO" == "$EXPECTED_REPO" ]] || fail "Repositorio de origen no coincide con el oficial."
[[ "$NEXT_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Versión inválida en release.json."
[[ "$NEXT_BUILD_ID" =~ ^[a-f0-9]{64}$ ]] || fail "buildId inválido en release.json."
[[ "$EXPECTED_SHA" =~ ^[a-f0-9]{64}$ ]] || fail "SHA-256 inválido en release.json."
[[ "$ASSET_NAME" == "eloisa-extension-${NEXT_VERSION}-${NEXT_BUILD_ID:0:12}.zip" ]] || fail "Nombre de paquete no verificado."

HAS_EXISTING=0
OLD_KEY=""
if [[ -f "${TARGET_DIR}/manifest.json" ]]; then
  HAS_EXISTING=1
  OLD_VERSION="$(json_field "${TARGET_DIR}/manifest.json" version)"
  OLD_VERSION_NAME="$(json_field "${TARGET_DIR}/manifest.json" version_name)"
  OLD_KEY="$(json_field "${TARGET_DIR}/manifest.json" key)"
  [[ "$OLD_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "manifest.json instalado tiene versión inválida."
  DELTA="$(compare_semver "$NEXT_VERSION" "$OLD_VERSION")"
  if [[ "$DELTA" == "0" && "$OLD_VERSION_NAME" == "${NEXT_VERSION}+hhr1.${NEXT_BUILD_ID}" ]]; then
    log "Extensión Eloísa HHR ya está al día (v${NEXT_VERSION}) en: ${TARGET_DIR}"
    prune_backups "$PARENT_DIR"
    exit 0
  fi
  [[ "$DELTA" != "-1" ]] || fail "La versión instalada (${OLD_VERSION}) es posterior a la publicada (${NEXT_VERSION})."
fi

log "Descargando v${NEXT_VERSION}..."
curl -fsSL --max-time 60 "${BASE_URL%/}/eloisa-hhr.zip" -o "$ZIP_FILE"

ACTUAL_SHA="$(shasum -a 256 "$ZIP_FILE" | awk '{print tolower($1)}')"
[[ "$ACTUAL_SHA" == "$EXPECTED_SHA" ]] || fail "La huella SHA-256 de la descarga no coincide con release.json."

# Verificar rutas seguras en el ZIP (sin traversal ni _metadata/).
HAS_MANIFEST=0
while IFS= read -r entry; do
  [[ -z "$entry" || "$entry" == */ ]] && continue
  [[ "$entry" != /* && "$entry" != _metadata/* && "$entry" != *".."* ]] || fail "Ruta no permitida en el ZIP: ${entry}"
  [[ "$entry" == "manifest.json" ]] && HAS_MANIFEST=1
done < <(zipinfo -1 "$ZIP_FILE")
[[ "$HAS_MANIFEST" -eq 1 ]] || fail "El ZIP no contiene manifest.json."

WORK_DIR="$(mktemp -d "${PARENT_DIR}/.hhr-sync-XXXXXX")"
STAGE_DIR="${WORK_DIR}/nueva"
BACKUP_DIR="${WORK_DIR}/anterior"
mkdir -p "$STAGE_DIR"

unzip -qq "$ZIP_FILE" -d "$STAGE_DIR"

[[ -f "${STAGE_DIR}/manifest.json" ]] || fail "Falta manifest.json tras extraer."
NEW_VERSION="$(json_field "${STAGE_DIR}/manifest.json" version)"
NEW_VERSION_NAME="$(json_field "${STAGE_DIR}/manifest.json" version_name)"
NEW_KEY="$(json_field "${STAGE_DIR}/manifest.json" key)"

[[ "$NEW_VERSION" == "$NEXT_VERSION" ]] || fail "Versión de manifest.json no coincide."
[[ "$NEW_VERSION_NAME" == "${NEXT_VERSION}+hhr1.${NEXT_BUILD_ID}" ]] || fail "Huella version_name no coincide."
[[ -n "$NEW_KEY" ]] || fail "El paquete no declara manifest.key."
if [[ "$HAS_EXISTING" -eq 1 && -n "$OLD_KEY" ]]; then
  [[ "$NEW_KEY" == "$OLD_KEY" ]] || fail "La clave de identidad (manifest.key) cambió; actualización rechazada."
fi

if [[ "$HAS_EXISTING" -eq 1 && -d "${TARGET_DIR}/_metadata" ]]; then
  cp -R "${TARGET_DIR}/_metadata" "${STAGE_DIR}/_metadata"
fi

if [[ "$HAS_EXISTING" -eq 1 ]]; then
  mv "$TARGET_DIR" "$BACKUP_DIR"
  if ! mv "$STAGE_DIR" "$TARGET_DIR"; then
    mv "$BACKUP_DIR" "$TARGET_DIR" 2>/dev/null || true
    fail "No se pudo completar el intercambio de la carpeta instalada."
  fi
  prune_backups "$PARENT_DIR" "$WORK_DIR"
  log "Extensión Eloísa HHR v${NEXT_VERSION} actualizada y verificada en: ${TARGET_DIR}"
  log "Si Chrome ya estaba abierto, pulsa Actualizar en chrome://extensions y recarga Eloísa."
else
  mv "$STAGE_DIR" "$TARGET_DIR"
  rmdir "$WORK_DIR" 2>/dev/null || true
  log "Extensión Eloísa HHR v${NEXT_VERSION} instalada y verificada en: ${TARGET_DIR}"
  log "Abre chrome://extensions -> Modo Desarrollador -> Cargar descomprimida y elige esa carpeta (solo una vez)."
fi
