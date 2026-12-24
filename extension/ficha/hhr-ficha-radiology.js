/** TAC reports are resolved on demand by the paired HHR device. No report cache across dialogs. */
(() => {
  'use strict';

  function structured(study, report) {
    const conclusion = report.impression?.trim() || '';
    const sections = [
      ['Antecedentes clínicos',report.antecedentesClinicos],
      ['Técnica',report.technique],
      ['Hallazgos',report.findings],
      ['Conclusión',conclusion],
    ].filter(([,content]) => content);
    const title = report.title || study.name;
    const text = [title + ' · ' + study.date, ...sections.map(([label,content]) => label + ': ' + content)].join('\n\n');
    return { text, conclusion, sections, title };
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

  // Fetch only the index when writing starts. Resolve a report only on explicit selection.
  function history({encounter,current,consult,el,button,open,link}) {
    const panel = el('div','','hhr-scan-history');
    const heading = el('div','','hhr-scan-head');
    const count = el('span');
    const reload = button('',() => refresh(true,true),'Actualizar lista de TAC');
    const list = el('div','','hhr-scan-list');
    list.setAttribute('role','region');
    list.setAttribute('aria-label','Informes de TAC');
    heading.append(el('strong','Imágenes · TAC'), count, reload);
    panel.append(heading,list);

    // Isolate HHR's index only. Report controls and clipboard fallback stay inside the editor.
    let root;
    try { root = list.attachShadow({mode:'open'}); }
    catch { root = list; }
    const body = el('div','','hhr-scan-items');
    const status = el('div','','hhr-scan-notice');
    status.setAttribute('role','status');
    // A study is a row as a result or a measurement of the panel (DEC-177): its name in ink, its date as metadata.
    root.append(el('style', `
      .hhr-scan-notice:not(:empty) { font-size:var(--hhr-ficha-text-meta); color:var(--hhr-ficha-muted); padding-block:6px; }
      :is(.hhr-scan-items,.hhr-scan-notice) button {
        background:transparent; border:none; color:var(--hhr-ficha-action); font:inherit; cursor:pointer; border-radius:0;
        &:hover:enabled { background:var(--hhr-ficha-action-hover); }
        &:focus-visible { outline:2px solid var(--hhr-ficha-focus); outline-offset:-2px; }
      }
      .hhr-scan-notice button {
        padding:2px 6px; font-weight:var(--hhr-ficha-weight-strong); border-radius:var(--hhr-ficha-button-radius);
      }
      .hhr-scan-items button.hhr-scan-row {
        display:grid; width:100%; grid-template-columns:minmax(0,1fr) auto var(--hhr-ficha-icon-word); gap:8px; align-items:center;
        min-block-size:var(--hhr-ficha-control-small); text-align:start; padding:3px 4px;
        border-block-start:1px solid var(--hhr-ficha-line-soft);
        span { color:var(--hhr-ficha-ink); overflow-wrap:anywhere; }
        time { color:var(--hhr-ficha-muted); font-variant-numeric:tabular-nums; }
        &::after {
          content:""; width:var(--hhr-ficha-icon-word); height:var(--hhr-ficha-icon-word); background:var(--hhr-ficha-muted);
          mask:var(--hhr-icon-chevron-right) center / contain no-repeat;
        }
        &:hover::after { background:currentColor; }
      }
    `),status,body);
    let revision = 0, active;
    const rows = new Map();
    function reset() {
      active = null;
      rows.clear();
      body.replaceChildren();
      count.textContent = '';
      list.scrollTop = 0;
    }
    function render(result) {
      // Match by study, never by date, label or the old index. A refreshed PDF can have new capabilities.
      const next = new Set();
      const keys = result.studies.map(({id}) => {
        // A missing or repeated identifier cannot safely recycle a different row.
        const key = id && !next.has(id) ? id : Symbol();
        next.add(key);
        return key;
      });
      for (const [id,item] of rows) {
        if (next.has(id)) continue;
        item.row.remove();
        rows.delete(id);
      }
      result.studies.forEach(({name,date},index) => {
        const id = keys[index];
        let item = rows.get(id);
        if (!item) {
          const row = button('',() => {
            if (active && current() && row.isConnected && body.contains(row)) open(active,item.index);
          });
          row.className = 'hhr-scan-row';
          item = {row, label:el('span'), stamp:el('time')};
          row.append(item.label,item.stamp);
          rows.set(id,item);
        }
        item.index = index;
        const {row,label,stamp} = item;
        const display = globalThis.HhrFichaNews?.since?.(encounter,date) ? date + ' · Nuevo' : date;
        if (label.textContent !== name || stamp.textContent !== display) {
          label.textContent = name;
          stamp.textContent = display;
          row.title = name + ' · ' + display;
          row.setAttribute('aria-label',row.title);
        }
        if (body.children[index] !== row) body.insertBefore(row,body.children[index] || null);
      });
      active = result;
      count.textContent = String(result.studies.length);
    }

    async function refresh(load = true, manual = false) {
      const ticket = ++revision;
      const valid = () => ticket === revision && current() && panel.isConnected;
      const previousRun = active?.patient.run;
      const offset = list.scrollTop;
      active = null;
      if (!manual || !load || !valid()) reset();
      else count.textContent = '';
      body.hidden = true;
      status.textContent = '';
      reload.disabled = false;
      if (!load || !valid()) return;
      status.textContent = 'Buscando estudios…';
      reload.disabled = true;
      let result;
      try { result = await consult('mmrad-list'); } catch { result = null; }
      if (!valid()) return;
      reload.disabled = false;
      if (!result?.link && result?.patient?.run && Array.isArray(result.studies) && result.studies.length) {
        const same = manual && previousRun === result.patient.run;
        if (manual && !same) reset();
        status.textContent = '';
        render(result);
        body.hidden = false;
        if (same) list.scrollTop = offset;
        return;
      }
      reset();
      if (result?.link) {
        status.textContent = 'Vincula el equipo para consultar MMRAD. ';
        status.append(button('Vincular HHR',() => { if (valid()) link(); }));
      } else if (!Array.isArray(result?.studies) || !result.patient?.run) {
        status.textContent = result?.error || 'No se pudo consultar MMRAD.';
        status.append(button('Reintentar',() => { if (valid()) void refresh(); }));
      } else {
        status.textContent = 'Sin informes de TAC desde siete días antes del ingreso.';
      }
    }
    return {panel,refresh};
  }

  function open({d,current,done,consult,el,button,previewPdf,result,index,draftAction}) {
    d.classList.add('hhr-radiology');
    d.parentElement.setAttribute('data-hhr-reading-scan','');
    const patient = el('div',[result.patient.name,result.patient.run].filter(Boolean).join(' · '),'hhr-labs-caption');
    const body = el('div','','hhr-scan-body');
    const status = el('div','','hhr-labs-caption');
    status.setAttribute('role','status');
    d.append(patient,body,status);
    const request = async (action,id) => {
      try { return await consult(action,id); } catch { return null; }
    };

    function show(studies) {
      const picker = el('select');
      picker.setAttribute('aria-label','Seleccionar TAC');
      for (const study of studies) picker.add(new Option(study.date + ' · ' + study.name,study.id));
      picker.selectedIndex = index;
      const detail = el('div','','hhr-scan-body');
      body.replaceChildren(picker,detail);
      function select() {
        const study = studies[picker.selectedIndex];
        const tools = el('div','','hhr-scan-actions');
        const valid = () => current() && tools.isConnected;
        const reading = el('div','','hhr-scan-reading');
        reading.tabIndex = 0;
        reading.setAttribute('role','region');
        reading.setAttribute('aria-label','Informe de TAC');
        const preview = el('textarea');
        preview.readOnly = true;
        preview.setAttribute('aria-label','Texto del informe');
        detail.replaceChildren(reading,tools);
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
          // Keep a selectable fallback in the focus boundary, even with clipboard access disabled.
          preview.className = 'hhr-scan-fallback';
          reading.append(preview);
          try {
            await globalThis.HhrSharedUtils.copyText(text,{fallbackArea:preview});
            if (valid()) done();
          } catch {
            if (!valid()) return;
            preview.className = '';
            reading.replaceChildren(preview);
            preview.focus();
            preview.select();
            status.textContent = 'Copia el texto seleccionado con Ctrl+C o ⌘C.';
          } finally { pending = false; }
        }
        function display(value) {
          report = value;
          if (report.sections) {
            if (report.title !== study.name) reading.append(el('strong',report.title));
            for (const [label,content] of report.sections) {
              const block = el('div','',label === 'Conclusión' ? 'hhr-scan-conclusion' : '');
              block.append(el('strong',label),el('p',content));
              reading.append(block);
            }
          } else reading.textContent = report.text;
          if (report.conclusion && draftAction) {
            // An extracted PDF has no structured block. Show the exact excerpt before offering insertion.
            let block = reading.querySelector('.hhr-scan-conclusion');
            if (!block) {
              block = el('div','','hhr-scan-conclusion');
              block.append(el('strong','Conclusión del PDF'),el('p',report.conclusion));
              reading.append(block);
            }
            const excerpt = block.querySelector('p');
            const insert = draftAction(() => valid() && !pending && block.isConnected &&
              picker.value === String(study.id) && excerpt.textContent === report.conclusion,
              () => report.conclusion, status, 'Insertar conclusión del TAC en evolución');
            if (insert) block.append(insert.control);
          }
          const full = button('Copiar informe',() => copy(false));
          const part = button('Copiar conclusiones',() => copy(true));
          part.disabled = !report.conclusion;
          for (const action of [full,part]) action.classList.add('hhr-copy-report');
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
    show(result.studies);
  }
  globalThis.HhrFichaRadiology = Object.freeze({ history, open });
})();
