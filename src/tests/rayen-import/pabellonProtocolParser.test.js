// @vitest-environment node
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';

import '../../../extension/pabellon/pabellon-protocol-parser.js';

const parser = globalThis.HhrPabellonProtocolParser;

const escapePdf = text => String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const buildSyntheticPdf = pageStreams => {
  const chunks = [Buffer.from('%PDF-1.5\n', 'latin1')];
  pageStreams.forEach((content, index) => {
    const compressed = zlib.deflateSync(Buffer.from(content, 'latin1'));
    chunks.push(Buffer.from(`${index + 1} 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'));
    chunks.push(compressed);
    chunks.push(Buffer.from('\nendstream\nendobj\n', 'latin1'));
  });
  chunks.push(Buffer.from('%%EOF\n', 'latin1'));
  return Buffer.concat(chunks);
};

const drawItem = (x, y, text) => `BT\n1 0 0 1 ${x} ${y} Tm\n(${escapePdf(text)}) Tj\nET`;

describe('HhrPabellonProtocolParser', () => {
  it('extracts structured fields, team columns, and narratives from synthetic Jasper Protocolo_Operatorio.pdf', async () => {
    const page1 = [
      drawItem(340, 1088, 'Protocolo Operatorio'),
      drawItem(19, 955, 'N\xB0 Solicitud:'),
      drawItem(129, 955, '99123'),
      drawItem(429, 955, 'Tipo solicitud:'),
      drawItem(539, 955, 'Urgencia'),
      drawItem(20, 813, 'RUN:'),
      drawItem(130, 813, '11111111-1'),
      drawItem(21, 745, 'Pabell\xF3n:'),
      drawItem(131, 745, 'PABELLON 1'),
      drawItem(561, 745, 'Fecha:'),
      drawItem(671, 745, '18-12-2026'),
      drawItem(21, 725, 'Hora inicio:'),
      drawItem(131, 725, '08:30'),
      drawItem(291, 725, 'Hora t\xE9rmino:'),
      drawItem(401, 725, '09:45'),
      drawItem(561, 725, 'Duraci\xF3n:'),
      drawItem(671, 725, '01:15'),
      drawItem(21, 699, 'Diagn\xF3stico'),
      drawItem(21, 684, 'Preoperatorio:'),
      drawItem(131, 684, 'Apendicitis aguda no especificada'),
      drawItem(21, 664, 'Post operatorio:'),
      drawItem(131, 664, 'Apendicitis aguda flemonosa'),
      drawItem(21, 637, 'Equipo m\xE9dico'),
      drawItem(21, 622, '1\xB0 Cirujano:'),
      drawItem(151, 622, 'Dra. Prueba Uno'),
      drawItem(431, 622, 'Aux. Anestesista:'),
      drawItem(541, 622, 'Aux. Prueba'),
      drawItem(21, 601, '2\xB0 Cirujano:'),
      drawItem(151, 601, 'Dr. Prueba Dos'),
      drawItem(431, 580, '1\xB0 Ayudante:'),
      drawItem(541, 580, 'Dr. Ayudante Uno'),
      drawItem(431, 560, '2\xB0 Ayudante:'), // intentionally empty right-column field
      drawItem(21, 560, 'Arsenalero(a):'),
      drawItem(151, 560, 'Tec. Arsenalera'),
      drawItem(21, 540, 'Anestesista:'),
      drawItem(151, 540, 'Dr. Anestesista Uno'),
      drawItem(21, 489, 'Datos Operaci\xF3n'),
      drawItem(21, 475, 'Anestesia:'),
      drawItem(131, 475, 'General'),
      drawItem(291, 475, 'Tipo herida:'),
      drawItem(401, 475, 'Limpia contaminada'),
      drawItem(561, 475, 'Riesgo operatorio:'),
      drawItem(671, 475, 'ASA II'),
      drawItem(21, 455, 'Reintervenci\xF3n:'),
      drawItem(131, 455, 'No'),
      drawItem(291, 455, 'Biopsia:'),
      drawItem(401, 455, 'Si'),
      drawItem(561, 455, 'Destino:'),
      drawItem(671, 455, 'Recuperacion'),
      // Deliberately emit intervention row before heading to match Jasper band order.
      drawItem(21, 405, 'Apendicectomia laparoscopica'),
      drawItem(21, 429, 'Intervenciones'),
      drawItem(21, 340, 'Detalle Operatorio'),
      drawItem(21, 313, 'Se realiza neumoperitoneo abierto y trocars habituales.'),
      drawItem(21, 300, 'Se identifica apendice flemonoso, ligadura y extraccion sin incidentes.'),
      drawItem(20, 266, 'Indicaciones'),
      drawItem(20, 241, 'Regimen cero 6 horas, analgesia EV.'),
      drawItem(367, 41, 'Firma Cirujano'),
    ].join('\n');

    const pdf = buildSyntheticPdf([page1]);
    const result = await parser.parsePdfBuffer(pdf);

    expect(result.ok).toBe(true);
    expect(result.parsed.solicitudId).toBe('99123');
    expect(result.parsed.tipoSolicitud).toBe('Urgencia');
    expect(result.parsed.run).toBe('111111111');
    expect(result.parsed.pabellon).toBe('PABELLON 1');
    expect(result.parsed.fecha).toBe('18-12-2026');
    expect(result.parsed.horaInicio).toBe('08:30');
    expect(result.parsed.horaTermino).toBe('09:45');
    expect(result.parsed.duracion).toBe('01:15');
    expect(result.parsed.diagnosticoPreop).toBe('Apendicitis aguda no especificada');
    expect(result.parsed.diagnosticoPostop).toBe('Apendicitis aguda flemonosa');
    expect(result.parsed.equipo.cirujano1).toBe('Dra. Prueba Uno');
    expect(result.parsed.equipo.cirujano2).toBe('Dr. Prueba Dos');
    expect(result.parsed.equipo.ayudante1).toBe('Dr. Ayudante Uno');
    expect(result.parsed.equipo.ayudante2).toBe('');
    expect(result.parsed.equipo.arsenalero).toBe('Tec. Arsenalera');
    expect(result.parsed.equipo.anestesista).toBe('Dr. Anestesista Uno');
    expect(result.parsed.anestesia).toBe('General');
    expect(result.parsed.tipoHerida).toBe('Limpia contaminada');
    expect(result.parsed.riesgoOperatorio).toBe('ASA II');
    expect(result.parsed.biopsia).toBe('Si');
    expect(result.parsed.destino).toBe('Recuperacion');
    expect(result.parsed.intervenciones).toBe('Apendicectomia laparoscopica');
    expect(result.parsed.detalleOperatorio).toContain('neumoperitoneo abierto');
    expect(result.parsed.detalleOperatorio).toContain('extraccion sin incidentes');
    expect(result.parsed.indicaciones).toBe('Regimen cero 6 horas, analgesia EV.');

    const summary = parser.formatClinicalSummary(null, result.parsed);
    expect(summary).toContain('Protocolo operatorio (18-12-2026 · 08:30-09:45 · PABELLON 1):');
    expect(summary).toContain('Apendicectomia laparoscopica');
    expect(summary).toContain('1° Cirujano: Dra. Prueba Uno');
    expect(summary).toContain('Anestesia: General | Herida: Limpia contaminada | Riesgo: ASA II | Biopsia: Si | Destino: Recuperacion');
  });

  it('collects operative narrative spanning across a second PDF page', async () => {
    const page1 = [
      drawItem(340, 1088, 'Protocolo Operatorio'),
      drawItem(21, 340, 'Detalle Operatorio'),
      drawItem(21, 310, 'Parte uno del detalle en pagina 1.'),
    ].join('\n');
    const page2 = [
      drawItem(21, 780, 'Parte dos del detalle en pagina 2.'),
      drawItem(21, 700, 'Indicaciones'),
      drawItem(21, 670, 'Control postoperatorio en sala.'),
      drawItem(367, 41, 'Firma Cirujano'),
    ].join('\n');

    const result = await parser.parsePdfBuffer(buildSyntheticPdf([page1, page2]));
    expect(result.ok).toBe(true);
    expect(result.parsed.detalleOperatorio).toBe('Parte uno del detalle en pagina 1.\nParte dos del detalle en pagina 2.');
    expect(result.parsed.indicaciones).toBe('Control postoperatorio en sala.');
  });

  it('converts timezone-aware ISO instants to Pacific/Easter calendar days and parses nested PDF dicts linearly', async () => {
    expect(parser.normalizeDateIso('2026-12-20T02:00:00Z')).toBe('2026-12-19');
    expect(parser.normalizeDateIso('2026-12-20T11:00:00')).toBe('2026-12-20');
    expect(parser.normalizeDateIso('18-12-2026')).toBe('2026-12-18');

    const stream = [
      drawItem(340, 1088, 'Protocolo Operatorio'),
      drawItem(20, 813, 'RUN:'),
      drawItem(130, 813, '11111111-1'),
      drawItem(21, 340, 'Detalle Operatorio'),
      drawItem(21, 310, 'Con DecodeParms anidado.'),
    ].join('\n');
    const deflated = zlib.deflateSync(Buffer.from(stream, 'latin1'));
    const noiseDicts = '1 0 obj\n<< /Type /Font /Subtype /Type1 >>\nendobj\n'.repeat(60);
    const pdf = Buffer.concat([
      Buffer.from(`%PDF-1.5\n${noiseDicts}99 0 obj\n<< /Length ${deflated.length} /Filter /FlateDecode /DecodeParms << /Predictor 1 >> >>\nstream\n`, 'latin1'),
      deflated,
      Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
    ]);
    const parsed = await parser.parsePdfBuffer(pdf);
    expect(parsed.ok).toBe(true);
    expect(parsed.parsed.run).toBe('111111111');
    expect(parsed.parsed.detalleOperatorio).toBe('Con DecodeParms anidado.');
  });

  it('fails closed on non-PDF input and unrelated PDF documents', async () => {
    const invalid = await parser.parsePdfBuffer(Buffer.from('<html>error</html>', 'utf8'));
    expect(invalid.ok).toBe(false);

    const unrelated = await parser.parsePdfBuffer(buildSyntheticPdf([
      drawItem(20, 700, 'Informe de otro modulo sin encabezados quirurgicos'),
    ]));
    expect(unrelated.ok).toBe(false);
  });

  it('filters strictly by patient RUN, allows cross-service patientId differences, deduplicates, and matches current episode by ID or admission date', () => {
    const merged = parser.mergeSurgeries(
      {
        discharge: [
          {
            patientPreferredIdentifierCode: '111111111',
            patientId: 500,
            encounterId: 2001,
            operativeProtocolEntryId: 901,
            operationTheaterRequestEntryId: 801,
            interventionDateOperativeProtocol: '2026-12-18T08:30:00',
            startTime: '08:30:00',
            endTimeOperativeProtocol: '09:40:00',
            intervencion: 'Apendicectomia',
            postDiagnosisName: 'Apendicitis aguda',
            healthCarePractitionerSurgeonName: 'Dra. Prueba Uno',
            operationTheaterName: 'Pabellon 1',
          },
          {
            patientPreferredIdentifierCode: '111111111',
            patientId: 500,
            encounterId: 1005,
            operativeProtocolEntryId: 400,
            operationTheaterRequestEntryId: 300,
            interventionDate: '2024-05-10',
            intervencion: 'Colecistectomia',
            postDiagnosisName: 'Colelitiasis',
            healthCarePractitionerSurgeonName: 'Dr. Anterior',
          },
          {
            // Foreign patient must be excluded even if returned by endpoint.
            patientPreferredIdentifierCode: '222222222',
            patientId: 999,
            encounterId: 2001,
            operativeProtocolEntryId: 999,
            intervencion: 'Otro paciente',
          },
          {
            // Same RUN with different cross-service patientId and surgical encounterId
            // on or after admissionDateIso must be retained and treated as current episode.
            patientPreferredIdentifierCode: '111111111',
            patientId: 777,
            encounterId: 8888,
            operativeProtocolEntryId: 998,
            interventionDateOperativeProtocol: '2026-12-18T11:00:00',
            startTime: '11:00:00',
            intervencion: 'Osteosintesis BI',
          },
        ],
        recovery: [
          {
            // Duplicate of opreId 901; discharge should win.
            patientPreferredIdentifierCode: '11.111.111-1',
            patientId: 500,
            encounterId: 2001,
            operativeProtocolEntryId: 901,
            operationTheaterRequestEntryId: 801,
            interventionName: 'Duplicado recovery',
          },
        ],
        pabellon: [
          {
            // Active surgery in pabellon without operative protocol signed yet.
            patientPreferredIdentifierCode: '11111111-1',
            patientId: 500,
            inInpatientId: 2001,
            operativeProtocolEntryId: null,
            operationTheaterRequestEntryId: 850,
            assignationDate: '2026-12-19',
            interventionName: 'Aseo quirurgico',
            diagnosisName: 'Herida operatoria',
            surgeonName: 'Dra. Guardia',
          },
        ],
      },
      { patientRun: '11.111.111-1', patientId: '500', currentEncId: '2001', admissionDateIso: '2026-12-18' }
    );

    expect(merged).toHaveLength(4);
    // Current episode surgeries come first, descending by date/time.
    expect(merged[0].isCurrentEpisode).toBe(true);
    expect(merged[0].opreId).toBeNull();
    expect(merged[0].intervention).toBe('Aseo quirurgico');
    expect(merged[0].dateDisplay).toBe('19-12-2026');

    expect(merged[1].isCurrentEpisode).toBe(true);
    expect(merged[1].opreId).toBe('998');
    expect(merged[1].intervention).toBe('Osteosintesis BI');

    expect(merged[2].isCurrentEpisode).toBe(true);
    expect(merged[2].opreId).toBe('901');
    expect(merged[2].stage).toBe('discharge');
    expect(merged[2].intervention).toBe('Apendicectomia');

    // Historical episode appears after current episode.
    expect(merged[3].isCurrentEpisode).toBe(false);
    expect(merged[3].opreId).toBe('400');
    expect(merged[3].dateDisplay).toBe('10-05-2024');
  });

  it('converts timezone-aware ISO times to Pacific/Easter jointly with dates and skips /Subtype /Image PDF streams', async () => {
    // 2026-12-19T02:30:00Z is 2026-12-18 21:30 in Pacific/Easter (UTC-5 summer time).
    const merged = parser.mergeSurgeries(
      {
        discharge: [{
          patientPreferredIdentifierCode: '111111111',
          operativeProtocolEntryId: 909,
          interventionDateOperativeProtocol: '2026-12-19T02:30:00Z',
          assignationStartTime: '2026-12-19T02:30:00Z',
          assignationEndTime: '2026-12-19T04:05:00Z',
          intervencion: 'Aseo quirurgico',
        }],
      },
      { patientRun: '11.111.111-1', currentEncId: '2001' }
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].dateIso).toBe('2026-12-18');
    expect(merged[0].startTime).toBe('21:30');
    expect(merged[0].endTime).toBe('23:05');

    // Embedded /Subtype /Image FlateDecode stream must be skipped without corrupting text parsing.
    const textStream = [
      drawItem(340, 1088, 'Protocolo Operatorio'),
      drawItem(20, 813, 'RUN:'),
      drawItem(130, 813, '11111111-1'),
      drawItem(21, 340, 'Detalle Operatorio'),
      drawItem(21, 310, 'Sin incidentes con logo embebido.'),
    ].join('\n');
    const fakeImageStream = drawItem(21, 310, 'TEXTO_QUE_NO_DEBE_LEERSE_DE_IMAGEN');
    const deflatedText = zlib.deflateSync(Buffer.from(textStream, 'latin1'));
    const deflatedImg = zlib.deflateSync(Buffer.from(fakeImageStream, 'latin1'));
    const pdf = Buffer.concat([
      Buffer.from(`%PDF-1.5\n1 0 obj\n<< /Type /XObject /Subtype /Image /Length ${deflatedImg.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      deflatedImg,
      Buffer.from(`\nendstream\nendobj\n2 0 obj\n<< /Length ${deflatedText.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      deflatedText,
      Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
    ]);
    const parsed = await parser.parsePdfBuffer(pdf);
    expect(parsed.ok).toBe(true);
    expect(parsed.parsed.detalleOperatorio).toBe('Sin incidentes con logo embebido.');
  });
});
