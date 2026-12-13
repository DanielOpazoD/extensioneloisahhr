/**
 * One way of marking Eloísa's page (owner, 29-11-2026). The view never adds nodes inside React's tree: it gives
 * Eloísa's own nodes attributes, read by its sheets. Every module did that with its own bookkeeping to take them back;
 * this is that bookkeeping, once.
 *
 * A module takes an owner and, on each of its passes, says what it marks now:
 *
 *   const marks = HhrFichaMarks.owner('folds');
 *   marks.begin(); marks.set(title, 'role', 'button'); …; marks.end();
 *
 * What it marked before and does not mark now is given back as it was: removed, or Eloísa's own value restored when
 * the attribute was hers. A value set by someone else since the mark (Eloísa re-rendered it) is left alone.
 * `clear()` gives back all of an owner's marks.
 *
 * Passes: a module that marks on each pass of the view registers it here, and ficha/hhr-ficha-reading-labels.js runs
 * them all once per pass, each on its own: one that fails does not stop the others.
 */
(() => {
  'use strict';
  if (globalThis.HhrFichaMarks) return;

  function owner(name) {
    let previous = new Map();
    let next = null;
    function begin() {
      // A React replacement can interrupt a pass before end(). Keep its writes recoverable.
      if (next) end();
      next = new Map();
    }
    function set(el, attribute, value) {
      if (!next) begin();
      write(next, el, attribute, value);
    }
    // Counters change between scans. Remember their latest value so clear() can restore the original.
    const update = (el, attribute, value) => write(next || previous, el, attribute, value);
    function write(target, el, attribute, value) {
      if (!el) return;
      const prior = target.get(el)?.get(attribute) || previous.get(el)?.get(attribute);
      const current = el.getAttribute(attribute);
      // Eloísa's value before the first mark: kept until the mark goes.
      const original = prior && prior.value === current ? prior.original : current;
      if (!target.has(el)) target.set(el, new Map());
      target.get(el).set(attribute, prior && prior.value === value && prior.original === original ? prior : { original, value });
      if (value === null) { if (current !== null) el.removeAttribute(attribute); }
      else if (current !== value) el.setAttribute(attribute, value);
    }
    function end() {
      const kept = next || new Map();
      for (const [el, attributes] of previous) {
        for (const [attribute, { original, value }] of attributes) {
          if (kept.get(el)?.has(attribute)) continue;
          // Someone else changed it since: theirs now.
          if (original === value || el.getAttribute(attribute) !== value) continue;
          if (original === null) el.removeAttribute(attribute); else el.setAttribute(attribute, original);
        }
      }
      previous = kept;
      next = null;
    }
    const clear = () => { begin(); end(); };
    const marked = (el, attribute) => previous.get(el)?.has(attribute) || next?.get(el)?.has(attribute) || false;
    /** Eloísa's own value of an attribute, under this owner's mark if it has one. */
    function original(el, attribute) {
      const prior = next?.get(el)?.get(attribute) || previous.get(el)?.get(attribute);
      const current = el.getAttribute(attribute);
      return prior && prior.value === current ? prior.original : current;
    }
    /** The value this owner gives an attribute in the pass under way, or undefined. */
    const value = (el, attribute) => next?.get(el)?.get(attribute)?.value;
    return Object.freeze({ name, begin, set, update, end, clear, marked, original, value });
  }

  const passes = [];
  /** Registers a pass `run(main)` and its `clear()`, run in the order they were registered. */
  function pass(name, run, clear) {
    if (passes.some(entry => entry.name === name)) return;
    passes.push({ name, run, clear });
  }
  const each = (method, main) => {
    for (const entry of passes) {
      try { entry[method]?.(main); } catch {
        // A DOM error can include clinical text. Report only the static module and operation.
        console.warn('[HHR] Fallo de presentación', entry.name, method);
        if (method === 'run') {
          try { entry.clear?.(); } catch { console.warn('[HHR] Fallo de limpieza', entry.name); }
        }
      }
    }
  };

  globalThis.HhrFichaMarks = Object.freeze({
    owner, pass,
    /** Runs every registered pass over the summary; without it, gives every pass's marks back. */
    run: main => (main ? each('run', main) : each('clear')),
    names: () => passes.map(entry => entry.name),
  });
})();
