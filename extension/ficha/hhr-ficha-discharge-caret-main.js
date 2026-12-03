/**
 * Keeps the caret in place when Eloísa's Alta form programmatically re-syncs
 * a focused text field's value after a pause in typing (MAIN world, document_start).
 *
 * Scoped strictly to editable text fields inside the active Alta view, and
 * completely inactive when «Eloísa original» is enabled.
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

  const inActiveDischarge = el => {
    const theme = document.documentElement?.dataset?.hhrFichaTheme;
    if (theme === 'off') return false;
    if (el.closest?.('main[data-hhr-ficha-view="discharge"]')) return true;
    return Boolean(
      theme &&
      el.closest?.('main') &&
      document.getElementById('encounter-event-tab-discharge')?.getAttribute('aria-selected') === 'true'
    );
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
        if (this !== document.activeElement || !isEditableField(this) || !inActiveDischarge(this)) {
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

  if (typeof HTMLTextAreaElement !== 'undefined') patchValueSetter(HTMLTextAreaElement.prototype);
  if (typeof HTMLInputElement !== 'undefined') patchValueSetter(HTMLInputElement.prototype);

  globalThis.HhrFichaDischargeCaretMain = Object.freeze({ mapCaret });
})();
