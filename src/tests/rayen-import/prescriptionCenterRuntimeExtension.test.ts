// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import manifest from '../../../extension/manifest.json';
import '../../../extension/contratos/center-bundle-contract.js';
import '../../../extension/centro/hhr-center-shell-runtime.js';
import '../../../extension/centro/hhr-prescription-center.js';
import '../../../extension/centro/hhr-hospitalized-documents-center.js';
import '../../../extension/centro/hhr-lab-analysis-view.js';
import '../../../extension/centro/hhr-lab-center.js';

type RuntimeOwner = {
  create: (dependencies: Record<string, unknown>) => { open: (...args: unknown[]) => unknown };
};

const dependencies = {
  helper: {},
  runtimeMessages: {},
  currentRouteEncounterId: vi.fn(() => ''),
  prepareCenterModalRoot: vi.fn(),
  runClinicalTransition: vi.fn(),
  normalizedText: vi.fn((value: unknown) => String(value || '')),
  sendMessage: vi.fn(),
  setLiveRegion: vi.fn(),
  attachPatientListFilter: vi.fn(),
  openHospitalizedDocuments: vi.fn(),
  openPrescriptionCenter: vi.fn(),
};

describe('Centro HHR prescription runtime ownership', () => {
  it('fails closed when either owner is initialized without its required dependencies', () => {
    expect(() => globalThis.HhrPrescriptionCenterRuntime.create({})).toThrow(
      /Centro de Recetas HHR/
    );
    expect(() => globalThis.HhrHospitalizedDocumentsCenterRuntime.create({})).toThrow(
      /Documentos Hospitalizados HHR/
    );
    expect(() => globalThis.HhrLabCenterRuntime.create({})).toThrow(/Laboratorio HHR/);
    expect(() => globalThis.HhrCenterShellRuntime.create({})).toThrow(/shell del Centro HHR/);
  });

  it('exposes one immutable open operation per owner', () => {
    const prescription = globalThis.HhrPrescriptionCenterRuntime.create(dependencies);
    const documents = globalThis.HhrHospitalizedDocumentsCenterRuntime.create(dependencies);

    expect(prescription.open).toBeTypeOf('function');
    expect(documents.open).toBeTypeOf('function');
    expect(Object.isFrozen(prescription)).toBe(true);
    expect(Object.isFrozen(documents)).toBe(true);
  });

  it('defers Centro HHR owners into the canonical on-demand bundle in dependency order', () => {
    const fichaEntry = (manifest.content_scripts || []).find(
      entry =>
        entry.matches?.includes('https://fichamedico.rayensalud.cl/*') &&
        entry.js?.includes('contenido/content-prescription-print.js')
    );
    const eagerScripts = fichaEntry?.js || [];
    const lazyScripts = globalThis.HhrCenterBundleContract.files;

    expect(eagerScripts.indexOf('contratos/center-bundle-contract.js')).toBeGreaterThan(-1);
    expect(eagerScripts).not.toContain('centro/hhr-prescription-center.js');
    expect(eagerScripts).not.toContain('centro/hhr-center-shell-runtime.js');
    expect(eagerScripts).not.toContain('centro/hhr-hospitalized-documents-center.js');
    expect(eagerScripts).not.toContain('centro/hhr-lab-center.js');
    expect(lazyScripts.indexOf('centro/hhr-center-shell-runtime.js')).toBeGreaterThan(-1);
    expect(lazyScripts.indexOf('centro/hhr-prescription-center.js')).toBeGreaterThan(
      lazyScripts.indexOf('centro/hhr-center-shell-runtime.js')
    );
    expect(lazyScripts.indexOf('centro/hhr-hospitalized-documents-center.js')).toBeGreaterThan(
      lazyScripts.indexOf('centro/hhr-center-shell-runtime.js')
    );
    expect(lazyScripts.indexOf('centro/hhr-lab-center.js')).toBeGreaterThan(
      lazyScripts.indexOf('centro/hhr-lab-request-patient.js')
    );
  });
});

declare global {
  var HhrCenterBundleContract: { files: readonly string[] };
  var HhrPrescriptionCenterRuntime: RuntimeOwner;
  var HhrCenterShellRuntime: RuntimeOwner;
  var HhrHospitalizedDocumentsCenterRuntime: RuntimeOwner;
  var HhrLabCenterRuntime: RuntimeOwner;
}
