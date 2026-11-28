/**
 * official-pdf-reading.js (UMD: content script + service worker + Vitest)
 *
 * Reads Eloísa's official Jasper PDFs: the prescription (patient, diagnosis and each medication row, bounded by
 * the table borders), its folio and prescriber, and where the discharge recipe and next control sit in the
 * epicrisis. Every reader fails closed: when a row's owner or a required value is uncertain it returns null, and
 * the caller keeps the official PDF untouched. Tested with synthetic PDFs in officialPdfReading.test.js.
 *
 * centro/prescription-print.js creates it with its RUN formatter and publishes the three readers.
 */
(function (root) {
  'use strict';

  var create = function (dependencies) {
    var formatRun = dependencies.formatRun;

    var decodePdfLiteral = function (value) {
      return String(value || '')
        .replace(/\\([0-7]{1,3})/g, function (_match, octal) {
          return String.fromCharCode(parseInt(octal, 8));
        })
        .replace(/\\([nrtbf()\\])/g, function (_match, escaped) {
          var controls = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
          return controls[escaped] || escaped;
        });
    };

    var inflatePdfStreams = async function (buffer) {
      if (typeof DecompressionStream === 'undefined') return [];
      var bytes = new Uint8Array(buffer);
      var source = new TextDecoder('latin1').decode(bytes);
      var streams = [];
      var expression = /<<(?:.|\r|\n)*?\/Filter\s*(?:\/FlateDecode|\[\s*\/FlateDecode\s*\])(?:.|\r|\n)*?>>\s*stream\r?\n/g;
      var match;
      while ((match = expression.exec(source))) {
        var start = match.index + match[0].length;
        var end = source.indexOf('endstream', start);
        if (end < 0) break;
        while (end > start && (bytes[end - 1] === 10 || bytes[end - 1] === 13)) end -= 1;
        try {
          var stream = new Blob([bytes.slice(start, end)]).stream().pipeThrough(new DecompressionStream('deflate'));
          var inflated = await new Response(stream).arrayBuffer();
          streams.push(new TextDecoder('windows-1252').decode(inflated));
        } catch (_error) {
          // Ignore non-content streams; the official Jasper report keeps its page text in one
          // standard FlateDecode stream.
        }
        expression.lastIndex = Math.max(expression.lastIndex, end + 9);
      }
      return streams;
    };

    var pdfTextItems = function (streams) {
      var pages = [];
      (Array.isArray(streams) ? streams : []).forEach(function (stream, pageIndex) {
        var items = [];
        var horizontalLines = [];
        var x = 0;
        var y = 0;
        String(stream || '').split(/\r?\n/).forEach(function (line) {
          var matrix = line.match(/^1 0 0 1\s+(-?[0-9.]+)\s+(-?[0-9.]+)\s+Tm\s*$/);
          if (!matrix) matrix = line.match(/^(-?[0-9.]+)\s+(-?[0-9.]+)\s+Td\s*$/);
          if (matrix) {
            x = Number(matrix[1]);
            y = Number(matrix[2]);
            return;
          }
          var literal = line.match(/^\(((?:\\.|[^\\)])*)\)\s*Tj\s*$/);
          if (literal) items.push({ page: pageIndex + 1, x: x, y: y, text: decodePdfLiteral(literal[1]) });
        });
        var pdfNumber = '(-?(?:\\d+(?:\\.\\d*)?|\\.\\d+))';
        var lineExpression = new RegExp(
          pdfNumber + '\\s+' + pdfNumber + '\\s+m\\s+' +
          pdfNumber + '\\s+' + pdfNumber + '\\s+l\\s+S',
          'g'
        );
        var lineMatch;
        while ((lineMatch = lineExpression.exec(String(stream || '')))) {
          var x0 = Number(lineMatch[1]);
          var y0 = Number(lineMatch[2]);
          var x1 = Number(lineMatch[3]);
          var y1 = Number(lineMatch[4]);
          if ([x0, y0, x1, y1].every(Number.isFinite) && Math.abs(y0 - y1) <= 0.75) {
            horizontalLines.push({
              x0: Math.min(x0, x1),
              x1: Math.max(x0, x1),
              y: (y0 + y1) / 2,
            });
          }
        }
        if (items.length) {
          items.horizontalLines = horizontalLines;
          pages.push(items);
        }
      });
      return pages;
    };

    var parseOfficialPdfDocument = async function (buffer) {
      var streams = await inflatePdfStreams(buffer);
      var pages = pdfTextItems(streams);
      return {
        streams: streams,
        pages: pages,
        items: pages.flat(),
      };
    };

    var normalizedPdfText = function (value) {
      return String(value || '').replace(/\s+/g, ' ').trim();
    };

    var sameRowValue = function (items, label, options) {
      var settings = options || {};
      var labels = items.filter(function (item) {
        return normalizedPdfText(item.text).toLowerCase() === String(label || '').toLowerCase();
      });
      var selectedLabel = settings.last ? labels[labels.length - 1] : labels[0];
      if (!selectedLabel) return '';
      var candidate = items
        .filter(function (item) {
          return item.x > selectedLabel.x + 5 && Math.abs(item.y - selectedLabel.y) <= 2;
        })
        .sort(function (a, b) { return a.x - b.x; })[0];
      return normalizedPdfText(candidate && candidate.text);
    };

    var officialPrescriptionHeaders = function (firstPage) {
      var diagnosisLabel = firstPage.find(function (item) {
        return normalizedPdfText(item.text).toLowerCase() === 'diagnóstico(s):';
      });
      var medicationHeader = firstPage.find(function (item) {
        return normalizedPdfText(item.text).toLowerCase() === 'medicamento';
      });
      var posologyHeader = firstPage.find(function (item) {
        return normalizedPdfText(item.text).toLowerCase() === 'posología e indicaciones';
      });
      var dispatchHeader = firstPage.find(function (item) {
        return normalizedPdfText(item.text).toLowerCase() === 'despacho farmacia';
      });
      return {
        diagnosisLabel: diagnosisLabel,
        medicationHeader: medicationHeader,
        posologyHeader: posologyHeader,
        dispatchHeader: dispatchHeader,
      };
    };

    var officialPrescriptionDiagnosis = function (firstPage, headers) {
      var diagnosisLabel = headers.diagnosisLabel;
      var medicationHeader = headers.medicationHeader;
      var diagnosis = '';
      if (diagnosisLabel) {
        var diagnosisFloor = medicationHeader && medicationHeader.y < diagnosisLabel.y
          ? medicationHeader.y
          : -Infinity;
        diagnosis = firstPage
          .filter(function (item) {
            if (item === diagnosisLabel || item.y > diagnosisLabel.y + 2 || item.y <= diagnosisFloor + 1) return false;
            if (Math.abs(item.y - diagnosisLabel.y) <= 2) return item.x > diagnosisLabel.x + 30;
            return item.x >= diagnosisLabel.x;
          })
          .filter(function (item) {
            return !/^(Medicamento|Posología e indicaciones|Despacho Farmacia)$/i.test(normalizedPdfText(item.text));
          })
          .sort(function (a, b) { return b.y - a.y || a.x - b.x; })
          .map(function (item) { return normalizedPdfText(item.text); })
          .filter(Boolean)
          .join(' ');
      }
      return diagnosis;
    };

    var officialPrescriptionMedicationRows = function (pages, headers) {
      var medicationHeader = headers.medicationHeader;
      var posologyHeader = headers.posologyHeader;
      var dispatchHeader = headers.dispatchHeader;
      var dispatchColumnX = dispatchHeader ? dispatchHeader.x : NaN;
      var medications = [];
      var extractionComplete = true;
      var recognizedTimestampCount = 0;
      pages.forEach(function (pageItems) {
        var timestamps = pageItems
          .filter(function (item) {
            return item.x < 100 && /^\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}$/.test(normalizedPdfText(item.text));
          })
          .sort(function (a, b) { return b.y - a.y; });
        recognizedTimestampCount += timestamps.length;
        var structuralBoundaries = pageItems
          .filter(function (item) {
            return /^(Medicamento|Diagnóstico\(s\):|Nombres:|RUN:|Cama:|Sala:|Servicio:|Prescriptor:|Impreso por)$/i.test(
              normalizedPdfText(item.text)
            );
          })
          .map(function (item) { return item.y; });
        var rowStructuralPattern = new RegExp('^(?:Medicamento|Posología e indicaciones|Despacho Farmacia|Diagnóstico\\(s\\):|' +
          'Nombres:|RUN:|Cama:|Sala:|Servicio:|Prescriptor:|Fecha:|Impreso por:?)(?:\\s|$)', 'i');
        var boundaryGroups = new Map();
        (Array.isArray(pageItems.horizontalLines) ? pageItems.horizontalLines : []).forEach(function (line) {
          var key = String(Math.round(line.y * 2) / 2);
          var group = boundaryGroups.get(key) || { y: line.y, lines: [] };
          group.lines.push(line);
          boundaryGroups.set(key, group);
        });
        var tableBoundaryYs = Array.from(boundaryGroups.values())
          .filter(function (group) {
            var tolerance = 5;
            // Rayen serves two official Jasper layouts. The newer one draws each column as a
            // separate segment; the older one draws one continuous horizontal row border and no
            // vertical separators. Both geometries prove the same medication-row ownership.
            var hasContinuousTableLine = group.lines.some(function (line) {
              return line.x0 <= medicationHeader.x + tolerance &&
                line.x1 >= dispatchHeader.x + 50;
            });
            var coveredUntil = group.lines
              .slice()
              .sort(function (a, b) { return a.x0 - b.x0 || a.x1 - b.x1; })
              .reduce(function (rightEdge, line) {
                if (line.x0 > rightEdge + tolerance || line.x1 <= rightEdge) return rightEdge;
                return Math.max(rightEdge, line.x1);
              }, medicationHeader.x);
            var hasJoinedTableLine = coveredUntil >= dispatchHeader.x + 50;
            var hasMedicationCell = group.lines.some(function (line) {
              return Math.abs(line.x0 - medicationHeader.x) <= tolerance &&
                Math.abs(line.x1 - posologyHeader.x) <= tolerance;
            });
            var hasPosologyCell = group.lines.some(function (line) {
              return Math.abs(line.x0 - posologyHeader.x) <= tolerance &&
                Math.abs(line.x1 - dispatchHeader.x) <= tolerance;
            });
            var hasDispatchCell = group.lines.some(function (line) {
              return Math.abs(line.x0 - dispatchHeader.x) <= tolerance && line.x1 - line.x0 >= 50;
            });
            return hasContinuousTableLine || hasJoinedTableLine ||
              hasMedicationCell && hasPosologyCell && hasDispatchCell;
          })
          .map(function (group) { return group.y; });
        timestamps.forEach(function (timestamp) {
          var upperStructural = structuralBoundaries
            .filter(function (candidateY) { return candidateY > timestamp.y + 2; })
            .sort(function (a, b) { return a - b; })[0];
          var upperTableBoundary = tableBoundaryYs
            .filter(function (candidateY) { return candidateY > timestamp.y + 2; })
            .sort(function (a, b) { return a - b; })[0];
          var lowerBoundary = tableBoundaryYs
            // In the horizontal-only Jasper variant the timestamp baseline can sit less than
            // two PDF points above its row border. Keep a small half-point separation so the
            // real lower border is retained without accepting a line crossing the timestamp.
            .filter(function (candidateY) { return candidateY < timestamp.y - 0.5; })
            .sort(function (a, b) { return b - a; })[0];
          // Jasper draws the lower border of every medication row. Those real table lines,
          // not timestamp midpoints, keep independently wrapped rows from crossing owners.
          // A continued page may omit only the first row's top border; its nearest official
          // metadata label is then the outer cap, while the lower border remains mandatory.
          var upperBoundary = [upperTableBoundary, upperStructural]
            .filter(Number.isFinite)
            .sort(function (a, b) { return a - b; })[0];
          if (!Number.isFinite(upperBoundary) || !Number.isFinite(lowerBoundary) ||
              upperBoundary <= timestamp.y || lowerBoundary >= timestamp.y ||
              upperBoundary - lowerBoundary > 120) {
            extractionComplete = false;
            return;
          }
          // Never compact a row whose inferred bounds include patient/header/footer metadata.
          // A false horizontal boundary must fail closed to the untouched official PDF.
          var containsStructuralMetadata = pageItems.some(function (item) {
            return item.y > lowerBoundary && item.y < upperBoundary &&
              rowStructuralPattern.test(normalizedPdfText(item.text));
          });
          if (containsStructuralMetadata) {
            extractionComplete = false;
            return;
          }
          var medicationParts = pageItems
            .filter(function (item) {
              return item.x < 300 && item.y > lowerBoundary && item.y < upperBoundary;
            })
            .filter(function (item) {
              var value = normalizedPdfText(item.text);
              return !/^(Medicamento|Diagnóstico\(s\):)$/i.test(value) &&
                !/^\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}$/.test(value);
            })
            .sort(function (a, b) { return b.y - a.y || a.x - b.x; })
            .map(function (item) { return normalizedPdfText(item.text); })
            .filter(Boolean);
          var indicationParts = pageItems
            .filter(function (item) {
              return item.x >= 300 && item.x < dispatchColumnX &&
                item.y > lowerBoundary && item.y < upperBoundary;
            })
            .sort(function (a, b) { return b.y - a.y || a.x - b.x; })
            .map(function (item) { return normalizedPdfText(item.text); })
            .filter(Boolean);
          var dispatchParts = pageItems
            .filter(function (item) {
              return item.x >= dispatchColumnX && item.y > lowerBoundary && item.y < upperBoundary;
            })
            .sort(function (a, b) { return b.y - a.y || a.x - b.x; })
            .map(function (item) { return normalizedPdfText(item.text); })
            .filter(Boolean);
          var dispatchText = dispatchParts.join(' ');
          if (/^P[aá]gina\s+\d+\s+de\s+\d+$/i.test(dispatchText)) dispatchText = '';
          if (!medicationParts.length) return;
          medications.push({
            medication: medicationParts.join(' '),
            posology: indicationParts.join(' '),
            dispatch: dispatchText,
            route: '',
            note: '',
            date: '',
            dateTime: normalizedPdfText(timestamp.text),
          });
        });
      });
      return {
        medications: medications,
        extractionComplete: extractionComplete,
        recognizedTimestampCount: recognizedTimestampCount,
      };
    };

    var buildOfficialPrescriptionContent = function (firstPage, lastPage, metadata, diagnosis, medications) {
      var extracted = {
        patient: {
          name: sameRowValue(firstPage, 'Nombres:'),
          run: sameRowValue(firstPage, 'RUN:'),
          sex: sameRowValue(firstPage, 'Sexo:'),
          age: sameRowValue(firstPage, 'Edad:'),
          bed: sameRowValue(firstPage, 'Cama:'),
          room: sameRowValue(firstPage, 'Sala:'),
          service: sameRowValue(firstPage, 'Servicio:'),
          diagnosis: diagnosis,
        },
        professional: sameRowValue(lastPage, 'Prescriptor:'),
        professionalRun: sameRowValue(lastPage, 'RUN:', { last: true }),
        prescriptionDate: sameRowValue(lastPage, 'Fecha:'),
        printedBy: sameRowValue(lastPage, 'Impreso por'),
        address: sameRowValue(firstPage, 'Dirección'),
        emissionDateTime: metadata.emissionDateTime,
        folio: metadata.folio,
        medications: medications,
      };
      var requiredValues = [
        extracted.patient.name,
        extracted.patient.run,
        extracted.patient.sex,
        extracted.patient.age,
        extracted.patient.bed,
        extracted.patient.room,
        extracted.patient.service,
        extracted.professional,
        extracted.professionalRun,
        extracted.prescriptionDate,
        extracted.printedBy,
        extracted.address,
        extracted.emissionDateTime,
        extracted.folio,
      ];
      return requiredValues.every(function (value) { return normalizedPdfText(value); })
        ? extracted
        : null;
    };

    var extractOfficialPrescriptionMetadataFromDocument = function (document) {
      var streams = document.streams;
      var pages = document.pages;
      var firstPage = pages[0] || [];
      var values = [];
      streams.forEach(function (stream) {
        var expression = /\(((?:\\.|[^\\)])*)\)\s*Tj/g;
        var match;
        while ((match = expression.exec(stream))) values.push(decodePdfLiteral(match[1]));
      });
      var joined = values.join('\n');
      var folio = (joined.match(/Folio:\s*([A-Z0-9-]+)/i) || [])[1] || '';
      var emissionDateTime = [
        'Fecha emisión',
        'Fecha emisión:',
        'Fecha impresión',
        'Fecha impresión:',
      ].reduce(function (value, label) {
        return value || sameRowValue(firstPage, label);
      }, '');
      var prescriberIndex = values.findIndex(function (item) { return /^Prescriptor:\s*$/i.test(item.trim()); });
      var professional = '';
      var professionalRun = '';
      if (prescriberIndex >= 0) {
        for (var i = prescriberIndex + 1; i < values.length; i += 1) {
          var candidate = values[i].trim();
          if (!candidate || /^(RUN:|Fecha:|FIRMA|Pagina|Impreso por)/i.test(candidate)) continue;
          if (!professional) {
            professional = candidate.replace(/\s+/g, ' ').trim();
            continue;
          }
          if (/^[0-9.]+-[0-9K]$/i.test(candidate)) {
            professionalRun = formatRun(candidate);
            break;
          }
        }
      }
      return {
        folio: folio,
        emissionDateTime: normalizedPdfText(emissionDateTime),
        professional: professional,
        professionalRun: professionalRun,
      };
    };

    var extractOfficialPrescriptionContent = async function (buffer) {
      var document = await parseOfficialPdfDocument(buffer);
      if (!document.items.length) return null;
      var firstPage = document.pages[0] || [];
      var lastPage = document.pages[document.pages.length - 1] || [];
      var metadata = extractOfficialPrescriptionMetadataFromDocument(document);
      var headers = officialPrescriptionHeaders(firstPage);
      if (!headers.medicationHeader || !headers.posologyHeader || !headers.dispatchHeader) return null;
      var diagnosis = officialPrescriptionDiagnosis(firstPage, headers);
      var rowResult = officialPrescriptionMedicationRows(document.pages, headers);
      if (!rowResult.extractionComplete || !headers.diagnosisLabel ||
          !rowResult.recognizedTimestampCount ||
          rowResult.medications.length !== rowResult.recognizedTimestampCount ||
          rowResult.medications.some(function (medication) {
            return !/\bv[ií]a\b/i.test(medication.medication + ' ' + medication.posology) ||
              !normalizedPdfText(medication.posology);
          })) {
        return null;
      }
      return buildOfficialPrescriptionContent(
        firstPage,
        lastPage,
        metadata,
        diagnosis,
        rowResult.medications
      );
    };

    var extractOfficialPrescriptionMetadata = async function (buffer) {
      var document = await parseOfficialPdfDocument(buffer);
      return extractOfficialPrescriptionMetadataFromDocument(document);
    };

    var extractOfficialEpicrisisLayout = async function (buffer) {
      var document = await parseOfficialPdfDocument(buffer);
      var pages = document.pages;
      if (!pages.length) return null;
      var normalize = function (value) {
        return normalizedPdfText(value)
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase();
      };
      var recipePageIndex = -1;
      var recipeTitle = null;
      for (var pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
        var candidate = pages[pageIndex].find(function (item) {
          return normalize(item.text) === 'RECETA DE ALTA';
        });
        if (candidate) {
          recipePageIndex = pageIndex;
          recipeTitle = candidate;
          break;
        }
      }
      if (recipePageIndex < 0 || !recipeTitle) return null;
      var headerDate = pages[recipePageIndex].find(function (item) {
        return /^Fecha Ingreso:?$/i.test(normalizedPdfText(item.text));
      });
      var titleItems = pages.map(function (items) {
        return items.find(function (item) { return normalize(item.text) === 'EPICRISIS'; }) || null;
      });
      if (!headerDate || !titleItems[recipePageIndex]) return null;
      var headerBottomY = Math.max(0, headerDate.y - 22);
      var headerContentBottomY = Math.max(0, headerDate.y - 4);
      // Keep this boundary tight: the last free-text discharge indication can otherwise be
      // mistaken for recipe content because Jasper places it immediately above the title.
      var recipeTopY = recipeTitle.y + 3;
      var pageItems = pages[recipePageIndex];
      var isPageNumber = function (item) {
        return /^P[aá]g\.?(?:ina)?\s*\d+\s*(?:de|\/)?\s*\d+$/i.test(normalizedPdfText(item.text));
      };
      var partFromPage = function (items, lowerY, upperY) {
        var safeItems = (Array.isArray(items) ? items : []).filter(function (item) {
          return item.y >= lowerY && item.y <= upperY && !isPageNumber(item);
        });
        var safeLines = (Array.isArray(items && items.horizontalLines) ? items.horizontalLines : [])
          .filter(function (line) { return line.y >= lowerY && line.y <= upperY; });
        return {
          items: safeItems.map(function (item) { return { x: item.x, y: item.y, text: item.text }; }),
          lines: safeLines.map(function (line) { return { x0: line.x0, x1: line.x1, y: line.y }; }),
        };
      };
      var normalizedRun = function (value) {
        return String(value || '').toUpperCase().replace(/[^0-9K]/g, '');
      };
      var runFromItems = function (items) {
        var safeItems = Array.isArray(items) ? items : [];
        var label = safeItems.find(function (item) {
          return /^RUN\s*:?/i.test(normalizedPdfText(item && item.text).trim());
        });
        if (!label) return '';
        var inline = normalizedPdfText(label.text).trim()
          .match(/^RUN\s*:?\s*([0-9.]+-[0-9K])$/i);
        if (inline) return normalizedRun(inline[1]);
        var candidate = safeItems
          .filter(function (item) {
            return item !== label && Number(item.x) > Number(label.x) &&
              Math.abs(Number(item.y) - Number(label.y)) <= 2;
          })
          .sort(function (left, right) { return Number(left.x) - Number(right.x); })
          .map(function (item) { return normalizedRun(item.text); })
          .find(function (value) { return /^[0-9]{6,8}[0-9K]$/.test(value); });
        return candidate || '';
      };
      var recipeParts = [partFromPage(pageItems, 48, recipeTopY)];
      var control = null;
      var recipeEndPageIndex = recipePageIndex;
      var recipePatientRun = runFromItems(pageItems);
      var hasNoConflictingPatientRun = function (items) {
        var pageRun = runFromItems(items);
        return Boolean(recipePatientRun && (!pageRun || pageRun === recipePatientRun));
      };
      var isPrescriptionContinuation = function (items, part) {
        var safeItems = Array.isArray(items) ? items : [];
        var texts = safeItems.map(function (item) { return normalizedPdfText(item.text); });
        var hasMedication = texts.some(function (text) { return /^\(\*\)/.test(text); });
        var hasTableHeader = texts.some(function (text) { return /^Medicamento$/i.test(text); }) &&
          texts.some(function (text) { return /^Posolog[ií]a e indicaciones$/i.test(text); });
        var hasPrescriptionLines = Array.isArray(part && part.lines) && part.lines.length > 0;
        return Boolean(hasNoConflictingPatientRun(safeItems) &&
          (hasTableHeader || (hasMedication && hasPrescriptionLines)));
      };
      for (var continuationIndex = recipePageIndex + 1; continuationIndex < pages.length; continuationIndex += 1) {
        var continuationItems = pages[continuationIndex];
        var continuationDate = continuationItems.find(function (item) {
          return /^Fecha Ingreso:?$/i.test(normalizedPdfText(item.text));
        });
        // Jasper occasionally omits the exact "Fecha Ingreso" label on continuation pages. The
        // first recipe page still gives us a finite, safe patient-header boundary.
        var continuationHeaderBottom = continuationDate ? continuationDate.y - 22 : headerBottomY;
        var continuationHeaderContentBottom = continuationDate
          ? continuationDate.y - 4
          : headerContentBottomY;
        var controlTitle = continuationItems.find(function (item) {
          return normalize(item.text) === 'PROXIMO CONTROL';
        });
        var continuationLowerBound = controlTitle ? controlTitle.y + 3 : 48;
        var continuationPart = partFromPage(
          continuationItems,
          continuationLowerBound,
          continuationHeaderBottom
        );
        var confirmedContinuation = isPrescriptionContinuation(
          continuationItems,
          continuationPart
        );
        if (confirmedContinuation &&
            (continuationPart.items.length || continuationPart.lines.length)) {
          recipeParts.push(continuationPart);
          recipeEndPageIndex = continuationIndex;
        }
        if (controlTitle && hasNoConflictingPatientRun(continuationItems)) {
          control = {
            pageIndex: continuationIndex,
            headerItems: continuationItems.filter(function (item) {
              return item.y >= continuationHeaderContentBottom && !isPageNumber(item);
            }).map(function (item) { return { x: item.x, y: item.y, text: item.text }; }),
            items: partFromPage(continuationItems, 48, controlTitle.y + 3).items,
            lines: partFromPage(continuationItems, 48, controlTitle.y + 3).lines,
          };
          break;
        }
        if (!confirmedContinuation) break;
      }
      return {
        pageCount: pages.length,
        recipePageIndex: recipePageIndex,
        recipeTitleY: recipeTitle.y,
        headerBottomY: headerBottomY,
        headerItems: pageItems.filter(function (item) {
          return item.y >= headerContentBottomY && !isPageNumber(item);
        }).map(function (item) { return { x: item.x, y: item.y, text: item.text }; }),
        recipeParts: recipeParts,
        recipeEndPageIndex: recipeEndPageIndex,
        control: control,
        titleItems: titleItems.map(function (item) {
          return item ? { x: item.x, y: item.y } : null;
        }),
      };
    };

    return {
      extractOfficialPrescriptionMetadata: extractOfficialPrescriptionMetadata,
      extractOfficialPrescriptionContent: extractOfficialPrescriptionContent,
      extractOfficialEpicrisisLayout: extractOfficialEpicrisisLayout,
    };
  };

  var api = { create: create };
  root.HhrOfficialPdfReading = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
