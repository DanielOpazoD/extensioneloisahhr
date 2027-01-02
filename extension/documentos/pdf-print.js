/**
 * Adds the standard PDF OpenAction /Print instruction before the document is opened in Chrome.
 * Chrome's PDF viewer honors this instruction by showing the browser print dialog.
 */
(function (root) {
  'use strict';

  var preparePdfForBrowserPrint = async function (buffer, PdfLibOverride, title) {
    var resolvedTitle = typeof PdfLibOverride === 'string' ? PdfLibOverride : title;
    var library = (PdfLibOverride && typeof PdfLibOverride === 'object' ? PdfLibOverride : null) || root.PDFLib;
    if (!library || !library.PDFDocument || !library.PDFName) {
      throw new Error('pdf-lib no está disponible.');
    }
    var document = await library.PDFDocument.load(buffer);
    var cleanTitle = String(resolvedTitle || '').replace(/\.pdf$/i, '').trim();
    if (cleanTitle && typeof document.setTitle === 'function') {
      document.setTitle(cleanTitle, { showInWindowTitleBar: true });
    }
    var action = document.context.obj({
      S: library.PDFName.of('Named'),
      N: library.PDFName.of('Print'),
    });
    document.catalog.set(library.PDFName.of('OpenAction'), action);
    var bytes = await document.save();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  };

  var mergePdfBuffers = async function (buffers, PdfLibOverride, limitsOverride) {
    var library = PdfLibOverride || root.PDFLib;
    if (!library || !library.PDFDocument) throw new Error('pdf-lib no está disponible.');
    var sources = Array.isArray(buffers) ? buffers.filter(Boolean) : [];
    if (!sources.length) throw new Error('No hay documentos para unir.');
    var limits = limitsOverride || {};
    var maxInputBytes = Number(limits.maxInputBytes) > 0
      ? Number(limits.maxInputBytes)
      : 24 * 1024 * 1024;
    var maxPages = Number(limits.maxPages) > 0 ? Number(limits.maxPages) : 300;
    var inputBytes = sources.reduce(function (total, source) {
      return total + Number(source && source.byteLength || 0);
    }, 0);
    if (inputBytes > maxInputBytes) {
      throw new Error('El lote supera el tamaño seguro de memoria. Selecciona menos pacientes.');
    }
    var document = await library.PDFDocument.create();
    var pageCount = 0;
    for (var i = 0; i < sources.length; i += 1) {
      var source = await library.PDFDocument.load(sources[i]);
      var pageIndices = source.getPageIndices();
      pageCount += pageIndices.length;
      if (pageCount > maxPages) {
        throw new Error('El lote supera el máximo seguro de ' + maxPages + ' páginas. Selecciona menos pacientes.');
      }
      var pages = await document.copyPages(source, pageIndices);
      pages.forEach(function (page) { document.addPage(page); });
    }
    var bytes = await document.save();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  };

  var PT_PER_MM = 72 / 25.4;
  var PAGE_SIZES = { letter: [612, 792], a4: [595.28, 841.89] };

  // Helvetica standard fonts use WinAnsi (ASCII + Latin-1 0xA0..0xFF); normalize typographic glyphs cleanly.
  var cleanWinAnsi = function (value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/\u2022/g, '-')
      .replace(/\u2265/g, '>=')
      .replace(/\u2264/g, '<=')
      .replace(/\u00a0/g, ' ')
      .replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/[^\n\x20-\x7e\xa0-\xff]/g, '?');
  };

  var resolvePageSize = function (format, orientation) {
    var base = Array.isArray(format) && format.length === 2
      ? [Number(format[0]) || 612, Number(format[1]) || 792]
      : (PAGE_SIZES[String(format || 'letter').toLowerCase()] || PAGE_SIZES.letter);
    return String(orientation || 'portrait').toLowerCase() === 'landscape'
      ? [base[1], base[0]]
      : [base[0], base[1]];
  };

  /** Lightweight Helvetica drawing canvas backed by pdf-lib (retires vendored jsPDF, DEC-222). */
  var createDocument = async function (options, PdfLibOverride) {
    var library = (PdfLibOverride && typeof PdfLibOverride === 'object' ? PdfLibOverride : null) || root.PDFLib;
    if (!library || !library.PDFDocument || !library.StandardFonts || !library.rgb) {
      throw new Error('pdf-lib no está disponible.');
    }
    var opts = options || {};
    var k = opts.unit === 'mm' ? PT_PER_MM : 1;
    var size = resolvePageSize(opts.format, opts.orientation);
    var pdfDoc = await library.PDFDocument.create();
    var regularFont = await pdfDoc.embedFont(library.StandardFonts.Helvetica);
    var boldFont = await pdfDoc.embedFont(library.StandardFonts.HelveticaBold);
    var makePage = function (dims) {
      var p = pdfDoc.addPage();
      p.setSize(dims[0], dims[1]);
      return p;
    };
    var pages = [makePage(size)];
    var pageIndex = 0;
    var fontStyle = 'normal';
    var fontSizePt = 12;
    var makeColor = library.rgb;
    var textColor = makeColor(0, 0, 0);
    var drawColor = makeColor(0, 0, 0);
    var fillColor = makeColor(1, 1, 1);
    var lineWidthPt = 0.2 * PT_PER_MM;

    var activeFont = function () { return fontStyle === 'bold' ? boldFont : regularFont; };
    var currentPage = function () { return pages[pageIndex]; };
    var toRgb = function (r, g, b) {
      var nr = Number(r) || 0;
      var ng = g === undefined ? nr : (Number(g) || 0);
      var nb = b === undefined ? nr : (Number(b) || 0);
      return makeColor(
        Math.max(0, Math.min(255, nr)) / 255,
        Math.max(0, Math.min(255, ng)) / 255,
        Math.max(0, Math.min(255, nb)) / 255
      );
    };
    var measure = function (str) {
      return activeFont().widthOfTextAtSize(str, fontSizePt) / k;
    };
    var splitWord = function (word, maxW) {
      var parts = [];
      var chunk = '';
      for (var i = 0; i < word.length; i += 1) {
        var ch = word[i];
        if (chunk && measure(chunk + ch) > maxW) {
          parts.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) parts.push(chunk);
      return parts;
    };
    var splitTextToSize = function (value, maxWidth) {
      var maxW = Math.max(1, Number(maxWidth) || 1);
      var paragraphs = cleanWinAnsi(value).split('\n');
      var out = [];
      for (var p = 0; p < paragraphs.length; p += 1) {
        var para = paragraphs[p];
        if (!para) { out.push(''); continue; }
        var words = para.split(' ');
        var line = '';
        for (var i = 0; i < words.length; i += 1) {
          var word = words[i];
          var candidate = line ? line + ' ' + word : word;
          if (measure(candidate) <= maxW) {
            line = candidate;
            continue;
          }
          if (line) out.push(line);
          if (measure(word) <= maxW) {
            line = word;
          } else {
            var pieces = splitWord(word, maxW);
            for (var j = 0; j < pieces.length - 1; j += 1) out.push(pieces[j]);
            line = pieces[pieces.length - 1] || '';
          }
        }
        out.push(line);
      }
      return out;
    };

    return {
      internal: {
        pageSize: {
          getWidth: function () { return currentPage().getWidth() / k; },
          getHeight: function () { return currentPage().getHeight() / k; },
        },
      },
      setFont: function (_family, style) { fontStyle = style === 'bold' ? 'bold' : 'normal'; },
      setFontSize: function (pt) { fontSizePt = Number(pt) || 10; },
      setTextColor: function (r, g, b) { textColor = toRgb(r, g, b); },
      setDrawColor: function (r, g, b) { drawColor = toRgb(r, g, b); },
      setFillColor: function (r, g, b) { fillColor = toRgb(r, g, b); },
      setLineWidth: function (w) { lineWidthPt = (Number(w) || 0.2) * k; },
      splitTextToSize: splitTextToSize,
      text: function (value, x, y, textOpts) {
        var o = textOpts || {};
        var lines = Array.isArray(value)
          ? value.map(cleanWinAnsi)
          : (o.maxWidth ? splitTextToSize(value, o.maxWidth) : cleanWinAnsi(value).split('\n'));
        var page = currentPage();
        var pageH = page.getHeight();
        var font = activeFont();
        var stepPt = fontSizePt * 1.15;
        for (var i = 0; i < lines.length; i += 1) {
          var line = lines[i];
          if (!line) continue;
          var xPt = x * k;
          if (o.align === 'center' || o.align === 'right') {
            var wPt = font.widthOfTextAtSize(line, fontSizePt);
            xPt -= o.align === 'center' ? wPt / 2 : wPt;
          }
          page.drawText(line, { x: xPt, y: pageH - y * k - i * stepPt, size: fontSizePt, font: font, color: textColor });
        }
      },
      line: function (x1, y1, x2, y2) {
        var page = currentPage();
        var pageH = page.getHeight();
        page.drawLine({
          start: { x: x1 * k, y: pageH - y1 * k },
          end: { x: x2 * k, y: pageH - y2 * k },
          thickness: lineWidthPt,
          color: drawColor,
        });
      },
      rect: function (x, y, w, h, style) {
        var page = currentPage();
        var pageH = page.getHeight();
        var mode = String(style || 'S').toUpperCase();
        var hasFill = mode.indexOf('F') !== -1;
        var hasStroke = mode.indexOf('S') !== -1 || mode.indexOf('D') !== -1 || !hasFill;
        var rectOpts = { x: x * k, y: pageH - (y + h) * k, width: w * k, height: h * k };
        if (hasFill) rectOpts.color = fillColor;
        if (hasStroke) { rectOpts.borderColor = drawColor; rectOpts.borderWidth = lineWidthPt; }
        page.drawRectangle(rectOpts);
      },
      addPage: function (nextFormat, nextOrientation) {
        var dims = nextFormat || nextOrientation
          ? resolvePageSize(nextFormat || opts.format, nextOrientation || opts.orientation)
          : size;
        pages.push(makePage(dims));
        pageIndex = pages.length - 1;
      },
      getNumberOfPages: function () { return pages.length; },
      setPage: function (num) {
        pageIndex = Math.max(0, Math.min(pages.length - 1, (Number(num) || 1) - 1));
      },
      setProperties: function (props) {
        if (!props) return;
        if (props.title && typeof pdfDoc.setTitle === 'function') pdfDoc.setTitle(String(props.title));
        if (props.subject && typeof pdfDoc.setSubject === 'function') pdfDoc.setSubject(String(props.subject));
        if (props.creator && typeof pdfDoc.setCreator === 'function') pdfDoc.setCreator(String(props.creator));
      },
      saveArrayBuffer: async function () {
        var bytes = await pdfDoc.save({ useObjectStreams: true });
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      },
    };
  };

  var api = {
    preparePdfForBrowserPrint: preparePdfForBrowserPrint,
    mergePdfBuffers: mergePdfBuffers,
    createDocument: createDocument,
  };
  root.HhrPdfPrint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
