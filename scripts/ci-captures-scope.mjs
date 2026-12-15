// Decides whether CI's visual captures apply to a pull request.
// Push events (main) and diff errors always fail closed (run=true).
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const CAPTURE_RELEVANT_PATTERNS = [
  /^extension\/manifest\.json$/,
  /^extension\/(?:ficha|listas|centro|clinico|plantillas|entrega-enfermeria|contenido|contratos|salud)\//,
  /^scripts\/(?:capture-|inspect\/(?:summary-css|page)\.mjs|check-evolution-workspace|ficha-capture-harness|.*visual-fixture|fixtures\/|ci-captures-scope\.mjs)/,
  /^\.github\/workflows\/ci\.yml$/,
  /^package(?:-lock)?\.json$/,
];

export function shouldRunVisualCaptures({ eventName, changedFiles, diffFailed = false }) {
  if (eventName !== 'pull_request') {
    return { run: true, reason: 'non-pr-event', matched: [] };
  }
  if (diffFailed) {
    return { run: true, reason: 'diff-unavailable', matched: [] };
  }
  const files = Array.isArray(changedFiles)
    ? changedFiles.map(file => String(file || '').trim()).filter(Boolean)
    : [];
  if (files.length === 0) {
    return { run: true, reason: 'empty-diff-fail-closed', matched: [] };
  }
  const matched = files.filter(file => CAPTURE_RELEVANT_PATTERNS.some(pattern => pattern.test(file)));
  return {
    run: matched.length > 0,
    reason: matched.length > 0 ? 'ui-or-capture-files-changed' : 'no-ui-files-changed',
    matched,
  };
}

function readChangedFiles(baseSha, headSha) {
  if (!baseSha || !headSha) return { files: [], diffFailed: true };
  try {
    const stdout = execFileSync('git', ['diff', '--name-only', `${baseSha}...${headSha}`], {
      encoding: 'utf8',
    });
    return {
      files: stdout.split('\n').map(line => line.trim()).filter(Boolean),
      diffFailed: false,
    };
  } catch {
    return { files: [], diffFailed: true };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const eventName = process.env.GITHUB_EVENT_NAME || '';
  const { files, diffFailed } = eventName === 'pull_request'
    ? readChangedFiles(process.env.CI_BASE_SHA, process.env.CI_HEAD_SHA)
    : { files: [], diffFailed: false };
  const decision = shouldRunVisualCaptures({ eventName, changedFiles: files, diffFailed });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `run_captures=${decision.run}\n`);
  }
  const summaryLine = decision.run
    ? `Capturas visuales activas (${decision.reason}${decision.matched.length ? `: ${decision.matched.slice(0, 5).join(', ')}` : ''}).`
    : `Capturas visuales omitidas en este PR (${decision.reason}: ${files.length} archivo(s) sin impacto en vistas ni capturas).`;
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryLine}\n`);
  }
  console.info(summaryLine);
}
