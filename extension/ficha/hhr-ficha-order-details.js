// Use the host disclosure to materialize its own prescription text in the same table cell.
(() => {
  'use strict';
  const normalize = value => value.replace(/\s+/g, ' ').trim();
  const trimDots = value => value.replace(/(?:…|\.{3})$/, '').trimEnd();
  const controls = 'button,[role=button],a,input,select,textarea,[contenteditable],summary';
  // Hidden or inert inside the summary: a menu of Eloísa that hides the whole page while open does not count.
  const unavailable = 'dialog,[role=dialog],[hidden],main [inert],main [aria-hidden=true],[aria-busy=true],.MuiCollapse-hidden';
  // Eloísa heads the column of each free indication «Indication», in English.
  const textColumns = /^(?:posología|indicaci[oó]n(?: libre| específica)?|indication|indicaciones(?: libres| específicas)?|observaci[oó]n|observaciones)$/i;
  const more = /^(?:ver|leer) m[aá]s$/i;
  const less = /^(?:ver|leer) menos$/i;
  const textTags = 'div,p,span,strong,b,i,em,small,sub,sup,br';

  function disclosure(button, cell) {
    if (!button.matches('button') || button.disabled || button.closest(unavailable) ||
        button.matches('[aria-disabled=true],[aria-haspopup]:not([aria-haspopup=false]),[formaction]') ||
        (button.form && button.type !== 'button')) return;
    const controlled = button.getAttribute('aria-controls');
    if (controlled && !cell.contains(document.getElementById(controlled))) return;
    const label = normalize(button.textContent);
    if (!more.test(label) && !less.test(label)) return;
    const ariaLabel = button.getAttribute('aria-label');
    if (ariaLabel && normalize(ariaLabel).toLowerCase() !== label.toLowerCase()) return;

    // The button may live next to a Typography or inside it, sometimes inside its own Box.
    // Only accept a text-only group with a single disclosure and no separate actions.
    for (let group = button.parentElement; group && cell.contains(group); group = group.parentElement) {
      if ([...group.querySelectorAll('*')].some(el => !button.contains(el) &&
          (!el.matches(textTags) || el.matches(controls) || el.closest(unavailable)))) return;
      const walker = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
      const parts = [];
      const seenVis = new Map();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!button.contains(node) && node.textContent.trim()) {
          const parent = node.parentElement;
          let vis = seenVis.get(parent);
          if (vis === undefined) {
            vis = parent.checkVisibility?.({visibilityProperty:true, opacityProperty:true}) !== false;
            seenVis.set(parent, vis);
          }
          if (!vis) return;
          parts.push(node.textContent);
        }
      }
      const text = normalize(parts.join(''));
      if (text) return {group, button, text, expanded:less.test(label)};
    }
  }

  // An expanded native button alone cannot prove that a MUI wrapper has stopped clipping the text.
  const clips = value => value === 'hidden' || value === 'clip';
  function clipped(group, cell) {
    const nodes = [...group.querySelectorAll('*')].filter(node => !node.closest(controls));
    for (let ancestor = group; cell.contains(ancestor); ancestor = ancestor.parentElement) nodes.push(ancestor);
    return nodes.some(node => {
      const style = getComputedStyle(node);
      return (clips(style.overflowX) && node.scrollWidth > node.clientWidth + 1) ||
        ((clips(style.overflowY) || Number(style.webkitLineClamp) > 0) && node.scrollHeight > node.clientHeight + 1);
    });
  }

  function currentIn(scope, cell) {
    const buttons = scope.querySelectorAll('button');
    return buttons.length === 1 ? disclosure(buttons[0], cell) : null;
  }

  function create() {
    // One attempt per native preview. A failed/incomplete expansion keeps its original control.
    let pending = new Map();
    function refresh(cells, marks) {
      const next = new Map(), toExpand = [], toVerify = [], textCells = [], rowHidden = new Map();
      const isRowHidden = cell => {
        const row = cell.parentElement;
        let hidden = rowHidden.get(row);
        if (hidden === undefined) rowHidden.set(row, hidden = Boolean(row?.closest(unavailable)));
        return hidden || cell.matches(unavailable);
      };
      for (const [cell, heading] of cells) {
        if (isRowHidden(cell)) continue;
        const markChipStack = badge => {
          const chipStack = badge.parentElement;
          const rowStack = chipStack?.parentElement;
          if (rowStack?.parentElement === cell && rowStack.matches('.MuiStack-root') &&
              chipStack.matches(':is(.MuiStack-root,.MuiBox-root):last-child') &&
              chipStack.previousElementSibling?.matches('.MuiTypography-root:first-child')) {
            marks.set(rowStack, 'order-marker-stack');
          } else if (chipStack?.parentElement === cell && chipStack.matches('.MuiStack-root') &&
              chipStack.firstElementChild?.matches('.MuiTypography-root')) {
            marks.set(chipStack, 'order-marker-inline');
          }
        };
        if (cell.getElementsByClassName('MuiChip-root').length) {
          for (const chip of cell.querySelectorAll('.MuiChip-root')) {
            const label = chip.querySelector(':scope > .MuiChip-label');
            if (!label || chip.closest('td') !== cell) continue;
            const name = normalize(label.textContent);
            let markedChip = false;
            if (/^SOS$/i.test(name)) { marks.set(chip, 'order-marker-sos'); markedChip = true; }
            if (/^(?:Antimic\.?|Antimicrobiano)$/i.test(name)) { marks.set(chip, 'order-marker-antimicrobial'); markedChip = true; }
            if (/^Extern[oa]$/i.test(name)) { marks.set(chip, 'order-marker-external'); markedChip = true; }
            if (markedChip) markChipStack(chip);
          }
        }
        // Eloísa can also draw «Externo» as a MuiBox badge next to or under the drug name.
        const nameStack = [...cell.children].find(child => child.classList.contains('MuiStack-root'));
        if (nameStack?.firstElementChild?.matches('.MuiTypography-root')) {
          const trailing = nameStack.lastElementChild;
          const candidates = trailing && trailing !== nameStack.firstElementChild
            ? (trailing.matches('.MuiStack-root,.MuiBox-root') && !trailing.matches('.MuiChip-root')
              ? [trailing, ...trailing.children] : [trailing])
            : [];
          for (const badge of candidates) {
            if (marks.has(badge) || badge.matches(controls) || badge.querySelector(controls + ',.MuiChip-root')) continue;
            if (/^Extern[oa]$/i.test(normalize(badge.textContent)) &&
                badge.children.length <= 1 && (!badge.firstElementChild || badge.firstElementChild.matches('span,p'))) {
              marks.set(badge, 'order-marker-external');
              markChipStack(badge);
              break;
            }
          }
        }
        if (!textColumns.test(heading)) continue;
        textCells.push(cell);
        const buttons = cell.getElementsByTagName('button').length
          ? [...cell.querySelectorAll('button')].filter(button => button.closest('td') === cell) : [];
        for (const button of buttons) {
          const current = disclosure(button, cell);
          if (!current) continue;
          // A second auto-click before React commits can undo the expansion.
          if (!current.expanded && /^leer /i.test(normalize(button.textContent))) marks.set(button, 'order-preview');
          const scope = buttons.length === 1 ? cell : current.group;
          let attempt = pending.get(scope);
          const prefix = trimDots(current.text);
          if (attempt?.manual && (current.expanded || attempt.prefix === prefix)) {
            next.set(scope, attempt);
            continue;
          }
          if (!current.expanded && prefix && (!attempt || attempt.prefix !== prefix || attempt.suppressed)) {
            // Text ending with ellipsis expands by length; only CSS-only clipping needs pre-click layout read.
            const wasClipped = prefix === current.text ? clipped(current.group, cell) : false;
            attempt = {prefix, wasClipped};
            // Subsequent native clicks belong to the user, including while React's commit is pending.
            attempt.onClick = event => {
              const target = event.target.closest?.('button');
              if (target && disclosure(target, cell)) attempt.manual = true;
            };
            toExpand.push({scope, cell, button, attempt});
          } else if (attempt) {
            toVerify.push({scope, cell, attempt});
          }
        }
      }
      // Batch clicks before post-expansion layout reads so multiple previews do not thrash layout.
      for (const item of toExpand) {
        item.button.click();
        item.scope.addEventListener('click', item.attempt.onClick, true);
        toVerify.push(item);
      }
      for (const {scope, cell, attempt} of toVerify) {
        next.set(scope, attempt);
        const wasSuppressed = attempt.suppressed === true;
        attempt.suppressed = false;
        // React may replace the text wrapper or commit the new text on a later refresh.
        const result = currentIn(scope, cell);
        if (!result?.expanded || !result.text.startsWith(attempt.prefix)) continue;
        if (wasSuppressed && attempt.openText === result.text) {
          marks.set(result.button, 'order-disclosure');
          attempt.suppressed = true;
          continue;
        }
        attempt.openText = result.text;
        if (result.text === trimDots(result.text) && (result.text.length > attempt.prefix.length || attempt.wasClipped) &&
            !clipped(result.group, cell)) {
          marks.set(result.button, 'order-disclosure');
          attempt.suppressed = true;
        }
      }
      // Undo native CSS ellipsis on materialized text, independently of JavaScript disclosures.
      for (const cell of textCells) {
        for (const node of cell.querySelectorAll('.MuiTypography-root,.MuiTypography-noWrap,[style*="line-clamp"],[style*="ellipsis"]')) {
          if (!marks.has(node) && !marks.has(node.parentElement) &&
              !node.closest(controls + ',' + unavailable + ',.MuiChip-root') && !node.querySelector(controls + ',' + unavailable)) {
            marks.set(node, 'order-text');
          }
        }
      }
      for (const [scope, attempt] of pending) {
        if (next.get(scope) === attempt) continue;
        scope.removeEventListener('click', attempt.onClick, true);
        if (next.has(scope) || !scope.isConnected || attempt.manual) continue;
        const cell = scope.closest('td');
        const result = cell && currentIn(scope, cell);
        if (!result?.expanded) continue;
        // React may have committed between the last Compacto refresh and the change of theme.
        const sameText = attempt.openText ? attempt.openText === result.text :
          result.text.startsWith(attempt.prefix) && result.text === trimDots(result.text) &&
          (result.text.length > attempt.prefix.length || attempt.wasClipped);
        if (sameText) result.button.click();
      }
      pending = next;
    }
    return {refresh};
  }
  globalThis.HhrFichaOrderDetails = Object.freeze({create});
})();
