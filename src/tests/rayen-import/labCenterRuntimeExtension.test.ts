// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/centro/hhr-lab-request-patient.js';
import '../../../extension/centro/hhr-lab-analysis-view.js';
import '../../../extension/centro/hhr-lab-center.js';

type Runtime = {
  renderLabCenter: (root: HTMLElement, encId: string) => void;
  renderLabRequestView: (root: HTMLElement, encId: string) => void;
};

type RuntimeOwner = {
  create: (dependencies: Record<string, unknown>) => Runtime;
};

const runtimeOwner = () =>
  (globalThis as unknown as { HhrLabCenterRuntime: RuntimeOwner }).HhrLabCenterRuntime;

const runtimeMessages = {
  SYSLAB_STATUS_REQUEST: 'RAYEN_SYSLAB_STATUS_REQUEST',
  SYSLAB_LOGIN_REQUEST: 'RAYEN_SYSLAB_LOGIN_REQUEST',
  EPISODE_LABS_REQUEST: 'RAYEN_EPISODE_LABS_REQUEST',
  LAB_DETAILS_REQUEST: 'RAYEN_LAB_DETAILS_REQUEST',
  LAB_PDF_OPEN_REQUEST: 'RAYEN_LAB_PDF_OPEN_REQUEST',
};

const requestForms = {
  LAB_MAX_COPIES: 99,
  EXAM_CATEGORIES: [{ id: 'hematologia', name: 'Hematología', tube: 'Lila', exams: ['Hemograma'] }],
  PROCEDENCIA_OPTIONS: ['Hospitalización', 'Urgencia'],
  FONASA_LEVELS: ['A', 'B'],
  LAB_FORM_COLUMNS: [['hematologia']],
  formatDateCL: vi.fn((value: string) =>
    /^\d{2}-\d{2}-\d{4}$/.test(value) ? value : value.split('-').reverse().join('-')
  ),
  buildLabRequestPrintHtml: vi.fn(() => '<!doctype html><title>Solicitud</title>'),
};

const makeRoot = () => {
  const root = document.createElement('div');
  root.dataset.activeModule = 'lab';
  root.innerHTML = '<main class="hhr-center-main"></main>';
  document.body.appendChild(root);
  return root;
};

const makeDependencies = (
  sendMessage: (message: Record<string, unknown>) => Promise<unknown>,
  runClinicalTransition = (_root: HTMLElement, action: () => void) => {
    action();
    return true;
  }
) => ({
  labHelper: { comparisonClipboard: vi.fn(() => 'tabla') },
  requestForms,
  runtimeMessages,
  runClinicalTransition,
  normalizedText: (value: unknown) =>
    String(value || '')
      .trim()
      .toLowerCase(),
  sendMessage,
  setLiveRegion: (element: HTMLElement, text: string, state = '') => {
    element.textContent = text;
    element.dataset.state = state;
  },
  fetchPatientHeaderView: vi.fn(async () => ({
    patient: {
      name: 'Ana Riroroko',
      formattedRun: '12.345.678-5',
      diagnosis: 'Neumonía',
    },
    view: { nacimiento: '01-02-1980' },
  })),
});

const analysis = {
  summary: { reportCount: 2, findingCount: 2, alertCount: 1 },
  columns: [
    { key: 'exam-1', label: '17-07-2026' },
    { key: 'exam-2', label: '18-07-2026' },
  ],
  comparison: [
    {
      analysis: 'Hemoglobina',
      section: 'HEMOGRAMA',
      values: {
        'exam-1': { result: '12.1', unit: 'g/dL', refValue: '12 - 16', alert: false },
        'exam-2': { result: '11.4', unit: 'g/dL', refValue: '12 - 16', alert: true },
      },
    },
  ],
  trends: [],
  reports: [],
};

describe('Centro HHR Laboratorio runtime', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    requestForms.buildLabRequestPrintHtml.mockClear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('preserves the Syslab search, selection and analysis message contracts', async () => {
    vi.stubGlobal('chrome', {
      runtime: { getURL: (value: string) => `chrome-extension://test/${value}` },
    });
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    const messages: Array<Record<string, unknown>> = [];
    const sendMessage = vi.fn(async (message: Record<string, unknown>) => {
      messages.push(message);
      if (message.type === runtimeMessages.SYSLAB_STATUS_REQUEST) {
        return { connected: true };
      }
      if (message.type === runtimeMessages.EPISODE_LABS_REQUEST) {
        return {
          batchId: 'batch-lab-1',
          patient: { name: 'Ana Riroroko', run: '12.345.678-5', bed: 'H1', service: 'MQ' },
          exams: [
            {
              id: 'exam-2',
              date: '18-07-2026',
              time: '09:10',
              origin: 'HHR',
              exams: ['Hemograma'],
            },
            {
              id: 'exam-1',
              date: '17-07-2026',
              time: '08:30',
              origin: 'HHR',
              exams: ['Hemograma'],
            },
          ],
        };
      }
      if (message.type === runtimeMessages.LAB_DETAILS_REQUEST) {
        return { analysis };
      }
      return { ok: true };
    });
    const root = makeRoot();

    runtimeOwner().create(makeDependencies(sendMessage)).renderLabCenter(root, '141121');
    const analyze = await vi.waitFor(() => {
      const element = root.querySelector<HTMLButtonElement>('.hhr-lab-analyze');
      expect(element?.disabled).toBe(false);
      expect(element?.textContent).toBe('Analizar 2');
      return element as HTMLButtonElement;
    });
    analyze.click();

    await vi.waitFor(() => {
      expect(messages).toContainEqual({
        type: runtimeMessages.LAB_DETAILS_REQUEST,
        batchId: 'batch-lab-1',
        examIds: ['exam-1', 'exam-2'],
      });
      expect(root.querySelector('.hhr-lab-stat')?.textContent).toBe('2 informes');
      expect(root.querySelector('.hhr-lab-comparison')?.textContent).toContain('Hemoglobina');
    });
    // DEC-190: al finalizar el análisis, los checkboxes y botones PDF vuelven a quedar habilitados.
    const boxes = [...root.querySelectorAll<HTMLInputElement>('.hhr-lab-exam-row input[type="checkbox"]')];
    const pdfBtns = [...root.querySelectorAll<HTMLButtonElement>('.hhr-lab-exam-row button')];
    expect(boxes.length).toBe(2);
    expect(boxes.every(el => !el.disabled)).toBe(true);
    expect(pdfBtns.every(el => !el.disabled)).toBe(true);
  });

  it('shows the linked bridge list without a local login and restores local analysis on refresh', async () => {
    let remote = true;
    const send = vi.fn(async (message: Record<string, unknown>) => {
      if (message.action === 'center-pdf') return { ok: true };
      return { remote, batchId: 'batch', patient: { name: 'Prueba' },
        exams: [{ id: '12', date: '01/01/2026', exams: ['Hemograma'] }] };
    });
    const root = makeRoot();
    runtimeOwner().create(makeDependencies(send)).renderLabCenter(root, '42');
    await vi.waitFor(() => expect(root.querySelector('.hhr-lab-status')?.textContent).toContain('Puente HHR'));
    expect(root.querySelector<HTMLElement>('.hhr-syslab-access')?.hidden).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('.hhr-lab-analyze')?.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('.hhr-lab-exam-row button')?.click();
    expect(send).toHaveBeenLastCalledWith({
      type: runtimeMessages.EPISODE_LABS_REQUEST, action: 'center-pdf', encId: '42', batchId: 'batch', examId: '12',
    });
    remote = false;
    root.querySelector<HTMLButtonElement>('.hhr-center-refresh')?.click();
    await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>('.hhr-lab-analyze')?.disabled).toBe(false));
    expect(root.querySelector('.hhr-lab-status')?.textContent).toContain('directamente');
  });

  it('prints an unmarked request and keeps one root while navigating to results', async () => {
    vi.stubGlobal('chrome', {
      runtime: { getURL: (value: string) => `chrome-extension://test/${value}` },
    });
    let syslabConnected = false;
    const sendMessage = vi.fn(async (message: Record<string, unknown>) => {
      if (message.type === runtimeMessages.SYSLAB_STATUS_REQUEST)
        return { connected: syslabConnected };
      if (message.type === runtimeMessages.SYSLAB_LOGIN_REQUEST) {
        syslabConnected = true;
        return { connected: true };
      }
      if (message.type === runtimeMessages.EPISODE_LABS_REQUEST) {
        if (!syslabConnected) return { link:true };
        return { batchId: 'empty-batch', patient: { name: 'Ana Riroroko' }, exams: [] };
      }
      return { ok: true };
    });
    const transition = vi.fn((_root: HTMLElement, action: () => void) => {
      action();
      return true;
    });
    const printHtml = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('HhrSharedUtils', { printHtml });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const runtime = runtimeOwner().create(makeDependencies(sendMessage, transition));
    const root = makeRoot();

    runtime.renderLabRequestView(root, '141121');
    const print = await vi.waitFor(() => {
      const element = root.querySelector<HTMLButtonElement>('.hhr-labreq-print');
      expect(element?.disabled).toBe(false);
      return element as HTMLButtonElement;
    });
    const otros = root.querySelector<HTMLInputElement>('.hhr-labreq-otros')!;
    const medico = root.querySelector<HTMLInputElement>('.hhr-labreq-medico')!;
    // Shared computers: the browser must not offer one person's entries to the next.
    expect(otros.getAttribute('autocomplete')).toBe('off');
    expect(medico.getAttribute('autocomplete')).toBe('off');
    otros.value = 'Ferritina ';
    medico.value = 'Dra. Sintética';
    const copies = root.querySelector<HTMLInputElement>('.hhr-labreq-copies input')!;
    expect(copies.value).toBe('1');
    for (const invalid of ['', '0', '100', '1.5']) {
      copies.value = invalid;
      print.click();
      expect(printHtml).not.toHaveBeenCalled();
      expect(window.open).not.toHaveBeenCalled();
    }
    copies.value = '3';
    print.click();

    expect(requestForms.buildLabRequestPrintHtml).toHaveBeenCalledWith(
      expect.objectContaining({
        otros: 'Ferritina',
        copies: 3,
        medico: 'Dra. Sintética',
        patient: {
          name: 'Ana Riroroko',
          run: '12.345.678-5',
          birthDate: '01-02-1980',
        },
        diagnosis: 'Neumonía',
        procedencia: 'Hospitalización',
        selected: [],
        logoUrl: 'chrome-extension://test/icons/hhr-logo.svg',
      })
    );
    expect(window.open).not.toHaveBeenCalled();
    expect(printHtml).toHaveBeenCalledExactlyOnceWith('<!doctype html><title>Solicitud</title>');

    root.querySelector<HTMLButtonElement>('[data-flow="results"]')?.click();
    await vi.waitFor(() => {
      expect(transition).toHaveBeenCalledTimes(1);
      expect(root.querySelector('.hhr-lab-selection')?.textContent).toBe(
        'Inicio de sesión requerido'
      );
      expect(root.isConnected).toBe(true);
    });
    const username = root.querySelector<HTMLInputElement>('[name="username"]')!;
    const password = root.querySelector<HTMLInputElement>('[name="password"]')!;
    const transientPassword = ['temporary', 'value'].join('-');
    username.value = 'temporary-user';
    password.value = transientPassword;
    root
      .querySelector<HTMLFormElement>('.hhr-syslab-access-form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({
        type: runtimeMessages.SYSLAB_LOGIN_REQUEST,
        username: 'temporary-user',
        password: transientPassword,
      });
      expect(password.value).toBe('');
      expect(root.querySelector<HTMLElement>('.hhr-syslab-access')?.hidden).toBe(true);
    });
  });

  it('creates a printable laboratory request for a manually entered new patient', async () => {
    vi.stubGlobal('chrome', {
      runtime: { getURL: (value: string) => `chrome-extension://test/${value}` },
    });
    const printHtml = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('HhrSharedUtils', { printHtml });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const runtime = runtimeOwner().create(makeDependencies(vi.fn(async () => ({ ok: true }))));
    const root = makeRoot();

    runtime.renderLabRequestView(root, '');
    expect(root.querySelector<HTMLInputElement>('input[value="manual"]')?.checked).toBe(true);
    const print = root.querySelector<HTMLButtonElement>('.hhr-labreq-print')!;
    expect(print.disabled).toBe(true);
    const enter = (field: string, value: string) => {
      const input = root.querySelector<HTMLInputElement>(`[data-manual="${field}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    enter('name', 'Paciente Nuevo Rapa Nui');
    enter('run', '12.345.678-5');
    enter('birthDate', '1980-02-01');
    enter('ficha', 'FC-204');
    enter('diagnosis', 'Diagnóstico registrado manualmente');
    expect(print.disabled).toBe(false);
    print.click();

    expect(requestForms.buildLabRequestPrintHtml).toHaveBeenCalledWith(
      expect.objectContaining({
        patient: {
          name: 'Paciente Nuevo Rapa Nui',
          run: '12.345.678-5',
          birthDate: '01-02-1980',
        },
        ficha: 'FC-204',
        copies: 1,
        diagnosis: 'Diagnóstico registrado manualmente',
        selected: [],
      })
    );
    expect(window.open).not.toHaveBeenCalled();
    expect(printHtml).toHaveBeenCalledExactlyOnceWith('<!doctype html><title>Solicitud</title>');
  });

  it('permite modificar el diagnóstico por defecto del episodio directamente en pantalla al solicitar sangre (DEC-116)', async () => {
    vi.stubGlobal('chrome', {
      runtime: { getURL: (value: string) => `chrome-extension://test/${value}` },
    });
    const printHtml = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('HhrSharedUtils', { printHtml });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const runtime = runtimeOwner().create(makeDependencies(vi.fn(async () => ({ ok: true }))));
    const root = makeRoot();

    runtime.renderLabRequestView(root, '141121');
    const print = await vi.waitFor(() => {
      const element = root.querySelector<HTMLButtonElement>('.hhr-labreq-print');
      expect(element?.disabled).toBe(false);
      return element as HTMLButtonElement;
    });

    const diagnosisInput = root.querySelector<HTMLInputElement>('[data-episode-diagnosis]')!;
    expect(diagnosisInput.getAttribute('autocomplete')).toBe('off');
    expect(diagnosisInput.value).toBe('Neumonía');

    diagnosisInput.value = 'Sospecha de sepsis de foco urinario';
    diagnosisInput.dispatchEvent(new Event('input', { bubbles: true }));
    print.click();

    expect(requestForms.buildLabRequestPrintHtml).toHaveBeenCalledWith(
      expect.objectContaining({
        patient: {
          name: 'Ana Riroroko',
          run: '12.345.678-5',
          birthDate: '01-02-1980',
        },
        diagnosis: 'Sospecha de sepsis de foco urinario',
      })
    );
  });
});
