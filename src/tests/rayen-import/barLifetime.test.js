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

it('busca por inicial sin activar ni enfocar opciones no disponibles', () => {
  const host = document.body.appendChild(document.createElement('div'));
  host.dataset.hhrOpsSlot = 'appbar';
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = '<button class="brand"></button><button class="hhr-ops-session"></button>' +
    '<div class="account-menu" hidden><button role="menuitem">Uno</button><button role="menuitem" disabled>Antes</button>' +
    '<button role="menuitem">Ámbito</button><button role="menuitem">Ayuda</button></div>';
  const controller = globalThis.HhrUI.createOperationsBarController({host,root});
  root.querySelector('.hhr-ops-session').click();
  const key = ctrlKey => root.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key:'a',ctrlKey,bubbles:true}));
  key(false);
  expect(root.activeElement.textContent).toBe('Ámbito');
  key(true);
  expect(root.activeElement.textContent).toBe('Ámbito');
  key(false);
  expect(root.activeElement.textContent).toBe('Ayuda');
  controller.dispose();
});

it('una preferencia tardía de una barra reemplazada no abre Centro', () => {
  vi.useFakeTimers();
  const host = document.body.appendChild(document.createElement('div'));
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = '<button class="brand"></button><button class="hhr-ops-session"></button><div class="account-menu" hidden></div>';
  const onOpenBrand = vi.fn();
  let reply;
  const control = globalThis.HhrUI.createOperationsBarController({
    root,host,onOpenBrand,storageArea:{get:(_,done) => { reply = done; }},
  });
  root.querySelector('.brand').click();
  root.dispatchEvent(new Event('focusout'));
  control.dispose();
  reply({});
  root.querySelector('.brand').click();
  expect(onOpenBrand).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
