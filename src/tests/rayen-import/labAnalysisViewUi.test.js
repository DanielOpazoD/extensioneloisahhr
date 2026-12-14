// @vitest-environment jsdom
import '../../../extension/contratos/clinical-formatters.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/syslab/lab-result-parser.js';
import '../../../extension/syslab/lab-viewer.js';
import '../../../extension/centro/hhr-lab-analysis-view.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const buildSampleAnalysis = () => {
  const exams = [
    { id: '1', date: '05/12/2026', time: '08:00:00', exams: ['HEMOGRAMA', 'ELP'] },
    { id: '2', date: '06/12/2026', time: '08:15:00', exams: ['HEMOGRAMA', 'ELP'] },
  ];
  const details = [
    {
      examId: '1',
      findings: [
        { section: 'HEMOGRAMA', analysis: 'Hemoglobina', result: '10,4', unit: 'g/dL', refValue: '12,0 - 16,0' },
        { section: 'ELP', analysis: 'Sodio', result: '138', unit: 'mEq/L', refValue: '135 - 145' },
      ],
    },
    {
      examId: '2',
      findings: [
        { section: 'HEMOGRAMA', analysis: 'Hemoglobina', result: '9,8', unit: 'g/dL', refValue: '12,0 - 16,0' },
        { section: 'ELP', analysis: 'Sodio', result: '139', unit: 'mEq/L', refValue: '135 - 145' },
      ],
    },
  ];
  return globalThis.HhrLabViewer.buildAnalysis(details, exams);
};

describe('Lab analysis view clinical summary copy, filtering and trend ref band (DEC-109)', () => {
  it('copies altered or key clinical summaries, filters comparison rows, and renders trend reference bands', async () => {
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async text => { copied.push(text); }) },
    });

    const host = document.createElement('div');
    document.body.append(host);
    const analysis = buildSampleAnalysis();

    let tab = 'comparison';
    const render = () =>
      globalThis.HhrLabAnalysisView.renderLabAnalysis(host, analysis, tab, next => {
        tab = next;
        render();
      }, globalThis.HhrLabViewer);

    render();

    const alteredBtn = host.querySelector('[data-summary-mode="altered"]');
    const keyBtn = host.querySelector('[data-summary-mode="key"]');
    const copySummaryBtn = host.querySelector('.hhr-lab-copy-summary');
    expect(alteredBtn.getAttribute('aria-pressed')).toBe('true');
    expect(keyBtn.getAttribute('aria-pressed')).toBe('false');

    copySummaryBtn.click();
    await vi.waitFor(() => expect(copySummaryBtn.textContent).toBe('Resumen copiado'));
    expect(copied[0]).toBe('Lab 05/12: Hb 10,4↓\nLab 06/12: Hb 9,8↓');

    keyBtn.click();
    expect(keyBtn.getAttribute('aria-pressed')).toBe('true');
    copySummaryBtn.click();
    await vi.waitFor(() => expect(copied).toHaveLength(2));
    expect(copied[1]).toBe('Lab 05/12: Hb 10,4↓, Na 138\nLab 06/12: Hb 9,8↓, Na 139');

    // Filter comparison table to altered only, then search by analyte name.
    expect(host.querySelectorAll('.hhr-lab-comparison tbody tr')).toHaveLength(2);
    const filterToggle = host.querySelector('[data-lab-filter="altered"]');
    expect(filterToggle.textContent).toBe('Solo alterados (1)');
    filterToggle.click();
    expect(host.querySelectorAll('.hhr-lab-comparison tbody tr')).toHaveLength(1);
    expect(host.querySelector('.hhr-lab-comparison tbody td')?.textContent).toContain('Hemoglobina');

    filterToggle.click();
    const search = host.querySelector('.hhr-lab-comparison-search');
    search.value = 'sodio';
    search.dispatchEvent(new Event('input'));
    expect(host.querySelectorAll('.hhr-lab-comparison tbody tr')).toHaveLength(1);
    expect(host.querySelector('.hhr-lab-comparison tbody td')?.textContent).toContain('Sodio');

    // Switch to Trends and confirm reference-range band & clinical green polyline.
    host.querySelectorAll('.hhr-lab-tab')[1].click();
    expect(host.querySelectorAll('.hhr-lab-trend-ref').length).toBeGreaterThanOrEqual(1);
    expect(host.querySelector('.hhr-lab-trend-card polyline')?.getAttribute('stroke')).toBe('#285f59');
  });
});

it('uses the same first and last local days as the ficha, even with many reports', () => {
  for (const [labels,expected] of [
    [['31/12/2025','01/01/2026','02/01/2026'],['31 dic 2025','2 ene 2026']],
    [['03/05/2026','03/05/2026'],['3 may']],
    [['03/05/2026','04/05/2026','05/05/2026'],['3 may','5 may']],
  ]) {
    const root = document.createElement('div');
    const points = labels.map((label,i) => ({label:label + ' 10:15:30',value:i}));
    globalThis.HhrLabAnalysisView.appendLabTrendChart(root,{analysis:'X',points});
    expect([...root.querySelectorAll('.hhr-lab-trend-labels time')].map(t => t.textContent)).toEqual(expected);
    expect(root.querySelectorAll('circle title')).toHaveLength(labels.length);
    expect(root.querySelector('circle title').textContent).toContain(labels[0] + ' 10:15');
  }
});

it('aligns the center chart to numerical and reference bounds while keeping flat data centered', () => {
  const root = document.createElement('div');
  const render = refBounds => {
    root.replaceChildren();
    const points = [1,2].map(day => ({label:day + '/12/2026',value:1.5}));
    globalThis.HhrLabAnalysisView.appendLabTrendChart(root,{analysis:'X',points,refBounds});
    const ticks = [...root.querySelectorAll('.hhr-lab-trend-axis span')];
    const guides = root.querySelectorAll('.hhr-lab-trend-guide');
    expect(ticks.length).toBe(guides.length);
    guides.forEach((g,i) => expect(Number(g.getAttribute('y1')) / 130 * 100).toBeCloseTo(parseFloat(ticks[i].style.top)));
    return ticks.map(t => t.textContent);
  };
  expect(render(null)).toEqual(['1,5']);
  expect(root.querySelector('circle').getAttribute('cy')).toBe('67');
  expect(render({min:1,max:3})).toEqual(['3','2','1']);
  expect(root.querySelectorAll('.hhr-lab-trend-limit')).toHaveLength(2);
  expect(root.querySelector('.hhr-lab-trend-ref')).toBeTruthy();
});

it('keeps every result and alert available when a dense center card needs fewer labels', () => {
  const points = Array.from({length:32},(_,i) => ({
    value:i === 15 ? 11.3 : 4.5 + (i % 2), label:'12/12/2026 10:30:25', alert:i === 15,
  }));
  const root = document.createElement('div');
  globalThis.HhrLabAnalysisView.appendLabTrendChart(root,{analysis:'Prueba',points,unit:'mg/L'});
  const labels = [...root.querySelectorAll('svg text')];
  expect(labels.length).toBeLessThan(12);
  expect(labels[0].textContent).toBe('4,5');
  expect(labels.at(-1).textContent).toBe('5,5');
  expect(root.querySelectorAll('circle title')).toHaveLength(points.length);
  expect(root.querySelector('circle[r="4.5"] title').textContent).toBe('12/12/2026 10:30: 11,3 mg/L');
});

it('uses elapsed time, breaks at ties and distinguishes ordinal fallbacks', () => {
  const plot = times => {
    const root = document.createElement('div');
    const points = times.map((timestamp,i) => ({timestamp,label:'01/01/2026 10:15',value:i}));
    globalThis.HhrLabAnalysisView.appendLabTrendChart(root,{analysis:'X',points});
    return root;
  };
  const root = plot([10,11,20]);
  expect([...root.querySelectorAll('circle')].map(e=>Number(e.getAttribute('cx')))).toEqual([24,61.2,396]);
  expect(root.querySelector('small')).toBeNull();
  const tied = plot([10,12,12,13,20]);
  expect(tied.querySelectorAll('circle')).toHaveLength(5);
  expect(tied.querySelector('polyline').getAttribute('points').split(' ')).toHaveLength(2);
  expect(plot([10,10]).querySelector('polyline')).toBeNull();
  expect(plot([0,10]).textContent).toContain('Por orden de informe');
});
