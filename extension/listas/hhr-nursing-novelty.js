/** Classify an exact publication using the native Eloísa history. */
(() => {
  'use strict';

  const medical = /^m[eé]dic[oa](?:\s+(?:cirujan[oa]|especialista|tratante))?$/i;
  const nameKey = name => typeof name === 'string'
    ? name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase() : '';

  function publicationKey(value) {
    if (typeof value !== 'string') return '';
    // clinical-clock-allow raw-offset-clock: Offset-bearing values convert through Date.parse and Intl (Pacific/Easter) below; unzoned values keep local wall time.
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,7}))?(Z|[+-]\d{2}:\d{2})?$/i.exec(value);
    if (!match) return '';
    const fraction = (match[2] || '').padEnd(7, '0');
    if (!match[3]) return 'wall:' + match[1] + '.' + fraction;
    const instant = Date.parse(value);
    return Number.isFinite(instant) ? 'instant:' + instant + ':' + fraction.slice(3) : '';
  }

  const tidy = value => typeof value === 'string'
    ? value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim() : '';
  // Only labels reach the tooltip. Excerpts stay in the explicit preview.
  const sections = {
    evolutionResume: ['evolution', 'Evolución', entry => entry.OBE_NOTES],
    diagnosisResume: ['diagnosis', 'Diagnóstico'],
    patientPharmaIndicationResume: ['indication', 'Indicaciones de fármacos', entry => entry.VIRTUAL_MEDICAL_PRODUCT || entry.DESCRIPTOR],
    patientFreeIndicationResume: ['indication', 'Indicaciones libres', entry => entry.INDICATION],
    patientProcedureIndicationResume: ['indication', 'Indicaciones de procedimientos'],
    nutritionOrderResume: ['indication', 'Régimen', entry => entry.DIET_type || entry.OBSERVATION],
    restResume: ['indication', 'Reposo', entry => entry.rest_type || entry.OBSERVATION],
    patientProcedureOrderResume: ['procedure', 'Solicitudes de procedimientos'],
    examsRequestResume: ['exam', 'Solicitudes de exámenes'],
    alertResume: ['alert', 'Alertas'],
    isolationResume: ['isolation', 'Aislamiento'],
  };
  const authorOf = entry => tidy(entry.HCP_LEGAL || entry.HCP_NAME) ||
    [entry.HCP_FGN, entry.HCP_NGN, entry.HCP_FFN, entry.HCP_SFN].map(tidy).filter(Boolean).join(' ');
  const inactive = entry => [true, 1, 'true', '1'].some(flag => entry.ARCHIVED === flag || entry.IS_CROSSED_OUT === flag);
  let hospitalTime;
  function localMinute(publication, key) {
    if (key.startsWith('wall:')) return publication.slice(0, 16);
    hospitalTime ||= new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    const parts = Object.fromEntries(hospitalTime.formatToParts(new Date(publication)).map(({ type, value }) => [type, value]));
    return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute;
  }

  function describe(events, publication, publisher) {
    const key = publicationKey(publication);
    if (!key || !Array.isArray(events)) return undefined;
    const matches = events.filter(event => publicationKey(event?.publishDatetime) === key);
    if (matches.length !== 1) return undefined;
    const event = matches[0];
    const author = nameKey(publisher);
    const labels = [], kinds = new Set(), pieces = [];
    let physician = '';
    for (const [keyName, [kind, label, excerpt]] of Object.entries(sections)) {
      const entries = event[keyName];
      if (!Array.isArray(entries) || !entries.length) continue;
      let present = false;
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') return;
        if (inactive(entry)) continue;
        const role = entry.HCPR_NAME || entry.HCP_ROLE || entry.HCPR_ROLE || entry.PRACTITIONER_ROLE;
        if (!medical.test(tidy(role))) return;
        const name = authorOf(entry);
        // Local wall times require a named match. Never combine conflicting authors.
        if (key.startsWith('wall:') && (!author || nameKey(name) !== author)) return;
        if (name && (author || physician) && nameKey(name) !== (author || nameKey(physician))) return;
        if (name) physician = name;
        present = true;
        const piece = tidy(excerpt?.(entry));
        if (piece) pieces.push(piece);
      }
      if (present) {
        kinds.add(kind);
        labels.push(label);
      }
    }
    if (!labels.length) return;
    const excerpt = pieces.join(' · ');
    return {
      kind: kinds.size === 1 ? [...kinds][0] : undefined,
      section: labels.join(' · '),
      minute: localMinute(publication, key),
      author: (physician || tidy(publisher)).slice(0, 140),
      excerpt: excerpt.length > 220 ? excerpt.slice(0, 219).trimEnd() + '…' : excerpt,
    };
  }

  const classify = (...args) => describe(...args)?.kind;

  function createReader(readHistory) {
    const inFlight = new Map();
    const lanes = [Promise.resolve(), Promise.resolve()];
    let lane = 0;
    return (episode, publication, publisher, isCurrent) => {
      if (!/^[1-9]\d{0,15}$/.test(episode) || !publicationKey(publication)) return Promise.resolve();
      const previous = inFlight.get(episode);
      if (previous?.publication === publication && previous.publisher === publisher && previous.isCurrent()) return previous.result;
      const entry = { publication, publisher, isCurrent, result: lanes[lane].then(async () => {
        if (inFlight.get(episode) !== entry || !isCurrent()) return undefined;
        try {
          const data = await readHistory(episode);
          return inFlight.get(episode) === entry && isCurrent() ? describe(data, publication, publisher) : undefined;
        } catch (_error) {
          return undefined;
        }
      }).finally(() => {
        if (inFlight.get(episode) === entry) inFlight.delete(episode);
      }) };
      inFlight.set(episode, entry);
      lanes[lane] = entry.result.then(() => {}, () => {});
      lane = (lane + 1) % lanes.length;
      return entry.result;
    };
  }

  globalThis.HhrNursingNovelty = Object.freeze({ classify, createReader,
    admissionMinute(value) {
      const key = publicationKey(value);
      return key ? localMinute(value, key) : '';
    },
  });
})();
