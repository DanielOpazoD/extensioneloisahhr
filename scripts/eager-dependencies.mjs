// A binding captured at script startup cannot recover if its provider runs later.
// Restrict this to file scope and the extension's single outer IIFE. Optional
// feature checks and reads inside methods can legitimately reference lazy files.
const binding = /^(?: {2})?(?:const|let|var)\s+(?:\w+|\{[^{}\n]+\})\s*=\s*(?:globalThis|self|window|root|globalScope|global)\.(Hhr\w+)(?=\s*(?:;|\.(?!\.)))/gm;
export function checkBindings(texts, defined) {
  const problems = [];
  const seen = new Set();
  for (const [file, text] of texts) {
    for (const [, name] of text.matchAll(binding)) {
      const providers = defined.get(name) || [];
      if (providers.includes(file) || providers.some(provider => seen.has(provider))) continue;
      const cause = providers.length ? 'se carga después en ' + providers.join(', ') : 'falta en este mundo';
      problems.push(file + ' necesita ' + name + ' al iniciar y ' + cause);
    }
    seen.add(file);
  }
  return problems;
}
