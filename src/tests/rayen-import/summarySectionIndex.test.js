import { expect, it, vi } from 'vitest';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/ficha/hhr-eloisa-sections.js';
import '../../../extension/ficha/hhr-ficha-summary-actions.js';

it('navigates only current, visible sections and rechecks the first unread row', () => {
  // jsdom has no native dialog top layer.
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function () { this.open = true; };
  proto.close = function () { this.open = false; };
  const previous = location.href;
  const { setIndex } = globalThis.HhrFichaSummaryActions.create();
  history.replaceState(null, '', '/dashboard/encounter-list/12');
  document.body.innerHTML = '<main><section id="medicationEntrySection"><table><tbody>' +
    '<tr data-hhr-new><td>demo</td></tr><tr data-hhr-new><td>demo</td></tr></tbody></table></section>' +
    '<section hidden id="diagnosisEntrySection"></section></main>';
  const page = document.querySelector('main');
  page.firstElementChild.setAttribute('data-hhr-evo-stacked', '');
  const [a,b] = page.querySelectorAll('tr');
  for (const item of page.querySelectorAll('section,tr')) item.getClientRects = () => [{}];
  b.scrollIntoView = vi.fn();
  const slash = () => document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'/',bubbles:true}));
  const panel = () => document.querySelector('#hhr-section-index');
  try {
    setIndex(page, '12');
    slash();
    expect(panel().textContent).toContain('Fármacos · Novedades (2)');
    expect(panel().textContent.match(/Fármacos/g)).toHaveLength(1);
    expect(panel().textContent).not.toMatch(/demo|Diagnóstico/);
    panel().querySelector('.hhr-index-pin').click();
    expect(panel().querySelector('.hhr-index-pin').getAttribute('aria-pressed')).toBe('true');
    panel().querySelector('.hhr-index-reading').click();
    expect(page.hasAttribute('data-hhr-round-reading')).toBe(true);
    const field = panel().querySelector('input');
    field.value = 'farmacos';
    field.dispatchEvent(new Event('input'));
    a.removeAttribute('data-hhr-new');
    field.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
    expect(b.scrollIntoView).toHaveBeenCalledOnce();
    expect(panel()).toBeNull();
    const lab = document.createElement('div');
    lab.className = 'hhr-labs-grid';
    lab.getClientRects = () => [{}];
    lab.scrollIntoView = vi.fn();
    page.append(lab);
    vi.stubGlobal('HhrFichaNews',{recent:() => [lab]});
    slash();
    const result = Array.from(panel().querySelectorAll('button')).find(el => el.textContent === 'Laboratorio · Desde tu última visita');
    result.click();
    expect(lab.scrollIntoView).toHaveBeenCalledOnce();
    slash();
    expect(panel().querySelector('.hhr-index-pin').getAttribute('aria-pressed')).toBe('true');
    setIndex(page, '13');
    expect(panel()).toBeNull();
    slash();
    expect(panel()).toBeNull();
  } finally {
    vi.unstubAllGlobals();
    setIndex(null);
    expect(page.hasAttribute('data-hhr-round-reading')).toBe(false);
    page.remove();
    delete proto.showModal;
    delete proto.close;
    history.replaceState(null, '', previous);
  }
});
