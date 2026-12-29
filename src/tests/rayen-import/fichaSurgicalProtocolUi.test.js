// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/message-contract.js';
import '../../../extension/ficha/hhr-ficha-surgical-protocol.js';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('HhrFichaSurgicalProtocol UI (DEC-177)', () => {
  let main;
  let card;
  let vitalsCard;
  let createObjectURL;
  let revokeObjectURL;
  let copiedTexts;

  beforeEach(() => {
    document.body.innerHTML = '';
    main = document.createElement('main');
    vitalsCard = document.createElement('div');
    vitalsCard.id = 'vitalSignsEntry';
    vitalsCard.className = 'MuiCard-root';
    card = document.createElement('div');
    card.id = 'evolution';
    card.className = 'MuiCard-root';
    main.append(vitalsCard, card);
    document.body.append(main);

    globalThis.HhrEloisaMap = {
      episodeOf: () => '555',
      vitalCardOf: root => root.querySelector('#vitalSignsEntry'),
      evolutionCardOf: root => root.querySelector('#evolution'),
    };
    copiedTexts = [];
    globalThis.HhrSharedUtils = {
      copyText: vi.fn(async text => { copiedTexts.push(text); return true; }),
    };
    globalThis.chrome = {
      runtime: {
        getURL: path => `chrome-extension://test-ext/${path}`,
      },
    };
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-protocol');
    revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => {
    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
    delete globalThis.HhrEloisaMap;
    delete globalThis.HhrSharedUtils;
    delete globalThis.chrome;
  });

  it('opens isolated login dialog when disconnected and reloads protocols on authenticated postMessage', async () => {
    let connected = false;
    const send = vi.fn(async msg => {
      if (msg.action === 'list') {
        if (!connected) return { ok: true, connected: false, surgeries: [] };
        return {
          ok: true,
          connected: true,
          surgeries: [
            {
              opreId: '4077',
              isCurrentEpisode: true,
              dateDisplay: '18-12-2026',
              intervention: 'Apendicectomia',
              postDiagnosis: 'Apendicitis aguda',
              surgeon: 'Dra. Prueba Uno',
            },
            {
              opreId: null,
              isCurrentEpisode: true,
              dateDisplay: '19-12-2026',
              intervention: 'Aseo quirurgico',
              postDiagnosis: 'Herida',
              surgeon: 'Dr. Guardia',
            },
            {
              opreId: '3010',
              isCurrentEpisode: false,
              dateDisplay: '10-05-2024',
              intervention: 'Colecistectomia',
              postDiagnosis: 'Colelitiasis',
              surgeon: 'Dr. Anterior',
            },
          ],
        };
      }
      if (msg.action === 'begin-login') {
        return { ok: true, flowId: 'flow-123', url: 'chrome-extension://test-ext/pabellon-login.html?flow=flow-123' };
      }
      if (msg.action === 'read') {
        return {
          ok: true,
          opreId: msg.opreId,
          pdfBase64: btoa('%PDF-1.5\n%%EOF'),
          parsed: {
            fecha: '18-12-2026',
            diagnosticoPreop: 'Apendicitis',
            diagnosticoPostop: 'Apendicitis aguda',
            detalleOperatorio: 'Sin incidentes.',
            equipo: { cirujano1: 'Dra. Prueba Uno', anestesista: 'Dr. Anestesista' },
          },
          summaryText: 'Protocolo operatorio (18-12-2026):\n- Intervención: Apendicectomia',
        };
      }
      return { ok: true };
    });

    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.refresh('555', main);
    await flush();

    // Disconnected compact strip shows Conectar Pabellon button inside Evolución, never in Signos vitales.
    expect(vitalsCard.querySelector('.hhr-surgical-protocols')).toBeNull();
    const connectBtn = card.querySelector('.hhr-surgical-protocols button');
    expect(connectBtn.textContent).toBe('Conectar Pabellón');

    connectBtn.click();
    await flush();

    const loginDialog = document.querySelector('dialog.hhr-surgical-dialog');
    expect(loginDialog?.open).toBe(true);
    expect(loginDialog.querySelector('iframe').src).toContain('pabellon-login.html?flow=flow-123');

    // Foreign origin message must be ignored.
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://evil.example',
      data: { type: 'HHR_PABELLON_LOGIN_STATE', flowId: 'flow-123', state: 'authenticated' },
    }));
    expect(document.querySelector('dialog.hhr-surgical-dialog')).not.toBeNull();

    // Legitimate extension origin closes dialog and loads surgeries.
    connected = true;
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'chrome-extension://test-ext',
      data: { type: 'HHR_PABELLON_LOGIN_STATE', flowId: 'flow-123', state: 'authenticated' },
    }));
    await flush();
    await flush();

    expect(document.querySelector('dialog.hhr-surgical-dialog')).toBeNull();
    const rows = card.querySelectorAll('.hhr-surgical-row');
    expect(rows).toHaveLength(3);
    expect(card.querySelector('.hhr-surgical-pending')?.textContent).toBe('Protocolo pendiente');
    const history = card.querySelector('details.hhr-surgical-history');
    expect(history?.open).toBe(false);
    expect(history.querySelector('summary').textContent).toContain('Historial quirúrgico previo (1)');

    // Clicking Ver protocolo opens viewer modal with structured fields + PDF iframe.
    const viewBtn = [...card.querySelectorAll('button')].find(b => b.textContent === 'Ver protocolo');
    viewBtn.click();
    await flush();

    const viewer = document.querySelector('dialog.hhr-surgical-viewer');
    expect(viewer?.open).toBe(true);
    expect(viewer.textContent).toContain('Sin incidentes.');
    expect(viewer.querySelector('iframe.hhr-surgical-pdf').src).toBe('blob:mock-protocol');

    // Clicking Copiar resumen copies text.
    const copyBtn = [...viewer.querySelectorAll('button')].find(b => b.textContent === 'Copiar resumen');
    copyBtn.click();
    await flush();
    expect(copiedTexts[0]).toContain('Apendicectomia');

    // Switching back to Eloisa original removes strip and revokes blob URL.
    view.refresh(null, main);
    expect(card.querySelector('.hhr-surgical-protocols')).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-protocol');
  });

  it('attaches non-PHI diagnostic tooltip on empty caption when connected with no surgeries', async () => {
    const send = vi.fn(async () => ({
      ok: true,
      connected: true,
      surgeries: [],
      diag: { facId: 1342, source: 'tab', tier: 'empty', statuses: [204, 204], raw: 0 },
    }));
    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.refresh('555', main);
    await flush();

    const caption = card.querySelector('.hhr-surgical-caption');
    expect(caption?.textContent).toBe('Sin cirugías registradas');
    expect(caption?.title).toBe('Pabellón fac:1342 · tab · empty · HTTP 204,204 · raw:0');
  });

  it('cancels pending protocol viewer and clipboard copy on disconnect or episode change and deduplicates simultaneous reads', async () => {
    let resolveRead;
    let readCalls = 0;
    let currentRouteEnc = '555';
    globalThis.HhrEloisaMap.episodeOf = () => currentRouteEnc;
    const send = vi.fn(msg => {
      if (msg.action === 'list') {
        return Promise.resolve({
          ok: true,
          connected: true,
          surgeries: [{ opreId: '4077', isCurrentEpisode: true, dateDisplay: '18-12-2026', intervention: 'Apendicectomia' }],
        });
      }
      if (msg.action === 'read') {
        readCalls += 1;
        return new Promise(resolve => { resolveRead = resolve; });
      }
      return Promise.resolve({ ok: true, connected: false });
    });

    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.refresh('555', main);
    await flush();

    // Clicking Ver protocolo and Copiar resumen simultaneously issues only 1 read.
    const viewBtn = [...card.querySelectorAll('button')].find(b => b.textContent === 'Ver protocolo');
    const copyBtn = [...card.querySelectorAll('button')].find(b => b.textContent === 'Copiar resumen');
    const salirBtn = [...card.querySelectorAll('button')].find(b => b.textContent === 'Salir');
    viewBtn.click();
    copyBtn.click();
    expect(readCalls).toBe(1);

    // Clicking Salir invalidates pending read so neither viewer nor clipboard triggers.
    salirBtn.click();
    await flush();
    resolveRead({ ok: true, opreId: '4077', pdfBase64: btoa('%PDF-1.5\n%%EOF'), summaryText: 'Resumen privado' });
    await flush();
    expect(document.querySelector('dialog.hhr-surgical-viewer')).toBeNull();
    expect(copiedTexts).toHaveLength(0);

    // Route change while copy is in flight also suppresses clipboard write.
    view.refresh('556', main);
    currentRouteEnc = '556';
    await flush();
    const copyBtn2 = [...card.querySelectorAll('button')].find(b => b.textContent === 'Copiar resumen');
    copyBtn2.click();
    currentRouteEnc = '999';
    resolveRead({ ok: true, opreId: '4077', pdfBase64: btoa('%PDF-1.5\n%%EOF'), summaryText: 'Resumen otro episodio' });
    await flush();
    expect(copiedTexts).toHaveLength(0);
  });

  it('keeps disconnected state and omits empty caption when an error omits connected flag', async () => {
    const send = vi.fn(async () => ({ ok: false, error: 'Error de prueba.' }));
    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.refresh('555', main);
    await flush();

    const text = card.querySelector('.hhr-surgical-protocols').textContent;
    expect(text).toContain('Conectar Pabellón');
    expect(text).toContain('Error de prueba.');
    expect(text).not.toContain('Sin cirugías registradas');
  });

  it('invalidates cached protocol on Actualizar and surfaces partial active-stage warning', async () => {
    let version = 1;
    let partial = true;
    const send = vi.fn(async msg => {
      if (msg.action === 'list') {
        return {
          ok: true,
          connected: true,
          partial,
          surgeries: [{ opreId: '4077', isCurrentEpisode: true, dateDisplay: '18-12-2026', intervention: 'Apendicectomia' }],
        };
      }
      if (msg.action === 'read') {
        return { ok: true, opreId: '4077', pdfBase64: btoa('%PDF-1.5\n%%EOF'), summaryText: `Resumen v${version}` };
      }
      return { ok: true, connected: false };
    });

    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.refresh('555', main);
    await flush();

    // Partial flag must be shown explicitly on the card.
    expect(card.querySelector('.hhr-surgical-error')?.textContent).toContain('incompleta');

    // First copy caches v1.
    const copyBtn1 = [...card.querySelectorAll('button')].find(b => b.textContent === 'Copiar resumen');
    copyBtn1.click();
    await flush();
    expect(copiedTexts[0]).toBe('Resumen v1');

    // Backend updates protocol; clicking Actualizar clears protocolCache so next copy gets v2.
    version = 2;
    partial = false;
    const refreshBtn = [...card.querySelectorAll('button')].find(b => b.textContent === 'Actualizar');
    refreshBtn.click();
    await flush();
    expect(card.querySelector('.hhr-surgical-error')).toBeNull();

    const copyBtn2 = [...card.querySelectorAll('button')].find(b => b.textContent === 'Copiar resumen');
    copyBtn2.click();
    await flush();
    expect(copiedTexts[1]).toBe('Resumen v2');
  });

  it('surfaces disconnect failure without falsely marking disconnected and clears cached protocol on expiry', async () => {
    let failDisconnect = true;
    let expireNextRead = false;
    let readCount = 0;
    const send = vi.fn(async msg => {
      if (msg.action === 'list') {
        return {
          ok: true,
          connected: true,
          surgeries: [{ opreId: '4077', isCurrentEpisode: true, dateDisplay: '18-12-2026', intervention: 'Apendicectomia' }],
        };
      }
      if (msg.action === 'disconnect') {
        return failDisconnect ? { ok: false, error: 'Desconexión rechazada.' } : { ok: true, connected: false };
      }
      if (msg.action === 'read') {
        readCount += 1;
        if (expireNextRead) return { ok: false, connected: false, expired: true };
        return { ok: true, opreId: '4077', pdfBase64: btoa('%PDF-1.5\n%%EOF'), summaryText: `Resumen #${readCount}` };
      }
      return { ok: true };
    });

    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.refresh('555', main);
    await flush();

    // Failed disconnect keeps connected state and renders error.
    const salirBtn = [...card.querySelectorAll('button')].find(b => b.textContent === 'Salir');
    salirBtn.click();
    await flush();
    expect(card.querySelector('.hhr-surgical-error')?.textContent).toContain('Desconexión rechazada.');
    expect(card.textContent).not.toContain('Conectar Pabellón');

    // Expiry during copySummary transitions cleanly to disconnected and clears protocol cache.
    expireNextRead = true;
    const copyBtn = [...card.querySelectorAll('button')].find(b => b.textContent === 'Copiar resumen');
    copyBtn.click();
    await flush();
    expect(card.textContent).toContain('Conectar Pabellón');
  });

  it('mounts inside Otros slot, shares episode state with annotation rail, and supports reversible draft insertion (DEC-177)', async () => {
    let listCalls = 0;
    const send = vi.fn(async msg => {
      if (msg.action === 'list') {
        listCalls += 1;
        return {
          ok: true,
          connected: true,
          surgeries: [{
            opreId: '4077',
            isCurrentEpisode: true,
            dateDisplay: '18-12-2026',
            intervention: 'Apendicectomia',
            postDiagnosis: 'Apendicitis aguda',
            surgeon: 'Dra. Prueba Uno',
          }],
        };
      }
      if (msg.action === 'read') {
        return {
          ok: true,
          opreId: msg.opreId,
          pdfBase64: btoa('%PDF-1.5\n%%EOF'),
          parsed: { fecha: '18-12-2026', detalleOperatorio: 'Sin incidentes.' },
          summaryText: 'Protocolo operatorio (18-12-2026):\n- Intervención: Apendicectomia',
        };
      }
      return { ok: true };
    });

    const otherSlot = document.createElement('div');
    otherSlot.className = 'hhr-evo-other-slot';
    card.append(otherSlot);

    const counts = [];
    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.onCurrentCount(count => counts.push(count));
    view.refresh('555', main, otherSlot);
    await flush();

    expect(vitalsCard.querySelector('.hhr-surgical-protocols')).toBeNull();
    expect(otherSlot.querySelector('.hhr-surgical-protocols')).not.toBeNull();
    expect(counts.at(-1)).toBe(1);

    // Mounting inside Evolución annotation rail reuses loaded surgeries without refetching.
    const rail = document.createElement('aside');
    document.body.append(rail);
    let draft = 'Nota previa.';
    const inline = view.mountInline({
      encId: '555',
      container: rail,
      compact: true,
      insertDraft: () => ({
        apply(text) {
          const prev = draft;
          draft = `${prev}\n${text}`;
          return { undo: () => { draft = prev; }, cleanup: () => {} };
        },
      }),
    });
    expect(listCalls).toBe(1);
    const insertBtn = [...rail.querySelectorAll('button')].find(b => b.textContent === 'Insertar');
    expect(insertBtn).toBeTruthy();

    insertBtn.click();
    await flush();
    expect(draft).toContain('Apendicectomia');
    expect(insertBtn.textContent).toBe('Deshacer');

    insertBtn.click();
    expect(draft).toBe('Nota previa.');
    expect(insertBtn.textContent).toBe('Insertar');

    inline.unmount();
    expect(rail.querySelector('.hhr-surgical-protocols')).toBeNull();
  });

  it('starts collapsed and lazy in Evolución rail, hides errors while closed, and recovers on expand (DEC-177)', async () => {
    let calls = 0;
    const send = vi.fn(async msg => {
      if (msg.action === 'list') {
        calls += 1;
        if (calls === 1) return { ok: false, error: 'Error transitorio.' };
        return {
          ok: true,
          connected: true,
          surgeries: [{
            opreId: '4077',
            isCurrentEpisode: true,
            dateDisplay: '18-12-2026',
            intervention: 'Apendicectomia',
          }],
        };
      }
      return { ok: true };
    });

    // Detached Otros slot (user reading Medicina/Enfermería) must not query Pabellón prematurely.
    const detachedSlot = document.createElement('div');
    detachedSlot.className = 'hhr-evo-other-slot';
    const view = globalThis.HhrFichaSurgicalProtocol.create({ send });
    view.refresh('555', main, detachedSlot);
    await flush();
    expect(calls).toBe(0);

    // Collapsible companion rail stays collapsed with zero network requests and no visible button/error.
    const rail = document.createElement('aside');
    document.body.append(rail);
    const inline = view.mountInline({ encId: '555', container: rail, compact: true, collapsible: true });
    await flush();
    expect(calls).toBe(0);
    const disclosure = rail.querySelector('details.hhr-surgical-disclosure');
    expect(disclosure?.open).toBe(false);
    expect(rail.querySelector('button')).toBeNull();
    expect(rail.querySelector('.hhr-surgical-error')).toBeNull();

    // First expand loads on demand; closing hides the transient error; reopening retries and succeeds.
    disclosure.open = true;
    await flush();
    await flush();
    expect(calls).toBe(1);
    expect(rail.querySelector('.hhr-surgical-error')?.textContent).toContain('Error transitorio.');

    disclosure.open = false;
    await flush();
    expect(rail.querySelector('.hhr-surgical-error')).toBeNull();

    disclosure.open = true;
    await flush();
    await flush();
    expect(calls).toBe(2);
    expect(rail.querySelector('.hhr-surgical-error')).toBeNull();
    expect(rail.textContent).toContain('Apendicectomia');

    // Attaching the Otros slot and calling ensureLoaded reuses loaded state without duplicate fetch.
    card.append(detachedSlot);
    view.ensureLoaded();
    await flush();
    expect(calls).toBe(2);
    expect(detachedSlot.textContent).toContain('Apendicectomia');

    inline.unmount();
  });
});
