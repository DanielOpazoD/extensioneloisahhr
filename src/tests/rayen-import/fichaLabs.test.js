// @vitest-environment jsdom
import { it, expect, vi } from 'vitest';
import '../../../extension/ficha/hhr-ficha-labs.js';
const { create, seriesOf, change } = globalThis.HhrFichaLabs;
const sodium = ['Bioquímica', 'Sodio', 'mmol/L'];
const reports = [
  { at: 1, label: '01/01/2026', values: [[...sodium,'135'], ['Bioquímica','Sodio','mEq/L','137']] },
  { at: 2, label: '02/01/2026', values: [[...sodium,'136'], ['Sangre','Troponina I','ng/L','< 5']] },
];

it('separates units, orders dates and keeps limits out of numerical trends', () => {
  const { visible, all } = seriesOf({ reports });
  expect(all).toHaveLength(3);
  expect(visible.map(s => s.short)).toEqual(['Na','Trop']);
  expect(visible.map(change)).toEqual(['↑','']);
  expect(visible[1].points[0].n).toBeNull();
  expect(seriesOf({ reports, selected: [sodium] }).visible).toHaveLength(1);
});

it('discards a late response, clears on leaving and does not read again on DOM updates', async () => {
  history.replaceState(null,'','/dashboard/encounter-list/2');
  document.body.innerHTML = '<section id="vitalSignsEntry"><div class="MuiCard-root"></div></section>';
  let finish;
  const send = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ link: true });
  const view = create(send);
  view.refresh('1', document);
  view.refresh('1', document);
  view.refresh('2', document);
  finish({ reports });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(send).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).toContain('Vincular HHR');
  expect(document.body.textContent).not.toContain('136');
  view.clear();
  expect(document.querySelector('.hhr-episode-labs')).toBeNull();
});
