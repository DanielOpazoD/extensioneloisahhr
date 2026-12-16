# Arquitectura de la extensión Eloísa HHR

El manifiesto carga los adaptadores MAIN en el contexto de Rayen. Los scripts aislados
montan la interfaz y hacen solicitudes al service worker. El worker verifica la identidad
y el acceso para las operaciones clínicas. Eloísa y HHR conservan la autoridad sobre los
datos que cada sistema registra.

## Dónde empezar

| Flujo | Entrada y responsable | Autoridad y estado | Prueba |
| --- | --- | --- | --- |
| Listas de Rayen | [Adaptador MAIN](../extension/listas/hhr-continuous-worklist-main.js), [episodio de la fila](../extension/listas/hhr-worklist-print-column.js) y [composición de enfermería](../extension/listas/hhr-nursing-worklist.js) | La fila y las acciones nativas pertenecen a Rayen. Las acciones de extensión comparten el episodio del enlace inequívoco. | [React con módulos sintéticos](../src/tests/rayen-import/unifiedNursingWorklist.test.js) |
| Presentación de listas, menú e Historial | [Listas y menú](../extension/listas/hhr-native-worklist-presentation.js), [contenido del menú](../extension/listas/hhr-worklist-drawer.js) e [Historial](../extension/ficha/hhr-history-date-navigation.js) | Los cambios de tablas y menú activan su propio refresco. El historial navega entre las publicaciones que Eloísa ya cargó. | [Listas en Chromium](../scripts/smoke-native-worklists.mjs), [diálogos y menú](../scripts/smoke-worklist-overlays.mjs) |
| Recetas y solicitudes | [Montaje de Centro HHR](../extension/contenido/content-prescription-print.js), [contrato de carga diferida](../extension/contratos/center-bundle-contract.js), [barra flotante](../extension/centro/hhr-operations-bar-runtime.js), [panel](../extension/centro/hhr-center-shell-runtime.js) y [borradores](../extension/centro/hhr-request-drafts.js) | Los módulos y estilos del modal se cargan bajo demanda al primer clic (`RAYEN_LOAD_CENTER_BUNDLE`, validado por origen estricto `fichamedico.rayensalud.cl`). El contexto del episodio se confirma antes de restaurar datos. | [Carga diferida](../src/tests/rayen-import/centerLazyBundleExtension.test.ts), [panel en Chromium](../scripts/smoke-center-workspace.mjs) |
| Cambio de turno registrado en Eloísa | [Escritura clínica nativa](../extension/clinico/clinical-handoff-runtime.js) | Rayen conserva la observación. El worker comprueba permisos, vuelve a leer el registro y usa la [protección contra duplicados](../extension/clinico/clinical-write-runtime.js) ante un resultado incierto. | [Registro del cambio de turno](../src/tests/rayen-import/clinicalHandoffRuntimeExtension.test.ts) |
| Entrega de enfermería del censo HHR | [Montaje de fila](../extension/entrega-enfermeria/nursing-handoff-dialog.js), [editor aislado](../extension/entrega-enfermeria/nursing-handoff-editor.js) y [operaciones del worker](../extension/entrega-enfermeria/nursing-handoff-pilot.js) | HHR fija fecha censal, turno y versión. El worker vincula el acceso y el borrador de la vista al profesional y al episodio. La confirmación de HHR habilita el ✓. | [Autoridad y alcance](../src/tests/rayen-import/nursingHandoffPilot.test.js), [editor](../src/tests/rayen-import/nursingHandoffEditor.test.js) |
| Conexión y captura clínica | [Transporte de Ficha](../extension/fichamedico/fichamedico-transport-runtime.js), [censo directo desde worker](../extension/fichamedico/fichamedico-worker-census-runtime.js), [cliente clínico con cuota y deduplicación](../extension/fichamedico/fichamedico-clinical-client.js) y [captura coordinada](../extension/censo/rayen-sync-bundle-runtime.js) | El worker lee el censo como vía primaria usando sus `host_permissions` (0 prefight CORS desde la pestaña) y conserva la sesión verificada y pistas visibles de la pestaña. | [Resiliencia de conexión](../src/tests/rayen-import/connectionResilienceExtension.test.ts), [paquete y reinyección](../scripts/smoke-rayen-extension-runtime.mjs) |
| Documentos pesados (Excel y PDF) | [Cliente offscreen del worker](../extension/documentos/offscreen-document-client.js), [worker de documentos en `syslab-offscreen.html`](../extension/documentos/offscreen-document-worker.js) y [coordinador offscreen](../extension/syslab/offscreen-coordinator.js) | `xlsx`, `jspdf`, `pdf-lib` y sus constructores cargan bajo demanda fuera del arranque en frío del service worker (-65 % de peso al despertar MV3). | [Pipeline offscreen de documentos](../src/tests/rayen-import/offscreenDocumentPipelineExtension.test.ts) |
| Observación DOM, contratos y diagnóstico | [Concentrador DOM](../extension/ficha/hhr-dom-observer-hub.js), [utilidades de texto/DOM](../extension/contratos/shared-text-dom.js), [formateadores clínicos](../extension/contratos/clinical-formatters.js), [diagnóstico 0-PHI](../extension/estado/extension-diagnostic-snapshot.js) y [contratos tipados](../contracts/extension-contracts.d.ts) | Todos los observadores globales de Ficha Médico (presentación, ciclo de vida UI, transiciones, pautas y entrega de enfermería) comparten 3 observadores con aislamiento de errores, preservación de mutaciones en vuelo (`takeRecords()`) y presupuesto de latencia (`perf()`/`resetPerf()`); `check:contracts` vigila 9 interfaces (71 miembros) y 79 rutas; el popup copia diagnóstico técnico 0-PHI en 1 clic restringido a páginas propias de la extensión. | [Hub DOM](../src/tests/rayen-import/domObserverHubAndSharedUtilsExtension.test.ts), [contratos](../src/tests/rayen-import/boundaryContractsExtension.test.ts), [diagnóstico 0-PHI](../src/tests/rayen-import/extensionDiagnosticExtension.test.ts) |

## Consulta durante Evolución

El [panel](../extension/ficha/hhr-ficha-labs.js) controla el episodio, la solicitud vigente y el cierre.
El [espacio de consulta](../extension/ficha/hhr-ficha-evolution-workspace.js) organiza las vistas junto al editor.
Al ocultar la pestaña o cambiar de episodio, descartar lecturas tardías y retirar el contenido que ya no corresponde.
Después de vincular, volver a leer con el acceso vigente. Si una escritura quedó incierta, consultar lo confirmado antes de reintentar.

| Flujo | Dónde cambiarlo | Origen y prueba |
| --- | --- | --- |
| Laboratorio | [Series, etiquetas y copia](../extension/ficha/hhr-ficha-lab-model.js) y [gráfico](../extension/ficha/hhr-ficha-lab-trend.js) | El [worker](../extension/syslab/episode-labs.js) comprueba el acceso al episodio. Probar [vinculación y lotes](../src/tests/rayen-import/episodeLabs.test.js), [panel](../src/tests/rayen-import/fichaLabs.test.js) y [copia](../src/tests/rayen-import/fichaLabsCopy.test.js). |
| TAC | [Listado, texto y PDF](../extension/ficha/hhr-ficha-radiology.js) | El mismo worker resuelve el estudio en MMRAD. Validar episodio y panel vigente antes de mostrar la respuesta. Probar el caso MMRAD en `episodeLabs.test.js`. |
| Signos vitales | [Nombres y reglas de presentación y copia](../extension/ficha/hhr-ficha-vital-strip.js), [tarjetas](../extension/ficha/hhr-ficha-reading-surfaces.js), [selección](../extension/ficha/hhr-ficha-evolution-workspace.js) y [promedios](../extension/ficha/hhr-ficha-vital-analysis.js) | [Ruta](../extension/salud/worker-routes.js) `EVOLUTION_NOTES_REQUEST` con `vitalControls`. HGT procede de los controles de Eloísa. Probar [promedios](../src/tests/rayen-import/fichaVitalAnalysis.test.js). |

**Al interrumpir la consulta**

- El [cargador](../extension/salud/runtime-loader.js) comparte solicitudes por documento. Los estilos y scripts se inyectan en paralelo.
  Una recarga del mismo marco recibe otra carga. Ver [aislamiento y reintento](../src/tests/rayen-import/deferredFichaBundlesWorker.test.ts).
- [La vista de laboratorio](../extension/ficha/hhr-ficha-labs.js) espera la escritura pendiente del episodio y solicita una lectura nueva.
  La espera y el aviso pertenecen al documento. No sobreviven a su cierre. Si se pierde la conexión, comprobar en HHR si se guardó el cambio antes de reenviarlo.
- Al recuperar la ficha, la selección automática sigue el último control. La selección manual conserva el instante elegido.
  Si falta ese control, la copia espera una selección verificable. El [recorrido de Chromium](../scripts/check-evolution-workspace.mjs)
  comprueba el borrador, la selección, el TAC y su visor PDF. Se ejecuta con `node scripts/capture-evolution-reader.mjs WORKTREE /tmp/hhr-lector`.
- El [ciclo de vida](../extension/centro/hhr-prescription-ui-lifecycle.js) retira los observadores y eventos de navegación al abortar.
  Ver [reinyección y limpieza](../src/tests/rayen-import/prescriptionUiLifecycleExtension.test.js).

Para revisar estos recorridos con datos sintéticos, ejecutar
`npx vitest run fichaLabs fichaVitalAnalysis episodeLabs nursingHandoffConnection`.
Al añadir un archivo, revisar el [orden de carga](../extension/contratos/center-bundle-contract.js) antes de probar la vista.

## Contrato del editor de entrega al censo HHR

[El contrato de mensajes](../extension/contratos/message-contract.js) valida la forma; el [worker](../extension/entrega-enfermeria/nursing-handoff-pilot.js)
comprueba el origen, propietario y documento. Las decisiones clínicas se mantienen en su
operación y se prueban por separado.

| Acción | Quién la envía | Datos y resultado |
| --- | --- | --- |
| Abrir | Lista de enfermería | Episodio. Devuelve un identificador de editor para el documento actual. |
| `context`, `read` | Marco del editor | Identificador de editor y, para relecturas, fecha, turno y versión conocida. Devuelve el contexto o el registro verificado. |
| `draft`, `save` | Marco del editor | Identificador, fecha, turno y versión. `draft` omite el texto al retirar el borrador. `save` exige el texto y espera confirmación de HHR. |
| `connect`, `disconnect`, `connect-inline` | Marco del editor o, para `connect-inline`, documento de la lista | Identificador. El worker verifica la pertenencia al documento y a la sesión que abrió el editor. |
| `hosted-result` | Portal de conexión de HHR | Identificador de la solicitud y vencimiento cuando se autoriza. HHR conserva su control de conexión. |
| `close` | Documento de la lista | Identificador. Revoca el editor al salir o al retirar la fila. |

Los fallos inesperados del enrutador devuelven `OPERATION_FAILED` y el texto previsto
para la operación. Los estados de dominio siguen distinguiendo cambio de sesión,
conflicto, guardado incierto y confirmación.

## Verificación de cambios

Para cada cambio, ubicar la entrada, el responsable del estado, la fuente autorizada
y una prueba que compruebe el resultado visible. Ante cambios de Rayen desconocidos,
probar que la vista nativa sigue disponible. Para una acción clínica, probar también
identidad ambigua y cambio de sesión o episodio con datos sintéticos.

## Herramientas para cambiar con seguridad

| Pregunta | Herramienta |
| --- | --- |
| ¿Qué decidió el responsable y qué prueba lo cuida? | [docs/decisiones.md](decisiones.md) y `npm run check:decisions` |
| ¿Cómo se ve la página ahora: ejes de tablas, íconos, qué regla CSS gana? | [scripts/inspect/](../scripts/inspect/README.md) |
| ¿Qué dibuja Eloísa en una página guardada, sin datos del paciente? | `node scripts/inspect/saved.mjs <sections\|columns\|icons\|states\|times\|bar> <página.html>` |
| ¿Dónde está algo en Eloísa? | [contratos/eloisa-map.js](../extension/contratos/eloisa-map.js) y `npm run check:eloisa-map` |
| ¿Se comporta igual sobre la estructura de una página real? | [scripts/fixtures/](../scripts/fixtures/README.md) y `scripts/capture-real-structure.mjs` |
| ¿Cómo marco la página sin dejar rastro? | [ficha/hhr-ficha-marks.js](../extension/ficha/hhr-ficha-marks.js): `owner(nombre)` y `pass(nombre, run, clear)` |
| ¿Está todo en verde antes del PR? | `npm run verify` |
| ¿Qué versión publica la rama, y cómo se pone al día con `main`? | `npm run release:prepare` y `npm run release:sync` |

## Carpetas de `extension/`

Desde 0.48.243 cada archivo vive en la carpeta de su tema. La carpeta no cambia cómo se carga: el
manifiesto, `importScripts` del worker y los `<script src>` de las páginas nombran la ruta completa
(`ficha/hhr-ficha-themes.css`) y siguen decidiendo dónde y en qué orden. [El guion del cambio](../scripts/move-extension-files.mjs)
(`--plan` muestra el reparto) es el registro de qué archivo fue a cada carpeta; `--refs` reescribe las
referencias a los nombres antiguos y puede volver a correrse sobre una rama que se rebasa.

| Carpeta | Qué contiene |
| --- | --- |
| raíz | `manifest.json`, `background.js` (las rutas de `importScripts` son relativas a él), `vendor-lock.json` y las páginas HTML. Las páginas no se mueven porque se abren por su dirección: el popup, el documento offscreen, las ventanas de Syslab y Exalab, el editor de entrega y el acceso a Urgencias que HHR reconoce por `/urgency-login.html`. |
| `ficha/` | Presentación compacta de la ficha: `hhr-ficha-*` (JS y CSS), `ficha/hhr-native-ficha-presentation.js`, el Historial, el Plan y las notas de evolución. |
| `listas/` | Listas de trabajo de Eloísa, el menú lateral (clima, nacimientos, accesos) y el regreso a la lista. |
| `centro/` | Centro HHR: panel, recetas, laboratorio, imágenes, solicitudes, vista previa de documentos y `centro/hhr-ui.js`. |
| `clinico/` | Lecturas y escrituras clínicas (`clinical-*`), pautas, antecedentes y la autorización por episodio. |
| `fichamedico/` | Lector de Ficha Médico (`fichamedico-*`) y su adaptador MAIN `fichamedico/inject-fichamedico.js`. |
| `gestion-camas/` | Gestión de Camas (`gestion-camas-*`), CUDYR, su adaptador MAIN y el editor de pacientes. |
| `censo/` | Captura coordinada del censo Rayen → HHR y su recuperación. |
| `documentos/` | Epicrisis, informes, auditoría, impresión de PDF y el ZIP de auditoría. |
| `entrega-enfermeria/` | Entrega de enfermería al censo HHR (`nursing-handoff-*`). |
| `urgencia/` | Acceso a Rayen Urgencias y DAU (`urgency-*`). |
| `syslab/` | Syslab, el visor de resultados y el documento offscreen. |
| `exalab/` | Conexión personal con Exalab. |
| `salud/` | Salud de la conexión (`health-worker-runtime.js`), relés y reinyección consolidada (`relay-reinjection-runtime.js`), tabla de rutas del worker (`worker-routes.js`), generación de ejecución (`runtime-generation.js`) y reparación. |
| `contenido/` | Entradas de los content scripts (`content-*`). |
| `contratos/` | Contratos compartidos entre mundos: mensajes, offscreen, bundle diferido de Centro HHR (`center-bundle-contract.js`), formateadores clínicos puros (`clinical-formatters.js`), código de traspaso, errores transitorios/reintentos (`clinical-read-error-contract.js`), utilidades de texto/DOM (`shared-text-dom.js`) y orígenes HHR (`hhr-origin-policy.js`). Sus tipos de frontera viven en [`contracts/extension-contracts.d.ts`](../contracts/extension-contracts.d.ts). |
| `estado/` | Popup de estado, diagnóstico técnico copiable 0-PHI (`extension-diagnostic-snapshot.js`), descarga e identidad del paquete. |
| `vendor/` | Bibliotecas de terceros fijadas en `vendor-lock.json` (jsPDF, pdf-lib, xlsx, PDF.js). |
| `icons/`, `forms/`, `installation/` | Imágenes y formularios oficiales. |

## Consultas previas a la API de Rayen

La API de Eloísa (`fichamedicoback.rayensalud.cl`) está en otro dominio que la página, y cada consulta lleva
`Authorization`. Por eso Chrome pregunta antes con un `OPTIONS` (CORS). El servidor no dice cuánto recordar la
respuesta, así que Chrome la olvida a los 5 s: en el HAR del 28-11-2026 fueron 92 de 195 consultas, y las dos
peores esperas (13 s y 3,2 s) fueron ese `OPTIONS`, no los datos. La única regla de red de la extensión,
[`salud/eloisa-preflight-rules.json`](../extension/salud/eloisa-preflight-rules.json), agrega
`Access-Control-Max-Age: 7200` (dos horas, el máximo que Chrome admite) a esas respuestas. Solo vale para `OPTIONS` hechas desde las páginas de Eloísa a
las APIs de Rayen que la extensión ya alcanza (permiso `declarativeNetRequestWithHostAccess`, sin advertencia).
No toca datos ni consultas. Chrome recuerda el permiso por dirección exacta: el sondeo de Eloísa cada 10 s y
volver a abrir una ficha ya no repiten la pregunta. `eloisaPreflightRules.test.js` vigila que la regla siga así
de acotada.

## Comprobaciones de estructura

Los archivos publican objetos en `globalThis`. El manifiesto, los paquetes diferidos y el worker determinan dónde están disponibles.

- `npm run check:load-order` ([script](../scripts/check-load-order.mjs)) enumera los contextos y comprueba referencias entre módulos.
- `npm run check:contracts` ([script](../scripts/check-contracts.mjs)) informa la cantidad de interfaces, miembros y rutas.
  Comprueba la paridad con [las declaraciones](../contracts/extension-contracts.d.ts), el protocolo del puente,
  las rutas del worker y los enlaces relativos de esta guía.

### Alcance de `https://*.netlify.app/*` en el manifiesto

Chrome MV3 solo admite comodines de subdominio completo (`*.netlify.app`) y no permite patrones de sufijo parcial como
`*--testinghhr.netlify.app`, por lo que las vistas previas de despliegue de Netlify (`deploy-preview-*--testinghhr.netlify.app` y
`deploy-preview-*--hhr-entorno-prueba.netlify.app`) requieren `https://*.netlify.app/*` en `manifest.json`. La defensa en profundidad
vive en [`contratos/hhr-origin-policy.js`](../extension/contratos/hhr-origin-policy.js), que filtra con regex estricto antes de
instalar cualquier listener o sondear pestañas (verificado por las pruebas de `hhrPublishedOriginExtension.test.ts` y el smoke
en Chromium).
- `npm run check:shape` ([script](../scripts/check-code-shape.mjs)) es un trinquete: las líneas de más de 160
  caracteres, los archivos de más de 800 líneas, los `!important` y `:has()` de las hojas y del CSS
  que escriben los scripts pueden bajar, nunca subir, respecto de
  [la línea base](../scripts/code-shape-baseline.json). Al mejorar, `node scripts/check-code-shape.mjs --update`.
  Un `:has()` que Chrome tendría que comprobar en mucho de la página se reemplaza con una marca `data-hhr-*` que
  pone la vista al marcar lo demás (0.48.257: `data-hhr-round-holds` en la ronda, `data-hhr-vital-cell` en cada
  medición, marcas en la raíz para Ejecución de cuidados y las listas).
- `npm run check:style` ([script](../scripts/check-style-literals.mjs)) es un trinquete para los colores y tamaños
  escritos a mano: por archivo, los colores hex, `rgb()`/`hsl()` y los tamaños de letra en px de las hojas y del CSS
  que escriben los scripts pueden bajar, nunca subir, respecto de [la línea base](../scripts/style-literals-baseline.json).
  Un valor nuevo toma un token de `ficha/hhr-ficha-tokens.css`; el valor por defecto de `var(--token, …)` no cuenta.
  Al bajar, `node scripts/check-style-literals.mjs --update`.
- `npm run check:source-tests` ([script](../scripts/check-source-tests.mjs)) es otro trinquete, para las pruebas que
  leen la fuente de `extension/` y buscan palabras en ella (`toContain('…')`, `toMatch(/…/)`): su número por
  archivo de prueba puede bajar, nunca subir, y un archivo nuevo empieza en cero. Las guardias negativas
  (`.not.toContain`) no cuentan. Una prueba nueva carga el módulo y prueba lo que hace. Al bajar,
  `node scripts/check-source-tests.mjs --update`.

Lo que la extensión sabe de las secciones del Resumen de Eloísa (su id, si tienen lectura propia, estilo común o
nada, y qué leyenda de la barra lleva a cada una) está en un solo archivo,
[`ficha/hhr-eloisa-sections.js`](../extension/ficha/hhr-eloisa-sections.js). Su prueba
(`eloisaSectionsCatalog.test.js`) falla si un archivo escribe un id de sección que el catálogo no tiene, o si una
sección marcada `native` empieza a usarse sin cambiar su marca.
Cuando Eloísa muestra en el Resumen una sección que el catálogo no tiene,
[`ficha/hhr-ficha-section-report.js`](../extension/ficha/hhr-ficha-section-report.js) guarda su id (solo el id, con el
primer y el último día) en `chrome.storage.local` (`hhr-eloisa-unknown-sections-v1`), y la ventana de estado lo
muestra. Es la señal de que Eloísa cambió: se lee la sección y se agrega al catálogo.

El CI corre en paralelo: pruebas unitarias y paquete (`unit`), extensión en Chromium (`runtime`) y capturas visuales
(`captures`, repartidas en 3 shards `summary`/`views`/`flow` y filtradas mediante `scripts/ci-captures-scope.mjs` en
PRs que no tocan vistas ni capturas; en `main` siempre corren los tres shards). `extension-ci`, la comprobación que
piden `main` y la publicación, exige `scope`, `unit`, `runtime` y que `captures` pase (o haya sido omitido de forma
explícita en un PR sin cambios visuales).

## Plan de mejora técnica (27-11-2026)

Medido en 0.48.237: 246 archivos JS en una carpeta plana, 203 objetos globales, 442 líneas de más de 160
caracteres, 495 `!important` en el CSS, 275 comprobaciones que buscan texto en el código fuente y un CI de
4 min 40 s. Cada etapa es un cambio propio, con las capturas como red.

| Etapa | Qué | Meta |
| --- | --- | --- |
| 1 | Orden de carga y forma del código en CI; CI en paralelo; esperas por condición | Hecho en este cambio |
| 2 | `background.js` legible: sin líneas anchas, la autorización por episodio con nombre; el presupuesto de líneas sube a 1.650 porque el ancho ya lo vigila `check:shape` | Hecho en 0.48.238 (25 → 0 líneas anchas) |
| 3 | `extension/` por tema, en un solo cambio con un guion que mueve los archivos y reescribe manifiesto, `importScripts`, páginas, pruebas, guiones y documentación | Hecho en 0.48.243: 267 archivos en 18 carpetas; en la raíz quedan el manifiesto, el worker, `vendor-lock.json` y las páginas ([mapa](#carpetas-de-extension)) |
| 4 | CSS: sin ids ficticios para ganar peso; cada `!important` que sobre, quitado con su medida antes y después | 0.48.239–0.48.257: `!important` 745 → 482, `:has()` 285 → 231. 0.48.337–0.48.338: **0 ids ficticios** (`4 → 0`), **0 archivos > 800 líneas** (`hhr-ficha-themes.css` 925 → 779), `:has()` totales **188 → 135** (`hhr-ficha-round-layout.css` `26 → 0`, `hhr-native-ficha-presentation.js` `25 → 0`) |
| 5 | Las comprobaciones que leen el código fuente pasan a probar comportamiento | Bajó de 275 → 225 → 125 → 82 → **45** (-84 %) tras migrar `codeRabbitHardeningExtension.test.ts` y 7 suites de runtime (`clinicalPanel`, `fichamedicoPatientContext`, `imagingCenter`, `messageContract`, `clinicalHandoff`, `gestionCamasConnectionIndicator`, `prescriptionCenter`) a ejecución directa y `loadWorker()`; `eloisa-map-baseline.json` llegó a **0 copias** |
| 6 | Utilidades repetidas (`normalize`, `plain`, `el`) en un módulo común | Hecho en 0.48.334 (`contratos/shared-text-dom.js`, 18 copias unificadas) |
| 7 | Estabilidad de sincronización, arranque rápido MV3 y arquitectura sin grasa (Olas 1–4, 0.48.331–0.48.334) | Hecho: censo worker-first con cuota/deduplicación y contrato único de errores; Excel/PDF movidos a `syslab-offscreen.html` (arranque del worker 2.932 KB → 1.031 KB, -65 %; `background.js` 1.204 → 745 líneas); hub único de observadores DOM (9 → 3); `salud/` consolidado (-10 micro-archivos); contratos de frontera tipados y verificados en CI |
| 8 | Carga diferida de Centro HHR, cero archivos `.js` >800 líneas, diagnóstico 0-PHI y poda CSS (Iteraciones A–D, 0.48.335–0.48.337) | Hecho: Ficha Médico `document_idle` baja de 1.229 KB a 867 KB (-362 KB / -29,4 %) + -64 KB de CSS diferido al primer clic en Centro HHR; `prescription-print.js` (980 → 448) y `content-prescription-print.js` (1.009 → 747) divididos (**0 archivos `.js` >800 líneas**); guardias `document.hidden` en timers de 60 s; diagnóstico técnico copiable 0-PHI en popup; `hhr-ficha-themes.css` podado (`:has()` 58 → 23, `!important` 177 → 151, líneas anchas 28 → 1); `source-tests` 125 → **82** |
| 9 | Segunda ola de carga diferida, CI paralelo por shards y suite de caos MV3 (0.48.338–0.48.340) | Hecho: CI visual en 3 shards paralelos + filtro por alcance (`scripts/ci-captures-scope.mjs`); segunda ola diferida (`templates`, `checklists`, `nursing-handoff`: `document_idle` 875,6 → 752,7 KB JS / -38,8 % acumulado); suite de caos controlado MV3 y red hospitalaria (`src/tests/rayen-import/mv3NetworkChaosResilience.test.ts`: 503/429 parciales, 401 a mitad de lote, coalescing bajo fallo, semáforo sin fugas, desalojo de caché negativo, deriva de cuenta y reinicio en frío de service worker) |
| 10 | Blindaje zero-crash MAIN, diagnóstico de degradaciones 0-PHI y tercera ola diferida por ruta (0.48.341–0.48.342) | Hecho: `ErrorBoundary` + `try/catch` fail-safe y verificación estructural Webpack en los 4 hooks `MAIN` + ring-buffer 0-PHI en Diagnóstico Técnico (`RAYEN_REPORT_DEGRADATION`); tercera ola diferida por ruta (`worklist` ~61 KB y `ficha-view` ~427 KB JS + ~188 KB CSS) reduciendo `document_idle` eager a **264,8 KB JS** (`34` scripts, **-78,5 %** acumulado desde `1.229 KB`) y **77,9 KB CSS** (`7` hojas, **-70,7 %**) |
| 11 | Deuda final: 0 `source-tests` de runtime, poda `:has()` caliente y presupuesto de latencia DOM (0.48.343) | Hecho: 13 suites residuales migradas a pruebas conductuales (`source-tests` **45 → 20**, **-92,7 %** desde `275`, **0 en runtime**); `:has()` podados en listas, menú, historial y evoluciones (**135 → 97**, **-48,4 %** desde `188`) con atributos `data-hhr-*` O(1); telemetría `perf()`/`resetPerf()` en `HhrDomObserverHub` (9 interfaces / 70 miembros) y aserción de presupuesto real de latencia DOM en `capture-evolution-reader.mjs` |
| 12 | CI con caché Playwright por versión, `MAIN document_start` liviano, hub DOM único y holgura en troncales (0.48.344–0.48.346) | Hecho: caché Chromium fijada por versión de `playwright` + shards rebalanceados (<2 min por shard); `MAIN document_start` reducido de **22 a 16 scripts** (**162,8 → 123,2 KB**, **-24,3 %**) con respaldo de censo `MAIN` diferido (`mainCensusFallbackFiles`, 30 mundos / 71 miembros); 4 `MutationObserver` globales unificados en `HhrDomObserverHub` con drenaje `takeRecords()`; holgura real en troncales (`content-prescription-print.js` 796 → 693, `clinical-checklist-dialog.js` 793 → 676, `hhr-lab-center.js` 792 → 562, `background.js` 789 → 716, `inject-fichamedico.js` 766 → 624) |

## Cuando Rayen cambia de estructura

1. Revisar la ruta y los selectores en `extension/contratos/eloisa-map.js` y su copia MAIN.
   El reconocimiento de barras, pestañas y esperas está en `extension/ficha/hhr-ficha-loading-dom.js`.
2. Distinguir navegación, guardado y recarga parcial en `hhr-ficha-loading-stage.js`.
   `hhr-ficha-transitions.js` espera la presentación de la pestaña. Mantener los límites de espera,
   el movimiento reducido y la prioridad de los errores visibles.
3. Separar el estado de cada episodio de la geometría compartida. Invalidar respuestas tardías
   incluso en una vuelta A → B → A. Si el módulo no reconoce la estructura, devolver sus marcas
   mediante `hhr-ficha-marks.js` y conservar los controles nativos.
4. Reproducir con datos ficticios. Ejecutar `node scripts/capture-transitions.mjs WORKTREE /tmp/hhr-transiciones`
   para comprobar los fotogramas intermedios y `npm run verify` para comprobar el alcance de la rama.

## Cómo se actualiza el Resumen

1. `contenido/content-prescription-print.js` agrupa los cambios estructurales antes de pintar.
   Los cambios de hora que puede resolver el lector de signos siguen su ruta corta.
2. `ficha/hhr-native-ficha-presentation.js` coordina los lectores de la vista visible.
   Las acciones de abrir indicaciones pertenecen a `hhr-ficha-order-details.js`.
   El lector general respeta esa apertura aunque Eloísa tarde en reemplazar el texto.
3. `hhr-ficha-round-map.js` reconoce el papel de cada elemento. `hhr-ficha-round-layout.js`
   observa las columnas y mide el contenido. CSS Grid distribuye el espacio restante de Alertas.
   Las coordenadas de cada elemento son locales. Las acciones clínicas siguen en su nodo original.
4. En un cambio de episodio se limpian los filtros y se cierra el lector de evoluciones.
   Los botones sin datos propios pueden permanecer si sigue la misma cabecera y se valida de nuevo.
   Al salir de la ficha hay que liberar los controles y observadores de la vista anterior.

## Medir una navegación repetida

Con Chromium de Playwright instalado, ejecutar `node scripts/bench-ficha.mjs` y repetir con
`node scripts/bench-ficha.mjs v0.48.542` en el mismo equipo y sin otras pruebas en paralelo.
Tras cinco cambios de calentamiento se reemplazan las tarjetas a dos anchos con el detalle abierto.
Se miden treinta cambios conservando el contenedor. Se comparan el refresco síncrono, el tiempo hasta el siguiente fotograma,
los callbacks del observador, los nodos, los manejadores y la memoria JS tras recolección.
El ensayo falla si se acumulan suscripciones o desaparece la ronda. La memoria y los tiempos
se informan como tendencias. Una muestra aislada no acredita una fuga ni mide la red de Rayen.

Para 300 cambios en el mismo equipo, usar `HHR_FICHA_P95_MS=35 node scripts/bench-ficha.mjs WORKTREE 300`.
El límite local es opcional. El ensayo comprueba los nodos al comienzo, a mitad y al final,
y registra p50, p95, p99, máximo y cuántas actualizaciones tardaron al menos 50 ms.
Repetir con la misma cantidad de cambios en ambas versiones y sin otras pruebas simultáneas.

### Distinguir actualización y reconstrucción

- El banco de `WORKTREE` comprueba tres actualizaciones adicionales sin sustituir la grilla, fuera de los tiempos medidos.
  Cada una admite hasta seis mutaciones de hijos y 24 de atributos en `main`. La referencia sintética ronda cuatro y 16.
  Si se excede, inspeccionar `--writes` y comprobar si se recrean controles antes de ajustar el límite.
- `node scripts/bench-ficha.mjs WORKTREE 100 --replace --modules` desglosa el trabajo síncrono
  en la página sintética. `opening` corresponde al montaje inicial y `scenarios[].sections` separa los refrescos.
  Los tiempos incluyen funciones anidadas y cálculo de estilos forzado. Evitar sumarlos o compararlos
  directamente con la latencia de red o el primer fotograma visible.
- `node scripts/bench-ficha.mjs WORKTREE 100 --replace` sustituye la grilla cada cinco cambios.
  Comparar por separado los percentiles de cada escenario. Cada fase registra el trabajo
  síncrono que realiza el módulo, incluido el cálculo de estilos que haya provocado.
- Añadir `--writes` en una ejecución aparte para contar cambios de atributos y de hijos.
  No usar esa ejecución para comparar latencias. El observador añade trabajo.
- `node scripts/inspect/summary-css.mjs --rebuild --json` permite localizar los selectores
  más activos en la primera organización de una grilla. El número de intentos de coincidencia
  por sí solo no predice el tiempo que percibe el usuario.

### Cuándo diferir otra parte de la ficha

Medir también el primer detalle. En diciembre de 2026 se comparó en Chromium el paquete de ficha con una variante
que aplazaba el gráfico, Radiología y el análisis de signos hasta la primera consulta. Se alternaron 10 aperturas
por variante y tanda tras el calentamiento, en páginas nuevas del mismo navegador con el resumen sintético y los
archivos ya en memoria. Se midió la inyección y el montaje hasta forzar el cálculo de la distribución, y luego
el primer gráfico. La mediana de apertura mejoró entre 0 y 1,5 ms en tres tandas. El detalle tardó entre 0,2 y 0,6 ms más.
El ensayo excluye el intercambio con el worker y la red. La diferencia no justifica otra ruta de carga.

### Ensayo de reversión local

1. Usar una carpeta temporal y un perfil desechable de Chromium, sin sincronización ni acceso a servicios reales.
   Conservar intacta la carpeta habitual de Chrome. Elegir dos versiones ya publicadas.
2. Para cada versión verificar el commit de origen de `release.json`, el SHA-256 del ZIP y las huellas de ambos archivos
   en GitHub. Rechazar diferencias y paquetes incompletos. Usar los archivos publicados sin recompilarlos.
3. Cargar la versión nueva en la carpeta temporal. Abrir el [resumen sintético](../scripts/summary-visual-fixture.mjs)
   interceptando la navegación y bloqueando la red. Comprobar la versión en el worker y un único panel de ronda visible.
4. Cerrar Chromium y repetir con la versión anterior y después con la nueva en la misma ruta y perfil.
   Comprobar la misma identidad de extensión y la ausencia de errores de página. Descartar el perfil al terminar.

Ensayo de referencia en diciembre de 2026 con 0.48.630 → 0.48.626 → 0.48.630. Este ensayo cubre el arranque local
y la presentación sintética. Las sesiones externas y la compatibilidad de escrituras requieren comprobaciones independientes.


### Primer componente aislado de Signos vitales

El [lector](../extension/ficha/ficha-evolution-notes.js) verifica el episodio de la pestaña y las claves de episodio que devuelve la fuente antes de proyectar el historial o los formularios. Solo combina PAS y PAD si comparten evento o formulario y hora verificable. Las referencias al registro original se quedan en el trabajador.

En [Evolución](../extension/ficha/hhr-ficha-evolution-workspace.js), el selector y la vista previa conservan su función. La cuadrícula recibe filas de lectura y las casillas omitidas. Usa Shadow DOM con los tokens del tema, sin registrar clases en la página. Si no puede aislarse, monta el mismo contenido en su contenedor normal. Una respuesta incompleta libera el historial anterior y permite reintentar o elegir los valores nativos disponibles. Una respuesta tardía debe pasar la revisión de episodio, montaje y solicitud vigente.

El [Resumen](../extension/ficha/hhr-ficha-instruments.js) mantiene la tarjeta de Eloísa como primera opción. Si está vacía, reutiliza la lectura compartida y actualiza solo las mediciones recuperadas que cambien. Mantiene esos nodos accesibles para plantillas y copia. La llegada de signos nativos retira el respaldo.

Las pruebas de [Evolución](../scripts/check-evolution-workspace.mjs) comprueban aislamiento, selección, copia y recuperación. Comparar el tiempo de interacción del panel y el cambio de ficha por separado antes de migrar otros módulos.
