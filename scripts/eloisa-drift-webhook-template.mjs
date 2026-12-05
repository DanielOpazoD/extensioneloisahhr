/**
 * Serverless webhook template: 0-PHI Eloísa structural drift analyzer + email alert (DEC-103).
 *
 * Compatible with Netlify Functions v2, Cloudflare Workers, and Node 20+ Web Fetch servers.
 * Strictly read-only diagnostic pipeline:
 *   1. Verifies shared bearer token (constant-time comparison, fail-closed).
 *   2. Re-validates the hhr-eloisa-drift-v1 schema and rejects any potential PHI (422).
 *   3. Deduplicates by fingerprint (eloisaBuildId|failureCode|target|routePattern) so each real
 *      Eloísa change triggers at most one LLM analysis + email alert.
 *   4. Calls Anthropic, OpenAI, or Gemini with ONLY the 0-PHI skeleton + current eloisa-map.js
 *      to draft a root-cause diagnosis and a proposed patch for human PR review.
 *   5. Emails the diagnosis + patch proposal via Resend API.
 *   6. NEVER returns executable code to Chrome.
 */
const SCHEMA = 'hhr-eloisa-drift-v1';
const ALLOWED_CODES = new Set([
  'webpack_drift',
  'view_unrecognized',
  'worklist_jsx_fallback',
  'worklist_sorted_fallback',
  'worklist_nursing_fallback',
  'medication_units_fallback',
]);
const SAFE_TOKEN_RE = /^[a-z0-9._:-]{1,64}$/i;
const SAFE_ROUTE_RE = /^\/(?:[a-z0-9:_-]{1,40}(?:\/[a-z0-9:_-]{1,40}){0,7})?$/i;
const RUN_RE = /\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const LONG_DIGITS_RE = /\d{7,}/;
const MAX_BODY_BYTES = 24_000;
const MAX_SKELETON_CHARS = 6_000;

export function containsPotentialPhi(value) {
  const text = String(value || '');
  return Boolean(text) && (RUN_RE.test(text) || EMAIL_RE.test(text) || LONG_DIGITS_RE.test(text));
}

function timingSafeEqualString(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  const maxLen = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0 && left.length > 0;
}

export function validateDriftPayload(payload) {
  if (!payload || typeof payload !== 'object') return { ok: false, error: 'invalid_json_object' };
  if (payload.schema !== SCHEMA || payload.phiFree !== true) return { ok: false, error: 'invalid_schema' };
  const failureCode = String(payload.failureCode || '').trim().toLowerCase();
  if (!ALLOWED_CODES.has(failureCode)) return { ok: false, error: 'invalid_failure_code' };
  const eloisaBuildId = String(payload.eloisaBuildId || 'unknown').trim();
  const target = String(payload.target || 'unknown').trim().toLowerCase();
  const routePattern = String(payload.routePattern || '/').trim();
  if (!SAFE_TOKEN_RE.test(eloisaBuildId) || !SAFE_TOKEN_RE.test(target) || !SAFE_ROUTE_RE.test(routePattern)) {
    return { ok: false, error: 'invalid_structural_fields' };
  }
  const skeleton = typeof payload.skeleton === 'string' ? payload.skeleton : '';
  if (skeleton.length > MAX_SKELETON_CHARS) return { ok: false, error: 'skeleton_too_large' };
  if (containsPotentialPhi(JSON.stringify(payload))) return { ok: false, error: 'potential_phi_rejected' };

  const fingerprint = `${eloisaBuildId}|${failureCode}|${target}|${routePattern}`;
  return {
    ok: true,
    fingerprint,
    report: {
      schema: SCHEMA,
      phiFree: true,
      extensionVersion: String(payload.extensionVersion || 'unknown'),
      eloisaBuildId,
      failureCode,
      target,
      routePattern,
      viewport: String(payload.viewport || 'unknown'),
      domSignals: payload.domSignals || {},
      skeleton,
    },
  };
}

export function buildDiagnosticPrompt(report, eloisaMapSource = '') {
  return [
    'Eres un ingeniero experto en la extensión Chrome MV3 «Rayen → HHR» (Eloísa / Next.js + MUI).',
    'Recibiste un reporte estructural 0-PHI de una deriva detectada en producción.',
    'Tu tarea es producir un diagnóstico claro en español y una propuesta de parche para revisión humana en PR:',
    '1) Causa raíz más probable (qué ID de Webpack, pestaña, sección o contenedor MUI cambió).',
    '2) Archivos de la extensión probablemente afectados (`eloisa-map.js`, hooks MAIN o presentación).',
    '3) Propuesta concreta de parche (diff o bloque de código sugerido, nunca para ejecución en vivo).',
    '4) Checklist breve de verificación antes de fusionar el PR.',
    '',
    '### Reporte 0-PHI recibido',
    '```json',
    JSON.stringify(report, null, 2),
    '```',
    ...(eloisaMapSource
      ? ['', '### Referencia actual de `extension/contratos/eloisa-map.js`', '```js', eloisaMapSource.slice(0, 14_000), '```']
      : []),
  ].join('\n');
}

export async function analyzeWithLlm(prompt, env, fetchImpl = fetch) {
  const provider = String(env.LLM_PROVIDER || 'anthropic').trim().toLowerCase();
  const apiKey = String(env.LLM_API_KEY || '').trim();
  if (!apiKey) throw new Error('missing_llm_api_key');

  if (provider === 'openai') {
    const model = env.LLM_MODEL || 'gpt-4.1-mini';
    const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, temperature: 0.1, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!res.ok) throw new Error(`openai_http_${res.status}`);
    const data = await res.json();
    return String(data?.choices?.[0]?.message?.content || '').trim();
  }

  if (provider === 'gemini') {
    const model = env.LLM_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    if (!res.ok) throw new Error(`gemini_http_${res.status}`);
    const data = await res.json();
    return String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  }

  const model = env.LLM_MODEL || 'claude-sonnet-4-20250514';
  const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model, max_tokens: 1800, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw new Error(`anthropic_http_${res.status}`);
  const data = await res.json();
  const block = Array.isArray(data?.content) ? data.content.find(item => item.type === 'text') : null;
  return String(block?.text || '').trim();
}

export async function sendEmailAlert({ report, fingerprint, diagnosis, env }, fetchImpl = fetch) {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const to = String(env.ALERT_EMAIL_TO || '').trim();
  const from = String(env.ALERT_EMAIL_FROM || 'alertas-eloisa@hhr-hospitalizados.app').trim();
  if (!apiKey || !to) throw new Error('missing_email_config');

  const subject = `[Eloísa Deriva 0-PHI] ${report.failureCode} · ${report.target} · build ${report.eloisaBuildId}`;
  const text = [
    'Se detectó un cambio estructural en Eloísa (reporte estrictamente 0-PHI, sin ejecución remota).',
    '',
    `Huella: ${fingerprint}`,
    `Extensión: v${report.extensionVersion}`,
    `Build Eloísa: ${report.eloisaBuildId}`,
    `Código: ${report.failureCode}`,
    `Objetivo: ${report.target}`,
    `Ruta normalizada: ${report.routePattern}`,
    '',
    '=== Diagnóstico y propuesta de parche (para revisión humana en PR) ===',
    '',
    diagnosis || '(Sin salida del modelo; revisar esqueleto adjunto)',
    '',
    '=== Esqueleto estructural 0-PHI ===',
    report.skeleton || '(Vacío)',
  ].join('\n');

  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from, to: to.split(',').map(s => s.trim()).filter(Boolean), subject, text }),
  });
  if (!res.ok) throw new Error(`resend_http_${res.status}`);
  return { delivered: true };
}

export function createDriftWebhookHandler({
  env = globalThis.process?.env || {},
  fetchImpl = fetch,
  dedupeStore,
} = {}) {
  const memorySeen = new Map();
  const store = dedupeStore || {
    has: async key => memorySeen.has(key),
    put: async key => {
      memorySeen.set(key, Date.now());
      if (memorySeen.size > 200) memorySeen.delete(memorySeen.keys().next().value);
    },
  };

  const json = (status, body) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  return async function handleDriftWebhook(request) {
    if (request.method !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' });

    const expectedToken = String(env.DRIFT_WEBHOOK_TOKEN || '').trim();
    if (!expectedToken) return json(503, { ok: false, error: 'webhook_not_configured' });

    const authHeader = String(request.headers.get('authorization') || '');
    const providedToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!timingSafeEqualString(providedToken, expectedToken)) {
      return json(401, { ok: false, error: 'unauthorized' });
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return json(413, { ok: false, error: 'payload_too_large' });

    let parsed;
    try { parsed = JSON.parse(rawBody); } catch { return json(400, { ok: false, error: 'invalid_json' }); }

    const validated = validateDriftPayload(parsed);
    if (!validated.ok) return json(422, { ok: false, error: validated.error });

    const { report, fingerprint } = validated;
    if (await store.has(fingerprint)) {
      return json(200, { ok: true, status: 'already_notified', fingerprint });
    }

    let eloisaMapSource = '';
    if (env.ELOISA_MAP_RAW_URL) {
      try {
        const mapRes = await fetchImpl(env.ELOISA_MAP_RAW_URL, { method: 'GET' });
        if (mapRes.ok) eloisaMapSource = await mapRes.text();
      } catch { /* Proceed without eloisa-map.js if GitHub raw is unreachable. */ }
    }

    const prompt = buildDiagnosticPrompt(report, eloisaMapSource);
    const diagnosis = await analyzeWithLlm(prompt, env, fetchImpl);
    await sendEmailAlert({ report, fingerprint, diagnosis, env }, fetchImpl);
    await store.put(fingerprint);

    return json(200, { ok: true, status: 'analyzed_and_notified', fingerprint });
  };
}

export default createDriftWebhookHandler();
