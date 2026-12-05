# Alerta 0-PHI ante cambios estructurales de Eloísa (`DEC-103`, `DEC-104`)

Esta guía explica cómo funciona la detección automática de deriva estructural de Eloísa en la extensión **Rayen → HHR** y cómo conectar opcionalmente una función serverless que analice el cambio con IA y envíe una **alerta por correo electrónico (auto-envío desde tu cuenta Google Workspace / Gmail a ti mismo)** con diagnóstico y propuesta de parche para revisión humana en un PR formal.

## Principios de seguridad (estrictamente invariantes)

1. **Cero ejecución remota en vivo**: la extensión **nunca** descarga, evalúa ni aplica parches o selectores devueltos por ningún servidor externo. La respuesta del webhook se ignora por completo. Si Eloísa cambia algo que los respaldos estructurales (`DEC-100`) no puedan absorber, la extensión degrada de forma segura a Eloísa nativa y solo notifica.
2. **Estrictamente 0 PHI**: el reporte (`hhr-eloisa-drift-v1`) se construye por lista blanca cerrada en `extension/estado/eloisa-drift-skeleton.js` y se revalida en `extension/estado/eloisa-drift-reporter.js` (y nuevamente en el servidor):
   - **Nunca** lee nodos de texto, valores de campos, nombres de pacientes/profesionales, RUN, correos, notas clínicas ni IDs de episodio.
   - Normaliza las rutas (`/dashboard/encounter-list/998877` → `/dashboard/encounter-list/:id`).
   - Conserva únicamente etiquetas HTML, clases `Mui*`/`hhr-*`, IDs de vocabulario cerrado de desarrollador (`#encounter-event-tab-summary`, `#medicationEntrySection`), `data-testid` de íconos MUI y estados ARIA cerrados.
   - Bloquea con rechazo duro (`fail-closed`) cualquier cadena que coincida con patrones de RUN, correo electrónico o secuencias de `>= 7` dígitos.
3. **Opt-in (desactivado por defecto)**: mientras no se configure explícitamente una URL HTTPS en `chrome.storage.local`, la extensión hace **0 llamadas salientes** y conserva el último reporte 0-PHI de forma local (visible en **Copiar diagnóstico técnico** del popup).
4. **Deduplicación 1:1**: cada combinación `eloisaBuildId | failureCode | target | routePattern` se reporta **como máximo una vez** por navegador y una vez en el servidor, evitando inundar el correo.

---

## Despliegue en 5 minutos (Netlify Functions)

El repositorio incluye una plantilla **sin dependencias externas** lista para desplegar: [`scripts/eloisa-drift-webhook-template.mjs`](../scripts/eloisa-drift-webhook-template.mjs).

1. Copia `scripts/eloisa-drift-webhook-template.mjs` a `netlify/functions/eloisa-drift-alert.mjs` en el proyecto de `hhr-hospitalizados.app` (o en un sitio Netlify dedicado).
   - Para persistir la deduplicación entre invocaciones en frío, pasa un `dedupeStore` respaldado por Netlify Blobs o Cloudflare KV a `createDriftWebhookHandler({ dedupeStore })`.
2. Configura las variables de entorno en Netlify (**nunca** las guardes en el repositorio Git):

### Variables base (autenticación + análisis IA)

| Variable | Requerida | Ejemplo | Descripción |
| :--- | :--- | :--- | :--- |
| `DRIFT_WEBHOOK_TOKEN` | Sí | cadena aleatoria (`openssl rand -hex 32`) | Token Bearer compartido entre Chrome y la función. |
| `LLM_PROVIDER` | No | `anthropic` (`openai` o `gemini`) | Proveedor de IA para redactar diagnóstico y propuesta de parche. |
| `LLM_API_KEY` | Sí | clave de API del proveedor elegido | Vive solo en Netlify. |
| `LLM_MODEL` | No | `claude-sonnet-4-20250514` / `gpt-4.1-mini` / `gemini-2.5-flash` | Modelo a invocar. |
| `ELOISA_MAP_RAW_URL` | No | `https://raw.githubusercontent.com/DanielOpazoD/extensioneloisahhr/main/extension/contratos/eloisa-map.js` | Adjunta el mapa actual de selectores al prompt para proponer un diff preciso. |

### Transporte de correo (auto-detectado; elige una opción)

#### Opción A — Google Workspace / Gmail por SMTP directo (auto-envío a tu mismo correo, recomendado en Netlify)

Genera una **Contraseña de aplicación** de 16 caracteres en tu cuenta Google (Seguridad → Verificación en 2 pasos → Contraseñas de aplicaciones) y configura:

| Variable | Valor |
| :--- | :--- |
| `SMTP_USER` | `tu-correo@tu-institucion.cl` |
| `SMTP_PASS` | contraseña de aplicación de 16 caracteres (sin tu clave normal) |
| `SMTP_HOST` | `smtp.gmail.com` *(por defecto)* |
| `SMTP_PORT` | `465` *(por defecto, TLS implícito)* |
| `ALERT_EMAIL_FROM` | *(opcional; por defecto usa `SMTP_USER`)* |
| `ALERT_EMAIL_TO` | *(opcional; por defecto usa `SMTP_USER`, enviándose a sí mismo)* |

#### Opción B — Gmail API con OAuth2 (si Google Workspace desactiva Contraseñas de aplicación, o en Cloudflare Workers)

| Variable | Descripción |
| :--- | :--- |
| `GMAIL_CLIENT_ID` | Client ID OAuth2 de Google Cloud con alcance `https://www.googleapis.com/auth/gmail.send` |
| `GMAIL_CLIENT_SECRET` | Client Secret OAuth2 |
| `GMAIL_REFRESH_TOKEN` | Refresh token de la cuenta emisora |
| `ALERT_EMAIL_FROM` | `tu-correo@tu-institucion.cl` (si omites `ALERT_EMAIL_TO`, se envía a sí mismo) |

#### Opción C — Resend (alternativa con dominio propio)

| Variable | Descripción |
| :--- | :--- |
| `RESEND_API_KEY` | API Key de Resend (`re_...`) |
| `ALERT_EMAIL_FROM` | Remitente verificado en Resend |
| `ALERT_EMAIL_TO` | Destinatario(s) separados por coma |

3. Despliega el sitio. El endpoint quedará en:
   `https://hhr-hospitalizados.app/.netlify/functions/eloisa-drift-alert` (origen ya autorizado en `manifest.json`).

---

## Activación opcional en Chrome (solo en el navegador del administrador)

Abre la consola del **service worker** de la extensión (`chrome://extensions` → **Rayen → HHR** → **Inspeccionar vistas: service worker**) y ejecuta:

```js
await chrome.storage.local.set({
  hhrEloisaDriftAlertConfigV1: {
    enabled: true,
    webhookUrl: 'https://hhr-hospitalizados.app/.netlify/functions/eloisa-drift-alert',
    token: 'EL_MISMO_DRIFT_WEBHOOK_TOKEN',
  },
});
```

Para desactivarlo en cualquier momento:

```js
await chrome.storage.local.remove('hhrEloisaDriftAlertConfigV1');
```

### Inspección local sin desplegar servidor

Incluso con el webhook desactivado, el último reporte estructural 0-PHI queda guardado localmente y aparece resumido en **Copiar diagnóstico técnico** del popup. Para inspeccionarlo completo desde la consola del service worker:

```js
console.log((await chrome.storage.local.get('hhrEloisaDriftLastReportV1')).hhrEloisaDriftLastReportV1);
```
