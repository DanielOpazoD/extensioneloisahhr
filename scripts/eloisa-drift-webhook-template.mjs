/**
 * Serverless webhook template: 0-PHI Eloísa structural drift analyzer + email alert (DEC-103, DEC-104).
 *
 * Compatible with Netlify Functions v2, Cloudflare Workers, and Node 20+ Web Fetch servers.
 * Strictly read-only diagnostic pipeline:
 *   1. Verifies shared bearer token (constant-time comparison, fail-closed).
 *   2. Re-validates the hhr-eloisa-drift-v1 schema and rejects any potential PHI (422).
 *   3. Deduplicates by fingerprint (eloisaBuildId|failureCode|target|routePattern) so each real
 *      Eloísa change triggers at most one LLM analysis + email alert.
 *   4. Calls Anthropic, OpenAI, or Gemini with ONLY the 0-PHI skeleton + current eloisa-map.js
 *      to draft a root-cause diagnosis and a proposed patch for human PR review.
 *   5. Sends the alert email via Google Workspace / Gmail SMTPS (self-send supported out of the
 *      box with zero external dependencies), Gmail REST API (OAuth2), or Resend.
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
const SIMPLE_EMAIL_RE = /^[^\s<>@\r\n]+@[^\s<>@\r\n]+\.[^\s<>@\r\n]+$/;
const RUN_RE = /\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const LONG_DIGITS_RE = /\d{7,}/;
const MAX_BODY_BYTES = 24_000;
const MAX_SKELETON_CHARS = 6_000;
const SMTP_TIMEOUT_MS = 10_000;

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

function toBase64(text) {
  if (typeof Buffer !== 'undefined') return Buffer.from(text, 'utf8').toString('base64');
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function toBase64Url(text) {
  return toBase64(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function wrapBase64(b64) {
  const lines = [];
  for (let i = 0; i < b64.length; i += 76) lines.push(b64.slice(i, i + 76));
  return lines.join('\r\n');
}

function parseAddressList(raw) {
  const list = String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
  for (const addr of list) {
    if (!SIMPLE_EMAIL_RE.test(addr)) throw new Error('invalid_email_address');
  }
  return list;
}

export function buildRfc2822Message({ from, to, subject, text }) {
  const safeFrom = String(from || '').trim();
  if (!SIMPLE_EMAIL_RE.test(safeFrom)) throw new Error('invalid_from_address');
  const recipients = Array.isArray(to) ? to : parseAddressList(to);
  if (!recipients.length || recipients.some(addr => !SIMPLE_EMAIL_RE.test(addr))) {
    throw new Error('invalid_to_address');
  }
  const cleanSubject = String(subject || '').replace(/[\r\n]+/g, ' ').trim();
  const encodedSubject = `=?UTF-8?B?${toBase64(cleanSubject)}?=`;
  const bodyBase64 = wrapBase64(toBase64(String(text || '')));
  return [
    `From: ${safeFrom}`,
    `To: ${recipients.join(', ')}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    bodyBase64,
    '',
  ].join('\r\n');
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

export async function sendViaGmailSmtp(
  { from, to, subject, text, host = 'smtp.gmail.com', port = 465, user, pass, timeoutMs = SMTP_TIMEOUT_MS },
  smtpConnect
) {
  const safeUser = String(user || '').trim();
  const safePass = String(pass || '');
  if (!safeUser || !safePass) throw new Error('missing_smtp_credentials');
  const recipients = Array.isArray(to) ? to : parseAddressList(to);
  const rawMessage = buildRfc2822Message({ from: from || safeUser, to: recipients, subject, text });

  const connect = smtpConnect || (async opts => {
    const tls = await import('node:tls');
    return new Promise((resolve, reject) => {
      const sock = tls.connect({ host: opts.host, port: opts.port, servername: opts.host }, () => resolve(sock));
      sock.once('error', reject);
    });
  });

  const socket = await connect({ host, port });
  let buffer = '';
  let waiter = null;
  let fatal = null;

  const onData = chunk => {
    buffer += String(chunk);
    tryFlush();
  };
  const onError = err => {
    fatal = err;
    if (waiter) {
      const { reject } = waiter;
      waiter = null;
      reject(err);
    }
  };
  const tryFlush = () => {
    if (!waiter) return;
    const lines = buffer.split('\r\n');
    if (lines.length < 2) return;
    for (let i = 0; i < lines.length - 1; i += 1) {
      if (/^\d{3} /.test(lines[i])) {
        const response = lines.slice(0, i + 1).join('\r\n');
        buffer = lines.slice(i + 1).join('\r\n');
        const code = Number(lines[i].slice(0, 3));
        const { resolve } = waiter;
        waiter = null;
        resolve({ code, response });
        return;
      }
    }
  };

  socket.on('data', onData);
  socket.on('error', onError);

  const readReply = expectedCode => new Promise((resolve, reject) => {
    if (fatal) { reject(fatal); return; }
    const timer = setTimeout(() => {
      waiter = null;
      reject(new Error('smtp_timeout'));
    }, timeoutMs);
    waiter = {
      resolve: reply => {
        clearTimeout(timer);
        if (reply.code !== expectedCode) reject(new Error(`smtp_unexpected_${reply.code}`));
        else resolve(reply);
      },
      reject: err => {
        clearTimeout(timer);
        reject(err);
      },
    };
    tryFlush();
  });

  const cmd = async (line, expectedCode) => {
    socket.write(line + '\r\n');
    return readReply(expectedCode);
  };

  try {
    await readReply(220);
    await cmd('EHLO hhr-drift-alert.local', 250);
    await cmd('AUTH LOGIN', 334);
    await cmd(toBase64(safeUser), 334);
    await cmd(toBase64(safePass), 235);
    await cmd(`MAIL FROM:<${from || safeUser}>`, 250);
    for (const rcpt of recipients) await cmd(`RCPT TO:<${rcpt}>`, 250);
    await cmd('DATA', 354);
    socket.write(rawMessage + '\r\n.\r\n');
    await readReply(250);
    await cmd('QUIT', 221).catch(() => {});
    return { delivered: true, transport: 'smtp' };
  } finally {
    socket.off?.('data', onData);
    socket.off?.('error', onError);
    socket.end?.();
    socket.destroy?.();
  }
}

export async function sendViaGmailApi(
  { from, to, subject, text, clientId, clientSecret, refreshToken },
  fetchImpl = fetch
) {
  if (!clientId || !clientSecret || !refreshToken) throw new Error('missing_gmail_oauth_config');
  const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  if (!tokenRes.ok) throw new Error(`gmail_oauth_http_${tokenRes.status}`);
  const tokenData = await tokenRes.json();
  const accessToken = String(tokenData?.access_token || '').trim();
  if (!accessToken) throw new Error('gmail_oauth_missing_token');

  const raw = toBase64Url(buildRfc2822Message({ from, to, subject, text }));
  const sendRes = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ raw }),
  });
  if (!sendRes.ok) throw new Error(`gmail_send_http_${sendRes.status}`);
  return { delivered: true, transport: 'gmail_api' };
}

function buildEmailContent({ report, fingerprint, diagnosis }) {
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
  return { subject, text };
}

export async function sendEmailAlert(
  { report, fingerprint, diagnosis, env },
  fetchImpl = fetch,
  smtpConnect
) {
  const { subject, text } = buildEmailContent({ report, fingerprint, diagnosis });
  const explicit = String(env.MAIL_TRANSPORT || '').trim().toLowerCase();
  const smtpUser = String(env.SMTP_USER || '').trim();
  const smtpPass = String(env.SMTP_PASS || '');
  const hasSmtp = Boolean(smtpUser && smtpPass);
  const hasGmailApi = Boolean(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN);
  const hasResend = Boolean(String(env.RESEND_API_KEY || '').trim());

  const transport = explicit || (hasSmtp ? 'smtp' : hasGmailApi ? 'gmail_api' : hasResend ? 'resend' : '');
  if (!transport) throw new Error('missing_email_config');

  if (transport === 'smtp') {
    const from = String(env.ALERT_EMAIL_FROM || smtpUser).trim();
    const to = parseAddressList(env.ALERT_EMAIL_TO || from);
    return sendViaGmailSmtp(
      {
        from,
        to,
        subject,
        text,
        host: String(env.SMTP_HOST || 'smtp.gmail.com').trim(),
        port: Number(env.SMTP_PORT) || 465,
        user: smtpUser,
        pass: smtpPass,
      },
      smtpConnect
    );
  }

  if (transport === 'gmail_api') {
    const from = String(env.ALERT_EMAIL_FROM || env.ALERT_EMAIL_TO || '').trim();
    const to = parseAddressList(env.ALERT_EMAIL_TO || from);
    return sendViaGmailApi(
      {
        from,
        to,
        subject,
        text,
        clientId: String(env.GMAIL_CLIENT_ID || '').trim(),
        clientSecret: String(env.GMAIL_CLIENT_SECRET || '').trim(),
        refreshToken: String(env.GMAIL_REFRESH_TOKEN || '').trim(),
      },
      fetchImpl
    );
  }

  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const to = parseAddressList(env.ALERT_EMAIL_TO || '');
  const from = String(env.ALERT_EMAIL_FROM || 'alertas-eloisa@hhr-hospitalizados.app').trim();
  if (!apiKey || !to.length) throw new Error('missing_email_config');

  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!res.ok) throw new Error(`resend_http_${res.status}`);
  return { delivered: true, transport: 'resend' };
}

export function createDriftWebhookHandler({
  env = globalThis.process?.env || {},
  fetchImpl = fetch,
  smtpConnect,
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
    await sendEmailAlert({ report, fingerprint, diagnosis, env }, fetchImpl, smtpConnect);
    await store.put(fingerprint);

    return json(200, { ok: true, status: 'analyzed_and_notified', fingerprint });
  };
}

export default createDriftWebhookHandler();
