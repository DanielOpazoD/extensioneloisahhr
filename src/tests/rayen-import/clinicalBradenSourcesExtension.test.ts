// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/clinico/clinical-day-runtime.js';
import '../../../extension/fichamedico/fichamedico-history-read-model.js';
import '../../../extension/fichamedico/fichamedico-device-evidence-runtime.js';
import '../../../extension/fichamedico/fichamedico-clinical-client.js';

const g = globalThis as Record<string, any>;

const BASE_INFO = {
  apiOrigin: 'https://fichamedicoback.rayensalud.cl',
  apiBase: 'https://fichamedicoback.rayensalud.cl/api',
  token: 'Bearer test-token',
  facId: '10',
  practitionerId: '42',
  practitionerRoleId: '7',
  role: 'Médico',
  identityVerified: true,
};

describe('extension evaluation-form source fail-closed policy', () => {
  it('fails closed when any required form source is unavailable', async () => {
    const fetchWithTimeout = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/encounterFormEntry/501/2/0/42')) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 'ok-form' }],
        };
      }
      return {
        ok: false,
        status: 500,
        json: async () => ({}),
      };
    });

    const client = g.HhrFichaMedicoClinicalClient.create({
      fetchWithTimeout,
      resolveFetchInfo: async () => ({ info: BASE_INFO }),
      defaultTimeoutMs: 5000,
      retryDelayMs: 0,
    });

    const result = await client.fetchEvaluationForms('501', BASE_INFO);
    expect(result.error).toBeTruthy();
    expect(result.forms).toBeUndefined();
  });
});
