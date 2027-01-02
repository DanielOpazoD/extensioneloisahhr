/**
 * Keeps the caret in place when Eloísa programmatically re-syncs a focused text field's
 * value after a pause in typing (MAIN world, document_start; DEC-074, DEC-079).
 *
 * Scoped to Alta, clinical editor dialogs (Evolución, Enmendar, Interconsulta, Quirúrgica, etc.),
 * and Resumen inline entry fields (Alertas / Entrega de turno). Completely inactive in «Eloísa original».
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaDischargeCaretMain) return;

  const TEXT_INPUT_TYPE = /^(?:text|search|tel|url|password)$/i;

  const isEditableField = el => {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.getAttribute?.('aria-hidden') === 'true' || el.dataset?.hhrDraftApplying === '1') return false;
    if (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) return true;
    return typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement &&
      TEXT_INPUT_TYPE.test(el.type || 'text');
  };

  const isDischargeTabSelected = () => {
    const byId = document.getElementById('encounter-event-tab-discharge');
    if (byId) return byId.getAttribute('aria-selected') === 'true';
    return [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
      .some(tab => /^\s*alta\s*$/i.test(String(tab.textContent || '')));
  };

  const inProtectedEditor = el => {
    const theme = document.documentElement?.dataset?.hhrFichaTheme;
    if (!theme || theme === 'off') return false;
    if (el.closest?.('main[data-hhr-ficha-view="discharge"]')) return true;
    if (el.closest?.('.MuiDialog-paper, #alertEntrySection, #shiftChangeEntrySection')) return true;
    return Boolean(el.closest?.('main') && isDischargeTabSelected());
  };

  function mapCaret(prevValue, nextValue, prevStart, prevEnd) {
    if (nextValue === prevValue) return [prevStart, prevEnd];
    const len = nextValue.length;
    if (!len) return [0, 0];
    if (nextValue.slice(0, prevStart) === prevValue.slice(0, prevStart)) {
      return [Math.min(prevStart, len), Math.min(prevEnd, len)];
    }
    const tail = prevValue.slice(prevEnd);
    if (tail && nextValue.endsWith(tail)) {
      const end = Math.max(0, len - tail.length);
      const start = Math.max(0, end - Math.max(0, prevEnd - prevStart));
      return [start, end];
    }
    return [Math.min(prevStart, len), Math.min(prevEnd, len)];
  }

  function patchValueSetter(Proto) {
    const desc = Proto && Object.getOwnPropertyDescriptor(Proto, 'value');
    if (!desc || typeof desc.get !== 'function' || typeof desc.set !== 'function' || !desc.configurable) return;
    const { get: nativeGet, set: nativeSet } = desc;
    Object.defineProperty(Proto, 'value', {
      configurable: true,
      enumerable: desc.enumerable,
      get() { return nativeGet.call(this); },
      set(next) {
        if (this !== document.activeElement || !isEditableField(this) || !inProtectedEditor(this)) {
          nativeSet.call(this, next);
          return;
        }
        let prevValue = '';
        let prevStart = null;
        let prevEnd = null;
        let prevDir = 'none';
        let prevScrollTop = 0;
        let preserve = false;
        try {
          prevValue = nativeGet.call(this);
          prevStart = this.selectionStart;
          prevEnd = this.selectionEnd;
          prevDir = this.selectionDirection || 'none';
          prevScrollTop = this.scrollTop || 0;
          preserve = typeof prevStart === 'number' && typeof prevEnd === 'number' &&
            (prevStart < prevValue.length || prevEnd < prevValue.length);
        } catch {
          preserve = false;
        }
        nativeSet.call(this, next);
        if (!preserve || this !== document.activeElement) return;
        try {
          const actual = nativeGet.call(this);
          if (!actual.length) return;
          const [start, end] = mapCaret(prevValue, actual, prevStart, prevEnd);
          if (this.selectionStart !== start || this.selectionEnd !== end) {
            this.setSelectionRange(start, end, prevDir);
          }
          if (this.scrollTop !== prevScrollTop) this.scrollTop = prevScrollTop;
        } catch { /* Detached node or non-selectable input type. */ }
      },
    });
  }

  const policyApi = globalThis.HhrEloisaFeaturePolicy || null;
  const originalOff = policyApi?.isOriginalModeInPage
    ? policyApi.isOriginalModeInPage()
    : (() => {
        try {
          if (globalThis.localStorage?.getItem('hhr-eloisa-original') === '1') return true;
          const c = globalThis.localStorage?.getItem('hhr-ficha-theme-cache-v1');
          return c !== 'compact' && c !== 'balanced' && c !== 'reading';
        } catch { return true; }
      })();
  const allowCaretGuard = !originalOff &&
    (!policyApi || policyApi.isModuleEnabledInPage('chart') || policyApi.isModuleEnabledInPage('evolution'));
  if (allowCaretGuard) {
    if (typeof HTMLTextAreaElement !== 'undefined') patchValueSetter(HTMLTextAreaElement.prototype);
    if (typeof HTMLInputElement !== 'undefined') patchValueSetter(HTMLInputElement.prototype);
  }

  globalThis.HhrFichaDischargeCaretMain = Object.freeze({ mapCaret });
})();
