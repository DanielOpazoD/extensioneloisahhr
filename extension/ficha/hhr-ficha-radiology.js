/** TAC reports are resolved on demand by the paired HHR device. No report cache across dialogs. */
(() => {
  'use strict';

  function structured(study, report) {
    const conclusion = report.impression?.trim() || '';
    const text = [
      [report.title || study.name, study.date].join(' · '),
      report.antecedentesClinicos && 'Antecedentes clínicos: ' + report.antecedentesClinicos,
      report.technique && 'Técnica: ' + report.technique,
      report.findings && 'Hallazgos: ' + report.findings,
      conclusion && 'Conclusión: ' + conclusion,
    ].filter(Boolean).join('\n\n');
    return { text, conclusion };
  }

  // A PDF-only study may contain scanned pages. Never present a partial extraction as the full report.
  async function readPdf(base64, valid) {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    globalThis.pdfjsWorker = await import(chrome.runtime.getURL('vendor/pdf.worker.min.mjs'));
    const lib = await import(chrome.runtime.getURL('vendor/pdf.min.mjs'));
    const job = lib.getDocument({ data:bytes, isEvalSupported:false, stopAtErrors:true });
    try {
      const pdf = await job.promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages && valid(); ++i) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const lines = content.items.map(item => (item.str || '') + (item.hasEOL ? '\n' : ' ')).join('').trim();
        if (!lines) return null;
        pages.push(lines);
      }
      const text = pages.join('\n\n');
      const parts = text.split(/^[ \t]*(?:conclusi[oó]n(?:es)?|impresi[oó]n(?: diagn[oó]stica| radiol[oó]gica)?)[ \t]*(?::|\n)/im);
      const conclusion = parts.length === 2 ? parts[1].split(/\n\s*(?:firma|atentamente|dr[a]?\.|radi[oó]logo)\b/i)[0].trim() : '';
      return { text, conclusion };
    } finally { await job.destroy(); }
  }

  function open({d,current,done,consult,el,button,previewPdf,link}) {
    d.classList.add('hhr-radiology');
    const patient = el('div','','hhr-labs-caption');
    const body = el('div','','hhr-scan-body');
    const status = el('div','','hhr-labs-caption');
    status.setAttribute('role','status');
    d.append(patient,body,status);
    d.showModal();
    const request = async (action,id) => {
      try { return await consult(action,id); } catch { return null; }
    };

    function show(studies) {
      const picker = el('select');
      picker.setAttribute('aria-label','Seleccionar TAC');
      for (const study of studies) picker.add(new Option(study.date + ' · ' + study.name,study.id));
      const detail = el('div','','hhr-scan-body');
      body.replaceChildren(picker,detail);
      function select() {
        const study = studies[picker.selectedIndex];
        const tools = el('div','','hhr-scan-actions');
        const valid = () => current() && tools.isConnected;
        const preview = el('textarea');
        preview.readOnly = true;
        preview.hidden = true;
        preview.setAttribute('aria-label','Texto del informe');
        detail.replaceChildren(preview,tools);
        let report, pending = false;
        const pdfStatus = el('div','','hhr-labs-caption');
        pdfStatus.setAttribute('role','status');
        pdfStatus.hidden = true;
        detail.append(pdfStatus);
        function progress(message) {
          pdfStatus.hidden = !message;
          pdfStatus.textContent = message;
        }
        async function copy(onlyConclusion) {
          if (!valid() || pending) return;
          const text = onlyConclusion ? report.conclusion : report.text;
          if (!text) return;
          pending = true;
          preview.value = text;
          try {
            await globalThis.HhrSharedUtils.copyText(text,{fallbackArea:preview});
            if (valid()) done();
          } catch {
            if (!valid()) return;
            preview.focus();
            preview.select();
            status.textContent = 'Copia el texto seleccionado con Ctrl+C o ⌘C.';
          } finally { pending = false; }
        }
        function display(value) {
          report = value;
          preview.hidden = false;
          preview.value = report.text;
          const full = button('Copiar informe',() => copy(false));
          const part = button('Copiar conclusiones',() => copy(true));
          part.disabled = !report.conclusion;
          tools.append(full,part);
          status.textContent = part.disabled ? 'Sin conclusiones separadas en el informe.' : '';
        }
        async function fetchPdf(extract) {
          if (!valid() || pending) return;
          if (!extract && navigator.pdfViewerEnabled === false) {
            status.textContent = 'Activa el visor de PDF de Chrome para imprimir en esta pestaña.';
            return;
          }
          pending = true;
          picker.disabled = true;
          progress('Obteniendo PDF original…');
          try {
            const result = await request('mmrad-pdf',study.id);
            if (!valid()) return;
            if (!result?.pdfBase64) { progress(result?.error || 'PDF no disponible. Vuelve a intentarlo.'); return; }
            if (!extract) {
              previewPdf(d,patient.textContent,{date:study.date + ' · ' + study.name, pdf, radiology:true},result.pdfBase64,current);
              progress('');
              return;
            }
            const value = await readPdf(result.pdfBase64,valid);
            if (!valid()) return;
            if (!value?.text) { progress('El PDF no contiene texto completo extraíble.'); return; }
            progress('');
            read.remove();
            display(value);
          } catch {
            if (valid()) progress('No se pudo leer el PDF original.');
          } finally { pending = false; picker.disabled = false; }
        }
        const pdf = button('Ver e imprimir PDF',() => fetchPdf(false));
        const read = button('Leer texto del PDF',() => fetchPdf(true));
        if (study.pdf) tools.append(pdf);
        if (!study.text) {
          status.textContent = 'Informe disponible en PDF.';
          if (study.pdf) tools.append(read);
          return;
        }
        status.textContent = 'Consultando informe…';
        void request('mmrad-text',study.id).then(result => {
          if (!valid()) return;
          if (result?.report?.findings || result?.report?.impression) display(structured(study,result.report));
          else {
            status.textContent = result?.error || 'Texto del informe no disponible.';
            if (study.pdf) tools.append(read);
            else tools.append(button('Reintentar',select));
          }
        });
      }
      picker.addEventListener('change',select);
      select();
    }
    async function list() {
      body.replaceChildren();
      status.textContent = 'Buscando informes en MMRAD…';
      const result = await request('mmrad-list');
      if (!current()) return;
      if (result?.link) {
        status.textContent = 'Vincula el equipo con HHR para consultar Radiología.';
        body.append(button('Vincular con HHR',link));
      } else if (!Array.isArray(result?.studies) || !result.patient?.run) {
        status.textContent = result?.error || 'No se pudo consultar MMRAD.';
        body.append(button('Reintentar',list));
      } else {
        patient.textContent = [result.patient.name,result.patient.run].filter(Boolean).join(' · ');
        if (result.studies.length) show(result.studies);
        else status.textContent = 'Sin informes de TAC desde siete días antes del ingreso.';
      }
    }
    void list();
  }
  globalThis.HhrFichaRadiology = Object.freeze({ open });
})();
