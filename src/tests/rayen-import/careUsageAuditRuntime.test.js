// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/clinico/clinical-day-runtime.js';
import '../../../extension/gestion-camas/gestion-camas-egreso-lookup.js';
import '../../../extension/clinico/care-usage-audit-runtime.js';
import { loadOffscreenDocumentStack } from '../support/offscreenHarness.js';

const auditApi = () => globalThis.HhrCareUsageAuditRuntime;

const mapWithConcurrency = async (items, _limit, fn) => {
  const out = [];
  for (const item of items) out.push(await fn(item));
  return out;
};

describe('Estadística 0-PHI de cuidados de Plan de tratamiento (DEC-147)', () => {
  it('redacta identificadores y números largos en otherText', () => {
    const { sanitizeOtherText } = auditApi();
    expect(sanitizeOtherText('Control peso diario')).toBe('Control peso diario');
    expect(sanitizeOtherText('Llamar a 98765432 por control')).toBe('Llamar a [NUM] por control');
    expect(sanitizeOtherText('Paciente 12.345.678-9 con control')).toBe('Paciente [ID] con control');
    expect(sanitizeOtherText('   ')).toBe('');
  });

  it('rechaza orígenes ajenos a Ficha Médico o iframes', async () => {
    const runtime = auditApi().create({
      resolveSession: vi.fn(),
      readJson: vi.fn(),
      buildWorkbook: vi.fn(),
      mapWithConcurrency,
    });
    expect(await runtime.handleRequest({}, { frameId: 0, url: 'https://otro.ejemplo/' }))
      .toMatchObject({ error: expect.stringMatching(/Ficha Médico/i) });
    expect(await runtime.handleRequest({}, { frameId: 2, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }))
      .toMatchObject({ error: expect.stringMatching(/Ficha Médico/i) });
  });

  it('agrega actuales + egresados sin duplicar, detecta duplicados del catálogo y genera Excel 0-PHI válido', async () => {
    const stack = loadOffscreenDocumentStack();
    const handlers = stack.HhrOffscreenDocumentWorker.createHandlers();
    const buildWorkbook = async sheets => {
      const res = await handlers.spreadsheet({ op: 'write-workbook', sheets });
      if (res.error) throw new Error(res.error);
      return res.base64;
    };

    const catalog = [
      { careId: 3, subCareName: 'Aseo Bucal' },
      { careId: 182, subCareName: 'Aseo bucal' },
      { careId: 45, subCareName: 'Frenado Cama' },
      { careId: 176, subCareName: 'Revisar cama frenada' },
      { careId: 189, subCareName: 'Revisar cama frenada' },
      { careId: 41, subCareName: 'Verificar Brazalete' },
      { careId: 151, subCareName: 'Vigilancia Nocturna' },
      { careId: 999, subCareName: 'Otro' },
    ];

    const carePlans = {
      '1001': {
        AssignedCare: [
          { careId: 3, care: { name: 'Aseo Bucal' }, assignedCareActivityGroup: [{ id: 1 }, { id: 2 }], otherText: '' },
          { careId: 45, care: { name: 'Frenado Cama' }, assignedCareActivityGroup: [{ id: 3 }], otherText: '' },
          { careId: 999, care: { name: 'Otro' }, assignedCareActivityGroup: [{ id: 4 }], otherText: 'Curación ocular 12.345.678-9' },
        ],
      },
      '1002': {
        AssignedCare: [
          { careId: 3, care: { name: 'Aseo Bucal' }, assignedCareActivityGroup: [{ id: 5 }], otherText: '' },
          { careId: 182, care: { name: 'Aseo bucal' }, assignedCareActivityGroup: [], otherText: '' },
          { careId: 41, care: { name: 'Verificar Brazalete' }, deleted: true, assignedCareActivityGroup: [{ id: 6 }] },
        ],
      },
      '2001': {
        AssignedCare: [
          { careId: 3, care: { name: 'Aseo Bucal' }, assignedCareActivityGroup: [{ id: 7 }], otherText: '' },
          { careId: 176, care: { name: 'Revisar cama frenada' }, assignedCareActivityGroup: [{ id: 8 }], otherText: '' },
          { careId: 999, care: { name: 'Otro' }, assignedCareActivityGroup: [], otherText: 'Curación ocular 98765432' },
        ],
      },
      '2002': { AssignedCare: [] },
    };

    const readJson = vi.fn(async ({ path, query }) => {
      if (path === '/api/carePlan/careOfHealthcarePractitioner/getAll') return { data: catalog };
      if (path === '/api/encounter/list/filter' && query?.filterType === '3') {
        return { data: [{ id: 1001, patientName: 'Paciente Secreto Uno', run: '11.111.111-1' }] };
      }
      if (path === '/api/encounter/noveltyNurseList/1342') {
        return { data: [{ id: 1001 }, { id: 1002, patientName: 'Paciente Secreto Dos' }] };
      }
      if (path === '/api/encounter/uneventfulNurseList/1342' || path === '/api/encounter/incomeNurseList/1342') {
        return { data: [] };
      }
      if (path === '/api/encounter/list/filter' && query?.filterType === '2') {
        return {
          data: [
            { id: 1001, dischargeDatetime: '2026-12-09T10:00:00Z' }, // duplicated with active -> stays active only
            { id: 2001, dischargeDatetime: '2026-12-08T10:00:00Z' },
            { id: 2002, dischargeDatetime: '2026-12-07T10:00:00Z' },
            { id: 2003, dischargeDatetime: '2026-12-06T10:00:00Z' }, // read failure
            { id: 2004, dischargeDatetime: '2026-12-01T10:00:00Z' }, // excluded by maxDischarged=3
          ],
        };
      }
      const match = /^\/api\/carePlanAssignedCare\/(\d+)$/.exec(path);
      if (match) {
        if (match[1] === '2003') throw new Error('HTTP 500');
        return { data: carePlans[match[1]] || { AssignedCare: [] } };
      }
      throw new Error('Ruta inesperada: ' + path);
    });

    const runtime = auditApi().create({
      resolveSession: vi.fn(async () => ({
        info: {
          apiOrigin: 'https://fichamedicoback.rayensalud.cl',
          token: 'Bearer test',
          facId: '1342',
          practitionerId: '7941',
          practitionerRoleId: '1',
        },
      })),
      readJson,
      buildWorkbook,
      mapWithConcurrency,
      now: () => new Date('2026-12-09T18:00:00Z'),
    });

    const result = await runtime.handleRequest(
      { maxDischarged: 3 },
      { frameId: 0, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse/1001' }
    );

    expect(result.ok).toBe(true);
    expect(result.filename).toMatch(/^estadistica-cuidados-hhr-2026-12-09\.xlsx$/);
    expect(result.summary).toMatchObject({
      activeAvailable: 2,
      activeAnalyzed: 2,
      dischargedAvailable: 4,
      dischargedAnalyzed: 2, // 2001 & 2002 succeeded, 2003 failed, 2004 capped out
      totalAnalyzed: 4,
      episodesWithCares: 3,
      episodesWithoutCares: 1,
      readErrors: 1,
      catalogCount: 8,
      usedCount: 5, // 3, 182, 45, 176, 999 (41 was deleted, 151 & 189 unused)
      unusedCount: 3,
      totalOtherAssignments: 2,
    });

    // Read generated XLSX back with SheetJS and verify all 4 sheets + 0-PHI guarantee.
    const wb = stack.XLSX.read(Buffer.from(result.base64, 'base64'), { type: 'buffer' });
    expect(wb.SheetNames).toEqual(['Ranking cuidados', 'Duplicados catálogo', 'Usos de Otro (999)', 'Resumen']);

    const ranking = stack.XLSX.utils.sheet_to_json(wb.Sheets['Ranking cuidados']);
    expect(ranking[0]).toMatchObject({
      'Posición': 1,
      'ID (careId)': 3,
      'Nombre del cuidado': 'Aseo Bucal',
      'Total episodios': 3,
      '% Total': 75,
      Actuales: 2,
      '% Actuales': 100,
      Egresados: 1,
      '% Egresados': 50,
      'Bloques programados': 4,
      'Duplicado en catálogo': 'Duplicado exacto',
    });

    const duplicates = stack.XLSX.utils.sheet_to_json(wb.Sheets['Duplicados catálogo']);
    expect(duplicates.some(row => row['ID (careId)'] === 3 && row.Tipo === 'Duplicado exacto')).toBe(true);
    expect(duplicates.some(row => row['ID (careId)'] === 182 && row.Tipo === 'Duplicado exacto')).toBe(true);
    expect(duplicates.some(row => row['ID (careId)'] === 45 && row['Grupo de duplicados'] === 'Cama frenada')).toBe(true);

    const others = stack.XLSX.utils.sheet_to_json(wb.Sheets['Usos de Otro (999)']);
    expect(others.map(r => r['Texto personalizado (otherText, 0-PHI)']).sort()).toEqual([
      'Curación ocular [ID]',
      'Curación ocular [NUM]',
    ]);

    const serialized = JSON.stringify(wb.SheetNames.map(n => stack.XLSX.utils.sheet_to_json(wb.Sheets[n])));
    for (const forbidden of ['Paciente Secreto', '11.111.111-1', '12.345.678-9', '98765432', '1001', '1002', '2001']) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});

describe('Egresados históricos vía Gestión de Camas para estadística de cuidados (DEC-148)', () => {
  it('calcula ventanas de período incluyendo mes anterior completo y cambio de año', () => {
    const { resolvePeriodWindow } = auditApi();
    expect(resolvePeriodWindow('30d', new Date('2026-12-09T18:00:00Z'))).toMatchObject({
      key: '30d', dateStart: '2026-11-09', dateEnd: '2026-12-10', lastDay: '2026-12-09',
    });
    expect(resolvePeriodWindow('prev-month', new Date('2026-12-09T18:00:00Z'))).toMatchObject({
      key: 'prev-month', dateStart: '2026-11-01', dateEnd: '2026-12-01', lastDay: '2026-11-30',
    });
    expect(resolvePeriodWindow('prev-month', new Date('2027-01-05T18:00:00Z'))).toMatchObject({
      key: 'prev-month', dateStart: '2026-12-01', dateEnd: '2027-01-01', lastDay: '2026-12-31',
    });
    expect(resolvePeriodWindow('0d', new Date('2026-12-09T18:00:00Z'))).toMatchObject({
      key: '0d', dateStart: '', dateEnd: '',
    });
  });

  it('resuelve egresados de Gestión de Camas en RAM (RUN y pasaporte), filtra fuera de ventana y mantiene 0-PHI', async () => {
    const stack = loadOffscreenDocumentStack();
    const handlers = stack.HhrOffscreenDocumentWorker.createHandlers();
    const buildWorkbook = async sheets => {
      const res = await handlers.spreadsheet({ op: 'write-workbook', sheets });
      if (res.error) throw new Error(res.error);
      return res.base64;
    };

    const queriedGcUrls = [];
    const readDischargeReport = vi.fn(async ({ dateStart, dateEnd }) => {
      expect(dateStart).toBe('2026-11-01');
      expect(dateEnd).toBe('2026-12-01');
      return {
        ok: true,
        rows: [
          { run: '11.111.111-1', patientName: 'Nombre Privado Uno', fechaEgreso: '12-11-2026 14:00' },
          { run: '11.111.111-1', patientName: 'Nombre Privado Uno', fechaEgreso: '25-11-2026 09:00' },
          { run: 'AB123456', patientName: 'Extranjero Privado', fechaEgreso: '18-11-2026 11:00' },
        ],
      };
    });

    const fetchWithTimeout = vi.fn(async url => {
      queriedGcUrls.push(String(url));
      const parsed = new URL(url);
      const code = parsed.searchParams.get('prefferedIdentifierCode');
      const idType = Number(parsed.searchParams.get('prefferedPeridentId'));
      if (code === '111111111' && idType === 2) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { id: 9001, dateDischarge: '2024-03-10T10:00:00-03:00' }, // outside Nov 2026
            { id: 5001, dateDischarge: '2026-11-12T14:00:00-03:00' }, // in Nov 2026
            { id: 5002, endPeriod: '2026-11-25T09:00:00-03:00' },     // 2nd stay in Nov 2026
            { id: 1001, dateDischarge: '2026-11-29T10:00:00-03:00' }, // duplicate of active
          ],
        };
      }
      if (code === 'AB123456' && idType === 9) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 5003, dateDischarge: '2026-11-18T11:00:00-03:00' }],
        };
      }
      return { ok: true, status: 200, json: async () => [] };
    });

    const markVerified = vi.fn(async () => true);
    const catalog = [
      { careId: 41, subCareName: 'Verificar Brazalete' },
      { careId: 175, subCareName: 'Revisar cama en nivel más bajo' },
    ];
    const plans = {
      '1001': [{ careId: 41, assignedCareActivityGroup: [{ id: 1 }] }],
      '5001': [{ careId: 41, assignedCareActivityGroup: [{ id: 2 }] }, { careId: 175, assignedCareActivityGroup: [] }],
      '5002': [{ careId: 175, assignedCareActivityGroup: [{ id: 3 }] }],
      '5003': [{ careId: 41, assignedCareActivityGroup: [] }],
    };

    const readJson = vi.fn(async ({ path, query }) => {
      if (path === '/api/carePlan/careOfHealthcarePractitioner/getAll') return { data: catalog };
      if (path === '/api/encounter/list/filter' && query?.filterType === '3') return { data: [{ id: 1001 }] };
      if (path === '/api/encounter/list/filter' && query?.filterType === '2') return { data: [] };
      if (path.startsWith('/api/encounter/')) return { data: [] };
      const match = /^\/api\/carePlanAssignedCare\/(\d+)$/.exec(path);
      if (match) return { data: { AssignedCare: plans[match[1]] || [] } };
      return { data: [] };
    });

    const runtime = auditApi().create({
      resolveSession: vi.fn(async () => ({
        info: { facId: '1342', practitionerId: '55', practitionerRoleId: '2' },
      })),
      readJson,
      buildWorkbook,
      mapWithConcurrency,
      readDischargeReport,
      resolveGestionCamasSession: vi.fn(async () => ({
        record: { apiBase: 'https://gc.example/api', facId: '1342', token: 'Bearer gc' },
      })),
      fetchWithTimeout,
      markGestionCamasSessionVerified: markVerified,
      egresoLookup: globalThis.HhrGestionCamasEgresoLookup,
      now: () => new Date('2026-12-09T18:00:00Z'),
    });

    const result = await runtime.handleRequest(
      { period: 'prev-month' },
      { frameId: 0, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }
    );

    expect(result.ok).toBe(true);
    expect(result.summary).toMatchObject({
      activeAnalyzed: 1,
      dischargedAnalyzed: 3, // 5001, 5002, 5003 (9001 out of window; 1001 already active)
      totalAnalyzed: 4,
      usedCount: 2,
      periodLabel: 'Mes anterior (2026-11-01 a 2026-11-30)',
    });
    expect(result.summary.dischargedSource).toContain('3 altas en período');
    expect(result.summary.dischargedSource).toContain('3 episodios resueltos');
    expect(markVerified).toHaveBeenCalledTimes(1);

    // Chilean RUN matched on type 2 so maternal type 4 was never queried; passport never queried types 2 or 4.
    expect(queriedGcUrls.some(u => u.includes('111111111') && u.includes('prefferedPeridentId=4'))).toBe(false);
    expect(queriedGcUrls.some(u => u.includes('AB123456') && /prefferedPeridentId=[24](?:&|$)/.test(u))).toBe(false);

    const wb = stack.XLSX.read(Buffer.from(result.base64, 'base64'), { type: 'buffer' });
    const ranking = stack.XLSX.utils.sheet_to_json(wb.Sheets['Ranking cuidados']);
    expect(ranking[0]).toMatchObject({ 'ID (careId)': 41, Actuales: 1, Egresados: 2, 'Total episodios': 3 });
    expect(ranking[1]).toMatchObject({ 'ID (careId)': 175, Actuales: 0, Egresados: 2, 'Total episodios': 2 });

    const serialized = JSON.stringify(wb.SheetNames.map(n => stack.XLSX.utils.sheet_to_json(wb.Sheets[n])));
    for (const forbidden of ['Nombre Privado', 'Extranjero Privado', '11.111.111-1', '111111111', 'AB123456', '5001', '5002', '5003', '9001']) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('degrada limpiamente a Ficha Médico cuando Gestión de Camas no está conectada', async () => {
    const runtime = auditApi().create({
      resolveSession: vi.fn(async () => ({
        info: { facId: '1342', practitionerId: '55', practitionerRoleId: '2' },
      })),
      readJson: vi.fn(async ({ path, query }) => {
        if (path === '/api/carePlan/careOfHealthcarePractitioner/getAll') {
          return { data: [{ careId: 41, subCareName: 'Verificar Brazalete' }] };
        }
        if (path === '/api/encounter/list/filter' && query?.filterType === '3') return { data: [{ id: 1001 }] };
        if (path === '/api/carePlanAssignedCare/1001') return { data: { AssignedCare: [{ careId: 41 }] } };
        return { data: [] };
      }),
      buildWorkbook: vi.fn(async () => 'AQID'),
      mapWithConcurrency,
      readDischargeReport: vi.fn(async () => ({ error: 'Conecta Gestión de Camas y reintenta.' })),
      resolveGestionCamasSession: vi.fn(async () => ({ record: null })),
      fetchWithTimeout: vi.fn(),
      egresoLookup: globalThis.HhrGestionCamasEgresoLookup,
      now: () => new Date('2026-12-09T18:00:00Z'),
    });

    const result = await runtime.handleRequest(
      { period: '30d' },
      { frameId: 0, url: 'https://fichamedico.rayensalud.cl/dashboard/encounter-list' }
    );
    expect(result.ok).toBe(true);
    expect(result.summary.activeAnalyzed).toBe(1);
    expect(result.summary.dischargedAnalyzed).toBe(0);
    expect(result.summary.dischargedSource).toMatch(/Gestión de Camas no conectada/i);
  });
});
