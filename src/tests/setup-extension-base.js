// What the extension loads before the modules that read it, in every world: its map of Eloísa
// (contratos/eloisa-map.js), shared text/DOM utilities, and in the ficha, marks + shared observer hub.
// The tests do the same.
import '../../extension/contratos/shared-text-dom.js';
import '../../extension/contratos/eloisa-map.js';
import '../../extension/contratos/clinical-formatters.js';
import '../../extension/ficha/hhr-ficha-marks.js';
import '../../extension/ficha/hhr-dom-observer-hub.js';
import '../../extension/ficha/hhr-ficha-dialog-parts.js';
