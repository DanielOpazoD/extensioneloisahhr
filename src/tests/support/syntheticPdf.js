// Builds a small PDF shaped like the official Jasper reports of Eloísa, with synthetic data only: one
// FlateDecode content stream per page, each text drawn at an absolute position (`1 0 0 1 x y Tm`) and each
// table border drawn as a horizontal stroke (`x0 y m x1 y l S`). That is what the extension's PDF readers
// look for, so a test can say where every word sits and check what the reader takes from it.
import { deflateSync } from 'node:zlib';

const escape = text => String(text).replace(/[\\()]/g, match => '\\' + match);

/** pages: [{ texts: [[x, y, text], …], lines: [[x0, x1, y], …] }] → ArrayBuffer */
export function buildPdf(pages) {
  const parts = [Buffer.from('%PDF-1.4\n', 'latin1')];
  pages.forEach((page, index) => {
    const content = [
      ...(page.texts || []).map(([x, y, text]) => `BT\n1 0 0 1 ${x} ${y} Tm\n(${escape(text)}) Tj\nET`),
      ...(page.lines || []).map(([x0, x1, y]) => `${x0} ${y} m ${x1} ${y} l S`),
    ].join('\n') + '\n';
    const stream = deflateSync(Buffer.from(content, 'latin1'));
    parts.push(Buffer.from(`${index + 1} 0 obj\n<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'));
    parts.push(stream, Buffer.from('\nendstream\nendobj\n', 'latin1'));
  });
  parts.push(Buffer.from('%%EOF\n', 'latin1'));
  const bytes = Buffer.concat(parts);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
