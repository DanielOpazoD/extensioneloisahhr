// The only network rule of the extension: Chrome may remember, for 10 minutes, the CORS preflight that Eloísa's
// pages make before each API call. It must stay that narrow: preflights only, Rayen's APIs only, from Eloísa's
// pages only, and only the header that says how long to remember.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync(path.resolve('extension/manifest.json'), 'utf8'));
const [ruleset] = manifest.declarative_net_request.rule_resources;
const rules = JSON.parse(readFileSync(path.resolve('extension', ruleset.path), 'utf8'));
const hostOf = pattern => pattern.replace(/^https:\/\//, '').replace(/\/\*$/, '');
const pages = ['fichamedico.rayensalud.cl', 'hospitalizado.rayensalud.cl'];

describe('regla de consultas previas', () => {
  it('es la única regla, con el permiso que no amplía el acceso de la extensión', () => {
    expect(manifest.declarative_net_request.rule_resources).toHaveLength(1);
    expect(rules).toHaveLength(1);
    expect(manifest.permissions.filter(name => name.startsWith('declarativeNetRequest'))).toEqual(['declarativeNetRequestWithHostAccess']);
  });

  it('solo dice cuánto recordar la consulta previa, y no más de lo que Chrome admite', () => {
    const [rule] = rules;
    expect(rule.action.type).toBe('modifyHeaders');
    expect(rule.action.requestHeaders).toBeUndefined();
    expect(rule.action.responseHeaders).toEqual([{header: 'Access-Control-Max-Age', operation: 'set', value: '7200'}]);
    expect(Number(rule.action.responseHeaders[0].value)).toBeLessThanOrEqual(7200);
  });

  it('solo para consultas OPTIONS de las páginas de Eloísa a las APIs de Rayen que la extensión ya alcanza', () => {
    const {condition} = rules[0];
    expect(condition.requestMethods).toEqual(['options']);
    expect(condition.initiatorDomains).toEqual(pages);
    const reachable = manifest.host_permissions.map(hostOf);
    for (const domain of condition.requestDomains) {
      expect(reachable).toContain(domain);
      expect(pages).not.toContain(domain);
      expect(domain.endsWith('.rayensalud.cl')).toBe(true);
    }
  });
});
