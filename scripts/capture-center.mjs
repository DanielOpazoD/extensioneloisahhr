// Centro HHR's operations bar, before and after (docs/estilo-ficha.md, rule 38; DEC-124): the bar as Eloísa's header
// holds it at 1440 and at 400 px, and floating where there is no header, with its menus, its confirmation and its
// tooltip open. A synthetic page and a synthetic professional; the bar comes from the revision given.
// From DEC-124 on (the revision's HhrUiStyles names its roles) it also checks that every text of the bar takes a size
// and a weight of the ficha, that its inks are tokens of ficha/hhr-ficha-tokens.css, and that it draws the same with
// the tokens in scope (Compacto) and without them (Eloísa original, other pages): the fallback of each var() is the
// value of its token.
// The window of Centro HHR (DEC-129) at 1440 and 400 px: Inicio, Recetas and Hospitalizados as the revision's own
// renderers draw them with a synthetic patient and census, and a sample of the markup of what needs Eloísa to be drawn
// (the patient picker, a table of results). From DEC-129 on it also checks the scale of its texts and that it draws the
// same with and without the tokens in scope.
// Usage: node scripts/capture-center.mjs <revision|WORKTREE> <directory>
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { extensionSource } from './ficha-capture-harness.mjs';
import { TYPE_SIZES, TYPE_WEIGHTS } from './visual-quality.mjs';

const [revision = 'WORKTREE', directory = 'centro-barra'] = process.argv.slice(2);
const source = extensionSource(revision);
await mkdir(directory, {recursive:true});

const header = `
  <header class="MuiAppBar-root fx-header" id="menu-app-bar-element">
    <div class="MuiToolbar-root">
      <button aria-label="menu" class="MuiIconButton-root fx-bell" type="button">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M3 18h18v-2H3zm0-5h18v-2H3zm0-7v2h18V6z"/></svg>
      </button><span class="fx-title">Ficha clínica</span>
      <div class="MuiStack-root fx-right">
        <button type="button" class="fx-bell" aria-label="add an alarm">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2m6-6v-5
            c0-3.1-1.6-5.6-4.5-6.3V4a1.5 1.5 0 0 0-3 0v.7C7.6 5.4 6 7.9 6 11v5l-2 2v1h16v-1z"/></svg>
        </button>
        <button type="button" class="MuiButton-root fx-account" aria-controls="menu-appbar" aria-haspopup="true">
          <div class="MuiAvatar-root">P</div>
          <div class="MuiStack-root">
            <span class="MuiTypography-root">Profesional Sintético Ejemplo</span>
            <span class="MuiTypography-root">Médico</span>
          </div>
        </button>
      </div>
    </div>
  </header>
  <div role="presentation" id="menu-appbar" class="MuiPopover-root MuiMenu-root MuiModal-hidden" aria-hidden="true">
    <ul class="MuiList-root MuiMenu-list" role="menu">
      <div class="MuiBox-root"><p>Profesional Sintético Ejemplo</p><p>Médico</p><p>Hospital Hanga Roa (Isla De Pascua)</p></div>
      <div class="MuiBox-root">
        <li role="menuitem"><svg data-testid="PersonAddRoundedIcon"></svg><p>Añadir cuenta</p></li>
        <li role="menuitem"><svg data-testid="LogoutRoundedIcon"></svg><p>Cerrar sesión</p></li>
      </div>
    </ul>
  </div>`;
const page = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
  body { margin:0; min-height:100vh; background:#f2f5f3; font-family:Inter,system-ui,sans-serif; }
  /* Eloísa's own header (DEC-094): its green, not the extension's. */
  .fx-header { position:sticky; top:0; background:linear-gradient(90deg, #0f7b6e, #12887b); color:#fff; }
  .fx-header .MuiToolbar-root { display:flex; align-items:center; justify-content:space-between; height:64px; padding:0 24px; box-sizing:border-box; }
  .fx-title { margin-inline:10px auto; font-size:18px; font-weight:500; }
  .fx-right { display:flex; align-items:center; gap:8px; }
  .fx-bell { display:grid; place-items:center; width:36px; height:36px; border:0; border-radius:8px; background:transparent; color:#fff; }
  .fx-account { display:inline-flex; align-items:center; gap:8px; border:0; background:transparent; color:#fff; }
  #menu-appbar.MuiModal-hidden { display:none; }
  main { padding:24px 32px; color:#212121; font-size:13px; }
</style></head><body>{{header}}<main><p>Paciente Sintetico Prueba · 12345678-5</p></main></body></html>`;

const logo = 'data:image/svg+xml;base64,' + Buffer.from(await source('icons/hhr-logo.svg')).toString('base64');
const files = ['centro/hhr-ui-styles.js', 'centro/hhr-ui.js', 'centro/hhr-operations-bar-runtime.js'];

/** The page with or without Eloísa's header, the bar of the revision mounted on it and its connections ready. */
async function mount(browser, width, {withHeader = true, theme = 'compact'} = {}) {
  const context = await browser.newContext({viewport:{width, height:width < 600 ? 760 : 720}, reducedMotion:'reduce'});
  const tab = await context.newPage();
  await tab.setContent(page.replace('{{header}}', withHeader ? header : ''));
  for (const name of ['ficha/hhr-ficha-tokens.css', 'ficha/hhr-ficha-chrome.css']) {
    await tab.addStyleTag({content:await source(name)}).catch(() => {});
  }
  for (const name of files) await tab.addScriptTag({content:await source(name)});
  await tab.evaluate(({logo, theme}) => {
    if (theme) document.documentElement.dataset.hhrFichaTheme = theme;
    const runtime = window.HhrOperationsBarRuntime.create({
      ui:window.HhrUI,
      uiLifecycle:{takeBar:id => document.getElementById(id), markBar:() => {}},
      chromeApi:{runtime:{getURL:() => logo}, storage:{local:{get:(key, done) => done({}), set:() => {}}}},
      runtimeMessages:{EXTENSION_RELEASE_STATUS:'EXTENSION_RELEASE_STATUS'},
      sendMessage:async () => ({available:true, installed:'0.48.414', published:'0.48.415'}),
      openCenterModule:() => {},
      refreshOperationsConnectionBadge:async bar => {
        const session = bar.shadowRoot.querySelector('.hhr-ops-session');
        session.classList.remove('is-degraded');
        session.classList.add('is-ready');
        bar.shadowRoot.querySelector('.hhr-account-conn-dot')?.classList.add('is-ready');
        const status = bar.shadowRoot.querySelector('.hhr-account-conn-status');
        if (status) status.textContent = 'Todo conectado';
      },
    });
    runtime.ensureOperationsBar('1');
  }, {logo, theme});
  const bar = tab.locator('#hhr-clinical-operations-bar');
  await tab.waitForFunction(() => {
    const host = document.getElementById('hhr-clinical-operations-bar');
    return host && !host.hasAttribute('data-hhr-ops-awaiting-preference') && host.dataset.connectionState === 'ready';
  });
  await tab.evaluate(async () => { await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); });
  return {context, tab, bar};
}

/** The region of the page that holds the bar and whatever it opened. */
async function region(tab, bar) {
  const box = await bar.evaluate(host => {
    const parts = [host, ...host.shadowRoot.querySelectorAll('.exams-menu,.account-menu,.logout-confirm,.tip')]
      .filter(node => node === host || (!node.hidden && getComputedStyle(node).display !== 'none' && getComputedStyle(node).opacity !== '0'))
      .map(node => node.getBoundingClientRect());
    return {left:Math.min(...parts.map(r => r.left)), top:Math.min(...parts.map(r => r.top)),
      right:Math.max(...parts.map(r => r.right)), bottom:Math.max(...parts.map(r => r.bottom))};
  });
  const {width, height} = tab.viewportSize();
  if (revision === 'WORKTREE') {
    assert.ok(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height,
      `Barra y menús dentro de ${width} × ${height} (DEC-076) ${JSON.stringify(box)}`);
  }
  if (width <= 400 && box.top < 100) return {x:0, y:0, width, height:Math.min(height, Math.ceil(box.bottom + 16))};
  const x = Math.max(0, Math.floor(box.left - 24)), y = Math.max(0, Math.floor(box.top - 12));
  return {x, y, width:Math.min(width, Math.ceil(box.right + 24)) - x, height:Math.min(height, Math.ceil(box.bottom + 16)) - y};
}
const shot = async (tab, bar, name) => tab.screenshot({path:path.join(directory, name + '.png'), clip:await region(tab, bar), animations:'disabled'});

/** What the bar draws: for every element of its shadow root, its inks, surfaces, size and weight. */
const drawn = bar => bar.evaluate(host => [...host.shadowRoot.querySelectorAll('*')].filter(el => el.tagName !== 'STYLE').map(el => {
  const look = getComputedStyle(el);
  return [el.className?.baseVal ?? el.className, look.color, look.backgroundColor, look.borderTopColor, look.boxShadow,
    look.fontSize, look.fontWeight].join(' | ');
}));

/** Every text of the bar, open or folded: its size, its weight and its ink. */
const texts = bar => bar.evaluate(host => {
  const out = [], walker = document.createTreeWalker(host.shadowRoot, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.textContent.trim() || !el || el.tagName === 'STYLE') continue;
    const look = getComputedStyle(el);
    out.push({name:el.className || el.tagName.toLowerCase(), size:look.fontSize, weight:look.fontWeight, ink:look.color});
  }
  return out;
});

/** The inks a text of the extension may take, read from the tokens as the page computes them. */
const tokenInks = tab => tab.evaluate(() => ['ink', 'ink-soft', 'muted', 'action', 'alarm', 'attention-ink', 'tip-ink'].map(name => {
  const probe = document.createElement('span');
  probe.style.color = `var(--hhr-ficha-${name})`;
  document.body.append(probe);
  const ink = getComputedStyle(probe).color;
  probe.remove();
  return ink;
}));

// --- The window of Centro HHR (DEC-129) ---
// Its sheets, in the order the bundle loads them, and the renderers that need no Eloísa to draw.
const windowFiles = ['contratos/shared-text-dom.js', 'contratos/clinical-formatters.js', 'centro/hhr-lab-request-styles.js',
  'centro/hhr-center-modules-styles.js', 'centro/hhr-center-styles.js', 'centro/hhr-center-workspace-styles.js',
  'centro/hhr-document-preview-runtime.js', 'centro/hhr-prescription-center.js'];
// A synthetic patient with three prescriptions (one external, one not printable) and a census of four.
const medications = [
  {medication:'Paracetamol 500 mg comprimido', posology:'1 comprimido cada 8 horas', route:'Oral'},
  {medication:'Omeprazol 20 mg cápsula', posology:'1 cápsula al día', route:'Oral'},
];
const prescriptionOptions = {
  patient:{name:'Paciente Sintetico Prueba', run:'12345678-5', bed:'12', room:'Sala 3', service:'Medicina'},
  validation:{dateTime:'2026-12-08T09:30:00-05:00'},
  medicationMetadataWarning:true,
  externalGroups:[{key:'externa', medication:'Fármaco Externo Sintético', professional:'Profesional Sintético Externo',
    professionalRun:'11111111-1', prescriberVerified:true, printDateTime:'2026-12-07T18:00:00-05:00', medications:medications.slice(1)}],
  groups:[
    {key:'uno', count:2, professional:'Profesional Sintético Uno', professionalRun:'22222222-2', prescriberVerified:true,
      printDateTime:'2026-12-08T09:30:00-05:00', medications},
    {key:'dos', count:1, professional:'Profesional Sintético Dos', professionalRun:'', prescriberVerified:false,
      printDate:'2026-12-06', medications:medications.slice(0, 1)},
  ],
};
const census = {patients:[
  {encounterId:'901', name:'Paciente Sintetico Prueba', run:'12345678-5', bed:'12', service:'Medicina', isCurrent:true, medicationCount:3,
    prescribers:[{professional:'Profesional Sintético Uno', count:2, validationDateTime:'2026-12-08T09:30:00-05:00'},
      {professional:'Profesional Sintético Dos', count:1, validationDateTime:'2026-12-08T07:10:00-05:00'}]},
  {encounterId:'902', name:'Paciente Sintetico Dos', run:'11111111-1', bed:'14', service:'Cirugía', medicationCount:1,
    prescribers:[{professional:'Profesional Sintético Uno', count:1, validationDateTime:'2026-12-08T08:00:00-05:00'}]},
  {encounterId:'903', name:'Paciente Sintetico Tres', run:'22222222-2', bed:'15', service:'Medicina', medicationCount:0},
  {encounterId:'904', name:'Paciente Sintetico Cuatro', run:'33333333-3', room:'Box 2', service:'Urgencia', medicationCount:2,
    unavailableReason:'Eloísa no respondió'},
]};

/** A page with the tokens (Compacto) and the window's sheets and renderers of the revision. */
async function mountWindow(browser, width) {
  const context = await browser.newContext({viewport:{width, height:900}, reducedMotion:'reduce'});
  const tab = await context.newPage();
  await tab.setContent(page.replace('{{header}}', ''));
  await tab.addStyleTag({content:await source('ficha/hhr-ficha-tokens.css')});
  for (const name of [...files, ...windowFiles]) await tab.addScriptTag({content:await source(name)});
  await tab.evaluate(({logo, prescriptionOptions, census}) => {
    document.documentElement.dataset.hhrFichaTheme = 'compact';
    const ui = window.HhrUI;
    const modal = document.createElement('div');
    modal.id = 'hhr-prescription-print-modal';
    modal.__hhrDismiss = () => {};
    window.HhrCenterStyles.ensureCenterStyles(document, ui);
    window.HhrCenterWorkspaceStyles?.ensure();
    // The shell as centro/hhr-center-shell-runtime.js writes it.
    const nav = [['home', 'Inicio', '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>'],
      ['recipes', 'Rx', '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/>'],
      ['lab', 'Lab', '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M8 15h8"/>'],
      ['imaging', 'Imágenes', '<circle cx="12" cy="12" r="3"/><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6"/>'],
      ['settings', 'Ajustes', '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/>'],
      ['connection', 'Sesión', '<circle cx="12" cy="12" r="3"/><path d="M12 4.5V3M12 21v-1.5M19.5 12H21M3 12h1.5"/>']];
    const show = active => {
      modal.dataset.activeModule = active;
      modal.innerHTML = `<div class="hhr-rx-backdrop" aria-hidden="true"></div>
        <section class="hhr-rx-dialog hhr-center-dialog" role="dialog" aria-modal="true" aria-label="Centro HHR">
          <button class="hhr-rx-close" type="button" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
          <div class="hhr-center-layout">
            <header class="hhr-center-header"><img alt="" aria-hidden="true" src="${logo}"></header>
            <div class="hhr-center-shell">
              <nav class="hhr-center-nav" aria-label="Herramientas de Eloísa">${nav.map(([key, label, icon]) => `
                <button class="hhr-center-nav-button${key === 'connection' ? ' hhr-center-nav-session' : ''}" type="button" data-module="${key}"
                  ${key === active ? 'aria-current="page"' : ''}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${label}</span></button>`).join('')}
              </nav>
              <main class="hhr-center-main"></main>
            </div>
          </div>
        </section>`;
      document.body.append(modal);
      return modal;
    };
    const runtime = window.HhrOperationsBarRuntime.create({
      ui, uiLifecycle:{takeBar:id => document.getElementById(id), markBar:() => {}},
      chromeApi:{runtime:{getURL:() => logo}, storage:{local:{get:(key, done) => done({}), set:() => {}}}},
      runtimeMessages:{EXTENSION_RELEASE_STATUS:'EXTENSION_RELEASE_STATUS'}, sendMessage:async () => ({}),
      openCenterModule:() => {}, refreshOperationsConnectionBadge:async () => {},
    });
    const prescriptions = window.HhrPrescriptionCenterRuntime.create({
      helper:window.HhrClinicalFormatters,
      runtimeMessages:{PRESCRIPTION_OPTIONS_REQUEST:'opciones', HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST:'censo'},
      currentRouteEncounterId:() => '901', prepareCenterModalRoot:() => show('recipes'), runClinicalTransition:(root, step) => step(),
      normalizedText:window.HhrSharedUtils.plain, sendMessage:async ({type}) => (type === 'censo' ? census : prescriptionOptions),
      setLiveRegion:(node, text) => { node.textContent = text; }, attachPatientListFilter:() => {}, openHospitalizedDocuments:() => {},
    });
    // The patient picker and a table of results: a sample of their markup (hhr-center-shell-runtime.js,
    // hhr-lab-analysis-view.js), since they need Eloísa to be drawn.
    const option = (bed, name, meta, selected = false) => `<button type="button" class="hhr-patientbar-option" role="option"
      aria-selected="${selected}"><span class="hhr-rx-bed">${bed}</span><span class="hhr-patientbar-option-name">${name}</span>
      <span class="hhr-patientbar-option-meta">${meta}</span></button>`;
    const row = (name, meta, exam, state) => `<tr><td data-label="Paciente"><span class="hhr-center-patient">${name}</span>
      <span class="hhr-center-meta">${meta}</span></td><td data-label="Examen">${exam}</td><td data-label="Estado">${state}</td></tr>`;
    window.__centro = {
      home:() => runtime.renderHomeCenter(show('home'), '901'),
      recipes:() => prescriptions.open('901'),
      census:() => {
        prescriptions.open('901');
        modal.querySelector('#hhr-rx-tab-hospitalized').click();
      },
      picker:() => {
        const root = show('recipes');
        root.querySelector('.hhr-center-header').insertAdjacentHTML('afterend', `<div class="hhr-center-patientbar">
          <span class="hhr-patientbar-tag">Paciente</span><strong class="hhr-patientbar-name">Paciente Sintetico Prueba</strong>
          <span class="hhr-patientbar-meta">12345678-5 · Cama 12 · Medicina</span>
          <span class="hhr-patientbar-route">Distinto al episodio abierto en Eloísa</span></div>`);
        // The anchor is the patient block at the head of the content, as in hhr-lab-center.js.
        root.querySelector('.hhr-center-main').innerHTML = `
          <div class="hhr-center-toolbar"><h2 class="hhr-center-heading">Documentos</h2></div>
          <div class="hhr-center-content">
            <div class="hhr-census-anchor"><button type="button" class="hhr-center-action hhr-census-trigger" aria-pressed="true"
              aria-expanded="true">Censo</button>
              <div class="hhr-patientbar-picker" role="dialog" aria-label="Elegir paciente de Eloísa">
                <input class="hhr-rx-search hhr-patientbar-search" type="search" placeholder="Nombre, documento o cama">
                <div class="hhr-patientbar-list" role="listbox">${option('12', 'Paciente Sintetico Prueba', '12345678-5 · Medicina · Episodio abierto', true)}
                  ${option('14', 'Paciente Sintetico Dos', '11111111-1 · Cirugía')}${option('15', 'Paciente Sintetico Tres', '22222222-2 · Medicina')}</div>
                <button type="button" class="hhr-center-action hhr-census-current">Usar la ficha abierta</button>
              </div></div>
            <div class="hhr-patientbar-empty">Elige un paciente del censo.</div>
          </div>`;
      },
      table:() => {
        show('lab').querySelector('.hhr-center-main').innerHTML = `
          <div class="hhr-center-toolbar"><h2 class="hhr-center-heading">Exámenes</h2>
            <div class="hhr-center-toolbar-actions">
              <input class="hhr-center-search" type="search" placeholder="Buscar examen" aria-label="Buscar examen">
              <select class="hhr-center-select" aria-label="Periodo"><option>Últimos 7 días</option></select>
              <button type="button" class="hhr-center-action">Actualizar</button>
              <button type="button" class="hhr-center-action hhr-center-action-primary">Imprimir</button>
            </div>
          </div>
          <div class="hhr-center-content">
            <div class="hhr-center-notice">Dos resultados aún no están validados por el laboratorio.</div>
            <table class="hhr-center-table"><colgroup><col style="width:38%"><col><col style="width:18%"></colgroup>
              <thead><tr><th>Paciente</th><th>Examen</th><th>Estado</th></tr></thead>
              <tbody>${row('Paciente Sintetico Prueba', '12345678-5 · Cama 12', 'Hemograma', 'Validado')}
                ${row('Paciente Sintetico Dos', '11111111-1 · Cama 14', 'Perfil bioquímico', 'Pendiente')}</tbody>
            </table>
            <p><span class="hhr-route-change-state">Cambios sin guardar</span><span class="hhr-route-change-state is-synced">Guardado</span>
              <span class="hhr-route-change-state is-error">No se pudo guardar</span> <span class="hhr-char-count">120 / 500</span>
              <button type="button" class="hhr-center-action" disabled>Guardar</button></p>
            <div class="hhr-center-empty">Sin más resultados en este periodo.</div>
          </div>`;
      },
    };
  }, {logo, prescriptionOptions, census});
  return {context, tab};
}

/** Draws one state of the window and waits until it is drawn and still. */
async function drawWindow(tab, state) {
  await tab.evaluate(name => window.__centro[name](), state);
  const ready = {home:'.hhr-home-card', recipes:'.hhr-rx-option-card', census:'.hhr-rx-patient', picker:'.hhr-patientbar-option',
    table:'.hhr-center-table td'}[state];
  await tab.locator('#hhr-prescription-print-modal ' + ready).first().waitFor();
  if (state === 'recipes') await tab.evaluate(() => { document.querySelector('.hhr-rx-medication-preview').open = true; });
  if (state === 'census') await tab.locator('#hhr-prescription-print-modal .hhr-rx-patient input:not(:disabled)').first().check();
  await tab.mouse.move(0, 0);
  await tab.evaluate(async () => { await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); });
}
const windowShot = (tab, name) => tab.locator('#hhr-prescription-print-modal .hhr-center-dialog')
  .screenshot({path:path.join(directory, name + '.png'), animations:'disabled'});

/** What the window draws: for every element of its dialog, its inks, surfaces, size and weight. */
const windowDrawn = tab => tab.evaluate(() => [...document.querySelectorAll('#hhr-prescription-print-modal .hhr-center-dialog *')]
  .map(el => {
    const look = getComputedStyle(el);
    return [el.className?.baseVal ?? el.className, look.color, look.backgroundColor, look.borderTopColor, look.borderLeftColor,
      look.boxShadow, look.outlineColor, look.fontSize, look.fontWeight].join(' | ');
  }));
/** Every text of the window that its sheet draws: its size and its weight. */
const windowTexts = tab => tab.evaluate(() => {
  const out = [], dialog = document.querySelector('#hhr-prescription-print-modal .hhr-center-dialog');
  const walker = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.textContent.trim() || !el || el.closest('option,select')) continue;
    const look = getComputedStyle(el);
    out.push({name:String(el.className || el.tagName.toLowerCase()), size:look.fontSize, weight:look.fontWeight});
  }
  return out;
});

const browser = await chromium.launch();
try {
  // A long confirmation must share the viewport with an alert, including at high zoom.
  const small = await browser.newPage({viewport:{width:320, height:360}});
  await small.setContent('<html lang="es"><button id="trigger">Revisar cambios</button></html>');
  for (const file of ['contratos/shared-text-dom.js', 'centro/hhr-center-primitives.js']) {
    await small.addScriptTag({content:await source(file)});
  }
  await small.evaluate(() => {
    const ui = window.HhrCenterPrimitives.create({ensureCenterStyles() {}, closeModal() {}});
    document.getElementById('trigger').focus();
    ui.showPageNotice('Una actualización sigue pendiente.', {error:true, duration:0});
    void ui.requestPageConfirmation({title:'Cambios sin guardar', confirmLabel:'Descartar y continuar',
      message:'Hay cambios sin guardar. ¿Quieres descartarlos y continuar?\n' + 'Línea de revisión de ejemplo.\n'.repeat(17)});
  });
  await small.screenshot({path:path.join(directory, '320-confirmacion.png')});
  if (revision === 'WORKTREE') {
    const dialog = small.getByRole('dialog', {name:'Cambios sin guardar'});
    const fits = await dialog.evaluate(node => [document.querySelector('[role="alert"]'), node, ...node.querySelectorAll('button')]
      .every(el => {
        const b = el.getBoundingClientRect();
        return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth;
      }));
    assert.ok(fits, 'La confirmación y el aviso deben caber juntos');
    await small.keyboard.press('Shift+Tab');
    assert.ok(await dialog.locator('span').evaluate(el => el === document.activeElement && el.scrollHeight > el.clientHeight));
    await small.keyboard.press('Escape');
    assert.equal(await small.evaluate(() => document.activeElement.id), 'trigger');
  }
  await small.close();

  // 1440: the bar in Eloísa's header, then each of what it opens.
  const wide = await mount(browser, 1440);
  const measured = await wide.tab.evaluate(() => Boolean(window.HhrUiStyles?.roles));
  if (revision === 'WORKTREE') {
    const menu = wide.tab.getByRole('button', {name:'menu', exact:true});
    const glyph = () => menu.locator('path').evaluate(path => getComputedStyle(path).d);
    const emblem = await glyph();
    assert.match(emblem, /M 12 2 /);
    await wide.tab.evaluate(() => delete document.documentElement.dataset.hhrFichaTheme);
    assert.match(await glyph(), /M 3 18 /, 'Sin la vista HHR se recuperan las tres líneas');
    await wide.tab.evaluate(() => { document.documentElement.dataset.hhrWorklistPage = 'layout'; });
    assert.equal(await glyph(), emblem);
    await wide.tab.evaluate(() => {
      delete document.documentElement.dataset.hhrWorklistPage;
      document.documentElement.dataset.hhrFichaTheme = 'compact';
    });
    assert.equal(await wide.bar.locator('.brand img').count(), 0);
    assert.ok(await wide.bar.getByRole('button', {name:'Abrir Centro HHR'}).locator('svg').isVisible());
    assert.ok(await wide.bar.locator('.update svg').isVisible());
    await wide.tab.locator('.fx-header').screenshot({path:path.join(directory, '1440-cabecera-hhr.png')});
  }
  await shot(wide.tab, wide.bar, '1440-barra-encabezado');
  await wide.bar.locator('.brand').hover();
  await wide.bar.locator('.tip.is-visible').waitFor();
  await shot(wide.tab, wide.bar, '1440-barra-ayuda');
  await wide.tab.mouse.move(0, 400);
  await wide.bar.getByRole('button', {name:'Exámenes: laboratorio e imágenes', exact:true}).click();
  await wide.bar.getByRole('menu', {name:'Tipos de exámenes'}).waitFor();
  await wide.tab.mouse.move(0, 400);
  await shot(wide.tab, wide.bar, '1440-barra-examenes');
  await wide.tab.keyboard.press('Escape');
  await wide.bar.locator('.hhr-ops-session').click();
  await wide.bar.locator('.account-menu').waitFor();
  await wide.tab.mouse.move(0, 400);
  await shot(wide.tab, wide.bar, '1440-barra-cuenta');
  await wide.tab.keyboard.press('Escape');
  await wide.bar.locator('.hhr-ops-logout').click();
  await wide.bar.locator('.logout-confirm').waitFor();
  await wide.tab.mouse.move(0, 400);
  await shot(wide.tab, wide.bar, '1440-barra-cerrar-sesion');

  if (measured) {
    // One scale and one set of inks: every text of the bar, its menus and its confirmation included.
    const all = await texts(wide.bar), inks = await tokenInks(wide.tab);
    const odd = all.filter(text => !TYPE_SIZES.includes(text.size) || !TYPE_WEIGHTS.includes(text.weight));
    assert.deepEqual(odd, [], 'Todo texto de Centro HHR toma un tamaño y un peso de la ficha (DEC-124)');
    const stray = all.filter(text => !inks.includes(text.ink));
    assert.deepEqual(stray, [], 'Todo texto de Centro HHR usa una tinta de la ficha (DEC-124)');
    // The same bar where the tokens are out of scope (Eloísa original, a page of its own): the fallbacks are the tokens.
    await wide.tab.keyboard.press('Escape');
    await wide.tab.mouse.move(0, 400);
    const themed = await drawn(wide.bar);
    await wide.tab.evaluate(() => delete document.documentElement.dataset.hhrFichaTheme);
    assert.deepEqual(await drawn(wide.bar), themed, 'Sin los tokens en alcance, Centro HHR dibuja igual: cada respaldo es el valor de su token (DEC-124)');
  }
  await wide.context.close();

  // 400: the bar in the header of a narrow window, without its name, and its account menu.
  const narrow = await mount(browser, 400);
  await shot(narrow.tab, narrow.bar, '400-barra-encabezado');
  await narrow.bar.locator('.hhr-ops-session').click();
  await narrow.bar.locator('.account-menu').waitFor();
  await narrow.tab.mouse.move(0, 600);
  await shot(narrow.tab, narrow.bar, '400-barra-cuenta');
  await narrow.tab.setViewportSize({width:320, height:640});
  await shot(narrow.tab, narrow.bar, '320-barra-cuenta');
  await narrow.tab.keyboard.press('Escape');
  await narrow.bar.getByRole('button', {name:'Exámenes: laboratorio e imágenes', exact:true}).click();
  await narrow.bar.locator('.exams-menu').waitFor();
  await shot(narrow.tab, narrow.bar, '320-barra-examenes');
  await narrow.context.close();

  // 400 without a header: the floating bar at the foot of the window, and its menu of exams.
  const floating = await mount(browser, 400, {withHeader:false});
  await shot(floating.tab, floating.bar, '400-barra-flotante');
  await floating.bar.getByRole('button', {name:'Exámenes: laboratorio e imágenes', exact:true}).click();
  await floating.bar.getByRole('menu', {name:'Tipos de exámenes'}).waitFor();
  await floating.tab.mouse.move(200, 100);
  await shot(floating.tab, floating.bar, '400-barra-flotante-examenes');
  await floating.context.close();

  // The window: each module at 1440, and at 400 where its narrow layout (760 px and less) changes what it draws.
  const states = [['home', 'inicio'], ['recipes', 'recetas'], ['census', 'hospitalizados'], ['picker', 'selector'], ['table', 'tabla']];
  for (const [width, names] of [[1440, states.map(([state]) => state)], [400, ['home', 'census', 'table']]]) {
    const view = await mountWindow(browser, width);
    // From DEC-129 on the window reads the roles of the ficha (HhrUiStyles.roles names its button line).
    const roles = await view.tab.evaluate(() => Boolean(window.HhrUiStyles?.roles?.buttonLine));
    for (const state of names) {
      await drawWindow(view.tab, state);
      await windowShot(view.tab, `ventana-${width}-${states.find(([key]) => key === state)[1]}`);
      if (!roles) continue;
      const odd = (await windowTexts(view.tab)).filter(text => !TYPE_SIZES.includes(text.size) || !TYPE_WEIGHTS.includes(text.weight));
      assert.deepEqual(odd, [], `Todo texto de la ventana de Centro HHR toma un tamaño y un peso de la ficha (${state}, DEC-129)`);
      const themed = await windowDrawn(view.tab);
      await view.tab.evaluate(() => delete document.documentElement.dataset.hhrFichaTheme);
      assert.deepEqual(await windowDrawn(view.tab), themed,
        `Sin los tokens en alcance, la ventana de Centro HHR dibuja igual: cada respaldo es el valor de su token (${state}, DEC-129)`);
      await view.tab.evaluate(() => { document.documentElement.dataset.hhrFichaTheme = 'compact'; });
    }
    await view.context.close();
  }
} finally {
  await browser.close();
}
console.info(`Centro HHR (${revision}): capturas en ${directory}`);
