// Which CSS rules give an element its properties, in the order the browser applies them, with !important marked:
// the answer to «why does this not change?». Asks Chrome's own inspector (CDP CSS.getMatchedStylesForNode).
// node scripts/inspect/rules.mjs '<selector>' [property ...] [--width=1440]
//   node scripts/inspect/rules.mjs '#procedureOrderEntry > .MuiCardHeader-root' padding-top padding-block
import { openSummary, option } from './page.mjs';

const [selector, ...wanted] = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
if (!selector) throw new Error("Uso: node scripts/inspect/rules.mjs '<selector>' [propiedad ...]");
const { browser, page } = await openSummary({ width: Number(option('width', 1440)) });
const cdp = await page.context().newCDPSession(page);
await cdp.send('DOM.enable');
await cdp.send('CSS.enable');
const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
if (!nodeId) throw new Error('Ningún elemento coincide con ' + selector);
const { matchedCSSRules } = await cdp.send('CSS.getMatchedStylesForNode', { nodeId });
const relevant = name => !wanted.length || wanted.some(prop => name === prop || name.startsWith(prop + '-'));
for (const { rule } of matchedCSSRules) {
  const props = rule.style.cssProperties.filter(prop => prop.value && relevant(prop.name)).map(prop => `${prop.name}: ${prop.value}${prop.important && !/!important/.test(prop.value) ? ' !important' : ''}`);
  if (!props.length) continue;
  console.log(`${rule.selectorList.text.replace(/\s+/g, ' ').slice(-150)}\n  ${props.join('; ')}${rule.origin === 'user-agent' ? '  (navegador)' : ''}`);
}
await browser.close();
