# Alerta 0-PHI ante cambios estructurales de Eloísa (`DEC-103`)

Esta guía explica cómo funciona la detección automática de deriva estructural de Eloísa en la extensión **Rayen → HHR** y cómo conectar opcionalmente una función serverless que analice el cambio con IA y envíe una **alerta por correo electrónico con diagnóstico y propuesta de parche** para revisión humana en un PR formal.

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

## Despliegue en 5 minutos (Netlify Functions o Cloudflare Workers)

El repositorio incluye una plantilla sin dependencias externas lista para desplegar: [`scripts/eloisa-drift-webhook-template.mjs`](../scripts/eloisa-drift-webhook-template.mjs).

### Opción recomendada: Netlify Functions v2 (en el mismo proyecto `hhr-hospitalizados.app`)

1. Copia `scripts/eloisa-drift-webhook-template.mjs` a `netlify/functions/eloisa-drift-alert.mjs` en el repositorio del portal HHR (o en un sitio Netlify dedicado).
   - Para persistir la deduplicación entre invocaciones en frío en producción, pasa un `dedupeStore` respaldado por Netlify Blobs o Cloudflare KV a `createDriftWebhookHandler({ dedupeStore })`.
2. Configura estas variables de entorno en Netlify (o Cloudflare):

| Variable | Requerida | Ejemplo | Descripción |
| :--- | :--- | :--- | :--- |
| `DRIFT_WEBHOOK_TOKEN` | Sí | cadena aleatoria larga (`openssl rand -hex 32`) | Token Bearer compartido entre Chrome y el webhook. |
| `LLM_PROVIDER` | No | `anthropic` (`openai` o `gemini`) | Proveedor de API para redactar diagnóstico y propuesta de parche. |
| `LLM_API_KEY` | Sí | clave de API del proveedor elegido | Clave privada del servicio LLM (vive solo en el servidor). |
| `LLM_MODEL` | No | `claude-sonnet-4-20250514` / `gpt-4.1-mini` / `gemini-2.5-flash` | Modelo a invocar. |
| `RESEND_API_KEY` | Sí | `re_...` | API Key de [Resend](https://resend.com) para enviar el correo. |
| `ALERT_EMAIL_TO` | Sí | `tu-correo@hospital.cl` | Destinatario(s) separados por coma. |
| `ALERT_EMAIL_FROM` | No | `alertas-eloisa@tu-dominio.app` | Remitente verificado en Resend. |
| `ELOISA_MAP_RAW_URL` | No | `https://raw.githubusercontent.com/DanielOpazoD/extensioneloisahhr/main/extension/contratos/eloisa-map.js` | Adjunta el mapa actual de selectores al prompt para proponer un diff preciso. |

3. Despliega el sitio. El endpoint quedará en:
   `https://<tu-sitio>.netlify.app/.netlify/functions/eloisa-drift-alert` (o `https://hhr-hospitalizados.app/.netlify/functions/eloisa-drift-alert`, origen ya autorizado en `manifest.json`).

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
