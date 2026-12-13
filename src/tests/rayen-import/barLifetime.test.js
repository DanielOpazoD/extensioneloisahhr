// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '../../../extension/centro/hhr-ui-styles.js';
import '../../../extension/centro/hhr-ui.js';

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

it('retira ayudas abiertas y pendientes sin dejar eventos en la barra', () => {
  vi.useFakeTimers();
  const host = document.body.appendChild(document.createElement('div'));
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = '<button data-tip="Menú"></button><div class="tip"><strong></strong><span></span></div>';
  const dispose = globalThis.HhrUI.enableBarTooltips(root, host);
  const hover = () => root.querySelector('button').dispatchEvent(new Event('pointerover', {bubbles:true}));
  hover();
  vi.advanceTimersByTime(250);
  expect(root.querySelector('.is-visible')).not.toBeNull();
  root.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  expect(root.querySelector('.is-visible')).toBeNull();
  hover();
  dispose();
  hover();
  vi.advanceTimersByTime(250);
  expect(root.querySelector('.is-visible')).toBeNull();
});
