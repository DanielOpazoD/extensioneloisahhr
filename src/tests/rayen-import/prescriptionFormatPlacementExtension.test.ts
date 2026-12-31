// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/centro/hhr-document-preview-runtime.js';
import '../../../extension/centro/hhr-prescription-center.js';

const messages = {
  PRESCRIPTION_OPTIONS_REQUEST: 'options',
  PRESCRIPTION_PRINT_REQUEST: 'print',
  HOSPITALIZED_PRESCRIPTION_OPTIONS_REQUEST: 'census',
  HOSPITALIZED_PRESCRIPTION_PRINT_REQUEST: 'bulk-print',
};
const setup = () => {
  const root = document.createElement('div');
  root.innerHTML = '<main class="hhr-center-main"></main>';
  document.body.append(root);
  const sendMessage = vi.fn(async (message: { type: string }) => {
    if (message.type === 'options') return {
      groups: [{ key: 'staff', professional: 'Profesional de prueba', count: 1 }],
    };
    if (message.type === 'census') return {
      batchId: 'synthetic',
      patients: [
        {
          encounterId: '2',
          name: 'Paciente de prueba',
          medicationCount: 3,
          prescribers: [
            { professional: 'Dra. Uno', count: 1 },
            { professional: 'Dra. Uno', count: 2 },
          ],
        },
        { encounterId: '3', name: 'Paciente sin medicamentos', medicationCount: 0 },
      ],
    };
    return { count: 1 };
  });
  globalThis.HhrPrescriptionCenterRuntime.create({
    helper: { formatDateTimeLabel: () => '', formatDateLabel: () => '' },
    runtimeMessages: messages,
    currentRouteEncounterId: () => '1',
    prepareCenterModalRoot: () => root,
    runClinicalTransition: vi.fn(),
    normalizedText: (value: unknown) => String(value || '').toLowerCase(),
    sendMessage,
    setLiveRegion: vi.fn(),
    attachPatientListFilter: vi.fn(),
    openHospitalizedDocuments: vi.fn(),
  }).open('1');
  return { root, sendMessage };
};
const input = (root: HTMLElement, selector: string) => {
  const node = root.querySelector(selector);
  if (!(node instanceof HTMLInputElement)) throw new Error('Missing input: ' + selector);
  return node;
};
const click = (root: HTMLElement, selector: string) => {
  const node = root.querySelector(selector);
  if (!(node instanceof HTMLButtonElement)) throw new Error('Missing button: ' + selector);
  node.click();
};

describe('Prescription format in the footer and clean hospitalized rows (DEC-213)', () => {
  afterEach(() => { document.body.replaceChildren(); });

  it('keeps both formats fixed in the footer outside scroll content and sends the compact current-patient selection', async () => {
    const { root, sendMessage } = setup();
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-rx-format-bar input')).toHaveLength(2));
    const bar = root.querySelector('.hhr-rx-format-bar');
    expect(bar?.closest('.hhr-rx-footer')).not.toBeNull();
    expect(bar?.closest('.hhr-center-content')).toBeNull();
    expect(root.querySelector('.hhr-rx-cancel')).toBeNull();
    expect(input(root, '[value="standard"]').checked).toBe(true);
    input(root, '[value="compact"]').click();
    click(root, '.hhr-rx-submit');
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'print', encId: '1', printFormat: 'compact',
    })));
    expect(root.querySelector('.hhr-document-preview')).toBeNull();
    expect(sendMessage.mock.calls.filter(([message]) => message.type === 'print')).toHaveLength(1);
  });

  it('consolidates duplicate prescribers, hides Abrir on unprintable rows and prints selected hospitalized patient', async () => {
    const { root, sendMessage } = setup();
    await vi.waitFor(() => expect(root.querySelectorAll('.hhr-rx-format-bar input')).toHaveLength(2));
    click(root, '[data-tab="hospitalized"]');
    expect(root.querySelector('.hhr-rx-format-bar')?.hasAttribute('hidden')).toBe(true);
    await vi.waitFor(() => expect(root.querySelectorAll('[name="hhr-bulk-prescription-format"]')).toHaveLength(2));
    expect(root.querySelectorAll('.hhr-rx-format-bar input')).toHaveLength(2);
    const rows = [...root.querySelectorAll('.hhr-rx-patient')];
    expect(rows[0].querySelector('.hhr-rx-prescribers')?.textContent).toBe('Dra. Uno (3)');
    expect(rows[0].querySelector('.hhr-rx-open-patient')).not.toBeNull();
    expect(rows[1].querySelector('.hhr-rx-open-patient')).toBeNull();
    input(root, '[name="hhr-bulk-patient"]').click();
    input(root, '[value="compact"]').click();
    click(root, '.hhr-rx-submit');
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'bulk-print', encIds: ['2'], printFormat: 'compact',
    })));
    expect(root.querySelector('.hhr-document-preview')).toBeNull();
    expect(sendMessage.mock.calls.filter(([message]) => message.type === 'bulk-print')).toEqual([
      [{ type: 'bulk-print', batchId: 'synthetic', encIds: ['2'], printFormat: 'compact' }],
    ]);
    click(root, '[data-tab="current"]');
    await vi.waitFor(() => expect(root.querySelectorAll('[name="hhr-prescription-format"]')).toHaveLength(2));
    expect(root.querySelectorAll('[name="hhr-bulk-prescription-format"]')).toHaveLength(0);
  });
});
