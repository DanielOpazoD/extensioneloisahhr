// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('Ola 4: contratos de frontera, orden de carga ampliado y paridad de rutas', () => {
  it('verifies exact bidirectional parity between contracts/extension-contracts.d.ts, runtime globals, and worker routes', () => {
    const output = execFileSync(process.execPath, ['scripts/check-contracts.mjs'], {
      encoding: 'utf8',
    });
    expect(output).toContain('Contratos verificados:');
    expect(output).toContain('paridad exacta');
    expect(output).toContain('rutas del worker');
  });

  it('verifies load-order across service worker, content scripts, HTML pages (offscreen), and relay reinjection bundles', () => {
    const output = execFileSync(process.execPath, ['scripts/check-load-order.mjs'], {
      encoding: 'utf8',
    });
    expect(output).toContain('Orden de carga:');
    expect(output).toContain('sin objetos que falten');
    const worldsMatch = output.match(/(\d+)\s+mundos/);
    expect(Number(worldsMatch?.[1] || 0)).toBeGreaterThanOrEqual(20);
  });
});
