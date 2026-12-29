// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/center-bundle-contract.js';
import '../../../extension/centro/hhr-lab-request-patient.js';
import '../../../extension/centro/hhr-antecedents-center.js';

type RuntimeOwner = {
  create: (deps: Record<string, unknown>) => {
    renderAntecedentsCenter: (root: HTMLElement, encId: string) => void;
  };
};

const owner = () =>
  (globalThis as unknown as { HhrAntecedentsCenterRuntime: RuntimeOwner }).HhrAntecedentsCenterRuntime;

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(next => { resolve = next; });
  return { promise, resolve };
};

const mountModalRoot = (encId = '141121') => {
  const root = document.createElement('div');
  root.id = 'hhr-prescription-print-modal';
  root.dataset.activeModule = 'antecedents';
  root.dataset.encounterId = encId;
  root.dataset.selectedEncounterId = encId;
  root.innerHTML = '<main class="hhr-center-main"></main>';
  document.body.append(root);
  return root;
};

describe('Centro HHR Antecedentes clínicos (DEC-188)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('valida dependencias y exige el archivo en el paquete diferido center', () => {
    expect(() => owner().create({})).toThrow(/Antecedentes HHR/);
    const bundleFiles = (
      globalThis as unknown as { HhrCenterBundleContract: { files: readonly string[] } }
    ).HhrCenterBundleContract.files;
    expect(bundleFiles).toContain('centro/hhr-antecedents-center.js');
    expect(Object.isFrozen(owner())).toBe(true);
  });

  it('carga Primaria y Secundaria en paralelo progresivo, ordena por fecha, filtra, despliega detalle, abre adjuntos y VIAU', async () => {
    const primaryDef = deferred<Record<string, unknown>>();
    const secondaryDef = deferred<Record<string, unknown>>();
    const sendMessage = vi.fn((msg: Record<string, unknown>) => {
      if (msg.operation === 'list' && msg.source === 'Primaria') return primaryDef.promise;
      if (msg.operation === 'list' && msg.source === 'Secundaria') return secondaryDef.promise;
      if (msg.operation === 'detail') {
        return Promise.resolve({
          ok: true,
          detail: {
            careType: 'emergency',
            reason: 'Disnea progresiva',
            history: 'Cuadro de 48 horas',
            professional: 'Profesional Sintético',
            diagnoses: ['Neumonía adquirida en la comunidad'],
            indications: ['Oxígeno naricera 2 L/min'],
            physicalExams: [{ name: 'Examen físico urgencia', fields: [{ label: 'SatO2', value: '93%' }] }],
            prescriptions: [{ id: '1', date: '10-12-2026', type: 'Simple', status: 'Emitida', items: ['Amoxicilina 500 mg'] }],
            attachments: [{ id: 'att-1', label: 'Informe radiológico.pdf' }],
          },
        });
      }
      if (msg.operation === 'attachment' || msg.operation === 'urgency') {
        return Promise.resolve({ ok: true, opened: true });
      }
      return Promise.resolve({ ok: false, error: 'inesperado' });
    });

    const runtime = owner().create({
      runtimeMessages: { CLINICAL_ANTECEDENTS_REQUEST: 'RAYEN_CLINICAL_ANTECEDENTS_REQUEST' },
      normalizedText: (v: unknown) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(),
      sendMessage,
      setLiveRegion: (node: HTMLElement, text: string, state?: string) => {
        node.textContent = text;
        node.classList.toggle('is-error', state === 'error');
      },
      fetchPatientHeaderView: vi.fn(async () => ({
        patient: { name: 'Paciente Sintético', formattedRun: '11.111.111-1', bed: 'H2C1', service: 'Medicina' },
      })),
    });

    const root = mountModalRoot('141121');
    runtime.renderAntecedentsCenter(root, '141121');

    // Primaria resuelve primero y ya se muestra mientras Secundaria sigue cargando.
    primaryDef.resolve({
      ok: true,
      source: 'Primaria',
      entries: [
        { id: '101', source: 'Primaria', date: '10-12-2026 14:30', diagnosis: 'Neumonía adquirida', facility: 'Hospital Hanga Roa', type: 'Urgencia' },
      ],
      warnings: [],
      windowStart: '20240129',
      windowEnd: '20261229',
      nextBeforeDate: '20240128',
    });
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-ant-item')).toHaveLength(1));
    expect(root.querySelector('.hhr-ant-status')?.textContent).toContain('Cargando Secundaria');
    expect(root.querySelector('.hhr-ant-patient-name')?.textContent).toBe('Paciente Sintético');

    // Secundaria llega con una atención más reciente y pasa al primer lugar.
    secondaryDef.resolve({
      ok: true,
      source: 'Secundaria',
      entries: [
        { id: '99~55', source: 'Secundaria', date: '20-12-2026 09:00', diagnosis: 'Control cardiología', facility: 'Hospital Salvador', type: 'Especialidad' },
      ],
      warnings: [],
      windowStart: '20240129',
      windowEnd: '20261229',
      nextBeforeDate: '20240128',
    });
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-ant-item')).toHaveLength(2));
    const dxList = [...root.querySelectorAll('.hhr-ant-dx')].map(n => n.textContent);
    expect(dxList).toEqual(['Control cardiología', 'Neumonía adquirida']);
    expect(root.querySelector('.hhr-ant-window')?.textContent).toBe('29-01-2024 – 29-12-2026');

    // Filtro por origen (APS / UEA) y búsqueda.
    root.querySelector<HTMLButtonElement>('.hhr-ant-filter[data-source="Primaria"]')!.click();
    expect(root.querySelectorAll('.hhr-ant-item')).toHaveLength(1);
    expect(root.querySelector('.hhr-ant-dx')?.textContent).toBe('Neumonía adquirida');

    // Al abrir el item se solicita detail SIN beforeDate (reusa caché latest) y se pueden abrir adjuntos.
    const details = root.querySelector<HTMLDetailsElement>('.hhr-ant-item')!;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await vi.waitFor(() => expect(details.textContent).toContain('Disnea progresiva'));
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'RAYEN_CLINICAL_ANTECEDENTS_REQUEST',
      encId: '141121',
      operation: 'detail',
      entryId: 'Primaria:101',
    });
    expect(details.textContent).toContain('SatO2');
    expect(details.textContent).toContain('Amoxicilina 500 mg');

    details.querySelector<HTMLButtonElement>('.hhr-ant-attachments button')!.click();
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith({
      type: 'RAYEN_CLINICAL_ANTECEDENTS_REQUEST',
      encId: '141121',
      operation: 'attachment',
      entryId: 'Primaria:101:att-1',
    }));

    // Botón Urgencia (VIAU) abre visor oficial.
    root.querySelector<HTMLButtonElement>('.hhr-ant-viau')!.click();
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith({
      type: 'RAYEN_CLINICAL_ANTECEDENTS_REQUEST',
      encId: '141121',
      operation: 'urgency',
    }));
  });

  it('muestra aviso parcial con reintento puntual, pagina períodos anteriores e ignora respuestas obsoletas al cambiar de paciente', async () => {
    let secAttempts = 0;
    const staleDef = deferred<Record<string, unknown>>();
    const sendMessage = vi.fn((msg: Record<string, unknown>) => {
      if (msg.encId === '200') return staleDef.promise;
      if (msg.operation === 'list' && msg.source === 'Primaria' && !msg.beforeDate) {
        return Promise.resolve({
          ok: true, source: 'Primaria',
          entries: [{ id: '1', source: 'Primaria', date: '15-12-2026', diagnosis: 'Control APS' }],
          warnings: [], windowStart: '20240129', windowEnd: '20261229', nextBeforeDate: '20240128',
        });
      }
      if (msg.operation === 'list' && msg.source === 'Secundaria' && !msg.beforeDate) {
        secAttempts += 1;
        if (secAttempts === 1) {
          return Promise.resolve({ ok: true, source: 'Secundaria', entries: [], warnings: ['Secundaria no respondió a tiempo.'] });
        }
        return Promise.resolve({
          ok: true, source: 'Secundaria',
          entries: [{ id: '99~2', source: 'Secundaria', date: '12-12-2026', diagnosis: 'Hospitalización previa' }],
          warnings: [], windowStart: '20240129', windowEnd: '20261229', nextBeforeDate: '20240128',
        });
      }
      if (msg.operation === 'list' && msg.beforeDate === '20240128') {
        return Promise.resolve({
          ok: true, source: msg.source,
          entries: msg.source === 'Primaria' ? [{ id: '9', source: 'Primaria', date: '05-05-2022', diagnosis: 'Atención 2022' }] : [],
          warnings: [], windowStart: '20210228', windowEnd: '20240128', nextBeforeDate: null,
        });
      }
      if (msg.operation === 'detail') {
        return Promise.resolve({ ok: true, detail: { careType: 'outpatient', reason: 'Control 2022' } });
      }
      return Promise.resolve({ ok: true });
    });

    const runtime = owner().create({
      runtimeMessages: { CLINICAL_ANTECEDENTS_REQUEST: 'RAYEN_CLINICAL_ANTECEDENTS_REQUEST' },
      normalizedText: (v: unknown) => String(v || '').toLowerCase().trim(),
      sendMessage,
      setLiveRegion: (node: HTMLElement, text: string) => { node.textContent = text; },
      fetchPatientHeaderView: vi.fn(async () => ({ patient: { name: 'Paciente B' } })),
    });

    const root = mountModalRoot('100');
    runtime.renderAntecedentsCenter(root, '100');

    // Aviso parcial con botón de reintento para Secundaria.
    await vi.waitFor(() => expect(root.querySelector('.hhr-ant-warning')?.textContent).toContain('Secundaria no respondió'));
    root.querySelector<HTMLButtonElement>('.hhr-ant-retry')!.click();
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-ant-item')).toHaveLength(2));
    expect(root.querySelector<HTMLElement>('.hhr-ant-warnings')!.hidden).toBe(true);

    // Paginación hacia período anterior y verificación de beforeDate en detail de ese período.
    root.querySelector<HTMLButtonElement>('.hhr-ant-older')!.click();
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-ant-item')).toHaveLength(3));
    const oldItem = [...root.querySelectorAll<HTMLDetailsElement>('.hhr-ant-item')].at(-1)!;
    oldItem.open = true;
    oldItem.dispatchEvent(new Event('toggle'));
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith({
      type: 'RAYEN_CLINICAL_ANTECEDENTS_REQUEST',
      encId: '100',
      operation: 'detail',
      entryId: 'Primaria:9',
      beforeDate: '20240128',
    }));

    // Cambio de paciente con respuesta tardía de episodio anterior (200) -> ignorada si ya estamos en vacío.
    runtime.renderAntecedentsCenter(root, '200');
    runtime.renderAntecedentsCenter(root, '');
    staleDef.resolve({
      ok: true, source: 'Primaria',
      entries: [{ id: '999', source: 'Primaria', date: '01-01-2026', diagnosis: 'Paciente equivocado' }],
      warnings: [],
    });
    await Promise.resolve();
    expect(root.textContent).not.toContain('Paciente equivocado');
    expect(root.querySelector('.hhr-ant-empty')?.textContent).toContain('De Eloísa');
  });
});
