// @vitest-environment jsdom
import '../../../extension/contratos/clinical-formatters.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/syslab/lab-result-parser.js';
import '../../../extension/syslab/lab-viewer.js';
import '../../../extension/centro/hhr-lab-analysis-view.js';

describe('DEC-143: Syslab automatic delta trends and evolution clipboard summary', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  const sampleAnalysis = () => globalThis.HhrLabViewer.buildAnalysis([
    {
      examId: '10',
      findings: [
        { section: 'HEMOGRAMA', analysis: 'Hemoglobina', result: '11,2', unit: 'g/dL', refValue: '12,0 - 16,0' },
        { section: 'QUIMICA', analysis: 'Proteina C Reactiva', result: '142', unit: 'mg/L', refValue: '< 5' },
        { section: 'QUIMICA', analysis: 'Creatinina', result: '1,9', unit: 'mg/dL', refValue: '0,6 - 1,3' },
        { section: 'ORINA COMPLETA', analysis: 'Leucocitos', result: '15', unit: '/campo', refValue: '0 - 5' },
      ],
    },
    {
      examId: '11',
      findings: [
        { section: 'HEMOGRAMA', analysis: 'Hemoglobina', result: '9,4', unit: 'g/dL', refValue: '12,0 - 16,0' },
        { section: 'QUIMICA', analysis: 'Proteina C Reactiva', result: '58', unit: 'mg/L', refValue: '< 5' },
        { section: 'QUIMICA', analysis: 'Creatinina', result: '1,2', unit: 'mg/dL', refValue: '0,6 - 1,3' },
        { section: 'HEMOGRAMA', analysis: 'Recuento Leucocitos', result: '12,5', unit: 'x10^3/uL', refValue: '4,5 - 11,0' },
      ],
    },
  ], [
    { id: '10', date: '08/12/2026', time: '08:00:00', exams: ['HEMOGRAMA', 'PCR', 'ORINA'] },
    { id: '11', date: '09/12/2026', time: '08:30:00', exams: ['HEMOGRAMA', 'PCR'] },
  ]);

  it('computes specimen-isolated chronological deltas without crossing blood and urine', () => {
    const analysis = sampleAnalysis();
    const hb = analysis.comparison.find(r => r.analysis === 'Hemoglobina');
    const pcr = analysis.comparison.find(r => r.analysis === 'Proteina C Reactiva');
    const crea = analysis.comparison.find(r => r.analysis === 'Creatinina');
    const bloodWbc = analysis.comparison.find(r => r.analysis === 'Recuento Leucocitos');

    expect(hb.values['10'].delta).toBeUndefined();
    expect(hb.values['11'].delta).toMatchObject({ change: -1.8, direction: 'down', previousResult: '11,2' });
    expect(pcr.values['11'].delta).toMatchObject({ change: -84, direction: 'down', previousResult: '142' });
    expect(crea.values['11'].delta).toMatchObject({ change: -0.7, direction: 'down', previousResult: '1,9' });
    // Blood WBC has only 1 measurement and MUST NOT compare against urine leukocytes.
    expect(bloodWbc.values['11'].delta).toBeUndefined();
  });

  it('renders comparison delta pills, evolution mode button, clipboard progression, and trend net-shift badges', async () => {
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async text => { copied.push(text); }) },
    });
    const analysis = sampleAnalysis();
    const host = document.createElement('div');
    document.body.append(host);

    let tab = 'comparison';
    const render = () => globalThis.HhrLabAnalysisView.renderLabAnalysis(host, analysis, tab, next => {
      tab = next;
      render();
    }, globalThis.HhrLabViewer);
    render();

    const deltas = [...host.querySelectorAll('.hhr-lab-delta')].map(el => el.textContent);
    expect(deltas).toEqual(expect.arrayContaining(['-1,8', '-84', '-0,7']));

    const evoBtn = host.querySelector('[data-summary-mode="evolution"]');
    expect(evoBtn?.textContent).toBe('Evolución (→)');
    evoBtn.click();
    host.querySelector('.hhr-lab-copy-summary').click();

    await vi.waitFor(() => expect(copied).toHaveLength(1));
    expect(copied[0]).toBe(
      'Evolución Lab (08/12 → 09/12): Hb 11,2↓ → 9,4↓ (-1,8), PCR 142↑ → 58↑ (-84), Crea 1,9↑ → 1,2 (-0,7)'
    );

    host.querySelectorAll('.hhr-lab-tab')[1].click();
    const shifts = [...host.querySelectorAll('.hhr-lab-trend-shift')].map(el => el.textContent);
    expect(shifts).toEqual(expect.arrayContaining(['11,2 → 9,4 (-1,8)', '142 → 58 (-84)', '1,9 → 1,2 (-0,7)']));
  });
});
