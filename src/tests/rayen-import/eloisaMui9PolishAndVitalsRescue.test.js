// @vitest-environment jsdom
// Verifies DEC-136: MUI 9 icon recognition without data-testid (Evolución ⋮ menu),
// «Sin datos» tile alignment/contrast, and Signos vitales rescue (history + VITAL_SIGNS fallback).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const extPath = rel => path.resolve('extension', rel);
const loadInWindow = rel => {
  window.eval(readFileSync(extPath(rel), 'utf8'));
};

const MORE_VERT_PATH = 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2m0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2';

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  vi.restoreAllMocks();
});

describe('DEC-136 — Evolución ⋮ sin data-testid en MUI 9', () => {
  it('reconoce ⋮ por trazado SVG, oculta Enmendar/Ver enmendados, colapsa su fila y los mueve al menú ⋮', async () => {
    loadInWindow('contratos/shared-text-dom.js');
    loadInWindow('contratos/eloisa-map.js');
    loadInWindow('ficha/hhr-ficha-marks.js');
    loadInWindow('clinico/clinical-scale-history.js');
    loadInWindow('ficha/hhr-ficha-evolution-reader.js');
    loadInWindow('ficha/hhr-ficha-evolution-authors.js');

    document.documentElement.dataset.hhrFichaTheme = 'compact';
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 24, height: 24 }]);
    const amendClicks = vi.fn();
    const amendedClicks = vi.fn();

    document.body.innerHTML = `
      <header>
        <div role="tablist">
          <button role="tab" aria-selected="true">Resumen</button>
          <button role="tab" aria-selected="false">Historial</button>
        </div>
      </header>
      <main>
        <section id="observationEntrySection">
          <div id="evolution" class="MuiPaper-root MuiCard-root">
            <div class="MuiCardHeader-root">
              <div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Evolución</span></div>
              <div class="MuiCardHeader-action">
                <button type="button" id="more-btn" class="MuiIconButton-root">
                  <svg viewBox="0 0 24 24"><path d="${MORE_VERT_PATH}"></path></svg>
                </button>
              </div>
            </div>
            <div class="MuiCardContent-root">
              <div class="MuiStack-root">
                <div class="MuiStack-root">
                  <div class="MuiBox-root"><span class="MuiTypography-caption">Nota clínica de prueba.</span></div>
                </div>
                <div class="MuiStack-root" id="inline-tools-row">
                  <div class="MuiStack-root">
                    <button type="button" id="amend-btn" class="MuiIconButton-root">
                      <svg aria-label="Enmendar" viewBox="0 0 24 24"><path d="M3 17.25V21h3.75"></path></svg>
                    </button>
                    <button type="button" id="amended-btn" class="MuiIconButton-root">
                      <svg aria-label="Ver enmendados" viewBox="0 0 24 24"><path d="M14 2H6"></path></svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    `;

    document.getElementById('amend-btn').addEventListener('click', amendClicks);
    document.getElementById('amended-btn').addEventListener('click', amendedClicks);

    const authors = globalThis.HhrFichaEvolutionAuthors.create({
      readNotes: async () => ({ ok: true, encId: '501', days: 14, notes: [] }),
    });
    authors.refresh('501');

    const evo = document.getElementById('evolution');
    expect(evo.hasAttribute('data-hhr-evo-menu')).toBe(true);
    expect(document.getElementById('more-btn').getAttribute('data-hhr-evo-action')).toBe('more');
    expect(document.getElementById('amend-btn').style.display).toBe('none');
    expect(document.getElementById('amended-btn').style.display).toBe('none');
    expect(document.getElementById('inline-tools-row').hasAttribute('data-hhr-evo-tucked-row')).toBe(true);

    // Click ⋮ and mount MUI menu just like Eloísa does on click.
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { cb(0); return 1; });
    document.getElementById('more-btn').click();
    const popover = document.createElement('div');
    popover.className = 'MuiPopover-root MuiMenu-root';
    popover.innerHTML = '<ul role="menu" class="MuiMenu-list"><li role="menuitem">Agregar notas</li></ul>';
    document.body.appendChild(popover);
    // Re-trigger via click after menu mounted or let pending RAF run: trigger click before menu is already tested if menu mounts in bubble.
    raf.mockRestore();

    // Realistic order: click triggers capture listener (schedules RAF), Eloísa mounts menu, RAF populates menu.
    popover.remove();
    const callbacks = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { callbacks.push(cb); return callbacks.length; });
    document.getElementById('more-btn').click();
    document.body.appendChild(popover);
    while (callbacks.length) callbacks.shift()(0);

    const menuItems = [...popover.querySelectorAll('[role="menuitem"]')];
    expect(menuItems.map(el => el.textContent.trim())).toEqual(['Enmendar', 'Ver enmendados', 'Agregar notas']);

    // Clicking injected Enmendar delegates to native button.
    vi.useFakeTimers();
    menuItems[0].click();
    vi.runAllTimers();
    expect(amendClicks).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    authors.dispose();
  });
});

describe('DEC-136 — Rescate de Signos vitales (worker + UI + plantillas)', () => {
  it('proyecta vitalSignObsResume y evaluationInstrumentsResume, limpia punto final, calcula PAM y combina PAS/PAD', () => {
    loadInWindow('ficha/ficha-evolution-notes.js');
    const api = globalThis.HhrFichaEvolutionNotes;

    const history = [
      {
        publishDatetime: '2026-12-09T10:00:00',
        vitalSignObsResume: [
          { LABEL: 'Presión', VALUE: '124/76.', PUBLISH_DATE: '2026-12-09T10:00:00', HCP_NAME: 'Enf. Demo', ARCHIVED: false },
          { LABEL: 'Fre. Cardíaca', VALUE: '78 lpm:', PUBLISH_DATE: '2026-12-09T09:00:00', HCP_NAME: 'Enf. Demo' },
          { LABEL: 'Fre. Cardíaca', VALUE: '82 lpm', PUBLISH_DATE: '2026-12-09T11:30:00', HCP_NAME: 'Enf. Demo' },
          { LABEL: 'Saturación (%)', VALUE: '98', PUBLISH_DATE: '2026-12-09T11:30:00', HCP_NAME: 'Enf. Demo' },
          { LABEL: 'T° Axilar (°C)', VALUE: '36.7', PUBLISH_DATE: '2026-12-09T11:30:00', ARCHIVED: true },
        ],
        evaluationInstrumentsResume: [
          {
            FORM_NAME: 'Control de signos vitales',
            LABEL: 'T° Axilar (°C)',
            VALUE: '36.5',
            PUBLISH_DATE_HCP_NAME: '09-12-2026 - 11:45 - Enf. Demo',
          },
          {
            FORM_NAME: 'Escala de Braden',
            LABEL: 'T° Axilar (°C)',
            VALUE: '39.9',
            PUBLISH_DATE_HCP_NAME: '09-12-2026 - 12:00 - Enf. Demo',
          },
        ],
      },
    ];

    const vitals = api.projectVitals(history);
    expect(vitals.map(v => [v.key, v.value, v.pam])).toEqual([
      ['PA', '124/76', 92],
      ['FC', '82 lpm', null],
      ['SatO2', '98%', null],
      ['Tax', '36.5 °C', null],
    ]);

    // Legacy VITAL_SIGNS form projection with separate PAS + PAD combined into PA + PAM.
    const fromForms = api.projectVitalForms([
      {
        startDateTime: '2026-12-09T14:00:00',
        deleted: false,
        archived: false,
        metaCampList: [
          { label: 'Presión arterial sistólica', value: '130' },
          { label: 'Presión arterial diastólica', value: '80' },
          { label: 'Frecuencia respiratoria', value: '18 rpm' },
        ],
      },
    ]);
    expect(fromForms.map(v => [v.key, v.value, v.pam])).toEqual([
      ['PA', '130/80', 97],
      ['FR', '18 rpm', null],
    ]);
  });

  it('el handler del worker desacopla includeVitals del respaldo VITAL_SIGNS y lo ejecuta bajo demanda con vitalFallback', async () => {
    loadInWindow('contratos/message-contract.js');
    loadInWindow('fichamedico/fichamedico-clinical-source.js');
    loadInWindow('ficha/ficha-evolution-notes.js');

    for (const extra of [{ includeVitals: true }, { vitalFallback: true }]) {
      const validation = globalThis.HhrRayenMessageContract.validateRuntimeMessage({
        type: globalThis.HhrRayenMessageContract.types.EVOLUTION_NOTES_REQUEST,
        encId: '9001',
        lookbackDays: 14,
        ...extra,
      });
      expect(validation.ok).toBe(true);
    }

    const calls = [];
    const handler = globalThis.HhrFichaEvolutionNotes.create({
      authorize: async () => true,
      resolveSession: async () => ({ info: { healthCarePractitionerId: '77' } }),
      encounterOf: () => '9001',
      readJson: async ({ path: apiPath }) => {
        calls.push(apiPath);
        if (apiPath.includes('getPatientEncounterHistoryReportServer')) return { status: 200, data: [] };
        if (apiPath.includes('/2/VITAL_SIGNS/77')) {
          return {
            status: 200,
            data: [{
              startDateTime: '2026-12-09T13:15:00',
              metaCampList: [{ label: 'Saturación (%)', value: '97' }],
            }],
          };
        }
        return { status: 404, data: null };
      },
    });

    const sender = { frameId: 0, tab: { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/9001' } };
    // Without includeVitals, never calls legacy VITAL_SIGNS endpoint.
    const plain = await handler.handle({ encId: '9001', lookbackDays: 14 }, sender);
    expect(plain).toEqual({ ok: true, encId: '9001', days: 14, older: 60, notes: [] });
    expect(calls).toHaveLength(1);

    // With includeVitals: true and empty history, returns notes immediately without blocking on VITAL_SIGNS.
    const primary = await handler.handle({ encId: '9001', lookbackDays: 14, includeVitals: true }, sender);
    expect(primary).toEqual({
      ok: true, encId: '9001', days: 14, older: 60, notes: [], vitals: [], vitalsSource: '', vitalsFallbackPending: true,
    });
    expect(calls.some(p => p.includes('/2/VITAL_SIGNS/77'))).toBe(false);

    // Only when vitalFallback: true is requested (empty native card) does the worker fetch VITAL_SIGNS directly.
    const callsBefore = calls.length;
    const rescued = await handler.handle({ encId: '9001', lookbackDays: 14, vitalFallback: true }, sender);
    expect(rescued.ok).toBe(true);
    expect(rescued.vitalsSource).toBe('vital-forms');
    expect(rescued.vitals).toHaveLength(1);
    expect(rescued.vitals[0]).toMatchObject({ key: 'SatO2', value: '97%' });
    expect(calls.slice(callsBefore)).toEqual(['/api/encounter/entrySummary/encounterFormEntry/9001/2/VITAL_SIGNS/77']);
  });

  function emptyRescue(readNotes) {
    loadInWindow('contratos/shared-text-dom.js');
    loadInWindow('contratos/eloisa-map.js');
    loadInWindow('ficha/hhr-ficha-marks.js');
    loadInWindow('clinico/clinical-scale-history.js');
    loadInWindow('ficha/hhr-ficha-evolution-reader.js');
    loadInWindow('ficha/hhr-ficha-instruments.js');
    document.body.innerHTML = `<main><section id="vitalSignEntryForm"><div class="MuiCard-root" id="vitalSignEntryForm">
      <div class="MuiCardContent-root"><p>No presenta signos vitales registrados</p></div></div></section></main>`;
    const main = document.querySelector('main');
    const rescue = globalThis.HhrFichaInstruments.createVitalsRescue({ currentEpisode: () => '777', readNotes });
    rescue.refresh('777', main);
    return { main, rescue };
  }

  it('mantiene el aviso de historial junto a Signos vitales y lo retira al llegar datos (DEC-136)', async () => {
    const { main, rescue } = emptyRescue(async () => ({ok:true, encId:'777', vitals:[]}));
    const card = main.querySelector('.MuiCard-root');
    card.insertAdjacentHTML('afterbegin','<div class="MuiCardHeader-root"></div>');
    card.insertAdjacentHTML('beforeend','<div class="hhr-episode-labs">Laboratorio</div>');
    const original = location.href;
    history.replaceState(null,'','/dashboard/encounter-list/777');
    vi.stubGlobal('HhrFichaEvolutionWorkspace', {verifiedControls: () => true});
    const read = vi.fn().mockResolvedValueOnce({controls:[]}).mockRejectedValueOnce(new Error());
    const access = globalThis.HhrFichaInstruments.createHistoryAccess(read, () => true);
    try {
      access.refresh('777',main);
      const button = card.querySelector('[data-hhr-summary-history]');
      button.click();
      await vi.waitFor(() => expect(card.querySelector('.hhr-vital-history-status')?.textContent).toContain('14 días'));
      expect(card.querySelector('[data-empty] + [data-hhr-vitals-idle]')).toBeTruthy();
      expect(card.lastElementChild.className).toBe('hhr-episode-labs');
      card.querySelector('.MuiCardContent-root').innerHTML = '<p>FC 70</p>';
      rescue.refresh('777',main);
      access.refresh('777',main);
      expect(card.querySelector('.hhr-vital-history-status')).toBeNull();
      button.click();
      await vi.waitFor(() => expect(card.querySelector('.hhr-vital-history-status')?.textContent).toContain('No se pudo'));
      expect(card.querySelector('.hhr-vital-history-status[data-empty]')).toBeNull();
    } finally {
      access.clear();
      rescue.clear();
      history.replaceState(null,'',original);
      vi.unstubAllGlobals();
    }
  });

  it('mantiene un acceso al historial al rescatar la tarjeta y cede al botón nativo', () => {
    const { main, rescue } = emptyRescue(async () => ({ok:true, encId:'777', vitals:[]}));
    const card = main.querySelector('.MuiCard-root');
    card.insertAdjacentHTML('afterbegin','<div class="MuiCardHeader-root"></div>');
    const access = globalThis.HhrFichaInstruments.createHistoryAccess(vi.fn(), () => true);
    const count = () => card.querySelectorAll('[data-hhr-summary-history]').length;
    access.refresh('777',main);
    access.refresh('777',main);
    expect(count()).toBe(1);
    const native = document.createElement('button');
    native.textContent = 'Historial';
    card.firstElementChild.append(native);
    access.refresh('777',main);
    expect(count()).toBe(0);
    native.remove();
    access.refresh('777',main);
    expect(count()).toBe(1);
    access.clear();
    expect(count()).toBe(0);
    rescue.clear();
  });

  it.each([undefined, [null], [{label:'PA'}], [{value:'0'}]])('permite reintentar signos incompletos %j', async vitals => {
    const read = vi.fn().mockResolvedValueOnce({ ok:true, encId:'777', vitals }).mockResolvedValue({ ok:true, encId:'777', vitals:[] });
    const { main, rescue } = emptyRescue(read);
    await Promise.resolve();
    const retry = main.querySelector('[data-hhr-vitals-rescue-retry]');
    expect(retry?.hidden).toBe(false);
    expect(main.querySelector('[data-hhr-vitals-empty]')).toBeNull();
    retry.click();
    await Promise.resolve();
    expect(main.querySelector('[data-hhr-vitals-rescued]')).toBeNull();
    rescue.clear();
  });

  it('conserva la última lectura y permite recuperar solo la sección sin bucle de consultas', async () => {
    const ok = {ok:true, encId:'777', vitals:[{label:'EVA', value:0}]};
    const read = vi.fn().mockResolvedValueOnce(ok).mockRejectedValueOnce(new Error('red')).mockResolvedValue(ok);
    const {main,rescue} = emptyRescue(read);
    await Promise.resolve();
    rescue.reload();
    await Promise.resolve();
    const panel = main.querySelector('[data-hhr-vitals-rescued]');
    expect(panel.textContent).toContain('EVA0');
    expect(panel.querySelector('[role="alert"]')?.textContent).toContain('sin actualizar');
    const mutations = new MutationObserver(() => {});
    mutations.observe(panel,{subtree:true, attributes:true, childList:true});
    for (let i=0;i<30;i++) rescue.refresh('777',main);
    expect(read).toHaveBeenCalledTimes(2);
    expect(mutations.takeRecords()).toHaveLength(0);
    mutations.disconnect();
    panel.querySelector('button').click();
    panel.querySelector('button').click();
    await Promise.resolve();
    expect(read).toHaveBeenCalledTimes(3);
    expect(panel.textContent).not.toContain('sin actualizar');
    rescue.clear();
  });

  it('actualiza solo el signo cambiado y descarta datos ante una respuesta de otro episodio', async () => {
    const result = (encId,value) => ({ok:true,encId,vitals:[{label:'FC',value},{label:'EVA',value:'0'}]});
    const read = vi.fn().mockResolvedValueOnce(result('777','71')).mockResolvedValueOnce(result('777','72'))
      .mockResolvedValueOnce(result('778','73'));
    const {main,rescue} = emptyRescue(read);
    await Promise.resolve();
    const values = () => main.querySelectorAll('[data-hhr-reading="vital-value"]');
    const initial = values();
    expect(initial).toHaveLength(2);
    rescue.reload();
    await Promise.resolve();
    expect(values()[0].textContent).toBe('72');
    expect(values()[1]).toBe(initial[1]);
    rescue.reload();
    await Promise.resolve();
    expect(values()).toHaveLength(0);
    expect(main.querySelector('[data-hhr-vitals-empty]')).toBeNull();
    rescue.clear();
  });

  it('cede si Eloísa agrega información junto al mensaje vacío', async () => {
    const {main,rescue} = emptyRescue(async () => ({ok:true, encId:'777', vitals:[{label:'FC',value:81}]}));
    await Promise.resolve();
    const content = main.querySelector('[data-hhr-vitals-empty]');
    content.append('Lectura nativa');
    rescue.refresh('777',main);
    expect(main.querySelector('[data-hhr-vitals-rescued]')).toBeNull();
    expect(content.hasAttribute('data-hhr-vitals-empty')).toBe(false);
    expect(main.textContent).toContain('Lectura nativa');
    rescue.clear();
  });

  it('monta signos rescatados en #vitalSignEntryForm vacío, promueve la tarjeta fuera de Sin datos, cede ante nativos y alimenta plantillas', async () => {
    loadInWindow('contratos/shared-text-dom.js');
    loadInWindow('contratos/eloisa-map.js');
    loadInWindow('ficha/hhr-ficha-marks.js');
    loadInWindow('ficha/hhr-ficha-vital-strip.js');
    loadInWindow('ficha/hhr-ficha-order-details.js');
    loadInWindow('ficha/hhr-ficha-reading-surfaces.js');
    loadInWindow('ficha/hhr-ficha-round-map.js');
    loadInWindow('ficha/hhr-ficha-round-layout.js');
    loadInWindow('clinico/clinical-scale-history.js');
    loadInWindow('ficha/hhr-ficha-evolution-reader.js');
    loadInWindow('ficha/hhr-ficha-instruments.js');
    loadInWindow('plantillas/nurse-templates-model.js');
    loadInWindow('plantillas/hhr-nurse-templates-context.js');

    document.documentElement.dataset.hhrFichaTheme = 'compact';
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 120, height: 24 }]);

    document.body.innerHTML = `
      <main>
        <div class="MuiGrid-root MuiGrid-container" id="summary-frame">
          <div class="MuiGrid-root MuiGrid-direction-xs-row" id="note-col">
            <section id="observationEntrySection"><div id="evolution" class="MuiCard-root">
              <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Evolución</span></div>
              <div class="MuiCardContent-root"><p>Estable.</p></div>
            </div></section>
          </div>
          <div class="MuiGrid-root MuiGrid-direction-xs-row" id="handoff-col">
            <section id="shiftChangeEntrySection"><div id="shiftChangeObservation" class="MuiCard-root">
              <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Entrega</span></div>
              <div class="MuiCardContent-root"><p>Sin novedades.</p></div>
            </div></section>
          </div>
          <div class="MuiGrid-root MuiGrid-direction-xs-row" id="vitals-col">
            <section id="vitalSignEntryForm" class="MuiBox-root">
              <div id="vitalSignEntryForm" class="MuiPaper-root MuiCard-root">
                <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Signos vitales</span></div></div>
                <div class="MuiCardContent-root"><p>No presenta signos vitales registrados</p></div>
              </div>
            </section>
          </div>
        </div>
      </main>
    `;

    const main = document.querySelector('main');
    const rescue = globalThis.HhrFichaInstruments.createVitalsRescue({
      currentEpisode: () => '777',
      readNotes: async () => ({
        ok: true,
        encId: '777',
        days: 14,
        notes: [],
        vitals: [
          { key: 'PA', label: 'PA', full: 'Presión arterial', value: '118/74', pam: 89, instant: Date.now() - 600_000, day: '09-12-2026', time: '14:20', author: 'Enf. Demo' },
          { key: 'FC', label: 'FC', full: 'Frecuencia cardíaca', value: '72 lpm', pam: null, instant: Date.now() - 600_000, day: '09-12-2026', time: '14:20', author: 'Enf. Demo' },
        ],
        vitalsSource: 'history',
      }),
    });

    rescue.refresh('777', main);
    await Promise.resolve();
    await Promise.resolve();

    const surfaces = globalThis.HhrFichaReadingSurfaces.create();
    surfaces.refresh(main, true);

    const card = document.querySelector('section#vitalSignEntryForm > .MuiCard-root');
    expect(card.hasAttribute('data-hhr-vitals-has-rescue')).toBe(true);
    expect(card.getAttribute('data-hhr-reading')).not.toBe('status-card');
    expect(card.querySelector('[data-hhr-vitals-empty]')).not.toBeNull();
    expect(card.querySelectorAll('[data-hhr-vitals-rescued] [data-hhr-reading="vital-tile"]')).toHaveLength(2);

    const lookup = vi.spyOn(card, 'querySelectorAll');
    const tile = card.querySelector('[data-hhr-reading="vital-tile"]');
    expect(tile.title).toBe('09-12-2026 · 14:20 · Enf. Demo');
    expect(tile.dataset.hhrVitalCell.split(' ')).toEqual(expect.arrayContaining(['whole','pam']));
    expect(tile.textContent).not.toContain('Enf. Demo');
    expect(card.querySelector('[data-hhr-vitals-rescue-meta]')).toBeNull();
    rescue.refresh('777',main);
    expect(lookup.mock.calls.filter(([selector]) => selector === ':scope > .MuiCardContent-root')).toHaveLength(1);
    expect(card.querySelector('[data-hhr-reading="vital-tile"]')).toBe(tile);
    lookup.mockRestore();

    const later = vi.spyOn(Date,'now').mockReturnValue(Date.now() + 120_000);
    try {
      const stamp = tile.querySelector('[data-hhr-reading="vital-time"]');
      rescue.refresh('777',main);
      expect(card.querySelector('[data-hhr-reading="vital-tile"]')).toBe(tile);
      expect(stamp.textContent).toBe('hace 12 min');
      expect(tile.contains(stamp)).toBe(true);
    } finally { later.mockRestore(); }

    // Round layout promotes rescued #vitalSignEntryForm to role "vitals" (not empty peer!).
    if (!globalThis.CSS) globalThis.CSS = { supports: () => false };
    else if (!globalThis.CSS.supports) globalThis.CSS.supports = () => false;
    const round = globalThis.HhrFichaRoundLayout.create();
    round.refresh(main);
    expect(document.getElementById('vitals-col').getAttribute('data-hhr-round')).toBe('vitals');

    // Nurse templates read rescued vitals seamlessly.
    const tplVitals = globalThis.HhrNurseTemplatesFields.vitals(document);
    expect(tplVitals.PA).toBe('118/74');
    expect(tplVitals.FC).toBe('72 lpm');

    // If Eloísa later renders native vitals, rescue automatically detaches.
    card.querySelector('.MuiCardContent-root').innerHTML = '<div class="MuiCardContent-root"><p>PA</p><h5>120/80</h5></div>';
    rescue.refresh('777', main);
    expect(card.querySelector('[data-hhr-vitals-rescued]')).toBeNull();
    expect(card.hasAttribute('data-hhr-vitals-has-rescue')).toBe(false);
    rescue.clear();
  });
});

describe('DEC-136 — Alineación y contraste de ítems «Sin datos»', () => {
  it('excluye #vitalSignEntryForm vacío del padding de tarjeta activa y fija tinta legible en el switch de suspendidos', () => {
    const presentation = readFileSync(extPath('ficha/hhr-native-ficha-presentation.js'), 'utf8');
    const roundCss = readFileSync(extPath('ficha/hhr-ficha-round-layout.css'), 'utf8');
    const themesCss = readFileSync(extPath('ficha/hhr-ficha-themes.css'), 'utf8');

    expect(presentation).toContain('[data-hhr-ficha-summary-card]:not([data-hhr-round-empty] *)');
    expect(roundCss).toContain('.MuiCardHeader-content { display:inline-flex; align-items:center; margin:0; padding:0; }');
    expect(roundCss).toContain('.MuiCardHeader-subheader:empty { display:none; }');
    expect(themesCss).toContain('color:var(--hhr-ficha-ink-soft); transform:none;');
  });
});

describe('DEC-137 — Selectores de fecha @mui/x-date-pickers v9 en Balance hídrico y ficha', () => {
  it('mantiene paridad de clases MuiPickers* en Balance hídrico y vistas de ficha, sin alterar el fieldset/legend en ReadingLabels', () => {
    loadInWindow('contratos/shared-text-dom.js');
    loadInWindow('contratos/eloisa-map.js');
    loadInWindow('ficha/hhr-ficha-marks.js');
    loadInWindow('ficha/hhr-ficha-professional-name.js');
    loadInWindow('ficha/hhr-ficha-reading-labels.js');

    document.documentElement.dataset.hhrFichaTheme = 'compact';
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{ width: 120, height: 28 }]);
    document.body.innerHTML = `
      <main>
        <section id="inputOutputHydricBalanceEntrySection" data-hhr-round-section="card">
          <div class="MuiCard-root">
            <div class="MuiCardHeader-root"><span class="MuiCardHeader-title">Balance Hídrico</span></div>
            <div class="MuiCardContent-root" data-hhr-round-bleed="table">
              <div class="MuiStack-root" data-hhr-round-inset="">
                <div class="MuiBox-root">
                  <div class="MuiFormControl-root MuiPickersTextField-root">
                    <div role="group" class="MuiPickersInputBase-root MuiPickersOutlinedInput-root MuiPickersInputBase-inputSizeSmall">
                      <div class="MuiPickersSectionList-root MuiPickersInputBase-sectionsContainer">
                        <span role="spinbutton" aria-label="Day">08</span>
                      </div>
                      <fieldset aria-hidden="true" class="MuiPickersOutlinedInput-notchedOutline">
                        <legend><span>Desde</span></legend>
                      </fieldset>
                      <input class="MuiPickersInputBase-input" aria-hidden="true" value="08/12/2026 17:22" name="startDateTime">
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    `;

    const labels = globalThis.HhrFichaReadingLabels.create();
    labels.refresh(document.querySelector('main'));
    expect(document.querySelector('.MuiPickersOutlinedInput-notchedOutline legend span').textContent).toBe('Desde');

    // Verify every fiche stylesheet pairing .MuiOutlinedInput-notchedOutline / .MuiInputBase-root covers MUI 9 Pickers.
    for (const rel of [
      'ficha/hhr-ficha-controls.css',
      'ficha/hhr-ficha-chrome.css',
      'ficha/hhr-ficha-views.css',
      'ficha/hhr-ficha-dialogs.css',
      'ficha/hhr-ficha-care-plan.css',
      'ficha/hhr-ficha-discharge.css',
    ]) {
      const sheet = readFileSync(extPath(rel), 'utf8');
      expect(sheet.includes('.MuiPickersOutlinedInput-notchedOutline')).toBe(true);
    }
    const controls = readFileSync(extPath('ficha/hhr-ficha-controls.css'), 'utf8');
    expect(controls.includes('.MuiPickersInputBase-sectionsContainer')).toBe(true);
    expect(controls.includes('.MuiPickersInputBase-root')).toBe(true);
  });
});

describe('DEC-138, DEC-162 — Barra superior compacta de una sola fila en Balance hídrico', () => {
  it('define container query de barra única, quita huecos de wrappers y preserva espacio fecha-hora en Pickers v9', () => {
    const controls = readFileSync(extPath('ficha/hhr-ficha-controls.css'), 'utf8');
    expect(controls.includes('#inputOutputHydricBalanceEntrySection[data-hhr-round-section="card"] { container-type:inline-size; }')).toBe(true);
    expect(controls.includes('@container (min-width:66rem)')).toBe(true);
    expect(controls.includes('grid-template-columns:auto minmax(0,1fr) auto;')).toBe(true);
    expect(controls.includes('.MuiPickersInputBase-sectionAfter { white-space:pre; }')).toBe(true);
  });
});
