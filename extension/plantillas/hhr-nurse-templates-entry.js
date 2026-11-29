/** Starts the nursing templates in this copy of the extension; a newer copy takes them over on its own. */
(() => {
  'use strict';
  if (globalThis.HhrNurseTemplatesPicker && document.body) globalThis.HhrNurseTemplatesPicker.create();
  else addEventListener('DOMContentLoaded', () => globalThis.HhrNurseTemplatesPicker?.create(), { once: true });
})();
