// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import '../../../extension/contratos/shared-text-dom.js';
import '../../../extension/contratos/clinical-read-error-contract.js';
import '../../../extension/contratos/eloisa-map.js';
import '../../../extension/contratos/clinical-formatters.js';
import '../../../extension/salud/runtime-loader.js';
import '../../../extension/gestion-camas/gestion-camas-session.js';
import '../../../extension/gestion-camas/gestion-camas-active-beds.js';
import '../../../extension/gestion-camas/gestion-camas-clinical-cribs.js';
import '../../../extension/gestion-camas/cudyr-capture-support.js';
import '../../../extension/gestion-camas/cudyr-placement-support.js';
import '../../../extension/gestion-camas/gestion-camas-cudyr.js';
import '../../../extension/fichamedico/fichamedico-clinical-source.js';
import '../../../extension/ficha/ficha-evolution-notes.js';
import '../../../extension/clinico/clinical-assessment-clock.js';
import '../../../extension/clinico/clinical-checklist-note-format.js';
import '../../../extension/clinico/clinical-checklist-braden-templates.js';
import '../../../extension/clinico/clinical-checklist-braden.js';
import '../../../extension/clinico/clinical-braden-notes.js';
import '../../../extension/clinico/clinical-checklist-falls.js';
import '../../../extension/clinico/clinical-scale-history.js';
import '../../../extension/clinico/clinical-score-runtime.js';

const url = 'https://fichamedico.rayensalud.cl/dashboard/encounter-list-nurse';
const sender = { url, frameId: 0, tab: { id: 12, url } };
const info = { facId: '3', practitionerId: '42', practitionerRoleId: '2', token: 'demo', identityVerified: true };
const date = '2026-01-08T03:15:00Z';
const entry = { id: '41', value: 'B2', formId: 1, creationDate: date, healthCarePractitionerId: 7, healthCarePractitionerRoleId: 2 };
const bed = (id, patientId, rows) => ({
  encounterId: id, shortName: 'R1', bedEncounterMapping: {
    encounterMapping: { encounter: { id, patientId, formRegistrationSummaryList: rows } },
  },
});
function fixture({ beds, row = {}, changes = {}, authors = [{ id:7, fullName:'Autora de prueba' }] } = {}) {
  const unused = () => { throw new Error('Unexpected operation'); };
  const getFichaFetchInfo = vi.fn(async () => ({ info }));
  const fetchWithTimeout = vi.fn(async url => ({
    ok: true, json:async () => url.endsWith('/beds') ? beds || [
      bed(91, 501, [entry, { ...entry, id:44, value:'A1', isDeleted:true, creationDate:'2026-01-09T03:15:00Z' }]),
      bed(92, 502, [{ ...entry, value:'A1' }]),
    ] : url.includes('healthCarePractitioners') ? authors : [],
  }));
  const api = globalThis.HhrClinicalScoreRuntime.create({
    chrome:{ storage:{ session:{} } }, crypto:{ randomUUID:unused }, now:()=>1000,
    fetchWithTimeout, getFichaFetchInfo, resolveSessionHandoffKind:()=>'nursing',
    hasFichaClaim:(_, name)=>name === 'Ver_Instrumento_Evaluacion', fetchFichaClaims:async()=>({claims:[]}),
    resolveGestionCamasSession:async({ requireFichaScope })=> requireFichaScope
      ? {record:{ facId:'3', fichaScope:'3:42:2', apiBase:'https://example.invalid' }} : {},
    classifyGestionCamasRejection:unused, markGestionCamasSessionVerified:async()=>true,
    verifyEncounterStillHospitalized:async()=>({ok:true, encounter:{ id:91, patientId:501, ...row }}),
    getClinicalReportContext:async()=>({patientId:'501'}),
    nursingWorklists:['a','b','c'], fetchActiveHospitalizedPatients:unused, mapWithConcurrency:unused,
    fetchScaleHistoryEvents:unused, fetchEvaluationForms:unused, serializeClinicalWriteProtection:unused,
    prescriptionPrint:{ deriveScaleHistory:unused }, gestionCamasCudyr:globalThis.HhrGestionCamasCudyr,
    ...changes,
  });
  return { scales:(origin = sender)=>api.worklistScales({encId:'91'},origin), read:(origin = sender,refresh = false)=>api.worklistCudyrLast({encId:'91',refresh},origin), fetchWithTimeout, getFichaFetchInfo };
}

describe('Último CUDYR de la fila de Gestión de cuidados', () => {
  it('devuelve solo un antecedente vigente y fechado en Rapa Nui, sin mezclar episodios de la misma cama', async () => {
    const { read, fetchWithTimeout } = fixture();
    expect(await read()).toEqual({status:'found', category:'B2', author:'Autora de prueba',
      recordedAt:'07-01-2026 22:15', source:'gestion_camas'});
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2);
    for (const [, options] of fetchWithTimeout.mock.calls) expect(options.method || 'GET').toBe('GET');
  });
  it('no completa un autor ausente con el profesional conectado ni convierte una fecha en medianoche', async () => {
    expect(await fixture({authors:[]}).read()).toMatchObject({status:'found', author:''});
    const {read, fetchWithTimeout} = fixture({ row:{crdValue:'C2',crdDateTime:'2026-01-07'},
      changes:{resolveGestionCamasSession:async()=>({error:'Sin sesión'})} });
    expect(await read()).toEqual({status:'found', source:'ficha_medico', category:'C2', recordedAt:'07-01-2026', author:'', reason:'session'});
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });
  it('no asocia la autora anterior con una categoría más reciente de la ficha', async () => {
    const {read} = fixture({row:{crdValue:'A1',crdDateTime:'2026-01-09T05:30:00Z'}});
    expect(await read()).toMatchObject({status:'found', category:'A1', recordedAt:'09-01-2026 00:30', author:'', source:'ficha_medico', reason:'newer'});
  });
  it('recupera la firma al reconectar Camas con la misma categoría y hora de la ficha', async () => {
    const record = { facId:'3', fichaScope:'3:42:2', apiBase:'https://example.invalid' };
    const resolveGestionCamasSession = vi.fn().mockResolvedValueOnce({}).mockResolvedValue({record});
    const {read} = fixture({ row:{crdValue:'B2',crdDateTime:date}, changes:{resolveGestionCamasSession} });
    expect(await read()).toMatchObject({status:'found', reason:'session', source:'ficha_medico', author:''});
    expect(await read(sender,true)).toMatchObject({status:'found', source:'gestion_camas', author:'Autora de prueba'});
  });
  it('contrasta también el paciente anidado y descarta identificadores contradictorios o ausentes', async () => {
    const nested = bed(91, undefined, [entry]);
    const encounter = nested.bedEncounterMapping.encounterMapping.encounter;
    const {read} = fixture({ beds:[nested], row:{crdValue:'B2',crdDateTime:date} });
    expect(await read()).toMatchObject({source:'ficha_medico',author:'',reason:'episode'});
    encounter.patient = {id:501};
    expect(await read()).toMatchObject({source:'gestion_camas',author:'Autora de prueba'});
    encounter.patientId = 502;
    expect(await read()).toMatchObject({source:'ficha_medico',author:'',reason:'episode'});
  });
  it.each(['3:42:2','3:60:2'])('renueva una vez tras 401 y conserva el alcance al verificar %s', async fichaScope => {
    const record = { facId:'3', fichaScope:'3:42:2', apiBase:'https://example.invalid', token:'anterior' };
    const resolveGestionCamasSession = vi.fn().mockResolvedValueOnce({record})
      .mockResolvedValue({record:{...record,fichaScope,token:'nueva'}});
    const fetchWithTimeout = vi.fn(async (url,options) => {
      if (url.endsWith('/beds') && options.headers.Authorization === 'anterior') return {ok:false,status:401};
      return {ok:true,json:async()=>url.endsWith('/beds') ? [bed(91,501,[entry])] : [{id:7,fullName:'Autora de prueba'}]};
    });
    const {read} = fixture({ row:{crdValue:'B2',crdDateTime:date}, changes:{resolveGestionCamasSession,
      fetchWithTimeout, classifyGestionCamasRejection: async ()=>'expired'} });
    const result = await read();
    const same = fichaScope === record.fichaScope;
    expect(result.author).toBe(same ? 'Autora de prueba' : '');
    expect(resolveGestionCamasSession).toHaveBeenCalledTimes(2);
    expect(resolveGestionCamasSession).toHaveBeenLastCalledWith({
      requireFichaScope:true, fichaSender:sender, refreshScope:record.fichaScope,
    });
    expect(fetchWithTimeout.mock.calls.filter(([url])=>url.endsWith('/beds'))).toHaveLength(same ? 2 : 1);
  });
  it('no intenta renovar credenciales si Camas deniega la consulta', async () => {
    const resolveGestionCamasSession = vi.fn(async()=>({record:{facId:'3', fichaScope:'3:42:2', apiBase:'https://example.invalid'}}));
    const {read} = fixture({row:{crdValue:'B2',crdDateTime:date},changes:{resolveGestionCamasSession,
      fetchWithTimeout:async()=>({ok:false,status:403}),classifyGestionCamasRejection:async()=>'forbidden'}});
    expect(await read()).toMatchObject({status:'found',reason:'forbidden',author:''});
    expect(resolveGestionCamasSession).toHaveBeenCalledTimes(1);
  });
  it('no desempata por una hora inventada ni usa fechas imposibles', async () => {
    for (const crdDateTime of ['2026-01-07','2026-02-30','fecha inválida']) {
      expect(await fixture({row:{crdValue:'A1',crdDateTime}}).read()).toEqual({status:'unavailable',reason:'history'});
    }
    expect(await fixture({row:{crdValue:'A1',crdDateTime:'2026-01-08'}}).read())
      .toMatchObject({status:'found', source:'ficha_medico', recordedAt:'08-01-2026', author:''});
  });
  it('compara segundos y zonas antes de formatear la hora, incluso con el mismo valor', async () => {
    for (const crdDateTime of ['2026-01-07T22:15:01-05:00', '2026-01-07T22:15:01']) {
      expect(await fixture({ row:{crdValue:'B2',crdDateTime} }).read())
        .toMatchObject({source:'ficha_medico', recordedAt:'07-01-2026 22:15', author:''});
    }
    expect(await fixture({ row:{crdValue:'B2',crdDateTime:'2026-01-07T22:15:00'} }).read())
      .toMatchObject({source:'gestion_camas', author:'Autora de prueba'});
  });
  it('separa una lectura vacía de una fallida, una asignación ambigua y una revisión en conflicto', async () => {
    expect(await fixture({beds:[bed(91,501,[])]}).read()).toEqual({status:'empty'});
    const ended = bed(91,501,[entry]);
    ended.bedEncounterMapping.endDateTime = date;
    for (const beds of [[], [ended], [bed(91,501,[{...entry,formId:30}])],
      [bed(91,501,[entry,{...entry, id:42, value:'A1'}])], [bed(91,502,[entry])], [bed(91,501,[entry]),bed(91,501,[])],
      [bed(91,501,[entry,{...entry,isDeleted:true}])]]) {
      expect(await fixture({beds}).read()).toMatchObject({status:'unavailable',reason:expect.stringMatching(/^(episode|history)$/)});
    }
  });
  it('verifica origen, autorización, episodio y persona antes de consultar Camas', async () => {
    const origin = fixture();
    expect(await origin.read({...sender, frameId:1})).toEqual({status:'unavailable',reason:'ficha'});
    expect(await origin.read({...sender,url:'https://example.invalid/dashboard/encounter-list-nurse'})).toEqual({status:'unavailable',reason:'ficha'});
    expect(origin.getFichaFetchInfo).not.toHaveBeenCalled();
    for (const changes of [{hasFichaClaim:()=>false}, {verifyEncounterStillHospitalized:async()=>({error:'alta'})},
      {getClinicalReportContext:async()=>({patientId:'502'})},
      {resolveGestionCamasSession:async()=>({record:{facId:'3',fichaScope:'3:11:2'}})}]) {
      const {read,fetchWithTimeout} = fixture({changes});
      expect(await read()).toEqual({status:'unavailable',reason:changes.resolveGestionCamasSession ? 'session' : 'ficha'});
      expect(fetchWithTimeout).not.toHaveBeenCalled();
    }
  });
  it('rechaza contextos parciales y una sesión que pierde su verificación', async () => {
    for (const context of [null, {patientId:'501',error:'incomplete'}, {patientId:'501',ok:false}]) {
      const {read,fetchWithTimeout} = fixture({changes:{getClinicalReportContext:async()=>context}});
      expect(await read()).toEqual({status:'unavailable',reason:'ficha'});
      expect(fetchWithTimeout).not.toHaveBeenCalled();
    }
    const {read,getFichaFetchInfo} = fixture();
    getFichaFetchInfo.mockResolvedValueOnce({info}).mockResolvedValueOnce({info:{...info,identityVerified:false}});
    expect(await read()).toEqual({status:'unavailable',reason:'ficha'});
  });
  it('revalida desde la misma pestaña y admite el identificador alternativo solo si es inequívoco', async () => {
    const record = { facId:'3', fichaScope:'3:42:2', apiBase:'https://example.invalid' };
    const resolveGestionCamasSession = vi.fn().mockResolvedValueOnce({}).mockResolvedValue({record});
    const {read} = fixture({row:{id:undefined, encounterId:91},changes:{resolveGestionCamasSession}});
    expect(await read()).toEqual({status:'unavailable',reason:'session'});
    expect(await read(sender,true)).toMatchObject({status:'found',category:'B2'});
    expect(resolveGestionCamasSession).toHaveBeenLastCalledWith({
      requireFichaScope:true, fichaSender:sender, refreshScope:'3:42:2',
    });
    const conflict = fixture({row:{id:91,encounterId:92}});
    expect(await conflict.read(sender,true)).toEqual({status:'unavailable',reason:'ficha'});
    expect(conflict.fetchWithTimeout).not.toHaveBeenCalled();
  });
  it('distingue una lectura interrumpida de una sesión ausente sin exponer errores internos', async () => {
    const fetchWithTimeout = async () => { throw new Error('detalle interno'); };
    expect(await fixture({changes:{fetchWithTimeout}}).read(sender,true)).toEqual({status:'unavailable',reason:'read'});
    expect(await fixture({beds:[]}).read(sender,true)).toEqual({status:'unavailable',reason:'episode'});
  });
  it('descarta la respuesta al cambiar de sesión', async () => {
    const {read, getFichaFetchInfo} = fixture();
    getFichaFetchInfo.mockResolvedValueOnce({info}).mockResolvedValueOnce({info:{...info,practitionerId:23}});
    expect(await read()).toEqual({status:'unavailable',reason:'ficha'});
  });
});

describe('Escalas desde Gestión de cuidados', () => {
  const patient = {birthDate:'1980-02-01'};
  const getClinicalReportContext = async () => ({patientId:'501', patient});
  it('exige permiso de instrumentos, episodio activo y una única sesión (DEC-173)', async () => {
    const readScaleSummary = vi.fn(async () => ({date:'2026-01-07'}));
    const run = changes => fixture({changes:{getClinicalReportContext,readScaleSummary,...changes}});
    const denied = {status:'unavailable'};
    expect(await run().scales({...sender,frameId:1})).toEqual(denied);
    expect(await run({resolveSessionHandoffKind:()=>'other'}).scales()).toEqual(denied);
    for (const role of ['medical','nursing']) {
      const blocked = run({resolveSessionHandoffKind:()=>role,hasFichaClaim:()=>false});
      expect(await blocked.scales()).toEqual({status:'permission_denied'});
    }
    expect(await run({getClinicalReportContext:async()=>({patientId:'503',patient})}).scales()).toEqual(denied);
    expect(readScaleSummary).not.toHaveBeenCalled();
    const changed = run();
    changed.getFichaFetchInfo.mockResolvedValueOnce({info}).mockResolvedValueOnce({info:{...info,token:'otro'}});
    expect(await changed.scales()).toEqual(denied);
    expect(await run().scales()).toEqual({status:'verified',date:'2026-01-07'});
  });

  it('acepta la sesión médica solo después de comprobar el permiso y el paciente', async () => {
    const medical = {...info, practitionerRoleId:'1'};
    const fetchFichaClaims = vi.fn(async()=>({claims:['Ver_Instrumento_Evaluacion']}));
    const readScaleSummary = vi.fn(async()=>({date:'2026-12-17'}));
    const {scales} = fixture({changes:{getClinicalReportContext,readScaleSummary,fetchFichaClaims,
      getFichaFetchInfo:async()=>({info:medical}),resolveSessionHandoffKind:()=>'medical',
      hasFichaClaim:({claims},name)=>claims.includes(name)}});
    expect(await scales()).toEqual({status:'verified',date:'2026-12-17'});
    expect(fetchFichaClaims).toHaveBeenCalledWith(medical);
    expect(readScaleSummary).toHaveBeenCalledWith('91',medical,patient);
  });

  it('distingue permiso, sesión y conexión sin revelar datos ni indicar ausencia de registros', async () => {
    const run = changes => fixture({changes:{getClinicalReportContext,...changes}}).scales();
    for (const [status,code] of [[401,'session_required'],[403,'permission_denied'],[503,'source_unavailable']]) {
      const error = {error:'detalle interno',errorCode:code};
      expect(await run({fetchFichaClaims:async()=>error})).toEqual({status:code});
      expect(await run({verifyEncounterStillHospitalized:async()=>error})).toEqual({status:code});
      expect(await run({getClinicalReportContext:async()=>error})).toEqual({status:code});
      const readScaleSummary = async()=>{throw Object.assign(new Error('detalle interno'),{kind:'http',status});};
      expect(await run({readScaleSummary})).toEqual({status:code});
    }
  });

  it('separa un historial vacío de un fallo o una respuesta de otro episodio', async () => {
    const check = (data,status = 200) => globalThis.HhrFichaEvolutionNotes.readScaleSummary('91',info,patient,async()=>({status,data}));
    expect(await check([],503)).toBeNull();
    expect(await check([{encId:91,evolutionResume:[{encounterId:92}]}])).toBeNull();
    expect(await check([{encounterId:92}])).toBeNull();
    expect(await check([{encId:91,evolutionResume:'incompleto'}])).toBeNull();
    expect(await check([],204)).toMatchObject({braden:{status:'empty'},falls:{status:'empty'}});
  });
});
