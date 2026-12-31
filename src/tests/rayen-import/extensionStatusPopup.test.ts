// @vitest-environment node
import vm from 'node:vm';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readExtensionAsset, readExtensionManifest } from '../support/extensionAssets.js';
import { loadWorker } from '../support/workerHarness.js';

const workerSource = readExtensionAsset('estado/extension-status.js');
const currentManifest = readExtensionManifest();
const renderWorker = (sendMessage: () => Promise<unknown>) => {
  const worker = { textContent: '', dataset: { state: '' } };
  vm.runInNewContext(workerSource, {
    chrome: { runtime: { getManifest: () => currentManifest, sendMessage } },
    document: { title: '', getElementById: (id: string) => (id === 'worker-status' ? worker : null) },
    setTimeout,
    clearTimeout,
  });
  return worker;
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  try {
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});

describe('extension version popup', () => {
  it('shows the packaged content identity separately from the version and rejects stale labels', () => {
    const identitySource = readExtensionAsset('estado/build-identity.js');
    const popupSource = readExtensionAsset('estado/extension-status.js');
    for (const matching of [true, false]) {
      const elements = {
        'extension-version': { textContent: '', title: '' },
        'extension-build': { textContent: '', title: '' },
      };
      const manifest = {
        version: '0.48.86',
        version_name: `${matching ? '0.48.86' : '0.48.85'}+hhr1.${'a'.repeat(64)}`,
      };
      const context = vm.createContext({
        chrome: { runtime: { getManifest: () => manifest } },
        document: { title: '', getElementById: (id: keyof typeof elements) => elements[id] },
      });
      vm.runInContext(identitySource, context);
      vm.runInContext(popupSource, context);
      expect(elements['extension-version'].textContent).toBe('v0.48.86');
      expect(elements['extension-build'].textContent).toBe(
        matching ? 'Paquete aaaaaaaaaaaa' : 'Paquete sin identificador verificable'
      );
    }
  });
  it.each([undefined, '9.7.1'])(
    'renders the loaded manifest version, including a future release %s',
    version => {
      const manifest = {
        ...readExtensionManifest(),
        ...(version ? { version } : {}),
      };
      const source = readExtensionAsset('estado/extension-status.js');
      const html = readExtensionAsset('extension-status.html');
      const versionElement = { textContent: '' };
      const getElementById = vi.fn((id: string) =>
        id === 'extension-version' ? versionElement : null
      );
      const documentObject = { title: '', getElementById };

      vm.runInContext(
        source,
        vm.createContext({
          chrome: { runtime: { getManifest: () => manifest } },
          document: documentObject,
        }),
        { filename: 'estado/extension-status.js' }
      );

      const worker = loadWorker();
      expect(worker.context.HhrPatientDocumentManagerRuntime).toBeDefined();
      expect(worker.types.PATIENT_DOCUMENT_MANAGER_REQUEST).toBe('RAYEN_PATIENT_DOCUMENT_MANAGER_REQUEST');
      expect(manifest.action).toEqual({
        default_title: 'Puente Eloísa → HHR',
        default_icon: manifest.icons,
        default_popup: 'extension-status.html',
      });
      expect(html).toContain('href="installation.html"');
      expect(html).toContain('id="release-status"');
      expect(html).toContain('id="worker-status"');
      expect(html).toContain('src="estado/extension-status.js"');
      expect(versionElement.textContent).toBe(`v${manifest.version}`);
      expect(documentObject.title).toBe(`Puente Eloísa → HHR · v${manifest.version}`);
    }
  );

  it('comprueba el worker y muestra una recuperación accionable si no responde', async () => {
    const connected = renderWorker(() =>
      Promise.resolve({
        version: currentManifest.version,
        runtimeGeneration: 'test-generation',
      })
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(connected.dataset.state).toBe('ready');
    expect(connected.textContent).toContain('Worker operativo');

    const missing = renderWorker(() => Promise.reject(new Error('Receiving end does not exist')));
    await vi.advanceTimersByTimeAsync(0);
    expect(missing.dataset.state).toBe('error');
    expect(missing.textContent).toContain('chrome://extensions');

    const unregistered = renderWorker(() => {
      throw new Error('worker not registered');
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(unregistered.dataset.state).toBe('error');
  });

  it('waits exactly five seconds for a silent worker and ignores its late reply', async () => {
    let reply!: (value: unknown) => void;
    const response = new Promise<unknown>(resolve => {
      reply = resolve;
    });
    const sendMessage = vi.fn(() => response);
    const worker = renderWorker(sendMessage);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
      type: 'RAYEN_EXTENSION_RUNTIME_CONTEXT_REQUEST',
    });
    expect(worker.dataset.state).toBe('');
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(worker.dataset.state).toBe('error');
    expect(worker.textContent).toContain('chrome://extensions');
    expect(vi.getTimerCount()).toBe(0);
    reply({ version: currentManifest.version, runtimeGeneration: 'late-generation' });
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.dataset.state).toBe('error');
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it.each([
    { version: 'obsolete-version', runtimeGeneration: 'old-generation' },
    { version: currentManifest.version },
  ])('rejects an unverifiable runtime context %j', async response => {
    const worker = renderWorker(() => Promise.resolve(response));
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.dataset.state).toBe('error');
    expect(worker.textContent).toContain('chrome://extensions');
  });
});
