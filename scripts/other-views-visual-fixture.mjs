// Fictional Alta and Ejecución de cuidados with the structure read on the page (docs/estructura-eloisa.md).
// Alta includes the initial choices and the treatment form with its prescription dialog.
// Ejecución de cuidados: a Paper of filters («Ejecución SOS», two
// dates, four selects, «Buscar», «Reiniciar») and, beside it, a card per hour under the day, each with a
// table that opens with a column of checkboxes. Sizes follow what was measured: 20 px title, corners of
// 12 px, 16 px text, 14 px cells, 38 px switch, contained buttons in capitals.
const checkbox = tag => `<${tag} class="MuiTableCell-root MuiTableCell-paddingCheckbox"><span class="MuiButtonBase-root MuiCheckbox-root">` +
  `<input class="PrivateSwitchBase-input" type="checkbox"><svg class="MuiSvgIcon-root" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"/></svg></span></${tag}>`;
const select = (id, label, value = '') => `<div class="MuiFormControl-root MuiFormControl-fullWidth"><label class="MuiFormLabel-root MuiInputLabel-root MuiInputLabel-outlined${value ? ' MuiInputLabel-shrink' : ''}" id="${id}-label">${label}</label>` +
  `<div class="MuiInputBase-root MuiOutlinedInput-root"><div class="MuiSelect-select MuiSelect-outlined MuiInputBase-input MuiOutlinedInput-input" role="combobox" tabindex="0" aria-labelledby="${id}-label">${value || '<span>&#8203;</span>'}</div>` +
  `<input class="MuiSelect-nativeInput" tabindex="-1" aria-hidden="true" value="${value}"><svg class="MuiSvgIcon-root MuiSelect-icon" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5z"/></svg>` +
  `<fieldset class="MuiOutlinedInput-notchedOutline"><legend><span>${label}</span></legend></fieldset></div></div>`;
export const date = (id, label, value) => `<div class="MuiFormControl-root MuiTextField-root"><label class="MuiFormLabel-root MuiInputLabel-root MuiInputLabel-outlined MuiInputLabel-shrink" for="${id}">${label}</label>` +
  `<div class="MuiInputBase-root MuiOutlinedInput-root"><input id="${id}" class="MuiInputBase-input MuiOutlinedInput-input" value="${value}">` +
  `<div class="MuiInputAdornment-root"><button type="button" class="MuiButtonBase-root MuiIconButton-root" aria-label="Elegir fecha"><svg class="MuiSvgIcon-root" viewBox="0 0 24 24"><path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2m0 16H5V9h14z"/></svg></button></div>` +
  `<fieldset class="MuiOutlinedInput-notchedOutline"><legend><span>${label}</span></legend></fieldset></div></div>`;
const toggle = label => `<label class="MuiFormControlLabel-root"><span class="MuiSwitch-root"><span class="MuiSwitch-switchBase PrivateSwitchBase-root"><input class="MuiSwitch-input" type="checkbox">` +
  `<span class="MuiSwitch-thumb"></span></span><span class="MuiSwitch-track"></span></span><span class="MuiTypography-root MuiFormControlLabel-label">${label}</span></label>`;
const button = (label, kind = 'contained', disabled = false) => `<button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-${kind}${disabled ? ' Mui-disabled' : ''}"${disabled ? ' disabled' : ''}>${label}</button>`;

const text = (id, label, {value = '', lines = 0, disabled = false, helper = ''} = {}) => {
  const required = label.endsWith('*') ? ' required' : '';
  const kind = disabled ? ' Mui-disabled' : '';
  const control = lines
    ? `<textarea id="${id}" class="MuiInputBase-input MuiOutlinedInput-input" style="height:${lines * 19}px"${required}>${value}</textarea>
       <textarea class="MuiInputBase-input MuiOutlinedInput-input" aria-hidden="true" tabindex="-1" style="position:absolute;height:0;visibility:hidden"></textarea>`
    : `<input id="${id}" class="MuiInputBase-input MuiOutlinedInput-input${kind}" value="${value}"${required}${disabled ? ' disabled' : ''}>`;
  const note = helper ? `<p class="MuiFormHelperText-root">${helper}</p>` : '';
  return `<div class="MuiFormControl-root MuiTextField-root"><label for="${id}" class="MuiFormLabel-root MuiInputLabel-root MuiInputLabel-outlined${value ? ' MuiInputLabel-shrink' : ''}">${label}</label>
    <div class="MuiInputBase-root MuiOutlinedInput-root${lines ? ' MuiInputBase-multiline' : ''}${kind}">${control}
    <fieldset class="MuiOutlinedInput-notchedOutline"><legend><span>${label}</span></legend></fieldset></div>${note}</div>`;
};
const dischargeRow = (field, tool = '') => `<div class="MuiGrid-root MuiGrid-item MuiGrid-grid-xs-12 MuiGrid-grid-md-10 discharge-field">
  <div class="MuiGrid-root MuiGrid-container"><div class="MuiGrid-root MuiGrid-item MuiGrid-grid-xs-11 MuiGrid-grid-md-11">${field}</div>
    ${tool ? `<div class="MuiGrid-root MuiGrid-item MuiGrid-grid-xs-1 MuiGrid-grid-md-1">${tool}</div>` : ''}</div></div>`;
const sketch = `<div class="MuiGrid-root MuiGrid-container">
  ${dischargeRow(select('reason', 'Motivo de alta *'))}${dischargeRow(select('destination', 'Destino *'))}
  <div class="MuiGrid-root MuiGrid-item discharge-field"><div class="MuiGrid-root MuiGrid-container">
    <label class="MuiFormLabel-root">Traslado en ambulancia*</label>${toggle('Traslado en ambulancia*')}</div></div></div>`;
const treatment = `<div class="MuiGrid-root MuiGrid-container">
  ${dischargeRow(text('admission', 'Diagnóstico de ingreso', {value:'Diagnóstico de prueba al ingreso', disabled:true}))}
  ${dischargeRow(select('diagnosis', 'Diagnóstico de alta*', 'Diagnóstico de prueba al alta'))}
  ${dischargeRow(text('associated', 'Diagnósticos asociados*', {lines:1}))}
  ${dischargeRow(text('evolution', 'Evolución*', {lines:3, value:'Informe ficticio de la hospitalización.\nSegunda línea de ejemplo.\nTercera línea de ejemplo.'}))}
  ${dischargeRow(text('examination', 'Tratamiento/Examen*', {lines:1}))}
  ${dischargeRow(text('drugs', 'Fármacos relevantes en la hospitalización*', {lines:1}))}
  ${dischargeRow(text('complications', 'Complicaciones*', {lines:1}))}
  ${dischargeRow(text('instructions', 'Indicaciones al alta*', {lines:1}))}</div>`;
const rxTriangle = days => `<div class="MuiBox-root fixture-rx-tri"><svg class="MuiSvgIcon-root" data-testid="ChangeHistoryRoundedIcon" viewBox="0 0 24 24"><path d="M12 7.77 18.39 18H5.61zM12 4 2 20h20z"/></svg><div class="MuiBox-root"><span class="MuiTypography-root MuiTypography-caption">${days}</span></div></div>`;
const rxDrugRow = (days, drug, posology, note, hasMore = false) => `<tr>
  <td class="MuiTableCell-root">${rxTriangle(days)}</td>
  <td class="MuiTableCell-root"><div class="MuiStack-root"><span class="MuiTypography-root MuiTypography-caption">${drug}</span><div class="MuiStack-root"><div class="MuiChip-root fixture-alta-chip"><span class="MuiChip-label">Alta</span></div></div></div></td>
  <td class="MuiTableCell-root"><div class="MuiBox-root"><span class="MuiTypography-root MuiTypography-caption">${posology}</span>${hasMore ? '<div class="MuiBox-root"><button type="button" class="MuiButtonBase-root MuiButton-root MuiButton-text">LEER MÁS</button></div>' : ''}</div></td>
  <td class="MuiTableCell-root"><span class="MuiTypography-root MuiTypography-caption">${note}</span></td>
  <td class="MuiTableCell-root"><button type="button" class="MuiIconButton-root" aria-label="Más opciones"><svg class="MuiSvgIcon-root" data-testid="MoreVertIcon" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg></button></td></tr>`;
const rxDrugsTable = `<div class="MuiTableContainer-root"><table class="MuiTable-root"><thead><tr>
  <th class="MuiTableCell-root"><p class="MuiTypography-root">Tiempo</p></th>
  <th class="MuiTableCell-root"><p class="MuiTypography-root">Indication</p></th>
  <th class="MuiTableCell-root"><p class="MuiTypography-root">Posología</p></th>
  <th class="MuiTableCell-root"><p class="MuiTypography-root">Indicaciones</p></th>
  <th class="MuiTableCell-root"><p class="MuiTypography-root">Acciones</p></th></tr></thead><tbody>
  ${rxDrugRow('0', 'Ibuprofeno 400 mg Comprimidos', '1 Comprimido cada 8 Horas por 5 días - O...', 'Con alimentos', true)}
  ${rxDrugRow('1', 'Omeprazol 20 mg Cápsulas', '1 Cápsula cada 24 Horas por 5 días - Oral', 'En ayunas')}</tbody></table></div>`;
const prescriptions = `<div class="MuiGrid-root MuiGrid-container discharge-prescriptions">
  <div class="MuiGrid-root MuiGrid-item MuiGrid-container MuiGrid-grid-md-10"><h6 class="MuiTypography-root MuiTypography-h6">Receta de alta</h6>${button('Generar receta de alta')}</div>
  <div class="MuiGrid-root MuiGrid-item MuiGrid-grid-md-10"><section>
    <div class="MuiPaper-root MuiCard-root"><div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Fármacos</span></div></div>
    <div class="MuiCardContent-root">${rxDrugsTable}</div></div></section></div>
  ${['Producto no Farmacológico', 'Indicaciones Libres'].map(title => `<div class="MuiGrid-root MuiGrid-item MuiGrid-grid-md-10"><section>
    <div class="MuiPaper-root MuiCard-root"><div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">${title}</span></div></div>
    <div class="MuiCardContent-root"><p class="MuiTypography-root MuiTypography-body2">Sin registros</p></div></div></section></div>`).join('')}</div>`;
const discharge = active => `<div class="MuiStack-root"><div class="MuiBox-root"><h6 class="MuiTypography-root MuiTypography-h6">Alta</h6>
  <div class="MuiBox-root"><form class="MuiPaper-root MuiCard-root steps"><div class="MuiStepper-root MuiStepper-horizontal">${['Destino', 'Tratamiento', 'Próximo control'].map((step, at) => {
    const state = at === active ? ' Mui-active' : at < active ? ' Mui-completed' : '';
    return `<div class="MuiStep-root"><span class="MuiStepLabel-root"><span class="MuiStepLabel-iconContainer"><svg aria-hidden="true" class="MuiSvgIcon-root MuiStepIcon-root${state}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12"/><text x="12" y="16" text-anchor="middle" fill="white" font-size="12">${at + 1}</text></svg></span>
      <span class="MuiStepLabel-labelContainer"><span class="MuiStepLabel-label${state}">${step}</span></span></span></div>${at < 2 ? '<div class="MuiStepConnector-root"><span class="MuiStepConnector-line"></span></div>' : ''}`;
  }).join('')}</div></form>
  <div class="MuiPaper-root MuiCard-root step"><form class="MuiBox-root">${active ? treatment : sketch}
  <div class="MuiBox-root actions">${active === 0 ? button('Continuar', 'contained', true) : button('Descartar', 'text')}</div></form>
  ${active === 1 ? prescriptions : ''}</div>
  ${active ? `<div class="MuiBox-root actions">${button('Volver')}<div class="MuiBox-root"></div>${button('Continuar', 'contained', true)}</div>` : ''}</div></div></div>`;

export const dischargeDialog = (lastTab = 'Indicaciones Libres', { nested = false } = {}) => {
  const fields = `
      <div class="MuiStack-root fixture-rx-row">${select('type', 'Tipo de prescripción', 'Estándar')}${toggle('Todos')}</div>
      ${text('drug', 'Medicamento *')}
      <div class="MuiStack-root fixture-rx-row">${text('duration', 'Por *', {helper:'Días · 0/2'})}${toggle('Permanente')}</div>
      ${toggle('Medicamento externo al hospital')}
      ${text('comments', 'Indicaciones específicas', {lines:1, helper:'0/4000'})}`;
  const formBody = nested ? `<div class="MuiStack-root fixture-rx-fields">${fields}</div>` : fields;
  return `<div class="MuiDialog-root MuiModal-root fixture-rx">
  <div class="MuiDialog-container"><div class="MuiPaper-root MuiDialog-paper MuiDialog-paperScrollPaper MuiDialog-paperWidthMd" role="dialog" aria-labelledby="form-dialog-title">
  <div class="MuiStack-root fixture-rx-head"><h2 class="MuiDialogTitle-root MuiTypography-root" id="form-dialog-title">Indicaciones - Fármacos</h2><div class="MuiStack-root">
    ${['Minimizar','Maximizar','Cerrar'].map((name, index) => `<button type="button" class="MuiIconButton-root" aria-label="${name}"${index === 1 ? ' disabled' : ''}>${['−','□','×'][index]}</button>`).join('')}</div></div>
  <hr class="MuiDivider-root"><div class="MuiDialogContent-root"><div class="MuiStack-root">
    <div class="MuiStack-root"><p class="MuiTypography-root fixture-rx-updated">Última actualización 02/12/2026</p><form class="MuiStack-root fixture-rx-row">
      ${text('weight', 'Peso[kg]', {value:'74', disabled:true})}${text('height', 'Talla[cms]', {value:'168', disabled:true})}
      <p class="MuiTypography-root">IMC: 26,2</p>
      <button type="button" class="MuiIconButton-root" aria-label="Editar antropometría"><svg class="MuiSvgIcon-root" data-testid="EditIcon" viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75z"/></svg></button></form></div>
    <div class="MuiTabs-root"><div class="MuiTabs-scroller MuiTabs-fixed"><div class="MuiTabs-flexContainer" role="tablist">
    ${['Medicamento','Dilución',lastTab].map((tab, index) => `<button class="MuiTab-root${index ? '' : ' Mui-selected'}" role="tab" aria-selected="${!index}">${tab}</button>`).join('')}</div></div></div>
    <div class="MuiStack-root"><form class="MuiStack-root fixture-rx-fields">${formBody}
      <div class="MuiBox-root actions">${button('Agregar', 'contained', true)}</div></form></div>
  </div></div></div></div></div>`;
};

export const dischargeSecondaryDialog = () => `<div class="MuiDialog-root MuiModal-root fixture-rx fixture-secondary">
  <div class="MuiBackdrop-root" aria-hidden="true"></div>
  <div class="MuiDialog-container"><div class="MuiPaper-root MuiDialog-paper MuiDialog-paperScrollPaper MuiDialog-paperWidthSm" role="dialog" aria-labelledby="nopharma-title">
  <h2 class="MuiDialogTitle-root MuiTypography-root fixture-rx-head" id="nopharma-title">Producto no Farmacológico</h2>
  <button type="button" class="MuiIconButton-root" aria-label="Cerrar">×</button>
  <div class="MuiDialogContent-root"><form class="MuiStack-root fixture-rx-fields">
    ${select('nopharma-kind', 'Tipo de producto', 'Insumo médico')}
    ${text('nopharma-qty', 'Cantidad *', {value:'2'})}
    ${toggle('Entrega domiciliaria')}
    ${text('nopharma-note', 'Indicaciones', {lines:1, helper:'0/500'})}
  </form></div>
  <div class="MuiDialogActions-root">${button('CANCELAR', 'text')}${button('GUARDAR', 'contained')}</div>
  </div></div></div>`;

export const dischargeAutocompletePopper = () => `<div class="MuiPopper-root MuiAutocomplete-popper fixture-rx-popper" role="presentation">
  <div class="MuiPaper-root MuiAutocomplete-paper"><ul class="MuiAutocomplete-listbox" role="listbox">
    <li class="MuiAutocomplete-option" role="option" aria-selected="true">Ibuprofeno 400 mg Comprimidos</li>
    <li class="MuiAutocomplete-option" role="option" aria-selected="false">Paracetamol 500 mg Comprimidos</li>
  </ul></div></div>`;

const hours = [['01:00', 1], ['05:00', 2], ['08:00', 2]];
const execution = `<div class="MuiStack-root"><div class="MuiGrid-root MuiGrid-container execution">
  <div class="MuiGrid-root MuiGrid-item filters"><div class="MuiPaper-root"><div class="MuiPaper-root"><form class="MuiStack-root">
    <h6 class="MuiTypography-root MuiTypography-h6">Filtros</h6>${button('Ejecución SOS')}<p class="MuiTypography-root">Rango de fechas</p>
    ${date('sent', 'Fecha de envío', '27/11/2026 00:00')}${date('end', 'Fecha de término', '27/11/2026 23:59')}<p class="MuiTypography-root">Datos</p>
    ${select('station', 'Estación de enfermería', 'Todas')}${select('department', 'Departamento', 'Todos')}${select('entry', 'Tipo de entrada', 'Todos')}${select('state', 'Estado', 'Pendiente')}
    ${button('Buscar')}${button('Reiniciar', 'text')}</form></div></div></div>
  <div class="MuiGrid-root MuiGrid-item list"><div class="MuiStack-root">${hours.map(([hour, rows], at) => `<div class="MuiBox-root">${at ? '' : '<p class="MuiTypography-root">Hoy, 27 de noviembre</p>'}
    <div class="MuiPaper-root MuiCard-root"><div class="MuiStack-root head"><p class="MuiTypography-root">${hour}</p><button type="button" class="MuiButtonBase-root MuiIconButton-root" aria-label="Imprimir">` +
    `<svg class="MuiSvgIcon-root" data-testid="PrintRoundedIcon" viewBox="0 0 24 24"><path d="M19 8H5a3 3 0 0 0-3 3v4a2 2 0 0 0 2 2h2v2a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-2h2a2 2 0 0 0 2-2v-4a3 3 0 0 0-3-3m-4 11H9a1 1 0 0 1-1-1v-4h8v4a1 1 0 0 1-1 1M17 3H7v3h10z"/></svg></button></div>
    <div class="MuiCardContent-root"><table class="MuiTable-root"><thead><tr>${checkbox('th')}${['Ubicación', 'Paciente', 'Indicación', 'Observación en', 'Indicación específica', 'Dosis Aplic.', 'Comentarios'].map(label =>
      `<th class="MuiTableCell-root MuiTableCell-head">${label}</th>`).join('')}</tr></thead>
    <tbody>${Array.from({length:rows}, (_, row) => `<tr>${checkbox('td')}<td class="MuiTableCell-root"><div class="MuiStack-root"><span class="MuiTypography-root">Sala ficticia</span><span class="MuiTypography-root">Cama ${row + 1}</span></div></td>` +
      `<td class="MuiTableCell-root"><span class="MuiTypography-root">Paciente de prueba</span></td><td class="MuiTableCell-root"><span class="MuiTypography-root">Control de signos vitales de prueba</span></td>` +
      `<td class="MuiTableCell-root"><span class="MuiTypography-root">${hour}</span></td><td class="MuiTableCell-root"><span class="MuiTypography-root">Registrar en la hoja</span></td>` +
      `<td class="MuiTableCell-root"><span class="MuiTypography-root">1</span></td><td class="MuiTableCell-root"><div class="MuiFormControl-root MuiTextField-root"><label class="MuiFormLabel-root MuiInputLabel-root MuiInputLabel-outlined" for="c${at}${row}">Comentario</label>` +
      `<div class="MuiInputBase-root MuiOutlinedInput-root"><input id="c${at}${row}" class="MuiInputBase-input MuiOutlinedInput-input"><fieldset class="MuiOutlinedInput-notchedOutline"><legend><span>Comentario</span></legend></fieldset></div></div></td></tr>`).join('')}</tbody></table></div></div></div>`).join('')}
  </div></div></div></div>`;

const antecedents = `<div class="MuiStack-root">
  <div class="MuiPaper-root MuiCard-root">
    <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><span class="MuiCardHeader-title">Antecedentes mórbidos</span>
      <span class="MuiCardHeader-subheader">Actualizado hoy · 08:30</span></div>
      <div class="MuiCardHeader-action">${button('Agregar', 'outlined')}</div></div>
    <div class="MuiCardContent-root"><table class="MuiTable-root"><thead><tr><th>Patología</th><th>Estado</th><th>Observación</th></tr></thead>
      <tbody><tr><td>Hipertensión arterial crónica</td><td><div class="MuiChip-root"><span class="MuiChip-label">En control</span></div></td><td>Tratamiento regular con losartán 50 mg</td></tr>
      <tr><td>Hipotiroidismo</td><td><div class="MuiChip-root"><span class="MuiChip-label">Vigente</span></div></td><td>Levotiroxina 50 mcg al día</td></tr></tbody></table></div>
  </div>
  <div class="MuiPaper-root MuiCard-root">
    <div class="MuiCardHeader-root"><div class="MuiCardHeader-content"><h6 class="MuiTypography-root MuiTypography-h6">Antecedentes quirúrgicos</h6></div></div>
    <div class="MuiCardContent-root"><p class="MuiTypography-root MuiTypography-body2">No presenta antecedentes quirúrgicos registrados</p></div>
  </div></div>`;

const tabsOf = {
  antecedents:[['summary','Resumen'],['antecedents','Antecedentes'],['care-plan','Plan de tratamiento'],['history','Historial'],['discharge','Alta']],
  discharge:[['summary','Resumen'],['antecedents','Antecedentes'],['care-plan','Plan de tratamiento'],['history','Historial'],['discharge','Alta']],
  'care-plan-execute':[['summary','Resumen'],['care-plan','Plan de tratamiento'],['care-plan-execute','Ejecución de cuidados'],['history','Historial']],
};

/** The page of one view: `discharge` (ficha médica) or `care-plan-execute` (ficha de Gestión de cuidados). */
export const otherViewPage = (view, {step = 0} = {}) => `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  *{box-sizing:border-box}body{margin:0;background:#eff1f0;color:rgba(0,0,0,.87);font:16px/1.5 Arial,sans-serif}
  .banner{background:#218b80;color:white;padding:15px 24px;font-size:16px;font-weight:600}
  .MuiAppBar-root{position:sticky;top:0;z-index:20;background:white}
  .MuiTabs-root [role=tablist]{display:flex;gap:8px;align-items:center}.MuiTabs-root button{background:none;border:0;font:inherit;font-size:13px;padding:10px 12px;cursor:pointer}
  main{padding:16px 44px}.MuiStack-root{display:flex;flex-direction:column}
  h6{margin:0 0 16px;font-size:20px;font-weight:500;line-height:1.6}
  .MuiPaper-root.MuiCard-root,.filters>.MuiPaper-root{border-radius:12px;background:white}
  .steps{padding:16px;margin-bottom:16px}.MuiStepper-root{display:flex;align-items:center}.MuiStep-root{padding:0 8px}.MuiStepLabel-root{display:flex;align-items:center;gap:8px;font-size:14px}
  .MuiStepIcon-root{width:24px;height:24px;fill:#9e9e9e}.MuiStepIcon-root.Mui-active{fill:#218b80}.MuiStepLabel-label.Mui-active{font-weight:500}.MuiStepConnector-root{flex:1;border-top:1px solid #bdbdbd}
  .step{padding:64px 32px}.MuiGrid-container{display:flex;flex-wrap:wrap}.half{width:50%;padding:24px 0 0 16px}.whole{width:100%;padding:24px 0 0 16px}.whole>.MuiGrid-container{align-items:center;gap:16px}
  .discharge-field,.discharge-prescriptions>.MuiGrid-item{width:83.33%;max-width:83.33%;padding:24px 0 0 16px}
  .discharge-field>.MuiGrid-container{align-items:center;gap:16px}.discharge-field>.MuiGrid-container>.MuiGrid-item{width:91.66%}
  .MuiCardHeader-root,.MuiCardContent-root{padding:16px}
  .MuiFormControl-root{position:relative;display:inline-flex;flex-direction:column;width:100%}
  .MuiInputLabel-root{position:absolute;left:0;top:0;transform:translate(14px,16px);color:rgba(0,0,0,.6);font-size:16px;line-height:1.4375em;pointer-events:none;transform-origin:top left}
  .MuiInputLabel-shrink{transform:translate(14px,-9px) scale(.75)}
  .MuiOutlinedInput-root{position:relative;display:flex;align-items:center;border-radius:4px}.MuiOutlinedInput-input,.MuiSelect-select{flex:1;min-height:1.4375em;padding:16.5px 14px;border:0;font:inherit;background:none}
  .MuiInputBase-multiline{padding:9px 14px}.MuiInputBase-multiline textarea{width:100%;padding:0;resize:none}
  .MuiSelect-nativeInput{position:absolute;bottom:0;left:0;width:100%;opacity:0;pointer-events:none}.MuiSelect-icon{position:absolute;right:7px;width:24px;height:24px;fill:rgba(0,0,0,.54)}
  .MuiOutlinedInput-notchedOutline{position:absolute;inset:-5px 0 0;margin:0;padding:0 8px;border:1px solid rgba(0,0,0,.23);border-radius:inherit;pointer-events:none}
  .MuiOutlinedInput-notchedOutline legend{visibility:hidden;max-width:.01px;height:11px;padding:0;font-size:.75em;white-space:nowrap}.MuiOutlinedInput-notchedOutline legend>span{padding:0 5px}
  .MuiInputLabel-shrink+.MuiOutlinedInput-root legend{max-width:100%}.MuiFormLabel-root:not(.MuiInputLabel-root){font-size:16px;color:rgba(0,0,0,.6)}
  .MuiInputAdornment-root{margin-right:8px}.MuiIconButton-root{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:8px;border:0;border-radius:50%;background:none;color:rgba(0,0,0,.54)}
  .MuiIconButton-root svg,.MuiCheckbox-root svg{width:24px;height:24px;fill:currentColor}
  .MuiFormControlLabel-root{display:inline-flex;align-items:center;margin-left:-11px}.MuiFormControlLabel-label{font-size:16px}
  .MuiSwitch-root{position:relative;display:inline-flex;width:58px;height:38px;padding:12px}.MuiSwitch-track{flex:1;border-radius:7px;background:#a7afac}
  .MuiSwitch-switchBase{position:absolute;top:0;left:0;padding:9px}.MuiSwitch-thumb{display:block;width:20px;height:20px;border-radius:50%;background:white;box-shadow:0 1px 3px rgba(0,0,0,.4)}
  .MuiSwitch-input{position:absolute;top:0;left:-100%;width:300%;height:100%;margin:0;opacity:0}
  .MuiButton-root{min-width:64px;padding:6px 16px;border:0;border-radius:6px;font:500 14px/1.75 Arial,sans-serif;text-transform:uppercase;cursor:pointer}
  .MuiButton-contained{background:#e8743b;color:white;box-shadow:0 3px 1px -2px rgba(0,0,0,.2)}.MuiButton-contained.Mui-disabled{background:rgba(0,0,0,.12);color:rgba(0,0,0,.26);box-shadow:none}
  .MuiButton-text{background:none;color:#218b80}.actions{display:flex;justify-content:flex-end;margin-top:24px}
  .fixture-rx{position:fixed;inset:0;z-index:30;background:rgba(0,0,0,.4)}
  .fixture-rx .MuiDialog-container{display:flex;align-items:center;justify-content:center;height:100%}
  .fixture-rx .MuiDialog-paper{position:relative;display:flex;flex-direction:column;width:900px;margin:32px;max-height:calc(100% - 64px);overflow:auto;background:white}
  .fixture-rx .fixture-rx-head{background:#f5f5f5}
  .fixture-rx .fixture-rx-updated{text-align:right;font-size:14px}
  .fixture-rx .MuiDialogTitle-root{margin:0;font-size:20px}.fixture-rx hr{width:100%;margin:0;border:0;border-top:1px solid #ddd}
  .fixture-rx .MuiDialogContent-root{padding:24px;overflow:auto}.fixture-rx p{margin:0 0 8px}
  .fixture-rx .MuiDialogActions-root{display:flex;justify-content:flex-end;gap:8px;padding:12px 24px}
  .fixture-rx .fixture-rx-row{flex-direction:row;flex-wrap:wrap;align-items:center;gap:12px}.fixture-rx-row .MuiFormControl-root{flex:1 1 8rem}
  .fixture-rx .MuiTabs-flexContainer{display:flex}.fixture-rx .MuiTab-root{border:0;background:none;font:inherit;min-height:48px;text-transform:uppercase}
  .fixture-rx .MuiTab-root.Mui-selected{border-bottom:2px solid #218b80}.fixture-rx .fixture-rx-fields{gap:12px}
  .fixture-rx-popper{position:fixed;inset-block-start:120px;inset-inline-start:120px;z-index:40}
  .fixture-rx-popper .MuiAutocomplete-listbox{list-style:none;margin:0;padding:8px 0}
  .fixture-rx-popper .MuiAutocomplete-option{display:flex;align-items:center;min-height:40px;padding:6px 16px;font-size:16px}
  .fixture-rx-tri{position:relative;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px}
  .fixture-rx-tri svg{width:40px;height:40px;fill:#616161}
  .fixture-alta-chip{display:inline-flex;align-items:center;height:28px;border-radius:16px;background:#218b80;color:white;padding:0 10px;font-size:13px}
  .execution{gap:16px;flex-wrap:nowrap}.filters{flex:0 0 283px}.list{flex:1;min-width:0}.filters form{gap:16px;padding:16px}.filters p{margin:0}
  .list>.MuiStack-root{gap:16px}.list p{margin:0 0 8px}.head{flex-direction:row;align-items:center;justify-content:space-between;padding:8px 16px}.head p{margin:0;color:rgb(128,128,128);font-size:14px}
  table{width:100%;border-collapse:collapse}th,td{padding:16px 0 16px 4px;border-bottom:1px solid #e0e0e0;font-size:14px;text-align:left}th{font-weight:500}
  .MuiTableCell-paddingCheckbox{width:46px}.MuiCheckbox-root{position:relative;display:inline-flex;padding:9px;color:rgba(0,0,0,.6)}.MuiCheckbox-root input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0}
  td .MuiTextField-root{min-width:160px}
</style><header class="banner">Ficha de hospitalizados</header>
<div class="MuiAppBar-root"><div class="MuiTabs-root"><div class="MuiTabs-scroller"><div role="tablist">${tabsOf[view].map(([id, label]) =>
  `<button role="tab" id="encounter-event-tab-${id}" aria-selected="${id === view}">${label}</button>`).join('')}</div></div></div></div>
<main class="MuiBox-root">${view === 'discharge' ? discharge(step) : view === 'antecedents' ? antecedents : execution}</main></html>`;

// The saved summary draws the bar in main, then a separate MUI dialog portal when Terminar is pressed.
const signatureButton = (label, type, variant = 'text') =>
  `<button type="${type}" class="MuiButtonBase-root MuiButton-root MuiButton-${variant} MuiButton-sizeSmall">${label}</button>`;

export const signaturePatient = {name:'María Elena Ejemplo Soto', diagnosis:'Motivo de ingreso de prueba'};
export const signaturePatientBar = `<div class="MuiToolbar-root"><div class="MuiStack-root">
  <div class="MuiStack-root"><p class="MuiTypography-root MuiTypography-noWrap">${signaturePatient.name}</p></div>
  <div class="MuiStack-root"><span class="MuiTypography-root MuiTypography-caption">Diagnóstico</span>
    <span class="MuiTypography-root MuiTypography-caption MuiTypography-noWrap">: ${signaturePatient.diagnosis}</span></div>
</div></div>`;

export const signingLabel = '<span class="MuiCircularProgress-root" role="progressbar">' +
  '<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">' +
  '<circle class="MuiCircularProgress-circle" cx="8" cy="8" r="6" fill="none" stroke="currentColor" ' +
  'stroke-width="1.5" stroke-dasharray="30 12"/></svg></span>Firmando';

export const pendingChangesBar = (question = '¿Desea confirmar los cambios ingresados?') => `
  <div class="MuiSnackbar-root MuiSnackbar-anchorOriginBottomLeft fixture-pending" role="presentation">
    <div class="MuiPaper-root MuiSnackbarContent-root" role="alert">
      <div class="MuiSnackbarContent-message">${question}</div>
      <div class="MuiSnackbarContent-action"><div class="MuiStack-root">
        ${signatureButton('Descartar', 'button')}${signatureButton('Terminar', 'button')}
      </div></div>
    </div>
  </div>`;

export const unchangedSections = ['Observaciones de entrega de turno', 'Instrumentos de evaluación', 'Examen físico', 'Signos vitales',
  'Indicaciones (Reposo)', 'Indicaciones (Régimen)', 'Alertas', 'Indicaciones (Medicamento)', 'Indicaciones (Diluciones)',
  'Indicaciones (Productos no Farmacológicos)', 'Indicaciones (Indicación Libre)', 'Procedimientos', 'Diagnóstico', 'Solicitud interconsulta',
  'Órdenes de atención', 'Solicitud de examen', 'Respuesta de interconsulta', 'RAM', 'Alergias', 'Solicitudes de intervención quirúrgica',
  'Prestaciones', 'Ingresos y Egresos', 'Examen Gíneco Obstétrico', 'Dispositivos invasivos', 'Alta de enfermería', 'Eventos Adversos'];

const signatureGroup = (label, entries) => `<div class="MuiGrid-root MuiGrid-container MuiGrid-grid-xs-12">
  <div class="MuiGrid-root MuiGrid-grid-xs-3">${label}</div><div class="MuiGrid-root MuiGrid-grid-xs-9">
    ${entries.map(name => `<p class="MuiTypography-root MuiTypography-body1">${name}</p>`).join('')}
  </div></div>`;

export const signatureReview = ({modified = ['Evolución'], unchanged = unchangedSections} = {}) => `
  <div class="MuiDialog-root MuiModal-root fixture-signature" role="presentation">
    <div class="MuiBackdrop-root" aria-hidden="true"></div>
    <div class="MuiDialog-container MuiDialog-scrollPaper" role="presentation">
      <div class="MuiPaper-root MuiDialog-paper MuiDialog-paperScrollPaper MuiDialog-paperFullWidth"
        role="dialog" tabindex="-1" aria-labelledby="fixture-native-dialog-id">
        <div class="MuiStack-root fixture-signature-header">
          <h6 class="MuiTypography-root MuiTypography-h6">Confirmar firma</h6>
          <p class="MuiTypography-root MuiTypography-body1">Fecha y hora: 15-04-2026, 09:12:35</p>
        </div>
        <div class="MuiDialogContent-root">
          ${signatureGroup('Modificaste:', modified)}${signatureGroup('Mantuviste:', unchanged)}
        </div>
        <div class="MuiStack-root fixture-signature-footer"><div class="MuiStack-root">
          ${signatureButton('Volver', 'reset')}${signatureButton('Firmar', 'submit', 'contained')}
        </div></div>
      </div>
    </div>
  </div>`;

export const nativeConfirmationStyle = `
  .fixture-pending {position:fixed;bottom:24px;left:24px;z-index:1400}
  .fixture-pending .MuiSnackbarContent-root {display:flex;align-items:center;min-width:288px;padding:6px 16px;
    color:#212121;background:#fff;box-shadow:0 5px 12px rgb(0 0 0 / 24%);border-radius:8px}
  .MuiSnackbarContent-message {padding:8px 0;font-size:14px;line-height:1.43}
  .MuiSnackbarContent-action {padding-left:16px;margin-left:auto;margin-right:-8px}
  .MuiSnackbarContent-action > .MuiStack-root {flex-direction:row;gap:8px}
  .fixture-pending button:first-child {color:#bf310f}
  .fixture-signature {position:fixed;inset:0;z-index:1300}
  .fixture-signature .MuiBackdrop-root {position:absolute;inset:0;background:rgb(0 0 0 / 50%)}
  .fixture-signature .MuiDialog-container {position:relative;display:flex;align-items:center;justify-content:center;height:100%}
  .fixture-signature .MuiDialog-paper {display:flex;flex-direction:column;width:calc(100% - 64px);max-width:600px;
    max-height:calc(100% - 64px);margin:32px;overflow:auto;background:white;border-radius:12px;outline:0;box-shadow:0 12px 26px rgb(0 0 0 / 24%)}
  .fixture-signature-header {padding:24px}
  .fixture-signature h6 {margin:0}
  .fixture-signature .MuiDialogContent-root {flex:1 1 auto;overflow:auto;padding:20px 24px}
  .fixture-signature .MuiGrid-container + .MuiGrid-container {margin-top:16px}
  .MuiGrid-grid-xs-3 {width:25%;max-width:25%}
  .MuiGrid-grid-xs-9 {width:75%;max-width:75%}
  .fixture-signature-footer {padding:8px 24px 24px}
  .fixture-signature-footer > .MuiStack-root {flex-direction:row;justify-content:flex-end;gap:8px}
`;
