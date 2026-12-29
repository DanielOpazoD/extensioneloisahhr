// @vitest-environment jsdom
/**
 * Origen del paciente en la solicitud de exámenes.
 *
 * Antes esta lógica vivía comprimida dentro del Centro de Laboratorio, en ternarios
 * encadenados de varios cientos de caracteres y sin cobertura propia. Estas pruebas fijan
 * las reglas que importan clínicamente: qué paciente se imprime y cuándo se puede imprimir.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '../../../extension/centro/hhr-lab-request-patient.js';

type Controller = {
  printablePatient: () => Record<string, string> | null;
  usesManualPatient: () => boolean;
  diagnosisOverride: () => string | null;
  captureDiagnosis: () => { value: string; edited: boolean };
  restoreDiagnosis: (state: { value?: string; edited?: boolean } | null | undefined) => void;
  refresh: () => void;
  summaryText: () => string;
};

type Owner = {
  sectionHtml: (encId: string) => string;
  hasEpisode: (encId: string) => boolean;
  createController: (options: {
    main: HTMLElement;
    readEpisodePatient?: () => {
      patient: Record<string, string>;
      view?: Record<string, string>;
    } | null;
    onChange?: () => void;
    onDiagnosisChange?: () => void;
  }) => Controller;
};

const owner = () => (globalThis as unknown as { HhrLabRequestPatient: Owner }).HhrLabRequestPatient;

const mount = (encId: string): HTMLElement => {
  const main = document.createElement('div');
  main.innerHTML = owner().sectionHtml(encId);
  document.body.replaceChildren(main);
  return main;
};

const setManual = (main: HTMLElement, key: string, value: string): void => {
  const field = main.querySelector<HTMLInputElement>(`[data-manual="${key}"]`);
  if (!field) throw new Error(`Falta el campo ${key}`);
  field.value = value;
};

const chooseSource = (main: HTMLElement, value: 'current' | 'manual'): void => {
  const input = main.querySelector<HTMLInputElement>(
    `input[name="hhr-labreq-patient-source"][value="${value}"]`
  );
  if (!input) throw new Error(`Falta el origen ${value}`);
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('origen del paciente en la solicitud de exámenes', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('con episodio abierto parte usando el paciente de Eloísa', () => {
    const main = mount('141121');
    const current = main.querySelector<HTMLInputElement>('input[value="current"]');
    const manual = main.querySelector<HTMLInputElement>('input[value="manual"]');

    expect(current?.checked).toBe(true);
    expect(current?.disabled).toBe(false);
    expect(manual?.checked).toBe(false);
    expect(main.querySelector<HTMLElement>('.hhr-labreq-manual-fields')?.hidden).toBe(true);
  });

  it('sin episodio parte en personalizados y permite abrir el censo de Eloísa', () => {
    const main = mount('');
    const current = main.querySelector<HTMLInputElement>('input[value="current"]');

    expect(current?.disabled).toBe(true);
    expect(main.querySelector<HTMLButtonElement>('.hhr-census-trigger')?.disabled).toBe(false);
    expect(main.querySelector<HTMLInputElement>('input[value="manual"]')?.checked).toBe(true);
    expect(main.querySelector<HTMLElement>('.hhr-labreq-manual-fields')?.hidden).toBe(false);
  });

  it('acepta una identificación parcial sin inventar el nombre', () => {
    const main = mount('');
    const controller = owner().createController({ main });

    expect(controller.printablePatient()).toBeNull();

    setManual(main, 'run', '12.345.678-5');
    expect(controller.printablePatient()).toMatchObject({ name: '', run: '12.345.678-5' });

    setManual(main, 'name', 'Paciente De Prueba');
    expect(controller.printablePatient()).toMatchObject({
      name: 'Paciente De Prueba',
      run: '12.345.678-5',
    });
  });

  it('usa los datos del episodio y nunca los mezcla con los escritos a mano', () => {
    const main = mount('141121');
    const controller = owner().createController({
      main,
      readEpisodePatient: () => ({
        patient: {
          name: 'Paciente Del Episodio',
          formattedRun: '9.876.543-2',
          diagnosis: 'Neumonía',
        },
        view: { nacimiento: '01-01-1970' },
      }),
    });

    setManual(main, 'name', 'Otro Nombre Escrito');

    expect(controller.printablePatient()).toEqual({
      name: 'Paciente Del Episodio',
      run: '9.876.543-2',
      birthDate: '01-01-1970',
      diagnosis: 'Neumonía',
      ficha: '',
    });

    chooseSource(main, 'manual');
    expect(controller.printablePatient()).toMatchObject({ name: 'Otro Nombre Escrito' });
  });

  it('no promete un paciente de Eloísa que todavía no llegó', () => {
    const main = mount('141121');
    const controller = owner().createController({ main, readEpisodePatient: () => null });

    expect(controller.printablePatient()).toBeNull();
    expect(controller.summaryText()).toContain('Cargando');
  });

  it('avisa al controlador cada vez que cambia el origen', () => {
    const main = mount('141121');
    const onChange = vi.fn();
    owner().createController({ main, readEpisodePatient: () => null, onChange });

    chooseSource(main, 'manual');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(main.querySelector<HTMLElement>('.hhr-labreq-manual-fields')?.hidden).toBe(false);

    chooseSource(main, 'current');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(main.querySelector<HTMLElement>('.hhr-labreq-manual-fields')?.hidden).toBe(true);
  });

  it('trata un campo ausente como vacío en vez de romper la pantalla', () => {
    const main = mount('');
    main.querySelector('[data-manual="run"]')?.remove();
    const controller = owner().createController({ main });

    setManual(main, 'name', 'Paciente Sin Campo RUT');
    expect(() => controller.printablePatient()).not.toThrow();
    expect(controller.printablePatient()).toMatchObject({
      name: 'Paciente Sin Campo RUT',
      run: '',
    });
  });

  it('precarga y permite editar o vaciar el diagnóstico del episodio en pantalla sin mezclarlo con manual (DEC-116)', () => {
    const main = mount('141121');
    const onDiagnosisChange = vi.fn();
    let episode: { patient: Record<string, string>; view: Record<string, string> } | null = null;
    const controller = owner().createController({
      main,
      readEpisodePatient: () => episode,
      onDiagnosisChange,
    });
    const input = main.querySelector<HTMLInputElement>('[data-episode-diagnosis]')!;
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(main.querySelector<HTMLElement>('.hhr-labreq-diagnosis')?.hidden).toBe(true);

    episode = {
      patient: { patientId: 'p1', name: 'Paciente Del Episodio', formattedRun: '9.876.543-2', diagnosis: 'Neumonía' },
      view: { nacimiento: '01-01-1970' },
    };
    controller.refresh();
    expect(main.querySelector<HTMLElement>('.hhr-labreq-diagnosis')?.hidden).toBe(false);
    expect(input.value).toBe('Neumonía');
    expect(controller.diagnosisOverride()).toBeNull();

    input.value = '  Sospecha de TEP  ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(onDiagnosisChange).toHaveBeenCalledTimes(1);
    expect(controller.diagnosisOverride()).toBe('Sospecha de TEP');
    expect(controller.printablePatient()?.diagnosis).toBe('Sospecha de TEP');

    const snapshot = controller.captureDiagnosis();
    expect(snapshot).toEqual({ value: '  Sospecha de TEP  ', edited: true });

    // Switching to manual hides the episode box and keeps manual diagnosis isolated.
    chooseSource(main, 'manual');
    expect(main.querySelector<HTMLElement>('.hhr-labreq-diagnosis')?.hidden).toBe(true);
    setManual(main, 'diagnosis', 'Diagnóstico manual aparte');
    expect(controller.printablePatient()?.diagnosis).toBe('Diagnóstico manual aparte');

    // Returning to Eloísa keeps the clinician's edited diagnosis and supports clearing it.
    chooseSource(main, 'current');
    expect(main.querySelector<HTMLElement>('.hhr-labreq-diagnosis')?.hidden).toBe(false);
    expect(controller.printablePatient()?.diagnosis).toBe('Sospecha de TEP');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(controller.diagnosisOverride()).toBe('');
    expect(controller.printablePatient()?.diagnosis).toBe('');

    // Restoring a captured draft preserves the edited diagnosis on a fresh view.
    const freshMain = mount('141121');
    const freshController = owner().createController({ main: freshMain, readEpisodePatient: () => episode });
    freshController.restoreDiagnosis(snapshot);
    freshController.refresh();
    expect(freshController.printablePatient()?.diagnosis).toBe('Sospecha de TEP');
  });

  it('reemplaza el aviso de carga cuando falla la lectura del episodio y limpia al reintentar (DEC-191)', () => {
    const main = mount('141121');
    const controller = owner().createController({ main, readEpisodePatient: () => null });
    expect(controller.summaryText()).toContain('Cargando');

    controller.setLoadError('No se pudo leer la cabecera del episodio.');
    expect(controller.summaryText()).toBe('No se pudo leer la cabecera del episodio.');
    expect(main.querySelector('.hhr-labreq-patient-summary')?.textContent).toBe('No se pudo leer la cabecera del episodio.');

    controller.setLoadError('');
    expect(controller.summaryText()).toContain('Cargando');
  });
});
