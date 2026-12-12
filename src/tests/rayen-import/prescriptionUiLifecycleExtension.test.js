// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../extension/centro/hhr-prescription-ui-lifecycle.js';

const chromeApi = { runtime: { getManifest: () => ({ version: '9.9.9' }) } };
const copy = () => globalThis.HhrPrescriptionUiLifecycle.create(chromeApi);
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const bar = owner => {
  const element = document.createElement('aside');
  element.id = 'hhr-clinical-operations-bar';
  owner.markBar(element);
  document.body.append(element);
  return element;
};

afterEach(() => {
  document.body.replaceChildren();
  delete document.documentElement.dataset.hhrUiActiveInstance;
  delete globalThis.__hhrPrescriptionPrintRuntime;
});

describe('Ficha UI copies after an extension update', () => {
  it('only reuses a live owner, bar and listener in the same isolated world and version', () => {
    const owner = copy(), current = bar(owner), onRuntimeMessage = vi.fn();
    const hasListener = vi.fn(listener => listener === onRuntimeMessage);
    const next = globalThis.HhrPrescriptionUiLifecycle.create({runtime: {...chromeApi.runtime, onMessage: {hasListener}}});
    owner.claim();
    expect(next.canReuse(current)).toBe(false);
    const runtime = {owner, onRuntimeMessage, isActive: () => true};
    globalThis.__hhrPrescriptionPrintRuntime = runtime;
    expect(next.canReuse(current)).toBe(true);
    expect(next.canReuse(bar(next))).toBe(false);
    hasListener.mockReturnValueOnce(false);
    expect(next.canReuse(current)).toBe(false);
    runtime.isActive = () => false;
    expect(next.canReuse(current)).toBe(false);
    runtime.isActive = () => true;
    runtime.owner = {...owner, version:'9.9.8'};
    expect(next.canReuse(current)).toBe(false);
    runtime.owner = owner;
    next.claim();
    expect(next.canReuse(current)).toBe(false);
  });

  it('tells the copy that owned the page when a newer one claims it, once, and not for its own claim', async () => {
    const older = copy(), newer = copy();
    const superseded = vi.fn();
    older.claim();
    older.watchSupersession(superseded);
    older.claim();
    await settle();
    expect(superseded).not.toHaveBeenCalled();
    newer.claim();
    await settle();
    expect(superseded).toHaveBeenCalledTimes(1);
    expect(older.owns()).toBe(false);
    expect(newer.owns()).toBe(true);
    older.claim(); newer.claim();
    await settle();
    expect(superseded).toHaveBeenCalledTimes(1);
  });

  it('stops listening when the copy leaves by itself', async () => {
    const older = copy(), newer = copy();
    const superseded = vi.fn();
    older.claim();
    const stop = older.watchSupersession(superseded);
    stop();
    newer.claim();
    await settle();
    expect(superseded).not.toHaveBeenCalled();
  });

  it('keeps its own bar and removes every bar another copy left, even one put back later', () => {
    const older = copy(), newer = copy();
    const stale = bar(older);
    const own = bar(newer);
    const late = bar(older);
    expect(newer.takeBar('hhr-clinical-operations-bar')).toBe(own);
    expect([stale.isConnected, own.isConnected, late.isConnected]).toEqual([false, true, false]);
    expect(newer.ownsBar(own)).toBe(true);
    expect(newer.ownsBar(stale)).toBe(false);
    expect(own.dataset.hhrUiBuildVersion).toBe('9.9.9');
  });

  it('returns no bar when only another copy had one', () => {
    const older = copy(), newer = copy();
    const stale = bar(older);
    expect(newer.takeBar('hhr-clinical-operations-bar')).toBeNull();
    expect(stale.isConnected).toBe(false);
  });

  it('on leaving removes only its own bars and runs every step even when one fails', () => {
    const older = copy(), newer = copy();
    const stale = bar(older), own = bar(newer);
    const after = vi.fn();
    older.runEach([() => { throw new Error('Extension context invalidated.'); }, () => older.removeOwnBars('hhr-clinical-operations-bar'), after]);
    expect([stale.isConnected, own.isConnected]).toEqual([false, true]);
    expect(after).toHaveBeenCalledTimes(1);
  });
});
