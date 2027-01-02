// What the ficha remembers for one professional on this computer: the last visit and the draft of an evolution.
// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createPageStorage } from '../support/extensionAssets.js';
import '../../../extension/ficha/ficha-memory-runtime.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/ficha/hhr-ficha-lab-model.js';
import '../../../extension/ficha/hhr-ficha-news.js';

const tab = encId => ({ tab: { id: 1, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/' + encId } });
function runtime({ person = 'P1', now = () => Date.parse('2026-11-29T15:00:00Z') } = {}) {
  const saved = {};
  const chrome = { storage: { local: { get: async key => ({ [key]: saved[key] }), set: async values => Object.assign(saved, values) } } };
  let who = person;
  const memory = globalThis.HhrFichaMemoryRuntime.create({ chrome, now, authorize: async (_sender, encId) => encId !== '999',
    resolveSession: async () => (who ? { info: { practitionerId: who } } : { error: 'sin sesión' }) });
  return { memory, saved, as: next => { who = next; } };
}
afterEach(() => { vi.unstubAllGlobals(); globalThis.HhrFichaNews.reset(); document.body.innerHTML = ''; });

it('separa los borradores simultáneos del mismo profesional por pestaña y recupera el último tras cerrar', async () => {
  const {memory} = runtime();
  const from = (id,action,extra={}) => memory.handle({action, encId:'101', ...extra}, {tab:{...tab('101').tab,id}});
  const a = crypto.randomUUID(), b = crypto.randomUUID();
  await Promise.all([from(1,'keep',{id:a,text:'Primera'}),from(2,'keep',{id:b,text:'Segunda'})]);
  expect(await from(1,'draft',{bind:true})).toMatchObject({other:true,draft:{id:a,text:'Primera'}});
  expect((await from(2,'draft')).draft.text).toBe('Segunda');
  await from(1,'forget',{id:a});
  expect((await from(3,'draft')).draft.id).toBe(b);
  await from(1,'forget',{id:a});
  expect((await from(2,'draft')).draft.text).toBe('Segunda');
  await from(3,'forget',{id:b});
  expect((await from(2,'draft')).draft).toBeNull();
});

// DEC-013 (docs/decisiones.md)
it('recuerda la última visita y el borrador solo para quien los dejó, y solo para la ficha abierta en esa pestaña', async () => {
  const { memory, saved, as } = runtime();
  expect(await memory.handle({ action: 'peek', encId: '101' }, tab('101'))).toEqual({ previous: null });
  await memory.handle({ action: 'seen', encId: '101', prints: ['abc123', 'def456', 'no válida', 'abc123'] }, tab('101'));
  expect((await memory.handle({ action: 'peek', encId: '101' }, tab('101'))).previous.prints).toEqual(['abc123', 'def456']);
  await memory.handle({ action: 'keep', encId: '101', text: 'Paciente de prueba estable.' }, tab('101'));
  expect((await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).draft.text).toBe('Paciente de prueba estable.');
  // Another professional on the same computer: nothing of the first one.
  as('P2');
  expect(await memory.handle({ action: 'peek', encId: '101' }, tab('101'))).toEqual({ previous: null });
  expect(await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  // Without a session, or for a ficha the tab does not have open or may not read, nothing.
  as('');
  await expect(memory.handle({ action: 'draft', encId: '101' }, tab('101'))).rejects.toThrow('Sin sesión de Eloísa.');
  as('P1');
  await expect(memory.handle({ action: 'draft', encId: '102' }, tab('101'))).rejects.toThrow('no tiene abierta');
  await expect(memory.handle({ action: 'draft', encId: '999' }, tab('999'))).rejects.toThrow('no tiene abierta');
  // Saved or discarded, the draft goes. Only hashes of the person are kept, not the id.
  await memory.handle({ action: 'forget', encId: '101' }, tab('101'));
  expect(await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  expect(JSON.stringify(saved)).not.toMatch(/"P1"|"P2"/);
});

it('olvida un borrador al día y una visita al mes', async () => {
  let at = Date.parse('2026-11-29T15:00:00Z');
  const { memory } = runtime({ now: () => at });
  await memory.handle({ action: 'keep', encId: '101', text: 'Texto de prueba.' }, tab('101'));
  await memory.handle({ action: 'seen', encId: '101', prints: ['abc123'] }, tab('101'));
  at += 25 * 3600e3;
  expect(await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  expect((await memory.handle({ action: 'peek', encId: '101' }, tab('101'))).previous).not.toBeNull();
  at += 31 * 864e5;
  expect(await memory.handle({ action: 'peek', encId: '101' }, tab('101'))).toEqual({ previous: null });
});

it('marca lo nuevo desde la última visita, nada en la primera, y la marca se va al apuntarla', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  const news = globalThis.HhrFichaNews;
  const row = (what, how, days) => `<tr><td>${days} d</td><td>${what}</td><td>${how}</td></tr>`;
  document.body.innerHTML = '<main><section id="medicationEntrySection"><table><thead><tr><th>Tiempo</th><th>Indicación</th><th>Posología</th></tr></thead><tbody>' +
    row('Preparación A', '1 cada 8 horas', 3) + row('Preparación B', '1 cada 12 horas', 1) + '</tbody></table></section></main>';
  const main = document.querySelector('main');
  // The last visit saw A only, two days ago: its days changed, it is the same prescription.
  const before = news.items(main)[0][1];
  let previous = { at: 1, prints: [before] };
  const sent = [];
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: (message, reply) => {
    sent.push(message);
    reply(message.action === 'peek' ? { ok: true, previous } : { ok: true });
  } } });
  main.querySelector('tbody tr td').textContent = '5 d';
  news.read(main);
  await vi.waitFor(() => expect(main.querySelectorAll('[data-hhr-new]')).toHaveLength(1));
  const article = document.createElement('article');
  article.setAttribute('data-hhr-evo-stack-note','');
  main.append(article);
  news.register(article,'101',Date.now()-5000);
  expect(news.recent(main,'101')).toEqual([article]);
  expect(news.recent(main,'102')).toEqual([]);
  expect(news.since('101','01/05/2025 12:00',Date.UTC(2025,4,2))).toBe(true);
  expect(news.since('101','01/05/2025',Date.UTC(2025,4,2))).toBe(false);
  expect(news.since('101','31/04/2025 08:00')).toBe(false);
  expect(news.since('101',Date.now()+10000)).toBe(false);
  article.remove();
  const fresh = main.querySelectorAll('tbody tr')[1];
  expect(fresh.hasAttribute('data-hhr-new')).toBe(true);
  fresh.cells[1].dispatchEvent(new Event('pointerover', { bubbles: true }));
  expect(main.querySelector('[data-hhr-new]')).toBeNull();
  news.read(main);
  expect(main.querySelector('[data-hhr-new]')).toBeNull();
  // Another ficha: this visit is remembered, with what it showed.
  window.history.replaceState(null, '', '/dashboard/encounter-list/102');
  previous = null;
  news.read(main);
  const seen = sent.find(message => message.action === 'seen');
  expect([seen.encId, seen.prints.length]).toEqual(['101', 2]);
  await vi.waitFor(() => expect(sent.filter(message => message.action === 'peek')).toHaveLength(2));
  news.read(main);
  expect(main.querySelector('[data-hhr-new]')).toBeNull();
  window.history.replaceState(null, '', '/');
});

it('no marca con punto verde transitorio Evolución, Alertas ni Observaciones de entrega de turno (DEC-133, DEC-163)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/103');
  const news = globalThis.HhrFichaNews;
  const entry = (author, note) => `<div class="MuiStack-root"><div class="MuiStack-root"><p>${author}</p><div><span>${note}</span></div></div></div>`;
  document.body.innerHTML = '<main>' +
    '<div id="evolution"><span class="MuiCardHeader-subheader">Nueva firma</span></div>' +
    '<section id="alertEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><div class="MuiBox-root">' +
    entry('Profesional A', 'Recontrol sintético en próximo turno') + '</div></div></div></section>' +
    '<section id="shiftChangeEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><div class="MuiBox-root">' +
    entry('Profesional B', 'Observación sintética de entrega') + '</div></div></div></section></main>';
  const main = document.querySelector('main');
  expect(news.items(main)).toEqual([]);
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: (message, reply) => {
    reply(message.action === 'peek' ? { ok: true, previous: { at: 1, prints: ['older-print'] } } : { ok: true });
  } } });
  news.read(main);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(main.querySelector('[data-hhr-new]')).toBeNull();
  window.history.replaceState(null, '', '/');
});

it('ofrece al reabrir el texto de Evolución y conserva el borrador al cerrar el editor para firmar', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  const store = {};
  const sent = [];
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: (message, reply) => {
    sent.push(message.action);
    if (message.action === 'keep') store[message.encId] = { at: Date.now() - 12 * 60000, text: message.text, id: message.id };
    if (message.action === 'forget') delete store[message.encId];
    reply({ ok: true, draft: store[message.encId] || null });
  } } });
  const paper = () => '<div class="MuiDialog-paper"><div class="MuiStack-root"><h2 id="form-dialog-title">Evolución</h2></div><hr class="MuiDivider-root">' +
    '<div class="MuiDialogContent-root"><textarea></textarea></div><button>Guardar</button></div>';
  await import('../../../extension/ficha/hhr-ficha-drafts.js');
  const drafts = globalThis.HhrFichaDrafts;
  document.body.innerHTML = paper();
  drafts.scan();
  const field = document.querySelector('textarea');
  vi.useFakeTimers();
  try {
    for (let i = 0; i < 10; i++) {
      field.value += 'a';
      field.dispatchEvent(new Event('input', { bubbles:true }));
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(sent.filter(action => action === 'keep')).toHaveLength(1);
    expect(store['101']?.text).toBe('aaaaaaaaaa');
  } finally { vi.useRealTimers(); }
  field.value = 'Paciente de prueba, sin cambios.';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  window.dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(store['101']?.text).toBe('Paciente de prueba, sin cambios.'),{timeout:250});
  // The page reloads: the window opens empty and offers the draft.
  document.body.innerHTML = '';
  drafts.scan();
  document.body.innerHTML = paper();
  drafts.scan();
  await vi.waitFor(() => expect(document.querySelector('.hhr-draft-offer')?.textContent).toMatch(/^Tienes un borrador sin guardar, hace 12 min\./));
  expect(document.querySelector('.hhr-draft-offer').previousElementSibling.matches('hr')).toBe(true);
  [...document.querySelectorAll('.hhr-draft-offer button')].find(button => button.textContent === 'Recuperar borrador').click();
  await vi.waitFor(() => expect(document.querySelector('textarea').value).toBe('Paciente de prueba, sin cambios.'));
  // Closing the editor, including after a rejected request, does not confirm a signature.
  document.querySelector('textarea').value = 'Última línea antes de firmar.';
  document.querySelector('.MuiDialog-paper > button').click();
  document.body.innerHTML = '';
  drafts.scan();
  await vi.waitFor(() => expect(store['101'].text).toBe('Última línea antes de firmar.'));
  expect(sent).not.toContain('forget');
  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  window.history.replaceState(null, '', '/');
});

it('una confirmación tardía no borra un borrador posterior, incluso si el texto coincide (DEC-051)', async () => {
  const { memory } = runtime();
  const text = 'Texto repetido de una plantilla de prueba.';
  const first = '15581a71-52e8-4db0-8034-317cd0e3f5f8', next = '25581a71-52e8-4db0-8034-317cd0e3f5f8';
  await memory.handle({ action:'keep', encId:'101', id:first, text }, tab('101'));
  await memory.handle({ action:'keep', encId:'101', id:next, text }, tab('101'));
  await memory.handle({ action:'forget', encId:'101', id:first }, tab('101'));
  expect((await memory.handle({ action:'draft', encId:'101' }, tab('101'))).draft).toMatchObject({ id:next, text });
  await memory.handle({ action:'forget', encId:'101', id:next }, tab('101'));
  expect(await memory.handle({ action:'draft', encId:'101' }, tab('101'))).toEqual({ draft:null });
});

// DEC-014 (docs/decisiones.md)
it('recuerda lo que pides para un paciente, solo a ti, y lo dice desde cualquier página de Eloísa cuando llega su hora', async () => {
  let at = Date.parse('2026-11-29T15:00:00Z');
  const { memory, as } = runtime({ now: () => at });
  const list = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse';
  const { reminder } = await memory.handle({ action: 'remind', encId: '101', text: '  Revisar   potasio ', at: at + 3600e3, bed: 'H2C1' }, tab('101'));
  expect(reminder).toMatchObject({ bed: 'H2C1', text: 'Revisar potasio', path: '/dashboard/encounter-list/101' });
  await expect(memory.handle({ action: 'remind', encId: '101', text: 'x', at: at + 30 * 864e5 }, tab('101'))).rejects.toThrow('qué recordar');
  expect(await memory.handle({ action: 'due' }, { tab: { url: list } })).toEqual({ reminders: [] });
  at += 3600e3;
  expect((await memory.handle({ action: 'due' }, { tab: { url: list } })).reminders.map(item => item.text)).toEqual(['Revisar potasio']);
  // Not from another site, and not for another professional.
  await expect(memory.handle({ action: 'due' }, { tab: { url: 'https://example.org/' } })).rejects.toThrow('Solo desde Eloísa.');
  as('P2');
  expect(await memory.handle({ action: 'due' }, { tab: { url: list } })).toEqual({ reminders: [] });
  as('P1');
  await memory.handle({ action: 'later', id: reminder.id }, { tab: { url: list } });
  expect(await memory.handle({ action: 'due' }, { tab: { url: list } })).toEqual({ reminders: [] });
  at += 16 * 60000;
  await memory.handle({ action: 'done', id: reminder.id }, { tab: { url: list } });
  expect(await memory.handle({ action: 'reminders', encId: '101' }, tab('101'))).toEqual({ reminders: [] });
});

it('la página escribe el recordatorio desde su ventana y lo dice con la cama y el texto, sin el nombre', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  vi.stubGlobal('localStorage', createPageStorage());
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
  HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new Event('close')); };
  document.body.innerHTML = '<div data-hhr-bar-field="location"><span>Ubicación</span><span>: H2C1</span></div>';
  const kept = [];
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: (message, reply) => {
    if (message.action === 'remind') { kept.push({ id: 'r1', bed: message.bed, text: message.text, at: message.at, path: '/dashboard/encounter-list/101' }); reply({ ok: true }); }
    else if (message.action === 'reminders') reply({ ok: true, reminders: kept });
    else if (message.action === 'due') reply({ ok: true, reminders: kept });
    else reply({ ok: true });
  } } });
  await import('../../../extension/ficha/hhr-ficha-reminders.js');
  const reminders = globalThis.HhrFichaReminders;
  // «En 2 h» by default; «Mañana 08:00» the next day at eight; an hour already passed is tomorrow's.
  const now = new Date(2026, 10, 29, 10, 0);
  expect([reminders.when('2h', '', now) - now, new Date(reminders.when('tomorrow', '', now)).getHours(),
    new Date(reminders.when('at', '09:30', now)).getDate()]).toEqual([2 * 3600e3, 8, 30]);
  const dialog = reminders.open();
  expect(dialog.querySelector('h2').textContent).toBe('Recordatorio · H2C1');
  dialog.querySelector('input[type="text"]').value = 'Revisar potasio';
  dialog.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(kept).toHaveLength(1));
  expect(kept[0]).toMatchObject({ bed: 'H2C1', text: 'Revisar potasio' });
  dialog.close();
  await reminders.check();
  const card = document.querySelector('.hhr-reminder-card');
  expect([card.querySelector('strong').textContent, card.querySelector('p').textContent]).toEqual(['Recordatorio · H2C1', 'Revisar potasio']);
  expect([...card.querySelectorAll('button')].map(button => button.textContent)).toEqual(['En 15 min', 'Listo']);
  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  window.history.replaceState(null, '', '/');
});

// DEC-015 (docs/decisiones.md)
it('recuerda las tarjetas plegadas de cada persona y pliega desde el título, también con el teclado', async () => {
  const { memory, as } = runtime();
  const list = { tab: { url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list/101' } };
  expect(await memory.handle({ action: 'fold', id: 'freeIndicationEntrySection', text: 'folded' }, list)).toEqual({ folds: ['freeIndicationEntrySection'] });
  await expect(memory.handle({ action: 'fold', id: '<script>', text: 'folded' }, list)).rejects.toThrow('Sección desconocida.');
  as('P2');
  expect(await memory.handle({ action: 'folds' }, list)).toEqual({ folds: [] });
  as('P1');
  expect(await memory.handle({ action: 'folds' }, list)).toEqual({ folds: ['freeIndicationEntrySection'] });

  const sent = [];
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: (message, reply) => {
    sent.push(message);
    reply({ ok: true, folds: message.action === 'folds' ? ['freeIndicationEntrySection'] : [] });
  } } });
  await import('../../../extension/ficha/hhr-ficha-folds.js');
  const folds = globalThis.HhrFichaFolds;
  const card = (id, title, rows) => `<section id="${id}"><div class="MuiCard-root"><div class="MuiCardHeader-root"><span class="MuiCardHeader-title">${title}</span></div>` +
    `<div class="MuiCardContent-root"><table><tbody>${'<tr><td>Fila</td></tr>'.repeat(rows)}</tbody></table></div></div></section>`;
  document.body.innerHTML = '<main>' + card('medicationEntrySection', 'Fármacos (2)', 2) + card('freeIndicationEntrySection', 'Indicaciones libres', 3) +
    card('procedureOrderEntrySection', 'Órdenes de atención', 0) + '</main>';
  const main = document.querySelector('main');
  folds.apply(main);
  await vi.waitFor(() => expect(main.querySelector('#freeIndicationEntrySection').hasAttribute('data-hhr-folded')).toBe(true));
  const titles = [...main.querySelectorAll('[data-hhr-fold-title]')];
  // Only cards with records fold; «Fármacos (2)» already says how many.
  expect(titles.map(title => [title.textContent, title.getAttribute('aria-expanded'), title.getAttribute('data-hhr-fold-count')]))
    .toEqual([['Fármacos (2)', 'true', null], ['Indicaciones libres', 'false', '3']]);
  titles[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(main.querySelector('#medicationEntrySection').hasAttribute('data-hhr-folded')).toBe(true);
  expect(sent.at(-1)).toMatchObject({ action: 'fold', id: 'medicationEntrySection', text: 'folded' });
  const native = document.createElement('button');
  titles[0].append(native);
  folds.apply(main);
  expect(titles[0].hasAttribute('data-hhr-fold-title')).toBe(false);
  expect(main.querySelector('#medicationEntrySection').hasAttribute('data-hhr-folded')).toBe(false);
  expect(titles[1].getAttribute('aria-expanded')).toBe('false');
  native.remove();
  folds.apply(main);
  expect(titles[0].getAttribute('aria-expanded')).toBe('false');
  titles[1].click();
  expect([main.querySelector('#freeIndicationEntrySection').hasAttribute('data-hhr-folded'), sent.at(-1).text]).toEqual([false, 'open']);
  folds.clear();
  expect(main.querySelector('[data-hhr-fold-title],[data-hhr-folded],[role]')).toBeNull();
  folds.reset();
});

it('starts exams folded per encounter and restores the controls after a quick remount (DEC-015)', async () => {
  let episode = '1';
  vi.stubGlobal('HhrEloisaMap', { episodeOf: () => episode });
  const sendMessage = vi.fn((_, done) => done({ ok:true, folds:[] }));
  vi.stubGlobal('chrome', { runtime:{ sendMessage } });
  await import('../../../extension/ficha/hhr-ficha-folds.js');
  const folds = globalThis.HhrFichaFolds;
  document.body.innerHTML = '<main><section id="diagnosisTestEntrySection">' +
    '<span class="MuiCardHeader-title">Solicitud de examen</span><table><tbody><tr><td>Prueba</td></tr></tbody></table></section></main>';
  const main = document.querySelector('main'), title = main.querySelector('span');
  const expanded = () => title.getAttribute('aria-expanded');
  folds.apply(main);
  expect(expanded()).toBe('false');
  title.click();
  await Promise.resolve();
  folds.apply(main);
  expect(expanded()).toBe('true');
  episode = '2';
  folds.apply(main);
  expect(expanded()).toBe('false');
  folds.dispose();
  expect(expanded()).toBeNull();
  folds.apply(main);
  folds.apply(main);
  title.click();
  expect(expanded()).toBe('true');
  expect(sendMessage.mock.calls.some(([m]) => m.action === 'fold')).toBe(false);
  folds.reset();
});

// DEC-074 (docs/decisiones.md)
it('conserva borradores locales de todos los campos de Alta aislados por profesional, episodio y paso sin pisar Evolución (DEC-074)', async () => {
  let at = Date.parse('2026-12-03T15:00:00Z');
  const { memory, saved, as } = runtime({ now: () => at });
  await memory.handle({ action: 'keep', encId: '101', text: 'Borrador de evolución sintético.' }, tab('101'));
  await memory.handle({
    action: 'keepDischarge', encId: '101',
    fields: {
      'tratamiento::evolucion': { step: 'Tratamiento', label: 'Evolución', text: 'Evolución sintética de alta.' },
      'tratamiento::indicaciones al alta': { step: 'Tratamiento', label: 'Indicaciones al alta', text: 'Control en policlínico.' },
    },
  }, tab('101'));
  await memory.handle({
    action: 'keepDischarge', encId: '101',
    fields: {
      'proximo control::observaciones': { step: 'Próximo control', label: 'Observaciones', text: 'Traer exámenes previos.' },
    },
  }, tab('101'));
  const got = await memory.handle({ action: 'dischargeDraft', encId: '101' }, tab('101'));
  expect(Object.keys(got.draft.fields).sort()).toEqual([
    'proximo control::observaciones',
    'tratamiento::evolucion',
    'tratamiento::indicaciones al alta',
  ]);
  expect((await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).draft.text).toBe('Borrador de evolución sintético.');
  // Otro profesional u otra ficha no ven el borrador de Alta.
  as('P2');
  expect(await memory.handle({ action: 'dischargeDraft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  as('P1');
  await expect(memory.handle({ action: 'dischargeDraft', encId: '102' }, tab('101'))).rejects.toThrow('no tiene abierta');
  expect(JSON.stringify(saved)).not.toMatch(/"P1"|"P2"/);
  // Vaciar un campo solo borra ese campo y mantiene el resto.
  await memory.handle({ action: 'keepDischarge', encId: '101', fields: { 'proximo control::observaciones': { text: '   ' } } }, tab('101'));
  expect(Object.keys((await memory.handle({ action: 'dischargeDraft', encId: '101' }, tab('101'))).draft.fields).sort()).toEqual([
    'tratamiento::evolucion',
    'tratamiento::indicaciones al alta',
  ]);
  // Caduca a las 24 horas igual que el borrador de Evolución.
  at += 25 * 3600e3;
  expect(await memory.handle({ action: 'dischargeDraft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  // Olvidar borrador limpia de inmediato.
  await memory.handle({ action: 'keepDischarge', encId: '101', fields: { 'tratamiento::complicaciones': { step: 'Tratamiento', text: 'Sin complicaciones.' } } }, tab('101'));
  await memory.handle({ action: 'forgetDischarge', encId: '101' }, tab('101'));
  expect(await memory.handle({ action: 'dischargeDraft', encId: '101' }, tab('101'))).toEqual({ draft: null });
});

it('guarda al escribir/salir todos los campos de texto de Alta y ofrece recuperarlos o descartarlos al volver (DEC-074)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  const dischargeStore = {};
  const sent = [];
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: (message, reply) => {
    sent.push(message.action);
    if (message.action === 'keepDischarge') {
      const merged = { ...(dischargeStore[message.encId]?.fields || {}) };
      for (const [key, item] of Object.entries(message.fields || {})) {
        const text = typeof item === 'string' ? item : String(item?.text || '');
        if (text.trim()) merged[key] = typeof item === 'object' ? item : { text };
        else delete merged[key];
      }
      if (Object.keys(merged).length) dischargeStore[message.encId] = { at: Date.now() - 4 * 60000, fields: merged };
      else delete dischargeStore[message.encId];
      reply({ ok: true });
      return;
    }
    if (message.action === 'forgetDischarge') { delete dischargeStore[message.encId]; reply({ ok: true }); return; }
    if (message.action === 'dischargeDraft') { reply({ ok: true, draft: dischargeStore[message.encId] || null }); return; }
    reply({ ok: true, draft: null });
  } } });
  await import('../../../extension/ficha/hhr-ficha-drafts.js');
  const drafts = globalThis.HhrFichaDrafts;
  const dischargeView = (step = 'Tratamiento', includeFields = true) => `
    <main data-hhr-ficha-view="discharge">
      <div data-hhr-discharge="wizard">
        <div data-hhr-discharge="steps"><span class="MuiStepLabel-label Mui-active">${step}</span></div>
        <div data-hhr-discharge="panel"><form>
          ${includeFields ? `
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root" for="f-evo">Evolución*</label><textarea id="f-evo"></textarea></div>
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root" for="f-tx">Tratamiento/Examen*</label><textarea id="f-tx"></textarea></div>
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root" for="f-ind">Indicaciones al alta*</label><input id="f-ind" type="text"></div>
            <div class="MuiFormControl-root"><label class="MuiInputLabel-root" for="f-ro">Diagnóstico de ingreso</label><input id="f-ro" type="text" disabled value="Bloqueado"></div>
          ` : '<div class="MuiFormControl-root"><label class="MuiInputLabel-root">Destino*</label><input class="MuiSelect-nativeInput" value=""></div>'}
        </form></div>
      </div>
    </main>`;
  document.body.innerHTML = dischargeView('Tratamiento', true);
  drafts.scanDischarge();
  const evo = document.getElementById('f-evo');
  const tx = document.getElementById('f-tx');
  const ind = document.getElementById('f-ind');
  evo.value = 'Evolución sintética guardada localmente.';
  evo.dispatchEvent(new Event('input', { bubbles: true }));
  tx.value = 'Plan sintético de tratamiento.';
  tx.dispatchEvent(new Event('input', { bubbles: true }));
  ind.value = 'Control ambulatorio en 7 días.';
  ind.dispatchEvent(new Event('input', { bubbles: true }));
  // Simula cierre de pestaña o botón atrás inmediato: pagehide vuelca sin esperar el debounce.
  window.dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(Object.keys(dischargeStore['101']?.fields || {})).toHaveLength(3));
  // Al reabrir Alta en el paso 1 («Destino») avisa que hay borrador en Tratamiento.
  document.body.innerHTML = dischargeView('Destino', false);
  drafts.scanDischarge();
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-discharge-draft="other-step"]')?.textContent)
    .toMatch(/Hay un borrador local de Alta guardado \(3 campos en Tratamiento\)/));
  // Al pasar a «Tratamiento» con los campos vacíos, ofrece recuperar los 3 campos.
  document.body.innerHTML = dischargeView('Tratamiento', true);
  drafts.scanDischarge();
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-discharge-draft="ready"]')?.textContent)
    .toMatch(/Tienes un borrador de Alta sin guardar \(3 campos\), hace 4 min\./));
  [...document.querySelectorAll('[data-hhr-discharge-draft="ready"] button')]
    .find(button => button.textContent === 'Recuperar borrador').click();
  expect(document.getElementById('f-evo').value).toBe('Evolución sintética guardada localmente.');
  expect(document.getElementById('f-tx').value).toBe('Plan sintético de tratamiento.');
  expect(document.getElementById('f-ind').value).toBe('Control ambulatorio en 7 días.');
  expect(document.querySelector('[data-hhr-discharge-draft]')).toBeNull();
  // Confirmar «¿Descartar alta médica?» en Eloísa retira el borrador guardado.
  document.body.insertAdjacentHTML('beforeend',
    '<div class="MuiDialog-paper" role="dialog"><h2 class="MuiDialogTitle-root">¿Descartar alta médica?</h2>' +
    '<div class="MuiDialogActions-root"><button type="button">Cancelar</button><button type="button">Confirmar</button></div></div>');
  [...document.querySelectorAll('.MuiDialog-paper button')].find(b => b.textContent === 'Confirmar').click();
  await vi.waitFor(() => expect(dischargeStore['101']).toBeUndefined());
  expect(sent).toContain('forgetDischarge');
  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  window.history.replaceState(null, '', '/');
});

// DEC-079 (docs/decisiones.md)
it('respalda borradores locales por ámbito en Enmendar, Interconsulta, Quirúrgica, Entrega y Alertas aislados por profesional y episodio (DEC-079)', async () => {
  let at = Date.parse('2026-12-03T15:00:00Z');
  const { memory, as } = runtime({ now: () => at });
  await memory.handle({ action: 'keepContext', encId: '101', scope: 'referral', fields: { 'referral::motivo': { text: 'Evaluación por especialidad ficticia.' } } }, tab('101'));
  await memory.handle({ action: 'keepContext', encId: '101', scope: 'handoff', text: 'Controlar exámenes en turno entrante.' }, tab('101'));
  await expect(memory.handle({ action: 'keepContext', encId: '101', scope: 'otro', text: 'x' }, tab('101'))).rejects.toThrow('Ámbito');

  expect((await memory.handle({ action: 'contextDraft', encId: '101', scope: 'referral' }, tab('101'))).draft.fields['referral::motivo'].text)
    .toBe('Evaluación por especialidad ficticia.');
  expect((await memory.handle({ action: 'contextDraft', encId: '101', scope: 'handoff' }, tab('101'))).draft.fields.main.text)
    .toBe('Controlar exámenes en turno entrante.');
  // Aislamiento por profesional y vencimiento a 24 h.
  as('P2');
  expect(await memory.handle({ action: 'contextDraft', encId: '101', scope: 'handoff' }, tab('101'))).toEqual({ draft: null });
  as('P1');
  at += 25 * 3600e3;
  expect(await memory.handle({ action: 'contextDraft', encId: '101', scope: 'referral' }, tab('101'))).toEqual({ draft: null });

  // Flujo DOM en HhrFichaDrafts: diálogo de Interconsulta + Entrega de turno + exclusión del literal DNR en Alertas.
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  const ctxStore = {};
  vi.stubGlobal('chrome', {
    runtime: {
      lastError: null,
      sendMessage: (message, reply) => {
        const key = `${message.encId}::${message.scope}`;
        if (message.action === 'keepContext') {
          const fields = message.fields || { main: { text: message.text } };
          ctxStore[key] = { at: Date.now() - 3 * 60000, fields: { ...(ctxStore[key]?.fields || {}), ...fields } };
          reply({ ok: true });
        } else if (message.action === 'forgetContext') {
          delete ctxStore[key];
          reply({ ok: true });
        } else if (message.action === 'contextDraft') {
          reply({ ok: true, draft: ctxStore[key] || null });
        } else {
          reply({ ok: true });
        }
      },
    },
  });
  await import('../../../extension/ficha/hhr-ficha-drafts.js');
  const drafts = globalThis.HhrFichaDrafts;

  // 1. Diálogo de Solicitud de interconsulta guarda y recupera texto.
  const referralDialog = () => '<div class="MuiDialog-paper"><h2 id="form-dialog-title">Solicitud de interconsulta</h2><hr class="MuiDivider-root">' +
    '<div class="MuiDialogContent-root"><div class="MuiFormControl-root"><label class="MuiInputLabel-root">Motivo</label><textarea id="ref-motivo"></textarea></div></div>' +
    '<div class="MuiDialogActions-root"><button type="button">Guardar</button></div></div>';
  document.body.innerHTML = referralDialog();
  drafts.scan();
  const motivo = document.getElementById('ref-motivo');
  motivo.value = 'Motivo clínico ficticio de interconsulta.';
  motivo.dispatchEvent(new Event('input', { bubbles: true }));
  window.dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(ctxStore['101::referral']?.fields['referral::motivo']?.text).toBe('Motivo clínico ficticio de interconsulta.'));
  document.body.innerHTML = '';
  drafts.scan();
  document.body.innerHTML = referralDialog();
  drafts.scan();
  await vi.waitFor(() => expect(document.querySelector('[data-hhr-context-draft="referral"]')?.textContent).toMatch(/borrador de Interconsulta/));
  [...document.querySelectorAll('[data-hhr-context-draft="referral"] button')].find(b => b.textContent === 'Recuperar borrador').click();
  expect(document.getElementById('ref-motivo').value).toBe('Motivo clínico ficticio de interconsulta.');
  [...document.querySelectorAll('.MuiDialogActions-root button')].find(b => b.textContent === 'Guardar').click();
  await vi.waitFor(() => expect(ctxStore['101::referral']).toBeUndefined());

  // 2. Entrega de turno guarda borrador inline y Alertas ignora el literal «No reanimación».
  document.body.innerHTML = '<main>' +
    '<section id="shiftChangeEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><form><input id="handoff-in" type="text"><button type="submit">Agregar</button></form></div></div></section>' +
    '<section id="alertEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root"><form><input id="alert-in" type="text"><button type="submit">Agregar</button></form></div></div></section></main>';
  drafts.scan();
  const handoffIn = document.getElementById('handoff-in');
  handoffIn.value = 'Pendiente control de laboratorio ficticio.';
  handoffIn.dispatchEvent(new Event('input', { bubbles: true }));
  const alertIn = document.getElementById('alert-in');
  alertIn.value = 'No reanimación';
  alertIn.dispatchEvent(new Event('input', { bubbles: true }));
  window.dispatchEvent(new Event('pagehide'));
  await vi.waitFor(() => expect(ctxStore['101::handoff']?.fields.main?.text).toBe('Pendiente control de laboratorio ficticio.'));
  expect(ctxStore['101::alert']).toBeUndefined();

  document.documentElement.removeAttribute('data-hhr-ficha-theme');
  window.history.replaceState(null, '', '/');
});

it('ignora tooltips en body y detiene los ticks RAF al cerrar modales sin dejar bucles de 20 cuadros (DEC-091)', async () => {
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  document.body.innerHTML = '';
  await new Promise(resolve => setTimeout(resolve, 40));
  const queued = [];
  const rafSpy = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(cb => {
    queued.push(cb);
    return queued.length;
  });
  try {
    await import('../../../extension/ficha/hhr-ficha-drafts.js');
    // 1. Agregar y quitar un tooltip en document.body no encola ningún cuadro RAF.
    const tip = document.createElement('div');
    tip.className = 'MuiPopper-root MuiTooltip-popper';
    tip.setAttribute('role', 'tooltip');
    document.body.append(tip);
    await Promise.resolve();
    tip.remove();
    await Promise.resolve();
    expect(rafSpy).not.toHaveBeenCalled();

    // 2. Un nodo relevante que desaparece sin modales activos ejecuta 1 cuadro de limpieza y se detiene (no 20).
    const modal = document.createElement('div');
    modal.className = 'MuiModal-root';
    document.body.append(modal);
    modal.remove();
    await Promise.resolve();
    expect(rafSpy).toHaveBeenCalledTimes(1);
    while (queued.length) queued.shift()();
    expect(rafSpy).toHaveBeenCalledTimes(1);
  } finally {
    rafSpy.mockRestore();
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    window.history.replaceState(null, '', '/');
  }
});

it('omite escrituras a storage en lecturas puras, devuelve nextDueAt y corta listeners al ser reemplazado (DEC-099)', async () => {
  let at = Date.parse('2026-12-04T15:00:00Z');
  const saved = {};
  const setSpy = vi.fn(async values => Object.assign(saved, values));
  const chrome = { storage: { local: { get: async key => ({ [key]: saved[key] }), set: setSpy } } };
  const memory = globalThis.HhrFichaMemoryRuntime.create({
    chrome,
    now: () => at,
    authorize: async () => true,
    resolveSession: async () => ({ info: { practitionerId: 'P99' } }),
  });
  const listTab = { tab: { id: 1, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse' } };

  // 1. Con usuario nuevo y 0 recordatorios: las lecturas puras no escriben a storage.local.
  expect(await memory.handle({ action: 'due', withNext: true }, listTab)).toEqual({ reminders: [], nextDueAt: null });
  expect(await memory.handle({ action: 'peek', encId: '101' }, tab('101'))).toEqual({ previous: null });
  expect(await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  expect(await memory.handle({ action: 'dischargeDraft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  expect(await memory.handle({ action: 'contextDraft', encId: '101', scope: 'alert' }, tab('101'))).toEqual({ draft: null });
  expect(await memory.handle({ action: 'folds' }, listTab)).toEqual({ folds: [] });
  expect(setSpy).not.toHaveBeenCalled();

  // 2. Guardar 2 recordatorios futuros (1 escritura cada uno) y comprobar nextDueAt sin escrituras en lectura.
  await memory.handle({ action: 'remind', encId: '101', text: 'Control tardío', at: at + 7200e3, bed: 'H1' }, tab('101'));
  await memory.handle({ action: 'remind', encId: '101', text: 'Control próximo', at: at + 1800e3, bed: 'H1' }, tab('101'));
  expect(setSpy).toHaveBeenCalledTimes(2);
  setSpy.mockClear();

  const beforeDue = await memory.handle({ action: 'due', withNext: true }, listTab);
  expect(beforeDue).toEqual({ reminders: [], nextDueAt: at + 1800e3 });
  expect(await memory.handle({ action: 'reminders', encId: '101' }, tab('101'))).toMatchObject({ reminders: expect.any(Array) });
  expect(setSpy).not.toHaveBeenCalled();

  // 3. Al vencer un borrador tras 25 h, readOnly sí persiste la poda exactamente una vez.
  await memory.handle({ action: 'keep', encId: '101', text: 'Borrador temporal.' }, tab('101'));
  setSpy.mockClear();
  at += 25 * 3600e3;
  expect(await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  expect(setSpy).toHaveBeenCalledTimes(1);
  setSpy.mockClear();
  expect(await memory.handle({ action: 'draft', encId: '101' }, tab('101'))).toEqual({ draft: null });
  expect(setSpy).not.toHaveBeenCalled();

  // 4. Reemplazo de propietario desactiva listeners y expone dispose() en los módulos persistentes.
  expect(typeof globalThis.HhrFichaDrafts.dispose).toBe('function');
  expect(typeof globalThis.HhrFichaNews.dispose).toBe('function');
  expect(typeof globalThis.HhrFichaFolds.dispose).toBe('function');
  expect(typeof globalThis.HhrFichaReminders.dispose).toBe('function');

  const prevRemindersOwner = document.documentElement.dataset.hhrRemindersOwner;
  const sendSpy = vi.fn((_m, reply) => reply({ ok: true, reminders: [], nextDueAt: null }));
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: sendSpy } });
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  document.documentElement.dataset.hhrRemindersOwner = 'newer-copy-token';
  try {
    await globalThis.HhrFichaReminders.check();
    expect(sendSpy).not.toHaveBeenCalled();
  } finally {
    if (prevRemindersOwner) document.documentElement.dataset.hhrRemindersOwner = prevRemindersOwner;
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
  }
});

// DEC-111 (docs/decisiones.md)
it('lista todos los recordatorios pendientes del turno (0-PHI, sin escritura) y despierta pestañas abiertas en segundo plano (DEC-111)', async () => {
  let at = Date.parse('2026-12-07T08:00:00Z');
  const saved = {};
  const setSpy = vi.fn(async values => Object.assign(saved, values));
  const chrome = { storage: { local: { get: async key => ({ [key]: saved[key] }), set: setSpy } } };
  let practitioner = 'P1';
  const memory = globalThis.HhrFichaMemoryRuntime.create({
    chrome,
    now: () => at,
    authorize: async () => true,
    resolveSession: async () => ({ info: { practitionerId: practitioner } }),
  });
  const listTab = { tab: { id: 1, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse' } };

  await memory.handle({ action: 'remind', encId: '101', text: 'Revisar potasio', at: at + 3600e3, bed: 'H2C1' }, tab('101'));
  await memory.handle({ action: 'remind', encId: '202', text: 'Ver TAC tórax', at: at + 1800e3, bed: 'H4C2' }, tab('202'));
  setSpy.mockClear();

  at += 2000e3;
  const all = await memory.handle({ action: 'allReminders' }, listTab);
  expect(setSpy).not.toHaveBeenCalled();
  expect(all.reminders.map(r => [r.encId, r.bed, r.text, r.due])).toEqual([
    ['202', 'H4C2', 'Ver TAC tórax', true],
    ['101', 'H2C1', 'Revisar potasio', false],
  ]);

  // Isolated by practitioner hash.
  practitioner = 'P2';
  expect(await memory.handle({ action: 'allReminders' }, listTab)).toEqual({ reminders: [] });
  practitioner = 'P1';

  // Ficha view separates current patient vs other shift beds; worklist view lists all shift beds.
  HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
  HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new Event('close')); };
  vi.stubGlobal('localStorage', createPageStorage());
  document.documentElement.setAttribute('data-hhr-ficha-theme', 'compact');
  window.history.replaceState(null, '', '/dashboard/encounter-list/101');
  vi.stubGlobal('chrome', {
    runtime: {
      lastError: null,
      sendMessage: (message, reply) => {
        if (message.action === 'allReminders') reply({ ok: true, reminders: all.reminders });
        else if (message.action === 'due') reply({ ok: true, reminders: all.reminders.filter(r => r.due), nextDueAt: null });
        else reply({ ok: true });
      },
    },
  });

  const fichaDialog = globalThis.HhrFichaReminders.open();
  await vi.waitFor(() => expect(fichaDialog.querySelector('.hhr-reminder-shift').hidden).toBe(false));
  expect(fichaDialog.querySelector('.hhr-reminder-shift h3').textContent).toBe('Otros pendientes del turno (1)');
  expect(fichaDialog.querySelector('.hhr-reminder-shift li').textContent).toContain('H4C2');
  expect(fichaDialog.querySelector('.hhr-reminder-shift li').textContent).toContain('Ver TAC tórax');
  fichaDialog.close();

  // Worklist view opens shift-wide dialog cleanly without an active encId.
  window.history.replaceState(null, '', '/dashboard/encounter-list-nurse');
  const shiftDialog = globalThis.HhrFichaReminders.open();
  await vi.waitFor(() => expect(shiftDialog.querySelectorAll('.hhr-reminder-list li')).toHaveLength(2));
  expect(shiftDialog.querySelector('h2').textContent).toBe('Recordatorios del turno');
  expect(shiftDialog.querySelector('.hhr-reminder-due').textContent).toBe('Vencido');
  shiftDialog.close();

  // Background-opened tab wakes up cleanly when becoming visible (never permanently blind).
  globalThis.HhrFichaReminders.dispose();
  delete globalThis.HhrFichaReminders;
  let vis = 'hidden';
  const prevVis = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
  const dueSpy = vi.fn((message, reply) => {
    if (message.action === 'due') reply({ ok: true, reminders: all.reminders.filter(r => r.due), nextDueAt: null });
    else reply({ ok: true });
  });
  vi.stubGlobal('chrome', { runtime: { id: 'test-ext', lastError: null, sendMessage: dueSpy } });
  try {
    await import('../../../extension/ficha/hhr-ficha-reminders.js?bg=' + Date.now());
    await globalThis.HhrFichaReminders.check();
    expect(dueSpy).not.toHaveBeenCalled();
    vis = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(dueSpy).toHaveBeenCalledTimes(1));
    expect(document.querySelector('.hhr-reminder-card')?.textContent).toContain('Ver TAC tórax');
  } finally {
    globalThis.HhrFichaReminders?.dispose();
    if (prevVis) Object.defineProperty(document, 'visibilityState', prevVis);
    else delete document.visibilityState;
    document.documentElement.removeAttribute('data-hhr-ficha-theme');
    window.history.replaceState(null, '', '/');
  }
});

it('no permite recuperar ni guardar en otra sesión desde un editor anterior (DEC-013)',async () => {
  const {memory,as}=runtime();
  const {owner}=await memory.handle({action:'draft',encId:'101',bind:true},tab('101'));
  expect(owner).toBeTruthy();
  as('P2');
  for (const action of ['draft','keep','forget']) {
    await expect(memory.handle({action,encId:'101',owner,text:'Texto'},tab('101'))).rejects.toThrow('sesión');
  }
  expect((await memory.handle({action:'draft',encId:'101'},tab('101'))).draft).toBeNull();
});

it('HhrFichaNews no lee ni registra novedades del paciente anterior mientras data-hhr-ficha-loading está activo (DEC-190)', () => {
  const send = vi.fn((_m, reply) => reply({ ok: true, previous: { prints: [] } }));
  vi.stubGlobal('chrome', { runtime: { lastError: null, sendMessage: send } });
  document.body.innerHTML = '<main><section id="diagnosisEntrySection"><div class="MuiCard-root"><div class="MuiCardContent-root">' +
    '<div data-hhr-evo-stack-note="">Nota del paciente A</div></div></div></section></main>';
  const main = document.querySelector('main');
  try {
    document.documentElement.setAttribute('data-hhr-ficha-loading', '');
    const marked = globalThis.HhrFichaNews.read(main, { pathname: '/dashboard/encounter-list/888' });
    expect(marked).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  } finally {
    document.documentElement.removeAttribute('data-hhr-ficha-loading');
  }
});
