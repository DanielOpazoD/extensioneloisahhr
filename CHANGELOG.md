# Cambios

## 0.48.996

- **Ola 7A de estabilidad real, paridad `OFF → ON`, fluidez en Ficha/Plan y poda estructural de `extension/` (`DEC-228`; 0 permisos nuevos, 0-PHI, 0 cambio visual; `hhr-native-worklist-presentation.js` `776 → 509` L, `hhr-history-date-navigation.js` `626 → 569` L, `-1` hoja CSS eager en `document_end`):**
  - **Cinco fallos reales de estabilidad y paridad cerrados (`ficha/hhr-ficha-drafts.js`, `fichamedico/inject-fichamedico.js`, `salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `centro/hhr-prescription-content-runtime.js`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-themes.js`, `contenido/content-prescription-print.js`):** coalescencia de lecturas `contextDraft` en vuelo + caché O(1) de campos por formulario en borradores; cadena `sniffFetch.__hhrWrapDownstream` y gancho `__hhrAddBeforeDispatch` para preservar el mismo orden `sniffer → optimizer → fetch` y `warmup → locationchange` al activar `OFF → ON` sin F5 más cooldown no autenticado de 2 s; reintento frío corregido para `SURGICAL_PROTOCOL_REQUEST` y `EXTENSION_RELEASE_STATUS`; observación continua de diálogos en listados/cuidados y `dispose()` completo con cancelación de `rAF` en `HhrFichaDialogs`; limpieza unificada en `OFF` vía `HhrFichaThemes.clearActiveMarks` (incluyendo los 7 `data-hhr-mod-*`).
  - **Fluidez de Ficha, Plan de tratamiento y Service Worker MV3 (`ficha/hhr-ficha-note-reader.js`, `ficha/hhr-ficha-vital-strip.js`, `ficha/hhr-ficha-reading-surfaces.js`, `ficha/hhr-ficha-order-details.js`, `centro/hhr-prescription-ui-lifecycle.js`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan-ronda.js`, `background.js`, `estado/eloisa-feature-policy-runtime.js`, `salud/health-worker-runtime.js`):** `measureScroll()` omite escribir `scrollTop = 0` innecesario tras `applyPack()`; `markTiles` comparte resolución de color rojo por clave e inline RGB; `markStatus` cachea `cardDenied` por tarjeta; `orderDetails` omite `clipped()` previo en textos con elipsis y deduplica `checkVisibility`; `isNativePortalInternal(..., { onPlan })` evita re-escanear las 4 tablas del Plan al escribir dentro de diálogos ya marcados; `care-plan`/`ronda` liberan sus listeners al salir; y `background.js` consolida las lecturas iniciales `storage.local` y `storage.session` en 1 IPC por área.
  - **Poda interna y extracción de CSS inline (`contratos/shared-text-dom.js`, `salud/runtime-loader.js`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-worklist-presentation.css`, `ficha/hhr-history-date-navigation.js`, `ficha/hhr-ficha-history.css`, `ficha/hhr-ficha-views.css`, `manifest.json`, `centro/hhr-center-styles.js`, `listas/hhr-nursing-worklist.js`, `ficha/hhr-ficha-reading-labels.js`):** retira botones/CSS/banderas muertos (`#hhr-prescription-print-button`, `#hhr-indications-print-button`, `HhrNursingHandoffDemo`, `cachedEnabled`/`setEnabled`, `isPrintSvg`/`isMoreVertSvg` duplicados), pliega `hhr-ficha-notices.css` en `hhr-ficha-views.css` eliminando el CSS eager en `document_end`, canoniza Base64 en `HhrSharedUtils.{base64ToBytes,bytesToBase64}` y `HhrExtensionRuntime` con ruta nativa `Uint8Array.{fromBase64,toBase64}`, y extrae 252 + 69 líneas de CSS inline hacia hojas estáticas dedicadas.

## 0.48.995

- **Ola 6B de dieta de despertares del Service Worker MV3, estabilidad en turnos largos, recuperación fría de Syslab y apertura instantánea de Centro HHR (`DEC-227`; 0 permisos nuevos, 0-PHI, 0 cambio visual; `-37,2 KiB` de `importScripts()` en arranque del worker [`116 → 110` scripts], >65 % menos IPC por despertar rutinario, 0 IPC en cierre de pestañas ajenas, ciclo idle MV3 `65–71 ms`):**
  - **Service Worker MV3 más liviano y sin ruido al despertar o cerrar pestañas (`background.js`, `salud/health-worker-runtime.js`, `estado/eloisa-feature-policy-runtime.js`, `estado/eloisa-drift-reporter.js`, `clinico/tab-encounter-authorization.js`, `fichamedico/fichamedico-patient-flow-runtime.js`, `entrega-enfermeria/nursing-handoff-pilot.js`, `urgencia/urgency-auth-runtime.js`):** retira los 6 scripts UI de checklists sin consumidores en el worker (`-37,2 KiB`), comparte la lectura inicial de `hhr-ficha-theme-v1` con `healthHeartbeat`, envuelve en `lazy(...)` los 9 runtimes sin listeners de nivel superior, agrupa `[SESSION_ADMIN_KEY, SESSION_TAB_ROLES_KEY]` en 1 lectura de sesión, difiere la hidratación de deriva y autorización de pestaña hasta su primer uso, persiste `hhrHeartbeatStandbyCheckedV1` para omitir `tabs.query` (48 patrones) y `alarms.clear` en despertares rutinarios en default `OFF`, y adopta el guardia `Set` (`ensureSeededTabs`) para eliminar IPC al cerrar pestañas ajenas.
  - **Cierre limpio de Centro HHR sin fugas CSS/observers y recuperación fría de Syslab (`centro/hhr-center-shell-runtime.js`, `centro/hhr-center-panel-runtime.js`, `centro/hhr-center-styles.js`, `contenido/content-prescription-print.js`, `centro/hhr-prescription-content-runtime.js`, `centro/hhr-document-preview-runtime.js`, `syslab/syslab-offscreen.js`, `syslab/syslab-session-transport.js`, `syslab/syslab-bridge.js`, `syslab/syslab-runtime.js`):** deshabilita las hojas light-DOM (`64 KB`) y libera `checkpoint`/preview/panel en `×`, backdrop, `Escape` y cambio de episodio (rehabilitándolas siempre al reabrir), acota el observador de vista previa a `watchElement(root, ...)`, espera el `load` inicial del iframe frío de Syslab tras auto-cierre ocioso de 5 min, unifica `verifyNetwork` en 1 viaje offscreen (`3500 ms`), reutiliza `pageCount` de `pdf.js` sin un 2.º parseo `pdf-lib` por examen y acota `sweepExpiredLabBatches` a `{ limit: 16 }`.
  - **Centro HHR más veloz en apertura, Laboratorio y lote de Hospitalizados (`centro/hhr-center-preferences.js`, `centro/hhr-prescription-center.js`, `centro/hhr-lab-center.js`, `clinico/clinical-batch-print-runtime.js`, `fichamedico/fichamedico-patient-context.js`):** filtra claves con `storage.getKeys()` en lugar de leer todo `storage.local`, paraleliza `Promise.all([preferencesReady, sendMessage(...)])`, acelera la decodificación base64 de PDFs (`Uint8Array.fromBase64` / bucle directo), separa `'input'` de `'change'` en Laboratorio para no barrer checkboxes en cada tecla y reutiliza `rawHeaderCache` (TTL 15 s) + concurrencia `6` al listar Hospitalizados manteniendo intacta la verificación viva pre-impresión.

## 0.48.994

- **Ola 6A de fluidez del hilo principal en Ficha/Listados, continuidad SPA y activación viva `OFF → ON` (`DEC-226`; 0 permisos nuevos, 0-PHI, 0 cambio visual; A/B en Chromium `bench-ficha.mjs --replace --compare`: apertura fría `-61,7 ms` [`ReadingLabels 50,3 → 19,3 ms`, `RoundLayout 32,7 → 10,0 ms`, `ReadingSurfaces 34,2 → 26,2 ms`], reemplazo completo `comparison ON layoutMs p50 23,7 → 21,2 ms` / `p95 25,8 → 23,2 ms`, `summary-css` determinístico `97.786 / 150.000`):**
  - **Un solo pase Lectura/Escritura y cero ecos iniciales de `ResizeObserver` (`ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-note-reader.js`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-instruments.js`, `ficha/hhr-ficha-drafts.js`):** separa `measurePack()`/`applyPack()` unificando lecturas y escrituras dentro de `HhrNativeFichaPresentation.update()` (difiriendo el reajuste por `--hhr-round-floor` a `schedule()`), filtra ecos redundantes de `ResizeObserver` por `borderBoxSize`, despeja el autofoco nativo de llegada en Fase 1 (`prepareArrival()`), monta `historyAccess`/`authors` dentro de `prepareColumns` antes de `watchContent`/`measurePack` e ignora hijos no-diálogo del `body` en `hhr-ficha-drafts.js`.
  - **Transiciones sin bloqueo `startViewTransition` y arranque rápido de módulos MAIN (`contenido/content-prescription-print.js`, `ficha/hhr-medication-units-main.js`, `listas/hhr-continuous-worklist-main.js`):** despacha `schedulePresentation()` vía `queueMicrotask` coalescido mientras `data-hhr-ficha-switching` pausa `rAF`, acota `rememberRowRun` a listados con ruta O(1) `[data-hhr-copy-run]` y evita llamadas repetidas a `Function.prototype.toString` sobre fábricas de `node_modules`/grandes con cortocircuito al resolver roles activos.
  - **Precalentamiento efectivo de Plan de tratamiento/Listados y activación en vivo desde default `OFF` (`salud/hhr-summary-read-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `salud/hhr-eloisa-net-optimizer-main.js`, `ficha/hhr-plan-page-size-main.js`):** habilita `showAll` y filtros seguros de listados (`serviceId`, `departmentId`, `encounterEventTypeId`), alinea el `limit` calentado de `carePlan` con `HhrPlanPageSize.chosen()` y activa perezosamente los scripts MAIN ante `HHR_ORIGINAL_MODE_CHANGED { off: false }` sin recargar ni romper el aislamiento de 0 wrappers en `OFF`.

## 0.48.993

- **El balance de 24 h del editor de evoluciones vuelve a leerse (solo lectura, 0 permisos nuevos):**
  - Eloísa escribe la hora de cada ingreso y egreso sin zona, ya en hora de Rapa Nui. La extensión exigía la zona y descartaba el balance completo en cuanto había un registro. Ahora esa hora se lee en `Pacific/Easter`, con su cambio de horario y sin depender de la zona del equipo (`fichamedico/fichamedico-fluid-balance-runtime.js`).
  - Las horas con zona se leen igual que antes. Una fecha sin hora o imposible, incluida la hora que se salta al adelantar el reloj, se sigue rechazando. La lectura de dispositivos no cambia.

## 0.48.992

- **Arranque en modo `OFF` («Eloísa original») por defecto y cierre de las 2 micro-brechas residuales de aislamiento (`DEC-225`; 0 permisos nuevos, 0-PHI):**
  - **Modo `OFF` por defecto en instalaciones nuevas desde el milisegundo 0 (`contratos/eloisa-feature-policy.js`, `contratos/eloisa-feature-policy-main.js`, `ficha/hhr-ficha-themes.js`, `background.js`, `salud/health-worker-runtime.js`, `extension-status.html`, `estado/extension-status.js`, `centro/hhr-operations-bar-runtime.js`, `contenido/content-prescription-print.js`, scripts `document_start`/`document_end` MAIN e ISOLATED):** cuando no existe una preferencia previa guardada (`hhr-ficha-theme-v1` en `chrome.storage.local` ni `hhr-ficha-theme-cache-v1` activo en `localStorage`), la extensión arranca *fail-closed* en `OFF` dejando activos únicamente el relé de sincronización HHR y la barra flotante de Centro HHR + interruptor `OFF/ON` (sin tocar Webpack/Turbopack, `fetch`/`XHR` de vista, prototipos, CSS, observers ni paquetes diferidos de Eloísa). Quien ya guardó `ON` conserva su preferencia y quien la encienda desde la barra o el popup queda en `ON` (vista Compacta) de forma persistente.
  - **Cierre de las 2 micro-brechas de aislamiento (`manifest.json`, `ficha/hhr-medication-units-main.js`, `centro/hhr-operations-bar-runtime.js`):** declara `"enabled": false` por defecto en el ruleset DNR `eloisa-preflight` (solo se habilita cuando `ON` está confirmado), agrega guarda `isOriginalOff()` en `hhr-medication-units-main.js` para pestañas secundarias no recargadas al pasar de `ON → OFF`, y evita consultar `findNativeAccountTrigger()` estando en `OFF`.
  - **Cobertura end-to-end en Chromium MV3 (`smoke-rayen-extension-runtime.mjs`, `viewSwitch.test.js`, `idleRuntimeHygiene.test.js`, `deferredFichaBundlesWorker.test.ts`, `eloisaFeaturePolicy.test.js`, `medicationUnits.test.js`):** verifica en un perfil limpio de Chromium que la extensión parte en `OFF` con barra standby y DNR `eloisa-preflight` desactivado, y luego enciende `ON` desde el interruptor real de la barra.

## 0.48.991

- **Ola 5B de dieta física al suelo real de tamaño (`DEC-224`; 0 permisos nuevos, 0-PHI, 0 cambio visual; descomprimida `6.492,7 → 6.010,9 KiB` [`-481,8 KiB` / `-7,4 %`], ZIP `2.510,4 → 2.299,7 KiB` [`-210,7 KiB` / `-8,4 %`]; acumulado desde pre-Ola 4: `-3.083,9 KiB` [`-33,9 %`] descomprimida y `-927,6 KiB` [`-28,7 %`] ZIP):**
  - **SheetJS oficial `xlsx.core.min.js` (`0.20.3`, Apache-2.0; `vendor/xlsx.core.min.js`, `vendor-lock.json`, `documentos/offscreen-document-worker.js`):** reemplaza `vendor/xlsx.full.min.js` (`929,6 → 495,3 KiB`, `-434,3 KiB` descomprimidos / `-171,0 KiB` ZIP) retirando las 31 tablas de código CJK heredadas sin usar, con paridad completa verificada en lectura BIFF8 `.xls` español (acentos/ñ/guiones) y escritura `.xlsx`.
  - **WebP sin pérdida en formularios y guía (`forms/*.webp`, `installation/*.webp`, `manifest.json`, `centro/hhr-request-forms.js`, `installation.html`, `scripts/package-extension.mjs`):** convierte los 5 PNG de `forms/` e `installation/` con `cwebp -lossless -z 9` (`-39,2 KiB` descomprimidos / `-34,2 KiB` ZIP, calidad 100 % bit-exacta en Chrome 118+).
  - **Minificación de plantillas CSS en todos los `.js` propios e higiene (`scripts/package-extension.mjs`, `documentos/audit-day-annex.js`, `extension/README.md`):** extiende `minifyCssTemplateLiterals()` a todos los `.js` propios (`-10,6 KiB` adicionales de JS parseado por V8) manteniendo la transparencia 1:1 archivo↔ZIP (`DEC-193`) y los espejos `*-main.js` requeridos por Chromium en `document_start`, retira la rama muerta `JsPDF` en `audit-day-annex.js` y limpia entradas retiradas en `extension/README.md`.

## 0.48.990

- **Ola 5A de estabilidad en turnos de 8 h, memoria offscreen y fluidez de render (`DEC-223`; 0 permisos nuevos, 0-PHI, 0 cambio visual; A/B en Chromium `bench-ficha.mjs --replace`: reemplazo completo de ficha `p50 32,7 → 29,7 ms` [`-9,2 %`], `frame p50 34,6 → 31,1 ms` [`-10,1 %`], `p95 34,0 → 30,6 ms` [`-10,0 %`], `0` Long Tasks):**
  - **Memoria de turno de 8 h y ciclo de vida Offscreen (`syslab-offscreen.html`, `documentos/offscreen-document-worker.js`, `syslab/offscreen-coordinator.js`, `background.js`, `fichamedico/inject-fichamedico.js`, `salud/hhr-eloisa-net-optimizer-main.js`):** carga bajo demanda `vendor/xlsx.full.min.js` y `vendor/pdf-lib.min.js` bajo CSP `'self'` solo en el primer canal Excel o PDF (Syslab ya no parsea 1,48 MiB de librerías PDF/Excel) y programa auto-cierre ocioso del documento offscreen a los 5 min vía alarma MV3 `hhr-offscreen-idle-close` para liberar los ~40–80 MB del renderer; cierra la fuga de `blob:` URLs en `showNativePdf` (`URL.revokeObjectURL`) y vacía cachés/timers al recibir `OFF` por evento `storage` entre pestañas.
  - **Eliminación de Forced Synchronous Layouts, CSS `:has()` pre-ronda y telemetría continua no-admin (`ficha/hhr-ficha-windows.js`, `ficha/hhr-ficha-reading-surfaces.js`, `ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-loading.css`, `listas/hhr-native-worklist-presentation.js`, `centro/hhr-prescription-content-runtime.js`, `contenido/content-prescription-print.js`, `centro/hhr-ui.js`, `centro/hhr-ui-styles.js`):** guarda `setProp`/`clearNodeProps` y separa lecturas de geometría antes de escrituras en `HhrFichaWindows`, acota `markStatus()` y párrafos `> 90` caracteres en `hhr-ficha-reading-surfaces.js`, añade `:not([data-hhr-round-page])` a las 3 reglas sibling-`:has(... .MuiSkeleton-root)` de `hhr-ficha-loading.css`, difiere `noveltyTooltip.schedulePosition()` a `rAF`, corrige `OVERVIEW` en `hhr-ficha-round-layout.js`, activa `HhrEloisaSpeed` solo en sesión admin (`buffered: true` retroalimenta al hidratar) y retira CSS/listener muertos de `.collapse`.
  - **Service Worker MV3 más liviano (`background.js`, `salud/health-worker-runtime.js`, `contenido/content-fichamedico.js`):** retira el import muerto `clinico/clinical-scale-history.js` del Service Worker, evita `tabs.query` en despertares rutinarios de `HhrHealthTabEventsRuntime` reutilizando `hhrHealthSourceTabIdsV1` en `storage.session`, y pasa `status.requestedRuntimeGeneration` al sondeo lento de `content-fichamedico.js`.

## 0.48.989

- **Ola 4 de dieta máxima segura de tamaño y parseo (`DEC-222`; 0 permisos nuevos, 0-PHI, código fuente en `extension/` intacto y 100 % legible; total descomprimido `9.094,8 → 6.492,7 KiB` [`-28,6 %`], JS propio parseado por V8 `4.054,2 → 2.257,6 KiB` [`-44,3 %`], CSS propio `760,7 → 601,2 KiB` [`-21,0 %`], ZIP `3.227,3 → 2.510,0 KiB` [`-22,2 %`]):**
  - **Retiro de `vendor/jspdf.umd.min.js` (`-410,4 KiB` descomprimidos; `documentos/pdf-print.js`, `centro/prescription-pdf.js`, `centro/exam-request-pdf.js`, `documentos/audit-day-annex.js`, `documentos/offscreen-document-worker.js`, `syslab-offscreen.html`, `vendor-lock.json`):** migra los únicos 3 generadores PDF de la extensión (recetas por profesional, solicitudes integradas de laboratorio y anexo diario de auditoría) a un lienzo liviano `HhrPdfPrint.createDocument()` sobre el `vendor/pdf-lib.min.js` ya cargado en offscreen, con normalización WinAnsi segura y paridad textual verificada con `pdfjs-dist`.
  - **Dieta de assets clínicos e íconos (`forms/*`, `installation/*`, `icons/*`, `listas/hhr-nursing-worklist.css`):** re-codifica el banner crudo `14 0 obj` de `forms/encuesta-contraste.pdf` a JPEG q90 (`224 → 80 KiB`) y limpia metadatos/árboles XML sin pérdida en los 3 PDFs de formularios (`-193,9 KiB` con dimensiones y texto 100 % idénticos); redimensiona `forms/consentimiento.png` a `794×1123` (escala exacta `1:2`) y optimiza PNGs de `forms/`, `installation/`, `icons/` y el sprite base64 Moa (`-51,4 KiB` adicionales).
  - **Minificación segura al empaquetar (`scripts/package-extension.mjs`, `package.json`):** agrega `esbuild 0.25.12` al empaquetador (con `keepNames: false` para no inyectar helpers globales entre scripts clásicos MV3, `supported: { nesting: true }` para CSS nativo y plantillas CSS de `*-styles.js`, compresión ZIP `level: 9`, huella SHA-256 sobre los bytes finales y modo `{ minify: false }` para auditoría), reduciendo el volumen parseado por Chrome sin alterar ningún archivo fuente del repositorio.

## 0.48.988

- **Registros de balance hídrico para HHR, solo cuando se piden (solo lectura, 0 permisos nuevos):**
  - HHR puede pedir los ingresos y egresos de un episodio con su hora y tipo, hasta 31 días atrás, en una sola consulta (`fichamedico/fichamedico-fluid-balance-runtime.js`, `contenido/content-hhr.js`, `contratos/message-contract.js`, `salud/worker-routes.js`).
  - Lo anuncia como capacidad `fluid-balance-entries`, para que HHR no espere en vano con una extensión anterior (`background.js`).
  - Mantiene la autorización por episodio de la pestaña y entrega solo los campos del balance. Un fallo nunca llega como balance vacío.
  - La sincronización del censo no cambia: no suma lecturas.

## 0.48.987

- **Ola 3 de fluidez, aislamiento de portales MUI, caché SW de pestañas verificadas y estabilidad residual (`DEC-221`; 0 permisos nuevos, 0-PHI, 0 cambio visual):**
  - **Aislamiento de portales MUI y eventos calientes (`centro/hhr-prescription-ui-lifecycle.js`, `contenido/content-prescription-print.js`, `ficha/hhr-ficha-dialogs.js`, `salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `centro/hhr-prescription-content-runtime.js`, `ficha/hhr-ficha-loading-dom.js`, `ficha/hhr-ficha-evolution-workspace.js`, `listas/hhr-worklist-cudyr.js`, `ficha/hhr-ficha-patient-switcher.js`):** evita que mutaciones internas de portales MUI (escritura en formularios, autocompletado, menús y tooltips) disparen re-presentaciones de todo `<main>` (conservando Plan de tratamiento y el marcado inicial de `[data-hhr-note-dialog]`), filtra ruido `class`/`disabled` en `HhrFichaDialogs` y acota `scan()` síncrono a popups aún sin marcar; reemplaza `localStorage.getItem` + `Object.freeze` por `pointerover` con `optimizer.isEnabled()` cacheado, autodesconecta precargas al completarse y coalesca `resize`/`ResizeObserver` en rAF en `evolution-workspace` y `worklist-cudyr`.
  - **Lectura quirúrgica de entrega/alertas y Plan de tratamiento sin asignaciones redundantes (`ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-care-plan.js`):** separa `entryMarks` para que editar o archivar en Entrega de turno / Alertas no barra todo `<main>`, pre-mide visibilidad antes de `marks.begin()` (0 FSL), desmonta los 5 listeners globales de entrada al salir o pasar a OFF, y elimina miles de `new Set()` y parseos `:scope > .MuiBox-root` por refresco en la grilla de Plan de tratamiento.
  - **Service Worker MV3 sin tormentas en Alt-Tab ni despertares y 2 bordes residuales cerrados (`salud/relay-reinjection-runtime.js`, `salud/health-worker-runtime.js`, `ficha/hhr-ficha-loading-dom.js`, `ficha/hhr-ficha-themes.js`):** persiste pestañas SysLab verificadas (`hhrVerifiedRelayTabsV1`) en `chrome.storage.session` para evitar `executeScript(allFrames)` en cada Alt-Tab y paraleliza en 1 RTT los pings de verificación de Ficha Médico/Gestión de Camas conservando la reparación inmediata ante sondas MAIN caídas, omite `tabs.query` redundante al despertar en ON cuando la alarma del latido ya existe, libera `requestedBundles` ante `!result?.ok` y limpia listeners de `HhrFichaPolicy` tras recarga de la extensión.

## 0.48.986

- **Ola 2 de rendimiento del hilo principal, observadores, listas, escritura y CSS (`DEC-220`; 0 permisos nuevos, 0-PHI, 0 cambio visual; en Chromium: `lista` p50 `26,6 → 16,8 ms`, `ficha` p50 `110,3 → 62,9 ms`, `editor` p50 `18,1 → 11,5 ms`, `bench-ficha` refresh p50 `4,3 → 4,0 ms` con `0` layouts forzados):**
  - **Observadores limpios y menos trabajo en arranque (`ficha/hhr-dom-observer-hub.js`, `ficha/hhr-ficha-patient-switcher.js`, `clinico/clinical-checklist-dialog.js`, `ficha/hhr-ficha-themes.js`, `plantillas/hhr-nurse-templates-entry.js`):** implementa `coalesce: 'microtask'` en `HhrDomObserverHub`, migra el selector de pacientes al observador compartido `watchTree`, retira los atributos globales ruidosos (`aria-hidden`, `disabled`) del observador de `clinical-checklist-dialog.js` conectándolo a `HhrFichaDialogs.observeForms` (conservando `open`/`hidden`/`inert` para diálogos nativos), deduplica `HhrFichaThemes.observe()` a 1 lectura `storage.local.get` + 1 listener `onChanged` compartidos y bloquea la carga accidental de `templates` (`-110,6 KB`) al enfocar campos en `/auth/*` o buscadores de listas.
  - **Escritura sin tirones y listas de 40+ pacientes sin cascadas (`plantillas/hhr-nurse-templates-picker.js`, `ficha/hhr-ficha-drafts.js`, `listas/hhr-native-worklist-presentation.js`, `contenido/content-prescription-print.js`, `ficha/hhr-ficha-discharge.js`):** traslada el espejo de caret de plantillas `/` dentro de su propio Shadow DOM con caché (eliminando mutaciones en `document.body` por cada tecla), reduce el sondeo de borradores de `20 → 3` frames + `observeForms` con ruta rápida `closest()` en Alta y caché `WeakMap` en `caretFieldKey`, ignora `[data-hhr-patient-novelty]` en `worklistIgnored` con tooltip rAF (evitando ~40 barridos al hidratar novedades en Gestión de Cuidados) y elimina el reposicionamiento incondicional de la barra en listas.
  - **Menos layouts forzados y cascada CSS más liviana (`ficha/hhr-ficha-round-map.js`, `ficha/hhr-ficha-round-layout.js`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-summary-actions.js`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-order-details.js`, `contratos/shared-text-dom.js`, `ficha/hhr-ficha-news.js`, `centro/hhr-ui.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`, `ficha/hhr-ficha-loading.css`):** `gridSpan` lee clases `MuiGrid-grid-*` antes de `getComputedStyle`, `tableScrollPort()` se cachea por contenedor, `relayoutDock()` se deduplica en diálogos y acciones, `order-details` omite `clipped()` en filas ya verificadas, `scroll` en ficha ignora desplazamientos ajenos (modales/textareas), `materialIconKind` cachea por nodo SVG (`WeakMap`), Centro HHR deshabilita sus hojas (`~818` selectores) al cerrar el modal, y `hhr-ficha-loading.css` retira 68 exclusiones `*` redundantes manteniendo el bucketing por clase en Blink.

## 0.48.985

- **Ola 1 de estabilidad MV3, integridad de red SPA y eliminación de la tormenta al despertar el Service Worker (`DEC-219`; 0 permisos nuevos, 0-PHI, aislamiento `OFF` reforzado):**
  - **Sin amnesia tras 30 s de reposo MV3 ni carreras al despertar en `OFF` (`estado/eloisa-feature-policy-runtime.js`, `background.js`, `salud/runtime-loader.js`, `salud/health-worker-runtime.js`):** persiste `tabRoles` en `chrome.storage.session` (`hhr-eloisa-tab-roles-v1`) para mantener activos los módulos de enfermería tras dormir el worker bajo políticas activas, coordina `originalModeReady` con contador monotónico y verificación previa de `declarativeNetRequest`, espera hidratación antes de consultar red remota o permitir `LOAD_CENTER_BUNDLE` (manteniendo ruta rápida síncrona una vez hidratado) y evita escrituras redundantes en `prime()`.
  - **Adiós a falsos `outdated_tab` y tormentas de reinyección (`salud/runtime-generation.js`, `contenido/content-fichamedico.js`, `fichamedico/inject-fichamedico.js`, `salud/relay-reinjection-runtime.js`):** `bindMainWorldDetailed` distingue fallos transitorios de `document_start` (sin envenenar `bridge-generation.js`) de desajustes reales; presupuestos de timeout alineados (`6500 ms` SW > `5000 ms` ISOLATED > `3500 ms` MAIN) con sonda local `RAYEN_FM_BRIDGE_PING` ante timeout para no clasificar red lenta como puente muerto; `relay-reinjection-runtime.js` omite barridos de flota en despertares rutinarios cuando la versión ya fue verificada (`fromWakeup`), omite pestañas aún en `status === 'loading'` y unifica el lock `pendingReinjects` en `createOperations`.
  - **Integridad pre-escritura en SPA, coherencia ON/OFF multipestaña y colas IPC sin bloqueos (`salud/hhr-eloisa-net-optimizer-main.js`, `listas/hhr-continuous-worklist-main.js`, `ficha/hhr-ficha-signature-main.js`, `centro/hhr-prescription-content-runtime.js`, `ficha/hhr-ficha-drafts.js`):** `mutationEpoch` + `promotedWarmControllers` impiden entregar JSON previo a una escritura concurrente desde cuerpos promovidos; las pestañas hermanas responden en vivo a cambios ON↔OFF (guardias dinámicas en listas/firmas e instalación diferida de hooks PDF/firma al pasar a ON); `createSendMessage` incorpora timeouts acotados y reintentos ampliados de despertar frío, y la cola de borradores clínicos (`hhr-ficha-drafts.js`) es auto-recuperable ante rechazos o cortes del worker.

## 0.48.984

- **Retiro del editor remoto de Gestión de Camas desde Gestión de Cuidados y corrección de raíz de secciones ausentes en Ficha Clínica Resumen al navegar por SPA (`DEC-218`; 0 permisos nuevos, 0-PHI, aislamiento `OFF` intacto):**
  - **Retiro limpio de edición remota de Gestión de Camas en Gestión de Cuidados (`listas/hhr-worklist-print-column.js`, `listas/hhr-native-worklist-presentation.js`, `centro/hhr-prescription-content-runtime.js`, `background.js`, `salud/worker-routes.js`, `contratos/message-contract.js`, `manifest.json`):** elimina el botón lápiz (`Modificar paciente en Gestión de Camas`), el módulo `gestion-camas/worklist-patient-editor.js`, el script destino `contenido/content-worklist-editor-destination.js` y sus 2 rutas del worker (`77 → 75` rutas; `84 → 82` tipos de contrato), conservando intactos `authorizeChart` (reubicado en `fichamedico/fichamedico-claims.js`) y el enlace de *Novedad médica*.
  - **Estabilidad de red SPA e invariante de no-aborte (`salud/hhr-summary-read-main.js`, `salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`):**
    - Aísla `403 Forbidden` (RBAC normal por tarjeta) de `401 Unauthorized` para que un `403` nunca dispare `clearAll()` ni aborte en cascada las lecturas hermanas de `entrySummary/*` (como *Indicaciones farmacológicas* o *Indicaciones libres*).
    - Retira el precalentamiento especulativo de `entrySummary/*` (`warmPostSync` / `buildPostSyncSeed`) y el estacionamiento ciego de 1200 ms (`armSyncGate`), conservando la caché de catálogos estáticos, `preconnect`, fusión en vuelo (TTL = 0), precalentamiento pre-sync de cabecera (`patientHeaderData`), compuerta pasiva solo durante un `GET /api/encounter/sync/:id` real en curso y reintento ante `5xx`/timeout/offline.
    - Garantiza que ninguna invalidación de buffer especulativo (`clearWarm`, escritura, cambio de ficha o `400`/`404` especulativo) sintetice `AbortError` hacia React, haciendo fallback limpio a una lectura viva propia (incluyendo cancelación coordinada de `slot.controller.signal` en `waitForBody`), limpiando `entry.speculative` al promover una llamada en vuelo, depurando `Content-Type` en GET clonados y restringiendo la detección de mutaciones a rutas `/api/`.
  - **Ciclo de vida DOM/CSS en cambios rápidos de ficha (`ficha/hhr-ficha-round-layout.js`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-round-map.js`, `ficha/hhr-ficha-loading-stage.js`, `contenido/content-prescription-print.js`):** limpia el resumen al cambiar de episodio y espera al marco reutilizado mientras carga, ejecuta `reset()` antes de medir la nueva ficha, impide estampar *Signos vitales* como tarjeta de fecha en fichas de enfermería, mantiene despierta la re-verificación ante mutaciones `aria-busy` y concede ventana de cortesía (`280 ms`) al contenedor reutilizado en transiciones entre pacientes.

## 0.48.983

- **Poda arquitectónica Ola 3 — consolidación de 7 grupos de micro-archivos e higiene de tokens de color (`DEC-217`; `379 → 359` archivos en `extension/`, `177 → 112` colores escritos a mano, 0 permisos nuevos, 0-PHI, 0 cambio visual):**
  - **Consolidación cohesiva de 20 archivos pequeños preservando todos los globales públicos y el orden de carga:**
    - Popup de estado (`estado/extension-status.js`, 5 → 1) y barra compacta de Gestión de Camas (`gestion-camas/gestion-camas-connection-indicator.js`, 2 → 1).
    - Normalización y caché de captura de Ficha Médico (`fichamedico/fichamedico-normalization.js`, 4 → 1, −3 `importScripts()` en arranque del worker y en respaldo `MAIN`).
    - Auxiliares de Centro HHR (`centro/hhr-center-helpers.js`, 3 → 1), contexto y acciones de Plantillas de enfermería (`plantillas/hhr-nurse-templates-context.js` y `hhr-nurse-templates-apply.js`, 6 → 2) y vistas de Escalas HHR (`clinico/clinical-checklist-views.js`, 3 → 1).
    - Hojas estáticas accesorias de Ficha (`ficha/hhr-ficha-accessories.css`, 5 → 1, manteniendo `ficha/hhr-ficha-transitions.css` independiente al final de `fichaViewCss`).
  - **Tokenización semántica de color sin alteración visual (`ficha/hhr-ficha-tokens.css`, `hhr-ficha-patient-bar.css`, `hhr-ficha-loading.css`, `hhr-ficha-chrome.css`, `hhr-ficha-accessories.css`):** agrega tokens exactos de barra superior, alarma, atención, bordes de scroll y cabecera de lista (con respaldos de fotograma 0), bajando los literales de color de `177 → 112` (−65 literales) y bloqueando la mejora en `scripts/style-literals-baseline.json` y `scripts/code-shape-baseline.json`.

## 0.48.982

- **Poda arquitectónica Ola 2 — retiro de 14 rutas muertas del service worker y 10 módulos históricos sin invocadores vivos (`DEC-216`; −6.690 líneas netas, 0 permisos nuevos, 0-PHI, fail-closed):**
  - **Retiro limpio de 14 rutas muertas del worker (`93 → 79` rutas totales; `98 → 84` tipos en `contratos/message-contract.js`):** elimina `HANDOFF_*`, `SCORES_OPTIONS_REQUEST`, `SCORE_FORM_REQUEST`, `SCORE_SAVE_REQUEST`, `CLINICAL_WRITE_ACK`, `CLINICAL_WRITE_RECOVERY_REQUEST`, `HOSPITALIZED_REGIMEN_*`, `MANUAL_PATIENT_CODE_REQUEST`, `VITALS_CENSUS_REQUEST`, `DEVICE_REPORT_SAVE` y `EGRESO_REPORT_SAVE`, preservando intactos el puente HHR Hospitalizados (`CLINICAL_ANTECEDENTS_REQUEST`, sincronización, CUDYR, dispositivos y escalas) y el aislamiento `OFF`.
  - **Retiro de 10 archivos JS muertos y sus fragmentos asociados:** elimina `clinico/clinical-handoff-runtime.js`, `clinico/clinical-score-write-runtime.js`, `clinico/clinical-score-write-model.js`, `clinico/clinical-write-runtime.js`, `clinico/clinical-write-recovery-policy.js`, `clinico/clinical-timestamps.js`, `clinico/clinical-scales-derivation.js` (trasladando su único helper vivo `resolveHandoffKind` a `fichamedico/fichamedico-claims.js`), `centro/hhr-clinical-write-client-runtime.js` (reemplazado por guardia ligera en `centro/hhr-prescription-content-runtime.js`), `fichamedico/fichamedico-manual-patient-code-runtime.js` y `contratos/eloisa-patient-code-contract.js`.
  - **Arranque más liviano y limpieza posterior a `DEC-212`:** reduce `background.js` de `784 → 673` líneas (−9 `importScripts()` en arranque), `clinical-score-runtime.js` de `769 → 433` líneas, `prescription-pdf.js` (−258 líneas), `clinical-batch-print-runtime.js` (−128 líneas) y retira preferencias y ramas `docked` sin uso en `hhr-center-preferences.js` y `hhr-ficha-windows*`.

## 0.48.981

- **Distribución y actualización automática sin copiar ZIPs para los PCs del hospital + empaquetado listo para Chrome Web Store (`DEC-215`; 0 permisos nuevos, 0-PHI, fail-closed):**
  - **Actualizadores verificados cero-dependencias para Windows y macOS (`scripts/distribucion/actualizar-eloisa-hhr.ps1`, `Actualizar-Eloisa-HHR.cmd`, `actualizar-eloisa-hhr.sh`, `.github/workflows/release.yml`):** se publican automáticamente en cada release oficial; descargan `release.json` + `eloisa-hhr.zip`, verifican `sourceRepository`, huella `SHA-256`, `version_name`, rutas seguras del ZIP y estabilidad de `manifest.key`, preservan `_metadata/` y permiten registrar auto-actualización silenciosa al iniciar sesión (Scheduled Task en Windows / LaunchAgent en macOS, sin permisos de administrador ni Node/Git/`gh`).
  - **Empaquetado limpio para Chrome Web Store *No listado* (`scripts/package-extension.mjs`, `scripts/build-store-package.mjs`, `package.json` → `npm run build:store`):** genera un ZIP limpio excluyendo orígenes de desarrollo (`localhost`, `127.0.0.1` y el comodín `*.netlify.app/*`) mientras mantiene todos los orígenes clínicos productivos y de pruebas nombrados.
  - **Guía simplificada (`docs/instalacion/README.md`, `extension/installation.html`):** incorpora descarga directa de los actualizadores y la ruta institucional para Chrome Web Store o GPO/MDM.

## 0.48.980

- **Pulido visual integral estilo flagship de Centro HHR y barra superior + sincronización en vivo del indicador de conexión (`DEC-214`; 0 permisos nuevos, 0-PHI, fail-closed):**
  - **Indicador de conexión siempre al día sin tener que abrir la barra (`background.js`, `salud/health-worker-runtime.js`, `salud/worker-routes.js`, `salud/hhr-connection-badge-runtime.js`, `salud/hhr-connection-presentation.js`, `salud/hhr-connection-center-runtime.js`, `centro/hhr-operations-bar-runtime.js`, `contenido/content-prescription-print.js`):** el worker difunde de inmediato (`notifyIfChanged`) cualquier transición real de estado detectada en lecturas de salud sin re-sondeos adicionales y tras cambios de sesión en HHR; la barra re-verifica automáticamente al volver a la pestaña (`visibilitychange`) o recuperar red (`online`) cuando el estado estaba degradado/desconectado (con 0 actividad en modo `OFF` y 0 IPC en cambios breves ya listos), revalida tras hidratar el encabezado nativo de Eloísa, refleja el estado vivo en `data-connection-state` (tanto en la barra como en un discreto punto junto a `Conexiones` en la barra lateral) y actualiza en vivo el panel de `Conexiones` si está abierto.
  - **Controles propios, correcciones ópticas y micro-craft en todos los módulos (`ficha/hhr-ficha-tokens.css`, `centro/hhr-ui-styles.js`, `centro/hhr-center-shell-runtime.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`, `centro/hhr-center-modules-styles.js`, `centro/hhr-lab-request-styles.js`, `centro/hhr-lab-center.js`, `centro/hhr-imaging-request-view.js`, `centro/hhr-prescription-center.js`, `centro/hhr-hospitalized-documents-center.js`, `centro/hhr-center-settings.js`):**
    - Checkboxes, radios y chevrons de despliegue propios en CSS puro (respetando `prefers-reduced-motion`), tarjeta agrupada única en `Receta actual` sin bordes curvos, corrección del badge de cama en filas seleccionadas, cifras alineadas con `tabular-nums`, retiro del doble borde en `ON/OFF` de la barra superior y ocultamiento condicional de `Quitar selección`/`Limpiar` cuando no hay selección.
    - En `Laboratorio`: micro-chips táctiles sin radios nativos en `Procedencia`, `FONASA` y `PRAIS`, puntos clínicos por color de tubo (`--hhr-ficha-tube-*`), resaltado de exámenes marcados y contador en píldora.
    - En `Imágenes`, `Conexiones` y `Ajustes`: tarjeta serena para `Imágenes → Informes` (MMRAD), `Deshacer` deshabilitado más discreto, títulos de sección externos sobre tarjetas agrupadas en `Ajustes` y lista unificada por filas en `Conexiones`, con sidebar sereno, geometría concéntrica (`16 px` → `10 px` → `8 px` → `999 px`) y separador fino bajo la barra superior.

## 0.48.979

- **Unificación visual completa estilo Antigravity y máximo minimalismo en Centro HHR (`DEC-213`; 0 permisos nuevos, 0-PHI, fail-closed):**
  - **Retiro definitivo de `Inicio` y `Accesos` (`centro/hhr-center-shell-runtime.js`, `centro/hhr-center-panel-runtime.js`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-prescription-content-runtime.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`):** elimina la pantalla intermedia redundante y sus accesos externos repetidos, dejando 4 secciones directas en la barra lateral (`Documentos`, `Laboratorio`, `Imágenes`, `Conexiones`, más `Ajustes` solo para administración) con paridad 1:1 entre menú y encabezado, nuevo ícono de enlace en `Conexiones` y apertura directa en `Documentos` (o último módulo usado).
  - **Limpieza vertical y funcional de `Documentos` / `Recetas` (`centro/hhr-center-patient-context.js`, `centro/hhr-prescription-center.js`, `centro/hhr-hospitalized-documents-center.js`):** oculta la franja redundante `Ámbito · Hospitalizados · Impresión por lote` (manteniendo intacta la alerta clínica ante cambio de episodio), traslada `Formato de impresión` al pie junto a `Imprimir` retirando el botón `Cancelar` redundante, compacta el selector `Paciente actual | Hospitalizados`, consolida prescriptores duplicados por nombre en la lista de hospitalizados, oculta `Abrir` en pacientes sin fármacos activos y lo suaviza como acción discreta en filas activas.
  - **Un solo dialecto de controles estilo Antigravity en `Laboratorio`, `Imágenes` y `Documentos` (`centro/hhr-lab-request-patient.js`, `centro/hhr-lab-request-styles.js`, `centro/hhr-imaging-request-view.js`, `centro/hhr-center-modules-styles.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`):** unifica `De Eloísa ▾ | Personalizados | Sin identificación`, `Ancho | Hoja completa`, `Cruz | Texto` y el selector de modo de Laboratorio como píldoras segmentadas (`999 px`) sin radios nativos dentro de cajas cuadradas, deja `Deshacer` como botón ghost, estiliza `Mis grupos` y `Todos los servicios` con flecha vectorizada limpia igual que `Ajustes` y suaviza las cabeceras de categoría en `Laboratorio`.

## 0.48.978

- **Centro HHR minimalista estilo Antigravity, tamaño uniforme y retiro del menú `Vista` (`DEC-212`; 0 permisos nuevos, 0-PHI, fail-closed):**
  - **Retiro definitivo de la configuración de vistas del cuadro (`centro/hhr-center-panel-runtime.js`, `centro/hhr-center-settings.js`, `centro/hhr-center-workspace-styles.js`):** elimina el menú `Vista ▾` (`Densidad compacta`, `Panel lateral`, `Ampliar panel`), los separadores `.hhr-window-sep`, el redimensionador lateral y los selectores de `Presentación` y `Densidad de Centro HHR` en `Ajustes`, dejando únicamente la ventana flotante centrada predeterminada con `[—]` Minimizar y `[×]` Cerrar (manteniendo `HhrCenterPreferences` para formato de impresión y grupos de laboratorio).
  - **Tamaño único uniforme entre todos los módulos (`centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`):** retira las sobrescrituras de ancho/alto por módulo para que `Inicio`, `Recetas`, `Laboratorio`, `Imágenes`, `Conexiones` y `Ajustes` compartan exactamente las mismas dimensiones sin saltos al cambiar de pestaña.
  - **Lenguaje visual limpio estilo Antigravity con paleta clínica HHR (`centro/hhr-center-shell-runtime.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`, `centro/hhr-center-modules-styles.js`):** barra lateral continua de `160 px` con navegación horizontal en píldoras suaves, ventana redondeada limpia (`14 px`), cabecera sin bordes pesados, controles segmentados en píldora, tarjetas agrupadas redondeadas e interruptores estilizados preservando todos los tokens de `ficha/hhr-ficha-tokens.css` y el modo `OFF`.
  - **Menos texto interno en todos los módulos (`centro/hhr-prescription-center.js`, `centro/hhr-hospitalized-documents-center.js`, `centro/hhr-lab-request-patient.js`, `centro/hhr-lab-center.js`, `centro/hhr-imaging-center.js`, `centro/hhr-imaging-request-view.js`, `centro/hhr-operations-bar-runtime.js`, `salud/hhr-connection-center-runtime.js`):** elimina subtítulos instructivos (`.hhr-rx-subtitle`, `Completa un campo para imprimir.`, nota redundante de MMRAD) y acorta avisos de carga, impresión, Syslab, Inicio y Conexiones.

## 0.48.977

- **Simplificación integral de barra exterior, Centro HHR, Conexiones, Ajustes solo admin y corrección raíz de alerta de deriva (`DEC-211`; 0 permisos nuevos, 0-PHI, fail-closed):**
  - **Barra exterior minimalista de 3 controles (`centro/hhr-operations-bar-runtime.js`, `centro/hhr-ui-styles.js`, `centro/hhr-ui.js`):** retira los íconos clínicos redundantes (`Antecedentes`, `Recetas`, `Exámenes`), el menú `#hhr-exams-menu` y el punto ámbar fantasma `.brand-status` en modo expandido, dejando solo Panel HHR (`⊞`), interruptor `ON`/`OFF` y cuenta/cierre de sesión; oculta el aviso técnico de actualización ZIP para usuarios no administradores.
  - **Retiro limpio de la UI de Antecedentes dentro de Eloísa sin afectar Hospitalizados HHR (`contratos/center-bundle-contract.js`, `centro/hhr-center-shell-runtime.js`, `centro/hhr-center-panel-runtime.js`, `centro/hhr-center-modules-styles.js`, retiro de `centro/hhr-antecedents-center.js`):** elimina la pestaña `Antec.`, la tarjeta en `Inicio`, el atajo `Alt+Shift+A` y estilos `.hhr-ant-*` en Eloísa mientras conserva intacto el puente `CLINICAL_ANTECEDENTS_REQUEST` para el panel clínico de HHR Hospitalizados.
  - **Ajustes y diagnóstico técnico restringidos solo a sesión de administración verificada (`estado/eloisa-feature-policy-runtime.js`, `contratos/message-contract.js`, `contenido/content-hhr.js`, `salud/worker-routes.js`, `ficha/hhr-ficha-themes.js`, `contenido/content-prescription-print.js`, `centro/hhr-prescription-content-runtime.js`, `centro/hhr-center-shell-runtime.js`, `centro/hhr-center-settings.js`):** desacopla `adminSession` de `adminPilot`, lo guarda únicamente en memoria y `chrome.storage.session` (nunca en disco), lo empuja en vivo por `RAYEN_EXTENSION_ADMIN_SESSION` y lo revoca automáticamente al cerrar sesión en HHR, ocultando `Ajustes`, el aviso ZIP y `Copiar diagnóstico` para el resto del equipo y redirigiendo `'settings'` a `'home'`.
  - **Centro HHR y Conexiones más serenos y legibles (`centro/hhr-center-shell-runtime.js`, `centro/hhr-center-patient-context.js`, `centro/hhr-center-styles.js`, `salud/hhr-connection-center-runtime.js`, `salud/hhr-connection-presentation.js`, `centro/hhr-center-modules-styles.js`):** navegación legible (`Inicio`, `Recetas`, `Laboratorio`, `Imágenes`, `Conexiones`), 4 tarjetas balanceadas en `Inicio`, eliminación de la franja fantasma de paciente en `Conexiones` e `Inicio` sin episodio, resumen único verde suave cuando todo está conectado con detalle colapsable autoabierto solo ante degradación, confirmación en 2 pasos al desconectar Gestión de Camas y texto de privacidad en una línea.
  - **Fix raíz de la alerta persistente de deriva estructural 0-PHI (`estado/eloisa-drift-reporter.js`, `salud/hhr-connection-repair-controls.js`, `centro/hhr-center-settings.js`, `background.js`):** invalida y limpia automáticamente reportes de `extensionVersion` anterior o con más de 48 h, retira el banner técnico de la vista clínica de Conexiones y ofrece descarte explícito para administración dentro de `Ajustes` (omitiendo `build unknown`).

## 0.48.976

- **Política centralizada 0-PHI de módulos por rol clínico (`DEC-210`; 0 permisos nuevos, sin código remoto, fail-closed, `OFF` conserva precedencia absoluta):**
  - **Contrato puro y runtime del worker (`contratos/eloisa-feature-policy.js`, `contratos/eloisa-feature-policy-main.js`, `estado/eloisa-feature-policy-runtime.js`, `contratos/message-contract.js`, `salud/worker-routes.js`, `salud/runtime-loader.js`, `background.js`, `contenido/content-hhr.js`):** define los 7 módulos ortogonales (`worklists`, `chart`, `evolution`, `treatment`, `exams`, `documents`, `nursing`) por rol (`medical`, `nursing`, `unknown`), recibe empuje en vivo únicamente desde pestañas HHR autenticadas (`EXTENSION_POLICY_SYNC`), consulta el endpoint público 0-PHI `eloisaExtensionPolicySantiago` en lectura solo cuando la extensión está en ON (evitando rollback de caché CDN), revoca automáticamente `adminPilot` en `HHR_SESSION_CHANGED` y bloquea a nivel de worker los paquetes diferidos de módulos desactivados (`reason: 'module_disabled'`) cuando `revision >= 1`.
  - **Detección de rol 0-PHI y compuertas reales MAIN/ISOLATED (`fichamedico/inject-fichamedico.js`, `ficha/hhr-ficha-themes.js`, `ficha/hhr-ficha-loading-dom.js`, `listas/hhr-continuous-worklist-main.js`, `ficha/hhr-plan-page-size-main.js`, `ficha/hhr-plan-hours.js`, `ficha/hhr-ficha-signature-main.js`, `ficha/hhr-ficha-discharge-caret-main.js`, `ficha/hhr-ficha-drafts.js`, `ficha/hhr-ficha-evolution-workspace.js`, `ficha/hhr-ficha-instruments.js`, `ficha/hhr-ficha-prescription-dialog.js`, `entrega-enfermeria/nursing-handoff-loader.js`, `clinico/clinical-checklist-loader.js`, `plantillas/hhr-nurse-templates-entry.js`, `contenido/content-prescription-print.js`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-center-shell-runtime.js`, `centro/hhr-center-panel-runtime.js`):** emite únicamente el rol normalizado (`medical` | `nursing` | `unknown`) desde `/api/auth/session`, refleja la política efectiva en `localStorage` y `HhrFichaPolicy` y desactiva realmente módulos, atajos, paquetes diferidos y botones de la barra según el rol vigente.
  - **Estado en modo solo lectura dentro de Centro HHR → Ajustes (`centro/hhr-center-settings.js`, `centro/hhr-center-modules-styles.js`):** muestra revisión activa, rol detectado, distintivo de modo piloto admin (solo cuando esté activo desde HHR) y los 7 módulos activos/desactivados sin exponer controles editables en Eloísa.

## 0.48.975

- **Aislamiento estricto del modo OFF («Eloísa original», `DEC-209`, auditoría conjunta con Astra 6.3 XHIGH; 0 archivos nuevos, 0 permisos nuevos, 0-PHI, fail-closed):**
  - **Solo sincronización HHR + herramientas propias de la barra de extensión en OFF (`contenido/content-prescription-print.js`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-prescription-content-runtime.js`, `background.js`, `salud/runtime-loader.js`):** al activar OFF se conservan intactos la sincronización con Hospitalizados HHR y las funciones propias de la barra / Centro HHR bajo clic explícito (`center`: Recetas, Antecedentes, Exámenes, Conexiones, Ajustes e interruptor ON/OFF), montada fuera del árbol React de Eloísa (`document.body`, `data-hhr-ops-standby="off"`) **sin reemplazar ni ocultar la cuenta nativa en `header.MuiAppBar-root`** ni dejar `MutationObserver` sobre Eloísa; el service worker bloquea los otros 14 paquetes diferidos que alteran vistas/formularios/menús de Eloísa (`ficha-view`, `worklist`, `ficha-reference`, `templates`, `checklists`, `reminders`, `menu-actions`, `care-execution`, `eloisa-drift`, etc.) y desactiva dinámicamente la regla DNR `eloisa-preflight` mediante `chrome.declarativeNetRequest.updateEnabledRulesets`.
  - **Eliminación de interferencias, carreras y fugas `ON→OFF` (`ficha/hhr-ficha-themes.js`, `ficha/hhr-plan-page-size-main.js`, `ficha/hhr-ficha-drafts.js`, `ficha/hhr-ficha-reminders.js`, `centro/hhr-discharge-actions-runtime.js`, `ficha/hhr-ficha-evolution-authors.js`, `ficha/hhr-ficha-patient-switcher.js`, `fichamedico/inject-fichamedico.js`, `salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-plan-hours.js`, `ficha/hhr-ficha-text-size.js`, `ficha/hhr-ficha-transitions.css`):** libera atajos globales (`Alt+Shift+A/L/R/M`), protege escrituras clínicas activas antes de apagar (`canToggleView`), cierra/desacopla Centro HHR al pasar `ON→OFF`, corta la carrera que podía dejar marcas en `<html>` o reescribir `limit=7`, detiene la captura de borradores sin perder texto del clínico, cierra recordatorios, remueve ítems inyectados en menús nativos, restaura atributos originales en el nombre del paciente, evita parchear `URL.createObjectURL`/`window.open`/`HTMLAnchorElement.prototype.click` en OFF, acota `::view-transition-*` a `html[data-hhr-ficha-switching]` y reconcilia `chrome.storage.local` con `localStorage` y el mundo `MAIN`.
  - **Interruptor ON/OFF de respaldo en el popup de la extensión (`extension-status.html`, `estado/extension-status.js`, `estado/extension-status.css`):** permite activar o apagar el modo OFF directamente desde el ícono de Chrome incluso si una vista de Eloísa falla.

## 0.48.974

- **Botón de Acciones (lápiz) siempre despejado y modernizado, copia de PA con IC 95 % como texto y limpieza de `ANTIMIC` en Ejecución de cuidados (`DEC-208`; 0 archivos nuevos, 0 permisos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Despeje real y modernización del botón flotante de lápiz (`ficha/hhr-ficha-windows.js`, `ficha/hhr-ficha-windows.css`, `ficha/hhr-ficha-summary-actions.js`, `ficha/hhr-ficha-summary-actions.css`):** detecta el botón real de MUI 9 (`button[aria-expanded]` / `button.MuiFab-root`, no solo `.MuiSpeedDial-fab`), garantiza siempre una reserva lateral mínima `--hhr-pencil-safe` (`≥ 88 px`) para cápsulas minimizadas y modales flotantes `.custom-dialog-paper` abiertos no movidos (apilados limpiamente sobre la bandeja y *Cambios pendientes*) con `z-index` sobre ventanas flotantes respetando confirmaciones, firma y pantalla completa, y moderniza la estética del botón (borde sutil, elevación limpia, ícono lineal `--hhr-icon-edit`/`--hhr-icon-close` y micro-transición) conservando el color naranja característico de Eloísa.
  - **Copia de presión arterial con IC 95 % como texto plano (`ficha/hhr-ficha-vital-series.js`, `ficha/hhr-ficha-vital-plot.js`, `ficha/hhr-ficha-vital-history.css`):** añade en *Historial de signos vitales → Hemodinámica* el botón **Copiar** (copia `PAS`, `PAD`, `PAM` con IC 95 % / rango `[mín.–máx.]` del período activo, `Últimas 24 h`, franja activa `AM / PM` · `Diurno / Nocturno` · `Turnos` y desglose `Por día` si está desplegado) más **Copiar fila** al seleccionar una fila puntual, listo para pegar en Evolución o Epicrisis.
  - **Ocultación reversible del distintivo `ANTIMIC` en Ejecución de cuidados (`ficha/hhr-care-execution.js`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-views.css`):** retira visualmente el distintivo `ANTIMIC` (`.MuiChip-root` o etiqueta) en la vista independiente (`/dashboard/care-plan-execute`) y en la pestaña de ficha de enfermería sin alterar el fármaco ni dejar rastros en «Eloísa original».

## 0.48.973

- **Ergonomía multiventana avanzada (Ola 2, `DEC-207`; 0 archivos eager nuevos, 0 permisos nuevos, 0-PHI estricto con etiquetas estáticas, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Acoplado rápido izquierda / derecha (`ficha/hhr-ficha-window-drag.js`, `ficha/hhr-ficha-windows.css`, `contratos/center-bundle-contract.js`):** separa el motor de arrastre en módulo diferido dedicado (`ficha-view`) y permite acoplar a media pantalla (`left`/`right` vía propiedades CSS `inset-*`, sin `transform`/`translate`) cualquier ventana elegible acercándola a 24 px del borde lateral con guía sutil (`#hhr-win-snap-preview`, ancho mínimo 840 px, reserva vertical `--hhr-dock-height` sobre la bandeja minimizada y *Cambios pendientes*, desacoplado suave al arrastrar o doble clic en cabecera, excluido en confirmaciones, firma, pantalla completa, zoom visual y diálogos Shadow DOM).
  - **Indicador discreto de borrador en la bandeja minimizada (`ficha/hhr-ficha-windows.js`, `ficha/hhr-ficha-windows.css`):** muestra un punto sutil (`data-hhr-win-dirty="1"`) y tooltip 0-PHI (`Restaurar <Tipo> · Con borrador sin guardar`) cuando un formulario minimizado contiene cambios reales respecto de su estado inicial en memoria (compatible con campos controlados React 19 y MUI `<Select>`, inmune a `aria-hidden="true"` al cubrir ventanas, aislado por episodio, sin falsos positivos en formularios prellenados ni sobrescribir la prioridad **Revisar** de `.Mui-error`, y con autolimpieza al vaciar/revertir).
  - **Atajos de teclado seguros para macOS y Windows + modo mover (`ficha/hhr-ficha-window-drag.js`, `ficha/hhr-ficha-windows.js`):** incorpora `Ctrl+Alt+M` (minimizar ventana activa o restaurar la primera de la bandeja), `Ctrl+Alt+]` / `Ctrl+Alt+[` (rotar ventanas minimizadas), `Ctrl+Alt+←/→/↑/0` (acoplar izquierda/derecha o centrar) y `Ctrl+Alt+G` (modo mover explícito con flechas 16 px / `Shift+Flechas` 48 px, `0` centrar, `Enter`/`Esc` sin cerrar el diálogo y anuncios `role="status"`), excluyendo `AltGraph`, repetición, bloqueos modales, popups, selector y resguardo.
  - **Aviso preventivo al cambiar de paciente o volver a lista (`ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-patient-switcher.css`):** conecta `HhrFichaWindows.pendingDrafts()` y `focusForm()` al selector de pacientes y al retorno a lista médica/enfermería, mostrando una franja discreta (`En curso sin enviar: … · Retomar`) dentro del buscador, reutilizando el resguardo `[data-hhr-pending-guard]` con etiquetas estáticas 0-PHI y pluralización exacta, protegiendo el cierre de pestaña (`beforeunload`), revalidando bloqueos tras cargar el censo y desbloqueando `Alt+Shift+P/Flechas` cuando solo hay ventanas minimizadas.

## 0.48.972

- **Gestor ligero de ventanas clínicas: arrastre universal, bandeja inferior multiventana y protección permanente del botón de Acciones (`DEC-206`; 0 archivos eager nuevos, 0 permisos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Arrastre universal sin `transform`/`translate` (`ficha/hhr-ficha-windows.js`, `ficha/hhr-ficha-windows.css`, `plantillas/hhr-nurse-templates-manager.js`, `plantillas/hhr-nurse-templates-styles.js`):** permite mover cualquier ventana emergente desde su cabecera (formularios MUI, *Indicaciones - Fármacos*, *Historial de signos vitales* preservando el anclaje de tooltips `.vh-tip`, *Evolución* junto con su panel lateral de consulta, *Alergias/RAM* con su barra flotante, *Centro HHR* flotante, `<dialog>` propios y *Mis plantillas* en Shadow DOM), con límites estrictos dentro de `visualViewport`, doble clic en cabecera para recentrar y limpieza total en OFF.
  - **Bandeja inferior para múltiples ventanas minimizadas con Acciones siempre visible (`ficha/hhr-ficha-windows.js`, `ficha/hhr-ficha-windows.css`, `ficha/hhr-ficha-chrome.css`, `centro/hhr-center-panel-runtime.js`):** organiza en el borde inferior 1..N formularios minimizados y *Centro HHR* minimizado en cápsulas compactas con franja de acento, aviso discreto **Revisar** ante errores nativos (`.Mui-error`), ocultación del botón deshabilitado `minimize-form`, restauración con clic sobre la cápsula, convivencia con *Cambios pendientes* (`--hhr-pending-room`) y *Recordatorios* (`--hhr-dock-room`), y reserva estricta de espacio y `z-index` para que el botón flotante de Acciones (`#summarybuttonform`) y su menú desplegado permanezcan siempre visibles y alcanzables.
  - **Convivencia multiventana segura y continuidad clínica (`clinico/clinical-checklist-evolution.js`, `clinico/clinical-checklist-dialog.js`, `ficha/hhr-ficha-prescription-layout.js`, `ficha/hhr-ficha-prescription-dialog.js`, `ficha/hhr-ficha-summary-actions.js`, `ficha/hhr-ficha-evolution-workspace.js`, `ficha/hhr-ficha-allergy-modal.js`, `ficha/hhr-ficha-dialogs.js`, `contratos/eloisa-map.js`):** trae al frente la ventana activa sin duplicar velos (respetando la modalidad estricta de confirmaciones y firma), resuelve `aria-labelledby` localmente por diálogo, retira la fuga de *Escalas HHR* en Evolución minimizada, impide la reapertura indebida de *Fármacos* al quedar cubierto, ofrece **Retomar evolución** en el acceso `+` cuando hay una evolución minimizada y recupera cursor y desplazamiento al restaurar Evolución.

## 0.48.971

- **Impresión y exportación a PDF en Historial de signos vitales con identificación completa del paciente y selección de período (`DEC-205`; 0 archivos nuevos, 0 permisos nuevos, 0-PHI en registros/almacenamiento, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Botón «Imprimir PDF» con selector de período (`ficha/hhr-ficha-vital-history.js`, `ficha/hhr-ficha-vital-history.css`):** disponible en todas las pestañas del Historial de signos vitales (diálogo nativo de Eloísa y lector de Evolución) con selección directa de **Últimas 12 h**, **Último día (24 h)**, **Últimas 48 h**, **Últimas 72 h**, **Últimos 7 días**, **Todo el período** e **Intervalo actual**, más opción para incluir el resumen hemodinámico de PA (promedio e IC 95 %); al seleccionar **Todo el período** consulta a demanda el historial completo de la estadía (`lookbackDays: 365`, validado por episodio y ruta) con respaldo automático a los controles ya cargados.
  - **Hoja clínica imprimible / PDF (`ficha/hhr-ficha-vital-series.js`):** genera vía `HhrSharedUtils.printHtml()` un documento apaisado (`letter landscape`) con logotipo del **Hospital Hanga Roa**, recuadro destacado de identificación del paciente (**nombre completo**, **RUN o identificación literal sin deformar pasaportes**, **edad**, **ubicación/cama**, **fecha de ingreso/estadía**, **episodio** y **diagnóstico**), franja de promedios y rangos, resumen hemodinámico opcional y tabla cronológica limpia (sin columnas vacías ni botones `Obs.`, conservando anotaciones como `INS`, cabecera repetida por página y fallo cerrado si falta la identidad o cambia el paciente).

## 0.48.970

- **Rediseño integral de posición, ergonomía, continuidad y rendimiento del modal «Indicaciones - Fármacos» y sus variantes en Resumen y Alta (`DEC-204`; 0 archivos eager nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Posición centrada con tope superior estable y cero rebote vertical (`ficha/hhr-ficha-evolution-workspace.css`, `ficha/hhr-ficha-prescription-layout.js`):** anula `position: fixed; right: 0; bottom: 0` de `.custom-dialog-paper` mediante `[data-hhr-rx-container="1"]`, centrando el diálogo con margen superior estable (`clamp(12px, 7dvh, 62px)`, `12px` bajo `780px` de alto) que deja visible la barra verde del paciente en escritorio y mantiene cabecera, pestañas y `Medicamento *` completamente quietos (`0 px` de salto) al desplegar campos o cambiar de pestaña.
  - **Legibilidad clínica y proporciones de campos (`ficha/hhr-ficha-evolution-workspace.css`, `ficha/hhr-ficha-prescription-layout.js`, `ficha/hhr-ficha-dialog-parts.js`, `ficha/hhr-ficha-discharge.js`, `ficha/hhr-ficha-discharge.css`):** amplía el modal a `52rem` (`4/8` en `≥768px`, sumando `+105 px` a `Medicamento *` para evitar truncar concentración/presentación), equilibra pares numéricos a `46fr/54fr` (`Dosis *` con calculadora y `Cada *`), compacta `Dilución` emparejando pares con `Diluyente` y `Vía` (cabe sin scroll en `1024×700`), repara `Otra` vía de 2 campos, `Indicaciones Libres` (vertical `5.5lh` conservando `0/4000`), contadores hoja anidados (`0/50`), foco verde `:is(.Mui-focused,:focus-within)` en `empty-pristine`, `Modificar medicamento` sin pestañas (antropometría compacta + clasificación en Alta) y modo pantalla completa (`flex: 1 1 auto`, ancho máximo `56rem`).
  - **Continuidad real con botones nativos de Eloísa y rendimiento O(1) (`ficha/hhr-ficha-prescription-dialog.js`, `ficha/hhr-ficha-dialogs.js`, `contratos/eloisa-map.js`, `contratos/eloisa-map-main.js`, `contenido/content-prescription-print.js`):** reconoce `close-form` (habilitando «Listo» y desarmando al cerrar), separa `minimize-form:disabled` (`HhrEloisaMap.isMinimizedDialog`, retirando barra y `modal-open` sin perder la sesión ni reabrir tras envío), preserva marcas y sesión al abrir un `Select` MUI, reemplaza el `scan()` completo por tecla por actualización sincrónica O(1) vía `HhrFichaMarks.update()`, filtra mutaciones de contador en `inside`, enfoca automáticamente al abrir o cambiar de pestaña, cierra el SpeedDial propio al completar o apagar, amplía la precarga de `ficha-reference` (`select.referencePreloadTriggers`), blinda la reinyección en caliente sobre versiones previas y muestra la pista neutra `.hhr-rx-hint` (`Falta/Faltan …`) sin alterar `.hhr-rx-status`.

## 0.48.969

- **Pulido de red SPA, prioridad de precalentamiento y cobertura completa de recuperación clínica (`DEC-203`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Validación unificada y acotada en `warm()` promovido (`salud/hhr-eloisa-net-optimizer-main.js`):** unifica la lectura de cuerpos de lecturas `warm()` promovidas mediante `settlePromotedWarm` + `waitForBody` con tope `WARM_TTL_MS` y validación de ruta/sesión (`isWarmDeliveryValid`), evitando streams colgados sin timeout y descartando entregas si el profesional ya cambió de paciente.
  - **Prioridad clínica en `warmPostSync` (`salud/hhr-summary-read-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`):** ordena deterministamente el precalentamiento post-`sync` para priorizar *Evolución*, *Entrega de turno* y *Signos vitales*, luego *Fármacos*, *Indicaciones libres*, *Diagnóstico* y *Alertas*, luego *Reposo/Régimen/metadatos* y al final secciones secundarias.
  - **Recuperación transitoria en Indicaciones libres, Fármacos con filtro y lecturas pre-commit (`salud/hhr-summary-read-main.js`, `salud/hhr-eloisa-net-optimizer-main.js`):** amplía `HhrSummaryRead.start()` a `freeIndicationEntry`, `noPharmaEntry`, variantes con `/(?:true|false)` de `medicationRequestEntry` y lecturas reales pre-commit del episodio destino en transición confirmada (`activePendingEnc`), manteniendo intacto el aislamiento de episodios ajenos.
  - **Observabilidad pasiva 0-PHI (`salud/hhr-summary-read-main.js`, `salud/hhr-eloisa-net-optimizer-main.js`):** agrega los contadores enteros en memoria `warmEmptyDropped` y `warmFallbacks` en `HhrEloisaNetOptimizer.stats()`.

## 0.48.968

- **Integridad de secciones clínicas al navegar desde listas y selector de pacientes (`DEC-202`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Protección de lecturas clínicas y orden estricto post-`sync` (`salud/hhr-summary-read-main.js`, `salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`):** valida mediante `JSON.parse` (`isEmptySummaryWarm`) cualquier respuesta `warm()` promovida en vuelo para `entrySummary/*` y `carePlan*` antes de entregarla a React, cayendo automáticamente a una lectura autoritativa en vivo ante vacíos (`[]`, `[ ]`, `{}`, `{"data":[],"total":0}`, `{"isSuccess":true,"medications":[]}`, `{"data":null}`), JSON truncado, `204`, `5xx` o error especulativo; da prioridad a los GET reales en espera de `sync` (`waitingOnSync`), desacopla lecturas pre-`sync` al iniciar `sync(B)` con soporte para `sync` concurrentes, elimina el re-armado redundante de 1,2 s en `onRouteChange` cuando `sync(B)` ya completó, revalida sesión/alcance/ruta al despertar de `waitSync`, y evita el `AbortError` falso en `runFetch` cuando `location.pathname` confirma el episodio destino (`routeStillMatches`).
  - **Imposibilidad de ocultar secciones pobladas en Resumen (`ficha/hhr-ficha-round-map.js`, `ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-round-layout.css`):** reemplaza el selector permisivo `EMPTY_CARD` por `isEmptyPeer()` estricto (nunca clasifica como vacío un contenedor mixto o con tablas, tarjetas pobladas o skeletons), poda marcas `data-hhr-round-tile` obsoletas en nodos reciclados incluso mientras el velo de carga omite geometría, blinda `data-hhr-round-rail` contra grillas que contengan secciones clínicas (`section[id]`, `.MuiCard-root`, `.MuiPaper-root`, `table`, `form`) y acota el ocultamiento CSS a `[data-hhr-round-empty][data-hhr-round-tile]`.
  - **Navegación SPA determinista y reconciliación final (`salud/hhr-summary-read-main.js`, `ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-loading-stage.js`, `contenido/content-prescription-print.js`):** protege `attemptSpaNavigate` con generación monotónica para evitar que un rechazo tardío tras cambiar `A → B → C` devuelva al paciente anterior, vincula la pestaña recordada al episodio destino observando también el retiro de `data-hhr-ficha-loading`, y emite `hhr:ficha-stage-settled` al asentarse la ficha para garantizar una pasada final limpia de presentación.

## 0.48.967

- **Promedio e intervalo de confianza al 95 % de presión arterial (PAS / PAD / PAM) y filtro «Todo» en Historial de signos vitales (`DEC-201`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Filtro «Todo» en la barra de períodos (`ficha/hhr-ficha-vital-series.js`, `ficha/hhr-ficha-vital-history.js`):** suma la opción **Todo** junto a `12 h`, `24 h`, `48 h`, `72 h`, `7 días` e `Intervalo` (para rangos personalizados de días), mostrando el rango completo cargado con fechas en hora Rapa Nui.
  - **Resumen estadístico en Hemodinámica (`ficha/hhr-ficha-vital-series.js`, `ficha/hhr-ficha-vital-plot.js`, `ficha/hhr-ficha-vital-history.css`):** agrega bajo los gráficos de `Hemodinámica` (compartido por el diálogo nativo de la ficha y el lector de Evolución) una grilla compacta con promedio e **IC 95 %** por $t$ de Student ($t_{0,975,n-1}$ exacto con $\ge 3$ controles; respaldo a rango observado `[mín.–máx.]` con 2 controles, respetando `DEC-169`) para **PAS**, **PAD** y **PAM** en el período seleccionado, **Últimas 24 h**, **Todo el período** (deduplicados si coinciden), franjas **AM / PM** (`00:00–11:59` / `12:00–23:59`), **Diurno / Nocturno** (`07:00–21:59` / `22:00–06:59`), **Turnos** configurables compartidos con HGT y un desplegable **Por día**, con inspección directa de los controles incluidos al pulsar cada fila.

## 0.48.966

- **Ola 3 acotada de Semiología de Interfaz — cierre de micro-detalles y homogeneización de los 5 diálogos secundarios restantes (`DEC-200`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Cierre de micro-detalles visuales (`ficha/hhr-ficha-instruments.css`, `ficha/hhr-ficha-round-layout.css`, `salud/hhr-connection-labels.js`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-ui.js`):** quita el trazo residual de `<th scope="row">` en la última fila y la muesca superior en `Instrumentos de evaluación` (`:not([data-hhr-instrument-card])`), añade `:focus-visible`/hover en sus botones y pasa el respaldo del avatar circular de `'HHR'` a `'HR'` para que quepa sin recorte a `11 px` (`DEC-124`).
  - **CUDYR, Recordatorios y Antecedentes en Centro HHR (`listas/hhr-nursing-worklist.css`, `listas/hhr-worklist-cudyr.css`, `ficha/hhr-ficha-reminders.css`, `ficha/hhr-ficha-reminders.js`, `centro/hhr-center-modules-styles.js`, `centro/hhr-antecedents-center.js`, `centro/hhr-center-styles.js`):** elimina el doble anillo de foco en los 14 comboboxes de CUDYR, protege hover/foco ante `.Mui-error`/`.Mui-disabled` y añade `:disabled` en `.hhr-crd-recovery`; en Recordatorios corrige el desborde horizontal en móvil (`box-sizing: border-box`), añade contención de scroll, estados `:disabled`, tono rojo de error en diálogo y tarjetas flotantes, fallbacks OFF canónicos y retiro de `li:last-child`; en Antecedentes reemplaza el glifo `'▸'` por la máscara `--hhr-icon-chevron-right` (`DEC-128`), añade hover/wrap a filtros, estado accesible con tono error en adjuntos, `overscroll-behavior: contain` y búsqueda adaptable al panel lateral acoplado.
  - **Escalas HHR y Plantillas de enfermería (`ficha/hhr-ficha-dialogs.css`, `clinico/clinical-checklist.css`, `clinico/clinical-checklist-dialog.js`, `plantillas/hhr-nurse-templates-styles.js`, `plantillas/hhr-nurse-templates-picker.js`, `plantillas/plantillas-login.css`, `plantillas/plantillas-login.js`):** añade estados `:disabled` y hover protegidos, normaliza tipografía de campos/`<h3>`/opciones Caídas/subpuntajes tabulares, evita cascada de `textarea` desde `hhr-ficha-dialogs.css`, corrige el recorte de foco y el colapso de Braden `< 600 px`, añade tonos error/ok en `[role=status]` y `forced-colors`; en Plantillas completa los 24 fallbacks OFF + fondo explícito de `dialog`, diseño móvil `< 600 px`, contención de `.preview-text`/scroll, radios `6 px`, alturas tokenizadas `>= 24 px`, `forced-colors` en los 5 íconos máscara, tonos error/aviso en selector y login, y tipografía canónica en `plantillas-login.css`.

## 0.48.965

- **Ola 2 de Semiología de Interfaz — continuidad visual de barras, sellado de bordes, pestañas secundarias y listas de trabajo (`DEC-199`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Barra verde continua, carga y transiciones sin saltos ni parpadeos (`ficha/hhr-ficha-chrome.css`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-patient-switcher.css`, `ficha/hhr-ficha-loading.css`, `ficha/hhr-ficha-transitions.css`, `ficha/hhr-ficha-transitions.js`, `centro/hhr-ui-styles.js`):** unifica gradiente, borde y botón de menú (`20 px` SVG) del AppBar superior desde el fotograma 0 en todas las vistas, preserva `padding-inline` en remontajes de pestañas y `96 px` en carga móvil, evita el doble parpadeo tras `--hhr-motion-veil`, excluye `#hhr-daily-reports` del cross-fade de View Transitions, ajusta el avatar circular de Centro HHR (`26 px` sin desborde de iniciales) y libera ancho en portátiles `<= 1180 px`.
  - **Bordes continuos y ejes coherentes en Resumen (`ficha/hhr-ficha-round-layout.css`, `ficha/hhr-ficha-reading-flow.css`, `ficha/hhr-ficha-evolution-stack.css`, `ficha/hhr-ficha-evolution-authors.css`, `ficha/hhr-ficha-round-map.js`, `ficha/hhr-ficha-reading-surfaces.js`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-table-axes.css`, `ficha/hhr-ficha-instruments.css`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-controls.css`):** cierra los bordes laterales continuos a través de encabezados `thead` full-bleed, sella el contorno de `Reposo+Régimen` sin esquinas recortadas ni costura doble, cambia el acento de `#evolution` a `box-shadow` (eliminando el hueco y compensación de `3 px` y el choque en `< 1100 px`), alinea la costura derecha de Signos vitales, conserva el acento teal de foco en filas de indicaciones, integra `#noPharmaEntrySection` al carril completo de Resumen, enmarca `Instrumentos de evaluación` y corrige el relleno de `Examen físico`.
  - **Pestañas secundarias y listas de trabajo uniformes (`ficha/hhr-ficha-history.css`, `ficha/hhr-ficha-views.css`, `ficha/hhr-ficha-discharge.css`, `listas/hhr-worklist-boot.css`, `listas/hhr-nursing-worklist.css`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-worklist-rows.js`):** enmarca las tarjetas de *Historial* (con botones de calendario ajustados y cero filete en cajas filtradas), *Ejecución de cuidados* (con campos, checkboxes y fondo `--hhr-ficha-page`), *Alta* (incluidos campos sin rótulo) y `.hhr-hospitalized-panel` (sin doble borde), alinea `[data-hhr-worklist-filterbar]` al borde derecho de las listas, devuelve tinta neutra a camas no clicables, combina la sombra divisoria de sector con hover/retorno y alinea el cajón lateral (`64 px`, radio `6 px`).

## 0.48.964

- **Ola 1 de Semiología de Interfaz — cierre de colisiones activas de datos, bordes de error, foco y recortes de Centro HHR (`DEC-198`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Cero colisiones de especificidad y textos pegados/desaparecidos en Resumen (`ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-controls.css`):** aísla la tarjeta inline de Alergias/RAM del modal abierto (`:not([data-hhr-allergy-modal="open"])`) y restaura las insignias rojas `Activa`/`Grave`, rebaja la especificidad de los resets de las 7 tablas secundarias con `:where(...)` para proteger `[data-hhr-date-age]`, `[data-hhr-state]` y `[data-hhr-expiry-dash]`, preserva la fecha exacta en *Dispositivos invasivos*, corrige autores duplicados en *Alertas* `< 1024 px`, PAM redondeada de un nodo, `Ver más` con `white-space: nowrap` y validación vacía con espacios.
  - **Errores visibles y anillo de foco único (`ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-care-plan.css`, `ficha/hhr-ficha-chrome.css`, `listas/hhr-nursing-worklist.css`):** restaura borde y texto rojo `.Mui-error` en formularios del Resumen y *Plan de tratamiento* (con altura flexible, estados `:disabled` y `position: absolute` en `×`), elimina el doble anillo verde en `<Select>` y buscador de listas, cambia `:focus-within` a `:focus-visible` en botones/filtros clicables y elimina el bisel en `[data-hhr-signature="modified"]`.
  - **Correcciones de recorte y solape en Centro HHR y Modificar medicamento (`centro/hhr-center-workspace-styles.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-modules-styles.js`, `ficha/hhr-ficha-evolution-workspace.css`):** fija `left: 0; right: auto` en `.MuiAppBar-root` con Panel lateral acoplado, evita el recorte de *Sesión*/*Ajustes* en *Inicio* y el choque con `×` en `.hhr-center-toolbar`, añade fallbacks para *Antecedentes* en modo OFF y preserva `padding-inline-end: 48px` en encabezados de *Modificar medicamento*.

## 0.48.963

- **Diálogo optimizado de Alergias y RAM desde la barra principal, retirando la tarjeta inline de la ficha (`DEC-197`; 0 archivos eager nuevos en `manifest.json`, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Ocultamiento limpio en el cuerpo del Resumen y modal centrado (`ficha/hhr-ficha-allergy-modal.js`, `ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `centro/hhr-prescription-ui-lifecycle.js`, `contratos/center-bundle-contract.js`):** cuando el paciente registra alergias o RAM activas en Compacto, sus tarjetas inline (`#allergyEntrySection` / `#ramEntrySection`) dejan de ocupar espacio en el Resumen sin reparentar nodos de React ni afectar secciones vacías bajo «Sin datos». Al pulsar la píldora roja de la barra principal se abre un diálogo centrado y compacto con toda la información y controles nativos vivos (*Estado*, *Ver*, *Archivar*), acento superior clínico, contexto del paciente y recuento, selector segmentado *Alergias / RAM* cuando ambos existen, cierre por `×`, velo o `Esc` (respetando diálogos MUI nativos encima en `z-index 1300`), apertura directa al volver desde otras pestañas y cierre automático al archivar el último registro o cambiar de episodio.
  - **Corrección de fecha de detección en tabla de alergias (`ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-reading-labels.css`):** conserva la fecha exacta (`DD-MM-YYYY`) en tablas de Alergias y RAM y corrige la especificidad de `.MuiTypography-root` para eliminar el texto pegado (`20-12-2026hace 9 d`).

## 0.48.962

- **Continuidad del estilo Compacto al recargar el Resumen sin Entrega de turno ni Alertas (`DEC-196`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Reconocimiento resiliente del marco de ronda (`ficha/hhr-ficha-round-map.js`, `ficha/hhr-ficha-round-layout.js`, `contratos/eloisa-map.js`, `contratos/eloisa-map-main.js`):** cuando Eloísa recarga un Resumen (p. ej. tras actualizar un diagnóstico a *Descartado* y confirmar) sin montar `Observaciones de entrega de turno` y/o `Alertas`, el mapeo conserva `[data-hhr-round="frame"]` siempre que `Evolución` comparta la grilla nativa con un ancla de escritorio (`Signos vitales` o `Alertas`) y al menos dos secciones reconocidas distintas — manteniendo fallo cerrado si falta `Evolución` o existen duplicados ambiguos —, reconoce tarjetas `.MuiPaper-root` de MUI 7/9 sin `.MuiCard-root` con cero lecturas extra de layout y protege `stacks`/`beside` para evitar `undefined`/`NaNpx` mientras permite incorporar tardíamente `Alertas` o `Entrega de turno`.
  - **Reequilibrio visual de columnas y bordes sin huecos (`ficha/hhr-ficha-round-layout.css`, `ficha/hhr-ficha-evolution-stack.css`, `ficha/hhr-ficha-reading-flow.css`):** agrega `handoff` a `data-hhr-round-holds`; sin `Entrega de turno`, `Alertas` sube al tope derecho sin doble borde superior; sin `Entrega de turno` ni `Alertas`, el modo clínico cubre las 12 columnas con `Evolución (8/12) | Signos vitales (4/12)` (sin hueco derecho ni borde doble) y el modo tradicional expande `Evolución` a ancho completo sin costura residual ni el aviso falso «La vista Compacta no reconoció el Resumen».

## 0.48.961

- **Botón discreto `←` en la cabecera de ficha para volver a la lista de origen (`DEC-195`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Enlace directo según contexto (`ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-patient-switcher.css`):** monta una flecha compacta `←` (`32×32`, `28×28` en móvil) en la barra verde entre el logo de Eloísa y el nombre del paciente que apunta automáticamente a **Lista de trabajo médico** (`/dashboard/encounter-list`) o **Gestión de cuidados** (`/dashboard/encounter-list-nurse`) según desde dónde se abrió la ficha.
  - **Navegación SPA, precalentamiento y seguridad clínica (`salud/hhr-summary-read-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`):** extiende `attemptSpaNavigate` y `spaNavigate` a las dos listas canónicas same-origin (rechazando orígenes externos fail-closed) para volver en 1 clic sin recarga dura de página ni pérdida de caché; aprovecha el precalentamiento en hover/pointerdown y la restauración de fila/scroll de `worklist-return-navigation`, abre la guarda «Cambios sin firmar» (*Volver igual* / *Revisar firma*) cuando hay modificaciones pendientes, permite `⌘+clic` para nueva pestaña y se retira por completo al pasar a «Eloísa original».

## 0.48.960

- **Ola estructural B — Descompresión de los 6 módulos troncales al ras del techo de 800 líneas (`DEC-194`; 0 archivos eager nuevos en `manifest.json`, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Descompresión de la vista Resumen y etapa de carga (`ficha/hhr-native-ficha-presentation.js` `791 → 653`, `ficha/hhr-ficha-summary-density.js`, `ficha/hhr-ficha-loading-stage.js` `789 → 718`, `ficha/hhr-ficha-loading-dom.js`):** mueve cálculo/aplicación de riel de secciones, marcas puras de evolución, lectura de instantáneas de carga, atributos del observador y precalentamiento en hover a sus módulos compañeros existentes.
  - **Descompresión del orquestador de contenido y modal de Fármacos (`contenido/content-prescription-print.js` `796 → 681`, `centro/hhr-prescription-content-runtime.js`, `ficha/hhr-ficha-prescription-dialog.js` `797 → 495`, `ficha/hhr-ficha-prescription-layout.js`, `contratos/center-bundle-contract.js`):** delega adaptadores diferidos, puerta single-flight de Centro HHR y cola de lista de trabajo a `hhr-prescription-content-runtime.js`, y separa reconocimiento y marcado estructural puro del modal de Fármacos en el módulo diferido `ficha/hhr-ficha-prescription-layout.js` (dentro de `ficha-reference`, sin aumentar la carga inicial).
  - **Descompresión de red y precalentamiento MAIN (`salud/hhr-eloisa-net-optimizer-main.js` `790 → 550`, `salud/hhr-eloisa-chart-warmup-main.js` `795 → 598`, `salud/hhr-summary-read-main.js`):** concentra los helpers puros de clasificación HTTP, encabezados, almacenamiento estático, plantillas de warm-up y navegación SPA en `HhrSummaryRead.net` y `HhrSummaryRead.warmup` (0 listeners en modo OFF; ningún módulo de `extension/` supera ya las 777 líneas).

## 0.48.959

- **Ola estructural A — Poda auditada de `!important`, tokens exactos, higiene de íconos y cero líneas anchas en JS (`DEC-193`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Poda verificada de 92 `!important` en CSS y tokens semánticos (`ficha/hhr-ficha-round-layout.css`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-ficha-evolution-authors.css`, `ficha/hhr-ficha-order-details.css`, `ficha/hhr-ficha-controls.css`):** reduce `!important` de `449 → 357` (`-20,5 %`) con verificación Playwright en páginas reales y auditoría de cascada línea a línea contra `hhr-native-ficha-presentation.js` y estilos inline de MUI, sustituye literales exactos por tokens (`var(--hhr-ficha-accent)`, `var(--hhr-ficha-surface)`, `var(--hhr-ficha-action-pressed)`, `var(--hhr-ficha-tool)`, `var(--hhr-ficha-icon)`) y retira el ícono sin uso `chevronsRight` en `centro/hhr-ui-styles.js`.
  - **Forma del código (`scripts/code-shape-baseline.json`, `scripts/style-literals-baseline.json`):** elimina las 73 líneas JS `> 160` caracteres en 29 módulos (`74 → 1` global; queda solo un PNG base64 en `listas/hhr-nursing-worklist.css`) y fija los nuevos techos verificados en ambas líneas base.

## 0.48.958

- **Ola 3 proactiva — Estabilidad del Service Worker MV3, protección de cuota `storage.session` y eficiencia de render/red (`DEC-192`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Protección de cuota de 10 MB en `storage.session` y cero deserializaciones masivas (`documentos/document-preview-jobs.js`, `salud/runtime-loader.js`, `clinico/clinical-report-runtime.js`, `syslab/syslab-runtime.js`, `entrega-enfermeria/nursing-handoff-pilot.js`, `listas/worklist-return-state.js`):** adopta `storage.session.getKeys()` antes de leer valores, purga vistas previas obsoletas de episodios anteriores en la misma pestaña y acota el almacenamiento temporal a 2 vistas previas / 2 trabajos de impresión PDF, evitando `get(null)` y borrados ociosos al cerrar pestañas ajenas.
  - **Lecturas JSON con límite de tiempo en el Service Worker (`fichamedico/fichamedico-claims.js`, `documentos/audit-documents-runtime.js`, `documentos/audit-history-reconstruction.js`, `clinico/clinical-report-runtime.js`, `documentos/hospitalization-reports-runtime.js`, `gestion-camas/gestion-camas-egreso-query-runtime.js`, `clinico/care-usage-audit-runtime.js`, `plantillas/nurse-templates-firebase.js`):** protege las lecturas de cuerpo JSON con `readBodyTimed` y mantiene `response.json()` dentro del `AbortController` de `requestJson`, evitando bloqueos indefinidos en single-flight y auditorías.
  - **Higiene de despertares y memoria en MV3 (`salud/health-worker-runtime.js`, `plantillas/nurse-templates-runtime.js`, `salud/runtime-generation.js`, `entrega-enfermeria/nursing-handoff-connection.js`, `fichamedico/fichamedico-transport-runtime.js`):** aplica cooldown de `15 s` en `source-tab-activated` (conservando intacta la autoreparación inmediata de sondas MAIN al activar pestañas), limpia temporizadores de `8 s` en `finally`, evita reescrituras `storage.local.set` redundantes al despertar el SW, difiere y hace recuperable la apertura de IndexedDB y poda `directGen` al cerrar pestañas.
  - **Eficiencia de render y red en hilo principal (`ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-vital-strip.js`, `contenido/content-prescription-print.js`, `listas/hhr-nursing-worklist.js`, `plantillas/hhr-nurse-templates-picker.js`, `fichamedico/fichamedico-patient-context.js`):** cachea consultas `getComputedStyle` invariantes con `WeakMap`, omite `rAF` redundantes cuando la barra superior ya está estable en `appbar`, comparte un único `IntersectionObserver` con reintento para novedades en Gestión de cuidados, limita `onScroll` de plantillas con `rAF` y registra en vuelo las lecturas vivas de cabecera para coalescer peticiones paralelas de `patientHeaderData` sin debilitar la verificación de identidad ni la limpieza en pestaña oculta de laboratorio.

## 0.48.957

- **Ola 2 proactiva — Recarga sin F5 (gemelos DEC-189), paridad dinámica OFF↔ON y ergonomía de modales/transiciones (`DEC-191`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Recarga y actualización limpia sin F5 (`entrega-enfermeria/nursing-handoff-dialog.js`, `plantillas/hhr-nurse-templates-entry.js`, `plantillas/hhr-nurse-templates-picker.js`, `ficha/hhr-ficha-reminders.js`, `ficha/hhr-plan-hours.js`, `ficha/hhr-ficha-text-size.js`, `centro/hhr-center-settings.js`, `salud/relay-reinjection-runtime.js`, `gestion-camas/gestion-camas-connection-indicator.js`, `contenido/content-exam-request-print.js`, `contenido/content-hhr-syslab.js`, `ficha/hhr-ficha-evolution-authors.js`, `ficha/hhr-ficha-reading-labels.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-primitives.js`, `ficha/hhr-history-date-navigation.js`):** propiedad única por token y retiro automático al detectar relevo o invalidación de contexto; envuelto seguro de `chrome.runtime.sendMessage` para evitar bloqueos de interfaz; corrección del TDZ en `hhr-nurse-templates-entry.js`; reinyección completa de los 5 módulos `document_start` de Ficha Médico en `relay-reinjection-runtime.js` y refresco de hojas `<style>` dinámicas.
  - **Paridad dinámica al alternar OFF↔ON sin recargar (`entrega-enfermeria/nursing-handoff-loader.js`, `clinico/clinical-checklist-loader.js`, `clinico/clinical-checklist-dialog.js`, `ficha/hhr-ficha-reminders.js`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-drafts.js`, `contenido/content-prescription-print.js`):** suscripción reactiva a `HhrFichaThemes` para retirar controles/estantes/observadores al pasar a «Eloísa original» (OFF) y reanudar limpio al volver a ON.
  - **Ergonomía de modales, scroll y transiciones (`ficha/hhr-ficha-discharge.css`, `ficha/hhr-ficha-evolution-workspace.css`, `ficha/hhr-ficha-prescription-dialog.js`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-care-picker.js`, `ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-loading-stage.js`, `centro/hhr-prescription-center.js`, `centro/hhr-lab-request-patient.js`, `centro/hhr-lab-center.js`, `centro/hhr-imaging-center.js`):** extiende `data-hhr-rx-empty-pristine` a `<textarea>`, `<Select>` vacíos y Receta de Alta limpiando `attemptedForms` al cambiar de pestaña; agrega soporte de scrollers internos e ignora scroll dentro de diálogos al anclar posición post-escritura; reintenta `autoSelectAllCares` cuando se habilita el selector; acota `restoreRememberedTab` a cambios de episodio esperando el relevo de `tablist`; cubre `secondaryPending` en `hhr-ficha-loading-stage.js`; libera siempre `hospitalizedRequest` con `.finally()` y reemplaza «Cargando datos desde el episodio…» por el error real ante fallos en Lab/Imágenes.

## 0.48.956

- **Ola 1 proactiva — Integridad clínica, carreras SPA y bloqueos de interfaz (`DEC-190`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Cero contaminación A→B en barra de paciente y novedades (`ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-news.js`):** omite leer secciones DOM mientras `data-hhr-ficha-loading` está activo, purga la caché si cambia la firma visible de cabecera (`barSig`), limpia el estado DNR derivado solo del ícono nativo al desaparecer este y corrige `cleanText`→`plain` al buscar la pestaña Resumen por texto.
  - **Cierre completo de `sender.tab.url` tras navegación SPA (`entrega-enfermeria/nursing-handoff-pilot.js`, `listas/worklist-return-state.js`):** valida la ruta activa desde `sender.tab.url` exigiendo origen Ficha Médico en `sender.url`, evitando fallos en entrega de turno y retorno de lista al navegar por SPA sin F5.
  - **Desbloqueo de checkboxes de laboratorio y guardas de vista desmontada (`centro/hhr-lab-center.js`, `centro/hhr-hospitalized-documents-center.js`, `contenido/content-prescription-print.js`):** re-renderiza la lista tras analizar exámenes para rehabilitar checkboxes y botones PDF, comprueba `viewCurrent()` / `body.isConnected` y valida `/auth` y episodio activo en todas las aperturas diferidas de Centro HHR.
  - **Cierre total de la carrera `sync → ficha` y caché clínica (`salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `ficha/hhr-ficha-validator.js`, `plantillas/hhr-nurse-templates-picker.js`):** extiende `postSyncEncOf` a `carePlan*`, `encounterEvent/unsigned`, `lastEncounterEvent`, `validateTreatment`, `getEstimatedDischarge` y `getPatientMedicalProblem`; arma `sync-gate` (`1200 ms`) en Lista→Ficha y `pointerdown`, bloquea warm-up post-sync durante el gate, descarta `carePlan*` vacíos, difiere `triggerTabWarm` hasta completar `sync`, invalida lecturas tras mutaciones aun al volver rápido al listado, ignora respuestas vencidas en `HhrFichaValidator` con backoff breve (`5 s`) ante fallos transitorios y limpia la caché de `HhrNurseTemplatesPicker` en `/auth`, firma aceptada y error transitorio.

## 0.48.955

- **Cero duplicación intermitente del botón «Escalas HHR» en el modal de Evolución (`DEC-189`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - En `clinico/clinical-checklist-dialog.js` y `clinico/clinical-checklist-loader.js`, cada instancia reclama un token de propiedad único (`data-hhr-checklist-owner`), comprueba vigencia de token y de `chrome.runtime.id` (`owned()` / `runtimeAlive()`) y se retira de inmediato al detectar relevo por una nueva instancia tras recargar o actualizar la extensión sin F5 (desconectando `watchTree`, `popstate`, `hhr:fichamedico-locationchange` y `chrome.storage.onChanged`, y retirando cualquier `.hhr-checklist-launcher` huérfano dentro de `.hhr-writing-actions`).

## 0.48.954

- **Continuidad al guardar/suspender/validar indicaciones, modal de Fármacos sin alertas rojas prematuras, Antecedentes en Centro HHR y solución del falso vacío de fármacos en el selector de pacientes (`DEC-188`; 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Sin falsos «No presenta fármacos registrados» al cambiar de paciente desde el selector (`salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`):** `armSyncGate(encId)` serializa las lecturas de `/api/encounter/entrySummary/*/{encId}` detrás de `GET /api/encounter/sync/{encId}` en cambios SPA directos de ficha a ficha (evitando que `MedicationEntrySection` consulte antes de sincronizar el episodio), e `isEmptySummaryWarm` impide almacenar o servir respuestas vacías (`[]`/`{}`) desde el buffer de precalentamiento.
  - **Transición fluida tras firmar, suspender (`⊗`) y validar tratamiento (`ficha/hhr-ficha-loading-dom.js`, `ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-transitions.css`):** `readReload` cubre reconstrucciones masivas post-firma (`≥ 2` tarjetas en skeleton) aunque *Observaciones de entrega de turno* ya tenga `<textarea>`, mantiene el desplazamiento del profesional (`data-hhr-keep-scroll`, cancelado por scroll manual) y lo restaura justo antes de levantar el velo (`hhr:ficha-stage-settled`), invalida `HhrFichaValidator.reset()` al validar o firmar cambios en fármacos, centra el aviso `.hhr-signature-result` al pie sin tapar nombres ni el botón flotante y acorta el recibo aceptado a `3,5 s`.
  - **Modal «Indicaciones - Fármacos» más amigable y sin alerta roja en campos vacíos (`ficha/hhr-ficha-prescription-dialog.js`, `ficha/hhr-ficha-evolution-workspace.css`):** neutraliza las alertas rojas prematuras de Eloísa en campos vacíos (`data-hhr-rx-empty-pristine="1"`) y el contador `0/50` aplastado en vertical (`data-hhr-rx-quiet-count="1"`) hasta que el usuario escribe un formato inválido o pulsa *Agregar*/*Guardar*; equilibra los anchos de `Dosis *` / `Cada *`, agrupa los interruptores finales en una franja limpia y mejora el contraste de la acción primaria.
  - **Acceso directo a Antecedentes clínicos dentro de Eloísa (`centro/hhr-antecedents-center.js`, `centro/hhr-center-shell-runtime.js`, `centro/hhr-center-panel-runtime.js`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-ui-styles.js`, `centro/hhr-center-settings.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-modules-styles.js`, `contratos/center-bundle-contract.js`, `contratos/eloisa-map.js`, `contratos/eloisa-map-main.js`):** incorpora el módulo diferido **Antecedentes** en Centro HHR (botón en barra superior, menú lateral, Inicio y atajo `Alt+Shift+A`) usando la misma consulta directa efímera HCC (`Primaria` APS/UEA + `Secundaria` en paralelo progresivo, detalle desplegable, adjuntos, paginación por períodos de 35 meses y *Visor de Urgencia VIAU*) ya operativa en HHR entorno pruebas, funcionando tanto en ficha médica como en Gestión de cuidados y listas sin depender del iframe `visor.saludenred.cl`.

## 0.48.953

- **Continuidad, resiliencia de red en listas y adelgazamiento quirúrgico de paquetes diferidos (`DEC-187`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Recuperación automática ante microcortes en listas de trabajo (`salud/hhr-summary-read-main.js`):** extiende el reintento único, idempotente y acotado (`5xx` distinto de `429`, timeout o desconexión breve, cancelado al cambiar de ruta y nunca sobre escrituras ni warm-up especulativo) a los `GET` de Lista de trabajo Médico (`/api/encounter/list/filter`) y Gestión de cuidados (`/*NurseList/*`).
  - **Continuidad en pestañas secundarias y selector de pacientes (`ficha/hhr-ficha-loading-dom.js`, `centro/hhr-prescription-content-runtime.js`, `ficha/hhr-ficha-patient-switcher.js`, `salud/hhr-eloisa-chart-warmup-main.js`):** precalienta paquetes de pestañas secundarias al pasar el puntero (incluyendo `encounter-event-tab-nurse-discharge`), reemplaza el polling de `100 ms` de `restoreRememberedTab` por observación reactiva en `HhrDomObserverHub` y precalienta la pestaña recordada del siguiente paciente apenas resuelve `encounter/sync`.
  - **Lecturas/escrituras en lote en `update()` y filtrado de menús (`ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-summary-actions.js`, `ficha/hhr-ficha-daily-reports.js`, `ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-note-reader.js`, `contenido/content-prescription-print.js`):** agrupa mediciones geométricas (`measureNewEvolution`, `measureTableHeads`, `measurePlace`, `measureScroll`) antes de aplicar escrituras en lote y evita escanear menús de alta/indicaciones cuando no hay ningún menú desplegado (`hasOpenMenu`).
  - **Recorte quirúrgico de arranque y primera apertura sin tocar guardas clínicas (`manifest.json`, `contratos/center-bundle-contract.js`, `centro/hhr-discharge-actions-runtime.js`, `contenido/content-prescription-print.js`):** mueve `menu-actions` (`hhr-discharge-actions-runtime.js` + `hhr-medication-actions-runtime.js`, preservando el RUN de la fila en modo pasivo previo a la carga) y `care-execution` (`hhr-care-execution.js`) fuera de `document_end` (`282,9 → 258,5 KiB`, `25 → 22` archivos), y mueve `exam-request-print` (`exam-request-dom.js` + `content-exam-request-print.js`) fuera de `ficha-view` (`41 → 39` archivos + 1 observador `watchTree` menos) para cargarse solo cuando `#diagnosisTestEntrySection` presenta `≥ 2` solicitudes, dejando **0 long tasks** en todas las cargas y transiciones SPA medidas y manteniendo intactas en `ficha-view` todas las guardas de firma, cambios pendientes y borradores.

## 0.48.952

- **Fluidez en listas de trabajo, apertura de ficha clínica y paridad total en modo OFF (`DEC-186`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - **Desbloqueo en viewport estrecho y pacientes sin signos vitales, menos CLS y Gestión de cuidados más ligera (`ficha/hhr-ficha-loading-dom.js`, `ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`, `listas/hhr-nursing-worklist.js`):** reconoce tarjetas de Signos vitales resueltas en estado vacío (`vitalSurface`) y habilita asentamiento en `32 ms` también en viewport `< 1100 px` (pasando de `1.253 ms` a `707 ms` en ficha estrecha y de `828 ms` a `749 ms` sin signos vitales), suprime el velo duplicado `[data-hhr-round-arriving]` mientras cubre `html[data-hhr-ficha-loading]` (`CLS 0,30 → 0,10`), cancela consultas de historial de novedades al desmontar y difiere el conteo oculto de *Egresos* hasta asentar las 3 fuentes hospitalizadas (manteniendo `?tab=3` inmediato).
  - **Menos consultas `/api/auth/session` y paridad exacta en OFF (`fichamedico/inject-fichamedico.js`, `fichamedico/fichamedico-transport-runtime.js`, `ficha/ficha-evolution-notes.js`, `fichamedico/treatment-validator-runtime.js`, `ficha/ficha-memory-runtime.js`, `syslab/episode-labs.js`, `fichamedico/fichamedico-patient-context.js`, `documentos/patient-document-manager-runtime.js`, `ficha/hhr-ficha-patient-bar.js`):** evita la sonda redundante `verifyRetainedReader` cuando el bridge fue inyectado por el mismo ciclo y omite `refreshSessionBinding` pasivo en OFF (`/api/auth/session` `3× → 1×`, idéntico al estado Default); añade coalescencia por pestaña y caché opt-in congelado (`maxAgeMs: 4000 ms`, nunca en escrituras, censo ni impresión PDF) sobre lecturas pasivas de ficha (`5× → 3×`) y difiere `readDetails` de la barra hasta montar el stack del paciente.
  - **Fase de lectura pura y menos `RecalcStyle`/layouts en ficha (`ficha/hhr-ficha-summary-density.js`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-evolution-authors.js`, `ficha/hhr-ficha-instruments.js`, `centro/hhr-prescription-ui-lifecycle.js`):** mueve mediciones de pestaña activa, riel, conteo de fármacos, etiquetas, visibilidad y autores antes de las escrituras del Resumen, omite el ciclo intermedio de `pack()`/presentación mientras los skeletons están velados (`recalcMs -36 %`, `layoutMs -36 %`, `scriptMs -34 %` en hidratación escalonada) e ignora inserciones propias de la extensión en `HhrPrescriptionUiLifecycle`.

## 0.48.951

- **Corrección de impresión de recetas y rutas SPA en Chrome MV3 (`DEC-185`; 0 archivos nuevos, 0-PHI, fail-closed):**
  - **Impresión estable entre pacientes sin F5 (`contratos/shared-text-dom.js`):** en Chrome MV3, `sender.url` queda congelado en la última carga completa tras `history.pushState` mientras `sender.tab.url` sigue la ruta real del paciente abierto; `sendPrint()` ahora envía `new URL(sender.tab.url).pathname` (validando también el origen de `sender.url` y conservando el bloqueo si el usuario cambia de ficha durante la generación), corrigiendo el fallo intermitente *«No se pudo mostrar el documento en la ficha original. Vuelve a solicitarlo.»* en recetas, exámenes, imagenología y listas.
  - **Coherencia SPA en vista previa y acciones de listas (`documentos/document-preview-jobs.js`, `clinico/clinical-report-runtime.js`, `clinico/clinical-score-runtime.js`, `gestion-camas/worklist-patient-editor.js`, `listas/rapa-nui-weather.js`, `estado/extension-release-check.js`):** evalúa la ruta activa sobre `sender.tab.url` y exige origen Ficha Médico en `sender.url`, evitando bloqueos falsos al volver desde una ficha a las listas o tras iniciar sesión y detectando cambios SPA de episodio en vistas previas preparadas.

## 0.48.950

- **Balance hídrico sin segundos en el Resumen compacto (`DEC-184`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):**
  - En `ficha/hhr-ficha-reading-surfaces.js` y `ficha/hhr-ficha-controls.css`, las celdas de «Fecha/hora registro» omiten `:SS` y muestran `DD-MM-AAAA HH:MM` en una sola línea tabular (`data-hhr-balance-stamp`), tanto en texto plano como en bloques apilados (`.MuiStack-root`/`<p>`) o con `<br>`, conservando el texto nativo de React en el árbol accesible y revirtiendo por completo en «Eloísa original».

## 0.48.949

- Corrección estructural del modal **«Indicaciones - Fármacos»** y estabilidad completa al modificar y guardar indicaciones (`DEC-183`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **Cero colapso del formulario ni superposición de «Agregar» sobre «Medicamento» (`ficha/hhr-ficha-prescription-dialog.js`, `ficha/hhr-ficha-evolution-workspace.css`):** separa las envolturas exteriores del `<form>` (`data-hhr-rx-form-shell="1"`, columna flex al 100 %) de la grilla de 12 columnas (`data-hhr-rx-form="1"` únicamente sobre el `gridHost` resuelto hasta 3 niveles) y añade respaldo `:where([data-hhr-rx-form] > *) { grid-column: 1 / -1; }` y `[data-hhr-rx-footer="1"]`, cubriendo formularios planos o anidados en todas las pestañas y en modo modificación.
  - **Reapertura estable y separación limpia entre Agregar y Modificar (`ficha/hhr-ficha-prescription-dialog.js`, `ficha/hhr-ficha-loading-dom.js`):** detecta diálogos de edición/modificación (`Modificar`/`Guardar`/`Actualizar` sin `Agregar`) para mantener el diseño compacto sin montar la barra «Seguir agregando» ni rearmar reapertura; excluye toasts de éxito (`MuiAlert-*Success`, sin falso positivo en «completada») y `[data-hhr-pending-changes]` al validar errores; soporta portales reutilizados `.MuiDialog-root.MuiModal-hidden`, abre el SpeedDial cerrado con un reintento limpio si Eloísa remonta acciones tras guardar y precalienta `ficha-reference` al pulsar `⋮` o ítems de menú en Fármacos e Indicaciones libres.
  - **Protección de tarjetas de indicaciones en el Resumen (`ficha/hhr-ficha-round-map.js`, `ficha/hhr-ficha-round-layout.js`):** reconoce `#medicationEntrySection` incluso bajo contenedores puente (`closest('[data-hhr-round="peer"]')`), excluye Fármacos de tiles vacíos y barre cualquier `data-hhr-round-tile` huérfano (`visibility: hidden`) en el marco al repoblarse secciones de indicaciones tras guardar.

## 0.48.948

- Unificación total del ritmo de movimiento en Centro HHR, cierre de la trampa `border-color` en controles hermanos y cobertura `worklist-table` en cambios lentos de pestañas internas de listas (`DEC-182`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **100 % de la extensión en un solo ritmo de movimiento (`centro/hhr-ui-styles.js`, `motionTokens.test.js`):** reemplaza las 10 transiciones escritas a mano (`.14s`/`.15s`/`.16s`/`.22s ease`) de la barra operativa por los tokens canónicos `--hhr-motion-fast` (`120ms`), `--hhr-motion-standard` (`160ms`) y `--hhr-motion-ease` (`cubic-bezier(.2, 0, 0, 1)`), eliminando la excepción `centroIn` de `motionTokens.test.js` para que Centro HHR (ventana, workspace y barra) comparta exactamente la misma física que la ficha y las listas.
  - **Cero destellos hermanos de `border-color` al montar (`ficha/hhr-ficha-chrome.css`):** acota `transition-property: ..., border-color` exclusivamente a los 3 controles cuyo borde sí cambia al interactuar (`#long-button`, `.MuiOutlinedInput-notchedOutline`, `.hhr-favorite-links a`), retirándolo de pestañas (ficha, listas e Informes), `#hhr-daily-reports` (preservando su borde de `forced-colors`), menú lateral y listas desplegables.
  - **Cambios de pestaña internos en listas sin vacío gris (`ficha/hhr-ficha-loading-dom.js`, `ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`):** al pulsar otra pestaña dentro de `[data-hhr-worklist-rail]` (como *Mis pacientes*, *Interconsultas* o *Egresados*), aplica debounce de `180 ms` y activa `worklist-table` bajo el riel real solo si el panel sigue vacío o cargando, omitiendo cambios rápidos, la tabla compacta de Gestión de cuidados y «Eloísa original».

## 0.48.947

- Armonía de transiciones y carga `F5`/SPA en Lista de trabajo Médico y Gestión de cuidados (`DEC-181`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **Cero destello gris `F5` ni pantalla sin barra verde (`ficha/hhr-ficha-loading-dom.js`, `ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`):** mantiene la barra verde continua y la silueta de tabla ante el shell SSR vacío de Next.js (`isWorklistShellUnmounted`) y cuando los filtros montan antes que `<header>` (con tope fail-open de `900 ms`), vuelve transparente `body` mientras cubre `html` antes de montar el stage y calibra el margen superior (`padding-block-start: 4px`) para eliminar el salto vertical de `12 px` al asentarse la tabla.
  - **Cero vacío gris de 1,5–3 s en Lista de trabajo Médico (`ficha/hhr-ficha-loading-dom.js`, `ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`):** agrega el modo `worklist-table` bajo el riel real (`[data-hhr-worklist-filterbar]`/`[data-hhr-worklist-rail]`) cuando `[role="tabpanel"]` aún está vacío esperando la consulta inicial, ocultando el toolbar ficticio y conservando solo la tarjeta de carga alineada a la tabla real (interactiva en pestañas y buscador, y cediendo de inmediato ante filas, «No hay pacientes asignados» o alertas).
  - **Cero salto de la barra operativa al riel ni borrado de la barra verde en SPA (`centro/hhr-operations-bar-runtime.js`, `contenido/content-prescription-print.js`, `ficha/hhr-ficha-loading-stage.js`):** espera brevemente (`900 ms` máx.) el botón de cuenta en el AppBar verde antes de caer a `worklistLayout` en listas, adopta `<header>` sincrónicamente en el mismo microtítulo al montar el trigger de cuenta y omite el velo provisional de pantalla completa en cambios de ruta SPA entre listas.
  - **Pestañas sin destello de bordes, etiquetas estables y buscador sin muesca (`listas/hhr-nursing-worklist.css`, `listas/hhr-worklist-boot.css`, `listas/hhr-native-worklist-presentation.js`):** cambia las pestañas de lista a `border: 0` (eliminando la transición de `120 ms` desde `currentcolor` a `transparent` que dibujaba cajas al montar), corrige el eje de alineación horizontal en flex columna (`align-items: flex-start; justify-content: center`) para anclar «Pacientes hospitalizados» y «Egresos» al llegar los totales, y oculta `<legend>` del buscador para cerrar la muesca en su borde superior.

## 0.48.946

- Adelgazamiento selectivo de CSS (`document_start`, `-6,0 KiB`) y JS (`document_end`, `-2,0 KiB`), junto con descompresión interna de los últimos 4 módulos cercanos al techo de 800 líneas (0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **CSS diferido a `ficha-view` sin destellos (`-6.113 B` fuera de `document_start`):** traslada las reglas de marcadores de ronda (`[data-hhr-round-placeholder]`, `-2.551 B`) de `ficha/hhr-ficha-loading.css` a `ficha/hhr-ficha-round-layout.css` y las de la pestaña Antecedentes (`main[data-hhr-ficha-view="antecedents"]`, `-3.562 B`) de `ficha/hhr-ficha-views.css` a `ficha/hhr-ficha-themes.css`, conservando cascada y `@media screen`.
  - **JS del centro de conexiones diferido (`-2.079 B` fuera de `document_end`):** traslada `renderSource` y `renderPanelUnavailable` desde `salud/hhr-connection-presentation.js` hacia el paquete diferido existente `salud/hhr-connection-center-runtime.js`, manteniendo intactos el badge de la barra superior y el indicador de Gestión de Camas.
  - **Descompresión interna segura de 4 módulos (`-77` líneas netas sin divisiones artificiales):** `ficha/hhr-ficha-prescription-dialog.js` (`785 → 768 L`), `salud/hhr-eloisa-net-optimizer-main.js` (`783 → 758 L`), `clinico/clinical-score-runtime.js` (`782 → 768 L`, opciones GET por petición sin cachear credenciales) y `salud/hhr-eloisa-chart-warmup-main.js` (`778 → 757 L`).

## 0.48.945

- Endurecimiento del Service Worker en modo **OFF («Eloísa original»)** y cierre de higiene residual al arrancar o navegar (`DEC-180`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **Protección contra carrera de `storage`, rearmado real de alarma al abrir HHR y consultas limpias (`salud/health-worker-runtime.js`):** guarda `standbyRevision` y `alarmGeneration` para que una lectura inicial tardía de `storage.local` nunca deshaga un cambio a `OFF` e invalida operaciones `pushNow`/`ensureAlarm` en vuelo; escucha eventos reales `tabs.onCreated`/`onUpdated` para rearmar automáticamente `hhr-health-heartbeat` apenas se abre HHR con el worker despierto en `OFF` (con retorno `O(1)` en pestañas ajenas y en navegación SPA de Eloísa); separa fallos transitorios de `tabs.query` frente a 0 pestañas objetivo (sin borrar la alarma por error de consulta), evita consultas duplicadas (`verifiedTargets`) y evita reservar secuencias o ejecutar `readHealth()` sin destinatarios conservando `invalidateHealth()`.
  - **Menos trabajo en actualizaciones de pestañas sin cambio de URL (`salud/relay-reinjection-runtime.js`, `salud/health-worker-runtime.js`):** ignora eventos `tabs.onUpdated` exclusivos de título, ícono o estado distinto de `complete`, preservando activación, navegación, restauración y reinyección tras actualización.
  - **Cero listeners ni escaneos residuales en modo OFF y formateador perezoso (`ficha/hhr-ficha-experience.js`, `entrega-enfermeria/nursing-handoff-preference.js`, `listas/hhr-nursing-novelty.js`, `contenido/content-prescription-print.js`):** vincula el ciclo de vida de `HhrFichaExperience` (sus 5 listeners) y de `HhrNursingHandoffPreference` (lectura/suscripción de storage y marca DOM, manteniendo intacta la preferencia guardada y Ajustes) al modo activo; crea `Intl.DateTimeFormat` (`Pacific/Easter`) bajo demanda en `hhr-nursing-novelty.js`; difiere la instancia de `HhrMedicationActionsRuntime` y el escaneo de menú/rol hasta superar el retorno temprano de `OFF` conservando las protecciones de episodio y modal.

## 0.48.944

- Pausa de sondeos del Service Worker en modo **OFF («Eloísa original»)** cuando no hay pestañas de HHR abiertas (`salud/health-worker-runtime.js`, `background.js`):
  - Limpia la alarma periódica `hhr-health-heartbeat` y omite lecturas `readHealth()` ante eventos de pestañas Eloísa mientras `hhr-ficha-theme-v1 === 'off'` y no existe ninguna pestaña HHR abierta.
  - Mantiene intactos los avisos de salud hacia pestañas de HHR abiertas (sin empujar a Eloísa) y reactiva la alarma al instante al volver a modo `ON`.

## 0.48.943

- Higiene operativa de instalación y descompresión estructural de los archivos centrales pegados al techo de 800 líneas (0 archivos nuevos en `extension/`, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **Rotación automática de respaldos en `scripts/sync-installed.mjs` (`syncInstalled.test.js`):** conserva únicamente los 3 respaldos `.hhr-sync-*` más recientes (verificados por `anterior/manifest.json`) y limpia los más antiguos tras validar la huella de la copia instalada, evitando la acumulación de cientos de MB en `~/Documents/`.
  - **Descompresión quirúrgica de 7 módulos críticos hacia hermanos ya co-cargados (`-370` líneas de presión sobre el techo de 800 L sin cambios funcionales ni visuales):**
    - `hhr-operations-bar-runtime.js` (`791 → 643 L`) → `hhr-ui.js` (`createNativeAccountBridge`).
    - `hhr-native-ficha-presentation.js` (`797 → 740 L`) → `hhr-ficha-summary-density.js` (`selectedChartTab`, `measureLabels`, `sectionRail`, `createRecognition`).
    - `hhr-ficha-loading-stage.js` (`794 → 751 L`) → `hhr-ficha-loading-dom.js` (`requestWarmBundle`, `applyChromeState`, `checkCappedReady`).
    - `hhr-ficha-surgical-protocol.js` (`796 → 756 L`): unifica la ejecución de acciones de protocolo (`loadProtocolAction`) y bloques narrativos.
    - `content-prescription-print.js` (`789 → 753 L`) → `hhr-prescription-content-runtime.js` (`createPatientHeaderReader`, `reconcileModalForRoute`).
    - `background.js` (`784 → 756 L`) → `salud/runtime-loader.js` (`lazy`, `lazyApi`, `createChartEpisodeAuthorizer`, `createNonHhrOriginMatcher`).
    - `hhr-eloisa-net-optimizer-main.js` (`796 → 783 L`): consolida la ruta de acierto en caché o coalescencia (`serveCachedOrCoalesce`).

## 0.48.942

- Adelgazamiento de carga inicial en `document_end` (`-41,0 KB`) y en `ficha-view` (`-42,7 KB`) junto con cierre de listeners residuales en modo OFF (`DEC-179`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **Protocolo operatorio bajo demanda en `ficha-reference` (`center-bundle-contract.js`, `hhr-ficha-instruments.js`):** traslada `hhr-ficha-surgical-protocol.js` (`31,1 KB`) y `hhr-ficha-surgical-protocol.css` (`11,6 KB`) fuera de `ficha-view` (`42 → 41 JS`, `18 → 17 CSS`) hacia `ficha-reference` mediante un proxy perezoso que solo carga el módulo al abrir la pestaña «Otros» o el editor de Evolución.
  - **Deriva estructural y Recordatorios personales diferidos fuera de `manifest.json` (`manifest.json`, `center-bundle-contract.js`, `hhr-prescription-content-runtime.js`, `content-prescription-print.js`, `hhr-ficha-reminders.js`):** extrae `estado/eloisa-drift-skeleton.js` (`14,3 KB`) al paquete diferido `eloisa-drift` (se inyecta solo si ocurre un evento `hhr-eloisa-drift`) y `hhr-ficha-reminders.js` + `.css` (`26,7 KB`) al paquete `reminders` (inspecciona `hhr-ficha-memory-v1` sin despertar el service worker cuando no hay recordatorios guardados y carga a demanda al abrir el diálogo o al registrarse un recordatorio).
  - **Cero listeners residuales en OFF y `<style>` perezoso en órdenes de exámenes (`content-prescription-print.js`, `hhr-worklist-print-column.js`, `content-exam-request-print.js`):** instancia `HhrDischargeActionsRuntime` únicamente en modo ON (desmontándolo al pasar a OFF), omite el listener `storage` de `hhr-worklist-print-column.js` en OFF e inyecta la hoja `<style>` de impresión combinada de exámenes solo cuando la ficha contiene una tabla real de solicitudes.

## 0.48.941

- Modo **OFF («Eloísa original»)** en reposo real con sobrecarga prácticamente nula frente a la extensión desinstalada (`DEC-178`; 0 archivos nuevos, 0-PHI, fail-closed, 100 % reversible al volver a `ON`):
  - **Cero wrappers ni listeners en el mundo `MAIN` cuando está en OFF (`hhr-eloisa-net-optimizer-main.js`, `hhr-eloisa-chart-warmup-main.js`, `hhr-plan-page-size-main.js`, `hhr-ficha-signature-main.js`, `hhr-ficha-discharge-caret-main.js`, `inject-fichamedico.js`):** omite los wrappers de `fetch`, `XMLHttpRequest`, `history.pushState`/`replaceState`, `<link rel="preconnect">`, `HTMLTextAreaElement`/`HTMLInputElement.prototype.value`, el mapa de PDFs/temporizadores de `URL.createObjectURL` y los listeners especulativos de hover/foco; `inject-fichamedico.js` conserva solo el puente pasivo con HHR en estado estacionario `O(1)` sin instanciar `URL` por solicitud.
  - **Cero paquetes diferidos, observadores permanentes ni lecturas de arranque en el mundo `ISOLATED` (`hhr-ficha-loading-stage.js`, `hhr-plan-hours.js`, `hhr-ficha-text-size.js`, `clinical-checklist-loader.js`, `hhr-nurse-templates-entry.js`, `nursing-handoff-loader.js`, `hhr-ficha-reminders.js`, `hhr-operations-bar-runtime.js`, `hhr-prescription-content-runtime.js`, `content-prescription-print.js`):** no inyecta ninguno de los paquetes diferidos (`ficha-view` con 42 JS + 18 CSS, `checklists`, `templates`, `worklist`), no instancia `PerformanceObserver` ni `MutationObserver`/`ResizeObserver` continuos (el controlador en espera desconecta su observador apenas acopla la píldora `OFF` en la barra superior), ni consulta estado de versión/salud en background salvo al abrir el menú; verificado en Chromium MV3 con paridad `0 ms` en navegación SPA, mutaciones DOM, `fetch` y escritura frente a la extensión desinstalada.

## 0.48.940

- Limpieza de Escalas en Gestión de cuidados y ficha clínica, y corrección + repliegue discreto de **Protocolo operatorio** en Evolución clínica (0-PHI, fail-closed, 100 % reversible en «Eloísa original»):
  - **Sin Escalas en Gestión de cuidados (`hhr-native-worklist-presentation.js`, `hhr-nursing-worklist.css`, `center-bundle-contract.js`, `worklist-return-navigation.js`, `worklist-return-state.js`, `message-contract.js`, `worker-routes.js`, `clinical-score-runtime.js`):** retira por completo la barra `Escalas` / `Cerrar escalas`, la columna `Reevaluación`, el paquete `hhr-worklist-scales.js` y la ruta `WORKLIST_SCALES` sin uso.
  - **Sin atajo de Dispositivos invasivos dentro de Escalas en la ficha clínica (`hhr-ficha-instruments.js`):** la franja `Escalas` bajo Instrumentos de evaluación conserva únicamente `Braden` y `Caídas`.
  - **Protocolo operatorio discreto, bajo demanda y sin falsos errores de episodio (`background.js`, `hhr-ficha-surgical-protocol.js`, `hhr-ficha-surgical-protocol.css`, `hhr-ficha-evolution-workspace.js`, `hhr-ficha-evolution-workspace.css`, `hhr-ficha-evolution-stack.js`):** corrige la causa raíz de *«Este episodio no coincide con la ficha abierta.»* al autorizar el episodio contra la URL activa de la pestaña (`sender.tab.url` y respaldo `chrome.tabs.get`) en lugar de `sender.url` (que en navegaciones SPA puede quedar en un episodio anterior), pliega `Protocolo operatorio` como una línea sutil al pie del panel derecho de Evolución (sin tarjeta blanca, botón `Conectar Pabellón` ni consultas automáticas mientras está cerrado) y difiere la consulta de Pabellón hasta abrirlo o entrar a la pestaña «Otros», manteniendo intactas la visualización e inserción reversible al desplegarlo.

## 0.48.939

- Consulta progresiva y caché de sesión en **Antecedentes clínicos (HCC)** para HHR (`clinical-antecedents-runtime.js`, `clinical-antecedents-model.js`, `content-hhr.js`, `message-contract.js`):
  - **Fuentes `Primaria` y `Secundaria` desacopladas (`source?: 'Primaria' | 'Secundaria'`):** permite a HHR recibir y pintar en ~2–3 s los antecedentes de atención primaria y urgencia (UEA/APS) y sus detalles completos sin quedar bloqueado hasta 45 s esperando `Secundaria` (conservando compatibilidad total cuando `source` se omite).
  - **Sesión HCC compartida y caché efímera en memoria de 3 min (acotada por `authorizationKey`):** coalesca `getContext` + `visorHCC` + `ObtenerToken` en una sola negociación por paciente/sesión, renueva automáticamente el `VHCC-TICKET` ante HTTP 401/403, evita reconsultar `Secundaria` al abrir detalles/adjuntos/DAU de `Primaria` y aísla los cupos de concurrencia de detalle entre `Primaria` (3) y `Secundaria` (2).

## 0.48.938

- Recarga `F5` sin saltos de posición en Lista de trabajo médico y Gestión de cuidados de enfermería (0 archivos nuevos, 0-PHI, fail-closed, 100% reversible en «Eloísa original»):
  - **Velo `F5` y cabecera continua calibrados al píxel (`hhr-ficha-loading.css`, `hhr-ficha-loading-dom.js`, `hhr-ficha-loading-stage.js`, `hhr-ficha-tokens.css`, `hhr-ficha-chrome.css`, `content-prescription-print.js`):** calibra la silueta `worklist` al ancho real centrado (`clamp(86%, calc(60% + 512px), 100%)` con margen de `32 px`), fila de controles de `28 px` + brecha de `7 px` y cabecera de tabla de `24 px` (`0 px` de salto frente a la lista asentada), aplica el degradado de la barra verde y `scrollbar-gutter: stable` desde cuadro 0, espera skeletons de cabecera y el marcado de `[data-hhr-worklist-layout]` antes de levantar el velo (con liberación inmediata ante errores visibles o tope de `900 ms`) y ejecuta el primer refresco de listado/barra de operaciones sin demora de `80 ms` al montar `document_end`.
  - **Transición estable de `loadingTable` a filas reales en ambos listados (`hhr-worklist-print-column.js`, `hhr-worklist-boot.css`, `hhr-worklist-rows.js`, `hhr-native-worklist-presentation.js`, `hhr-nursing-worklist.js`, `hhr-nursing-worklist.css`, `hhr-worklist-scales.js`, `nursing-handoff-preference.js`, `hhr-ficha-themes.js`):** conserva `data-hhr-worklist-surface`, `data-hhr-worklist-container` y el ocultamiento del encabezado nativo durante `loadingTable`, alinea anchos de columnas (`Paciente`, `Ubicación`, `Edad`, `Fecha ingreso`, `Imprimir`, `Asignación`) y evita el salto de altura de `thead` (`Fecha ingreso` en una sola línea), reserva la barra de `Escalas` y el ancho de pestañas con contador en Gestión de cuidados (eliminando los desplazamientos de `+33 px` vertical y `+50 px` horizontal) e hidrata en `document_start` la preferencia booleana de Entrega de turno con sus estilos base para evitar saltos tardíos.

## 0.48.937

- Panel clínico HHR más rápido al retirar la lectura de cuidados asignados (`extension/clinico/clinical-panel-runtime.js`): deja de consultar `/api/carePlanAssignedCare` al abrir el panel clínico en HHR (manteniendo `carePlanHeaders: []` por compatibilidad hacia atrás y conservando intactas las lecturas de historial, estados de medicamentos y validación diaria del tratamiento).

## 0.48.936

- Olas C y D de eficiencia DOM, prioridad de ficha activa y red sin bloqueos seriales (consensuadas con GPT-6.3 Astra `max`; 0 archivos nuevos, 0-PHI, fail-closed, 100% reversible en «Eloísa original»):
  - **DOM silencioso y sin refrescos autoinfligidos (`hhr-ficha-daily-reports.js`, `hhr-prescription-ui-lifecycle.js`, `content-prescription-print.js`, `hhr-ficha-round-map.js`):** hace idempotentes las escrituras de `hidden`/`autofocus`/`disabled` en el menú de informes diarios (cortando el bucle de refresco cuando solo existe uno de los dos informes), filtra en `isLayerUpdate` las capas y las 5 inserciones propias de presentación (`data-hhr-evo-native-head`, `data-hhr-balance-filter`, `data-hhr-entry-open`, `data-hhr-round-proxy`, `.hhr-round-overview`), condiciona los timers de arranque (`400/1500 ms`) a que falte montar algún componente e indexa en una sola pasada por ejecución las tarjetas/esqueletos sin ID en `hhr-ficha-round-map.js`.
  - **Listados médico y de enfermería más livianos (`content-prescription-print.js`, `hhr-nursing-worklist.js`):** agrupa entregas consecutivas de mutaciones de listado mediante `queueMicrotask` antes de pintar, omite la adaptación JSX y ordenación de la pestaña oculta `Egresos` cuando solo se usa su contador (`source === 3 && countOnly`) y mantiene seguimiento vivo de visibilidad en `NoveltyLink` para saltar lecturas de historial de 14 días en cola si la fila salió de pantalla antes de su turno (manteniendo lectura inmediata ante clic explícito).
  - **Prioridad absoluta de ficha activa y memoria acotada en red (`hhr-eloisa-net-optimizer-main.js`, `hhr-eloisa-chart-warmup-main.js`):** etiqueta explícitamente los precalentamientos especulativos (`speculative: true`) para que el hover sobre otro paciente nunca aborte lecturas activas en vuelo y promueve a activas las entradas del episodio al abrirlo, separa `postSyncTemplates` entre fichas médicas y de enfermería (respetando `DEC-084`), restringe `warmWorklist` a navegación efectiva conservando solo el último filtro médico activo y reduce el TTL de `warmBuffer` a `6 s` con expiración activa por temporizador.
  - **Evoluciones sin bloqueo serial de signos vitales (`message-contract.js`, `ficha-evolution-notes.js`, `hhr-ficha-instruments.js`):** devuelve las evoluciones y vitales del historial de 14 días de inmediato sin esperar hasta `8 s` al respaldo `VITAL_SIGNS`, invocando el rescate secundario bajo demanda (`vitalFallback: true`) únicamente cuando la tarjeta nativa de Signos vitales está efectivamente vacía.

## 0.48.935

- Apertura más rápida y eficiente de fichas clínicas y listados de pacientes (Lista de trabajo médico y Gestión de cuidados de enfermería; 0 archivos nuevos, 0-PHI, fail-closed, reversible en «Eloísa original»):
  - **Precalentamiento especulativo de red y paquetes al pasar el puntero o enfocar enlaces (`hhr-eloisa-chart-warmup-main.js`, `hhr-ficha-loading-dom.js`, `hhr-ficha-loading-stage.js`):** adelanta con antirrebote (`80–120 ms`, excluyendo gestos táctiles) las lecturas previas de ficha (`patientHeaderData`, `dischargeStatus`, `isolationEncounter`) y los paquetes diferidos `ficha-view` / `worklist` antes del clic, omite reinyección de prerrequisitos ya presentes (`skipPrereqs`) en navegación SPA y aprende de forma acotada las rutas GET de solo lectura de ambos listados (`/api/encounter/list/filter` sin búsqueda libre ni rangos abiertos y `/*NurseList/<fac>`) para precalentarlas al regresar desde una ficha o navegar entre listados, limpiando todo ante escrituras, 401/403 o cambio de sesión.
  - **Apertura de ficha más liviana y menos recálculos de estilo/layout (`center-bundle-contract.js`, `hhr-ficha-labs.js`, `hhr-native-ficha-presentation.js`, `hhr-ficha-transitions.js`, `hhr-ficha-daily-reports.js`, `hhr-ficha-loading.css`):** traslada `hhr-ficha-radiology.js` (14,5 KB) de `ficha-view` (43 → 42 JS) a `ficha-reference`, pre-mide la línea diaria antes de inyectar estilos, difiere el atributo de tema en `<html>` hasta terminar las lecturas iniciales (reduciendo un ~22% el tiempo de estilo y layout en apertura fría), evita `removeAttribute` redundantes en transiciones/informes y excluye selectores `:has()` de esqueletos de ficha cuando la página activa es un listado (`:not([data-hhr-worklist-page])`).
  - **Listados médico y de enfermería más fluidos (`hhr-nursing-worklist.js`, `hhr-native-worklist-presentation.js`, `hhr-worklist-rows.js`, `hhr-ficha-loading-stage.js`):** reemplaza `joinTables` en las pestañas de Gestión de cuidados por conteo `O(n)` sin reconstrucción JSX (`countUniqueEpisodes`), memoiza la unión de las tres fuentes hospitalizadas en `Combined` para no recalcularla al actualizar `Egresos` ni al alternar Entrega de turno, ignora mutaciones de atributos propios de novedades/entrega/tooltips en `affects()` (evitando reescaneos completos de tabla), acota consultas de filas a cada tabla y levanta al instante el velo cuando el listado compacto ya está montado.

## 0.48.934

- Descompresión quirúrgica de 11 archivos saturados al techo de 800 líneas y poda de CSS diferible en `ficha-view` (0 archivos nuevos, 0-PHI, reversible en «Eloísa original», sin cambios funcionales ni visuales):
  - **Descompresión de 9 módulos JS críticos hacia sus hermanos ya co-cargados (-1.270 líneas de presión en el techo de 800 L):**
    - `hhr-ficha-evolution-workspace.js` (798 → 549 L) → `hhr-ficha-evolution-references.js` (herramientas de plantilla, sello, mediciones, grilla de vitales y `verifiedControls`).
    - `hhr-ficha-round-layout.js` (798 → 577 L) → `hhr-ficha-round-map.js` (geometría pura `gridSpan`/`planTiles` y clasificación solo lectura `computeSurfaceMarks`).
    - `hhr-ficha-dialogs.js` (797 → 608 L) y `hhr-ficha-drafts.js` (799 → 737 L) → `hhr-ficha-dialog-parts.js` (detalles de paciente, helpers de firma y barra compartida `createDraftOfferBar` que unifica 5 bloques duplicados `.hhr-draft-offer`).
    - `hhr-ficha-labs.js` (798 → 622 L) → `hhr-ficha-lab-model.js` (constructores de grilla, búsqueda y vista previa PDF).
    - `hhr-ficha-reading-surfaces.js` (799 → 677 L) → `hhr-ficha-vital-strip.js` (reconocimiento y marcado de tarjetas de signos vitales `vitalLabel`/`markTiles`).
    - `content-prescription-print.js` (798 → 684 L) → `hhr-prescription-content-runtime.js` (interacciones de worklist, confirmación de entrega y filtros de mutación).
    - `hhr-ficha-loading-stage.js` (796 → 717 L) → `hhr-ficha-loading-dom.js` (helpers de rutas, splash, métricas de barra, precalentamiento y hint de cabecera).
    - `hhr-ficha-reading-labels.js` (796 → 738 L) → `hhr-ficha-professional-name.js` (parseo puro de sellos, fechas relativas y edades).
  - **CSS más liviano en la carga inicial de Resumen (-270 líneas en los 2 CSS al límite):** traslada las 172 líneas de estilos del diálogo de recetas (`[data-hhr-rx-*]`, ~10 KB) desde `hhr-ficha-dialogs.css` (`ficha-view`, 795 → 623 L) a `hhr-ficha-evolution-workspace.css` (`ficha-reference`, co-cargado con `hhr-ficha-prescription-dialog.js`) y reubica 98 líneas de tablas secundarias (`physical-exam` y Balance Hídrico) desde `hhr-ficha-themes.css` (795 → 697 L) a `hhr-ficha-controls.css` manteniendo el mismo orden de cascada.

## 0.48.933

- Ola B de fluidez DOM, apertura más liviana de ficha e instanciación perezosa del Service Worker MV3 (0-PHI, reversible en «Eloísa original», sin cambios visuales):
  - **Filtrado central de ruido MUI y consolidación de observadores (`hhr-dom-observer-hub.js` y suscriptores):** añade `ignoreNoise: true` con filtrado único perezoso por lote en `watchTree` y `watchElement` (omitiendo ripples y tooltips efímeros antes de despertar suscriptores), lo activa en los 8 suscriptores de producción (incluido `characterData` en `main`) y migra los últimos 4 `MutationObserver` independientes (`hhr-center-panel-runtime.js` con `coalesce: 'raf'`, `hhr-worklist-cudyr.js`, `hhr-native-worklist-presentation.js` y `hhr-ficha-evolution-workspace.js`) al hub compartido.
  - **Apertura inicial de ficha más liviana (`center-bundle-contract.js`, `hhr-ficha-dialogs.js`, `content-prescription-print.js`, `hhr-ficha-loading-stage.js`):** retira 5 scripts de diálogo/referencia (**-117 KB** de JS en el arranque inicial de `ficha-view`, 48 → 43 JS) moviendo `hhr-ficha-care-picker.js` a `ficha-care-plan` y `hhr-ficha-vital-analysis.js`, `hhr-ficha-evolution-references.js`, `hhr-ficha-evolution-workspace.js` y `hhr-ficha-prescription-dialog.js` a `ficha-reference`, con carga automática al abrir cualquier diálogo compacto y precalentamiento en `pointerdown` sobre botones de acción.
  - **Instanciación perezosa de runtimes poco frecuentes en el Service Worker (`background.js`):** difiere la construcción de 14 runtimes bajo demanda (auditorías, CUDYR mensual, impresión batch, recetas, entrega, scores, egresos, Pabellón, DAU, Syslab y vistas previas) hasta su primera invocación real, manteniendo íntegras todas las comprobaciones de arranque y sin instanciar runtimes no usados al cancelar o cambiar de sesión.

## 0.48.932

- Ola A de estabilidad, caché de sesión y eficiencia de red en el Service Worker (0-PHI, fail-closed, sin cambios visuales):
  - **Invalidación SPA precisa de `fetchInfo` (`background.js`, `worker-routes.js`):** mantiene caliente el lease de sesión al cambiar de paciente dentro de Ficha Médico (`/dashboard/encounter-list/*`), invalidándolo de inmediato ante recargas reales (`status === 'loading'`), navegación a `/auth/`, cambio de origen o `HHR_SESSION_CHANGED`.
  - **Caché por sesión y resiliencia en permisos (`fichamedico-claims.js`):** añade caché en memoria 0-PHI acotada por origen/token/profesional/establecimiento (TTL 3 min, máx. 8 entradas), deduplicación single-flight y 1 reintento acotado ante cortes transitorios (`429/502/503/504` o fallo de red), sin cachear errores ni `401/403` y purgando al cambiar sesión.
  - **Deduplicación compartida para GETs abortables (`fichamedico-clinical-client.js`):** permite compartir `inFlightGets` entre lectores con `AbortSignal` (como el panel lateral clínico), cancelando el `fetch` subyacente únicamente cuando todos los solicitantes abortan.
  - **Reutilización acotada de cabeceras en listados de solo lectura (`fichamedico-patient-context.js`):** agrega caché raw de 15 s y deduplicación en vuelo aislada por `sessionKey` + pestaña exclusivamente para los listados de solo lectura (`handleCensusListRequest`, `handleVitalsCensusRequest`), manteniendo siempre en vivo `getClinicalReportContext` (verificación de identidad previa a escalas/informes) y `verifyEncounterStillHospitalized`.

## 0.48.931

- Corrección del hueco en el borde superior del editor de Evolución y rediseño estético/tipográfico minimalista del panel de edición de Evolución (`DEC-177`, 0-PHI, reversible en «Eloísa original»):
  - **Borde superior completo del campo Evolución (`hhr-ficha-dialogs.css`, `hhr-ficha-evolution-workspace.css`):** generaliza el selector `.MuiInputLabel-root ~ .MuiInputBase-root` y oculta el `<legend>` del `<fieldset>` de MUI cuando existen herramientas entre la etiqueta y el campo, eliminando la muesca blanca superior y añadiendo prueba de regresión en `check-evolution-workspace.mjs`.
  - **Separación por categorías en tarjetas y gramática visual unificada (`hhr-ficha-evolution-workspace.css`, `hhr-ficha-instruments.css`, `hhr-ficha-surgical-protocol.css`):** organiza el panel de consulta sobre una bandeja `--hhr-ficha-page` con enlaces de navegación superiores (`Evoluciones`, `Dispositivos`, `Balance · 24 h`) y una tarjeta blanca independiente por categoría (**Laboratorio**, **Signos vitales**, **Imágenes · TAC**, **Protocolo operatorio** y detalles), unificando botones con línea (copiar/insertar/herramientas), enlaces de texto (lecturas) y botón relleno único (**Agregar**).
  - **Coherencia tipográfica y foco en editor y Shadow DOM (`hhr-ficha-evolution-workspace.js`, `hhr-ficha-labs.js`, `hhr-ficha-radiology.js`):** unifica `Inter`, pesos `400/600` y escala oficial de la ficha en todo el panel (nota a 15 px con interlineado amplio y foco visible incluso con borrador vacío, nombres clínicos en tinta neutra, valores a 13 px tabulares y encabezados unificados entre TAC y Protocolo operatorio).

## 0.48.930

- Reubicación de **Protocolo operatorio** en «Otros» de Evolución clínica (Resumen y modo anotación), centrado del editor de Evolución y rediseño minimalista del panel de consulta (`DEC-177`, 0-PHI, reversible en «Eloísa original»):
  - **Protocolo operatorio en «Otros» y modo anotación (`hhr-ficha-surgical-protocol.js`, `hhr-ficha-evolution-stack.js`, `hhr-ficha-evolution-reader.js`, `hhr-ficha-instruments.js`):** retira la franja de Signos vitales / Laboratorio y la ubica en la pestaña «Otros» de Evolución clínica en Resumen (con indicador discreto cuando existen cirugías del episodio actual) y en `Evoluciones → Otros` más el panel de consulta de modo anotación, compartiendo estado por episodio y agregando inserción directa reversible (`Insertar` / `Deshacer`) en el borrador.
  - **Editor de Evolución centrado en pantalla (`hhr-ficha-evolution-workspace.css`, `hhr-ficha-evolution-workspace.js`):** centra horizontal y verticalmente el conjunto editor + panel de consulta respecto del viewport (respetando la barra superior del paciente y eliminando el deslizamiento hacia el borde inferior).
  - **Panel de consulta simplificado y limpio (`hhr-ficha-evolution-workspace.css`, `hhr-ficha-evolution-references.js`, `hhr-ficha-instruments.css`):** unifica las consultas del episodio (`Evoluciones`, `Dispositivos`, `Balance · 24 h`) en la barra superior, consolida la cabecera de Laboratorio en una sola línea sin quiebres, integra `Historial` y `Promedios` en la cabecera de Signos vitales con selección liviana y pie en una línea, y oculta visualmente el rótulo duplicado `Evolución *` en el editor.

## 0.48.929

- Ola 3 de dieta pragmática de `importScripts` en el Service Worker (-12 módulos en arranque frío: 137 → 125, sin cambios visuales ni de contratos):
  - **Gestión de Camas (`gestion-camas-health.js`, `gestion-camas-cudyr.js`):** consolida verificación y salud de sesión (3 → 1) y soporte de captura/ubicaciones CUDYR (3 → 1), eliminando 1 línea ancha del baseline de forma.
  - **Panel clínico y documentos (`clinical-panel-runtime.js`, `epicrisis-download-runtime.js`, `hospitalization-reports-runtime.js`, `audit-history-reconstruction.js`):** integra fetch/proyección histórica en el runtime del panel clínico (3 → 1, eliminando 1 línea ancha del baseline), descarga PDF en epicrisis (2 → 1), búsqueda de informes en hospitalización (2 → 1) y segmentación de cambio de hora en reconstrucción histórica (2 → 1).
  - **Syslab (`syslab-session-transport.js`):** unifica ventana de acceso, transporte de sesión, nombres de archivo y bundle PDF (4 → 1) preservando el orden exacto de carga en `background.js`.

## 0.48.928

- Ola 2 de resiliencia nativa en Eloísa, precarga de pestañas y menor tráfico IPC (sin cambios visuales ni de contratos 0-PHI):
  - **Recuperación automática ante microcortes en todas las pestañas de la ficha (`hhr-summary-read-main.js`):** extiende el reintento acotado (1 intento + espera `online`, cancelable al navegar/escribir/cambiar sesión) a lecturas GET autenticadas y de solo lectura de cabecera (`patientHeaderData`, `dischargeStatus`, `isolationEncounter`, `lastEncounterEvent`, `getEstimatedDischarge`, `getPatientMedicalProblem`), Plan de tratamiento (`carePlan*` con parámetros estrictamente permitidos) e Historial (`getPatientEncounterHistoryReportServer`, `RolesHistoryEntry`, `categoryEntryListHistory`), sin tocar nunca `/encounter/sync` ni escrituras.
  - **Precarga de paquetes diferidos de pestañas en `pointerdown` (`hhr-ficha-loading-stage.js`):** adelanta ~80–120 ms la inyección de `ficha-care-plan`, `ficha-history` y `ficha-discharge` al presionar la pestaña, en paralelo al precalentamiento de datos.
  - **Eliminación de salto IPC redundante y uso del hub compartido (`content-prescription-print.js`, `hhr-read-recovery.js`):** responde `RAYEN_EXTENSION_FICHA_UI_PING` directamente sin rebotar un segundo `EXTENSION_RUNTIME_CONTEXT_REQUEST` al Service Worker y canaliza el observador de `hhr-read-recovery.js` por `HhrDomObserverHub.watchElement`.

## 0.48.927

- Ola 1 de higiene MV3 y estabilidad en turnos de 12 horas (sin cambios visuales ni de contratos 0-PHI):
  - **Invalidación selectiva del arriendo de 10 s y protección proactiva de pestaña (`fichamedico-transport-runtime.js`, `background.js`):** cierra pestañas ajenas sin invalidar el arriendo solo lectura del panel clínico (solo invalida si cambia/cierra la pestaña de Ficha Médico origen) y marca `autoDiscardable: false` proactivamente al confirmar una pestaña Ficha saludable en `health()`.
  - **Cero `tabs.get()` redundantes en pestañas ajenas (`relay-reinjection-runtime.js`, `health-worker-runtime.js`):** recuerda pestañas no relacionadas al observar su URL para omitir llamadas `chrome.tabs.get()` e IPCs innecesarios en cada cambio de pestaña de Chrome.
  - **Higiene de timers y almacenamiento en turno largo (`content-fichamedico.js`, `hhr-eloisa-chart-warmup-main.js`):** limpia el `setTimeout` de `askMainWorld` al recibir respuesta (evitando cierres huérfanos de 45 s) y agrupa con debounce (350 ms + flush en `pagehide`) las escrituras síncronas a `sessionStorage` al aprender plantillas en la apertura de la primera ficha.

## 0.48.926

- Ola de fluidez total en ronda: consulta única de sesión, cancelación cooperativa en vuelo y despertar MV3 unificado (sin cambios visuales ni de contratos 0-PHI):
  - **Eliminación de doble sonda de sesión y arriendo efímero de 10 s solo lectura (`fichamedico-transport-runtime.js`, `background.js`, `worker-routes.js`):** cuando existe una única pestaña de Ficha Médico, `RAYEN_FM_GET_FETCH_INFO` envía directamente sin pre-sonda redundante de `RAYEN_EXTENSION_HEALTH_PING` (evitando dos `/api/auth/session` secuenciales por apertura); el panel clínico usa arriendo opt-in de 10 s (`maxAgeMs: 10000`) con invalidación inmediata ante `HTTP 401`, `HHR_SESSION_CHANGED`, cierre/recarga de pestaña o token por vencer (manteniendo `TTL = 0` estricto en censo y escrituras).
  - **Cancelación cooperativa al navegar rápido entre camas (`clinical-panel-runtime.js`, `fichamedico-clinical-client.js`):** al cambiar de episodio desde una misma pestaña HHR (`<` / `>`), aborta de inmediato la consulta previa en vuelo y retira sus esperas de la cola de concurrencia sin bloquear al siguiente paciente ni afectar otras pestañas.
  - **Despertar MV3 unificado, prioridad de documentos y reintento en Antecedentes (`message-contract.js`, `content-hhr*.js`, `patient-document-manager-runtime.js`, `clinical-antecedents-runtime.js`):** centraliza `sendWithWakeRetry` en los 5 relés HHR (`content-hhr`, `sync-bundle`, `syslab`, `exalab`, `audit-documents`), prioriza el Gestor documental (`priority: 'interactive'`, timeout 8 s) y añade 1 reintento acotado (300 ms) para errores transitorios de red/`HTTP 429/502/503/504` en el visor externo de Antecedentes.

## 0.48.925

- Estabilidad y fluidez del panel lateral clínico y del puente HHR ↔ Eloísa (sin cambios visuales ni de contratos 0-PHI):
  - **Despertar MV3 unificado (`content-hhr.js`, `content-hhr-sync-bundle.js`):** extiende el reintento acotado ante despertar frío del Service Worker y cierre transitorio de canal (`message channel/port closed`) a `HHR_RAYEN_CLINICAL_PANEL_REQUEST` y todas las rutas de lectura clínica hacia HHR, evitando fallos en la primera apertura tras reposo del worker.
  - **Sesión estable ante sondas concurrentes y rotación de token (`inject-fichamedico.js`):** evita que sondas pasivas o lecturas concurrentes invaliden verificaciones autoritativas de `/api/auth/session`, acepta renovaciones legítimas de token del mismo profesional/establecimiento/rol (conservando el rechazo fail-closed cuando cambia la identidad clínica) y tolera pestañas en segundo plano con timeout de 6 s y 1 reintento transitorio en el lector autoritativo.
  - **Prioridad interactiva y recuperación quirúrgica por fuente (`fichamedico-clinical-client.js`, `clinical-panel-runtime.js`, `background.js`):** prioriza las lecturas interactivas del panel clínico por delante de la cola de fondo del enriquecimiento del censo, aplica timeout acotado también a `fetchTreatmentValidation`, deduplica en vuelo lecturas concurrentes del mismo episodio y reintenta de forma aislada únicamente la(s) fuente(s) con error transitorio o `HTTP 401` tras rotación de token (manteniendo cierre fail-closed si cualquier fuente persiste fallando).

## 0.48.924

- Corrección de deriva estructural `view_unrecognized` en el Resumen de enfermería (`/dashboard/encounter-list-nurse/:id`) y mejora de telemetría 0-PHI de deriva:
  - **Reconocimiento resiliente de la ronda del Resumen (`hhr-ficha-round-map.js`, `hhr-ficha-round-layout.js`, `hhr-ficha-round-layout.css`, `hhr-ficha-reading-flow.css`):** cuando Eloísa omite o renombra los contenedores `<section id="...EntrySection">` (p. ej. en fichas de enfermería MUI 9), reconoce las tarjetas núcleo por su tarjeta interior (`#evolution`, `#shiftChangeObservation`, `#alertEntries`, `#rest`, `#nutritionOrder`) o por título nativo único ya asentado reutilizando la visibilidad pre-medida (sin lecturas de layout adicionales y conservando `view_unrecognized` fail-closed si la tarjeta realmente desaparece o hay duplicados ambiguos); generaliza el cálculo de `--hhr-round-need`, `--hhr-round-floor` y estilos/toggles de Alertas para tarjetas `#alertEntries` sin wrapper.
  - **Compatibilidad de tarjetas directas en lectura, borradores y barra del paciente (`hhr-ficha-reading-labels.js`, `hhr-ficha-reading-labels.css`, `hhr-ficha-drafts.js`, `hhr-ficha-patient-bar.js`, `eloisa-map.js`, `eloisa-map-main.js`):** habilita etiquetas inline, edición, borradores locales y detección/navegación de «No reanimación» sobre `#alertEntries` y `#shiftChangeObservation` sin contenedor `EntrySection`, y registra la pestaña `encounter-event-tab-nurse-discharge` en `HhrEloisaMap.tabIds` sin alterar su cuerpo.
  - **Diagnóstico 0-PHI más preciso ante derivas (`eloisa-drift-skeleton.js`):** lee `eloisaBuildId` desde `<script src>` (`_buildManifest`/`turbopack-*`) también en mundo aislado (dejando de reportar `unknown`), amplía el vocabulario técnico cerrado para IDs MUI 9/enfermería, registra tarjetas y formularios sin `section[id]` (`[id$="Form"]`, `.MuiCard-root[id]`) en `domSignals.sectionIds` sin duplicar secciones ya nombradas y conserva `MuiCard-root` como 5.ª clase estructural en el esqueleto.

## 0.48.923

- Bloque 5 de fluidez en reemplazo completo de ficha, afinamiento de filtro Bloom CSS y compresión de plantillas PNG (sin cambios visuales):
  - **Menos cascadas de estilo y reflujos en reemplazo de ficha (`hhr-ficha-round-layout.css`, `hhr-ficha-round-layout.js`, `hhr-ficha-reading-labels.js`, `hhr-native-ficha-presentation.js`):** declara `@property` no heredables (`inherits: false`) para `--hhr-round-need`, `--hhr-alert-min`, `--hhr-round-floor` y `--hhr-stack-size`, acota `--hhr-round-floor` directo a `#evolution` y pre-siembra `data-hhr-round-overview="closed"` antes del primer `pack()` (reduciendo en ~71 % los elementos re-estilizados antes de `update()`: 263 → 77); añade `refreshDisclosure()` quirúrgico para evitar un segundo barrido completo de etiquetas al expandir «Leer más», acota consultas al `<main>` activo y evita reflujo innecesario en `positionRow()` cuando no cambia el ancho.
  - **Desbloqueo de rechazo rápido Bloom en CSS (`hhr-ficha-vital-history.css`, `hhr-ficha-patient-bar.css`, `hhr-ficha-reading-labels.css`, `hhr-ficha-table-axes.css`, `hhr-ficha-instruments.css`, `hhr-ficha-chrome.css`):** separa o factoriza selectores anidados multirrama que impedían el filtro Bloom de Blink, reduciendo en 1.032 los recorridos lentos de ancestros por recálculo del Resumen (18.674 → 17.642, -5,5 %; `hhr-ficha-vital-history.css` -88 % y `hhr-ficha-patient-bar.css` -74 %).
  - **Compresión de formularios PNG (`extension/forms/*.png`):** re-codifica `consentimiento.png`, `encuesta_imagenologia.png` y `solicitud_imagenologia.png` en PNG-8 indexado/escala de grises sin metadatos conservando dimensiones exactas y nitidez de impresión (495 KB → 123 KB, -75 %).

## 0.48.922

- Bloque 4 de recorte de JS eager, eliminación de temporizadores ociosos y persistencia de pestañas fuente en el Service Worker (sin cambios visuales):
  - **Colector liviano sin temporizador ocioso y panel diferido (`hhr-eloisa-speed.js`, `hhr-eloisa-speed-panel.js`, `center-bundle-contract.js`, `hhr-center-settings.js`):** separa el gráfico SVG, formateo de reportes e historial de experiencia (~10 KB) hacia el paquete diferido `center`, reduciendo en ~65 % el código de velocidad evaluado en `document_end`; elimina el `setInterval` de 15 s cuando no hay suscriptor activo (evitando ~2.880 despertares ociosos por pestaña en un turno de 12 h) y poda muestras al leer.
  - **Persistencia de pestañas Eloísa activas tras reposo del Service Worker (`health-worker-runtime.js`):** guarda los `tabId` fuente en `chrome.storage.session` (`hhrHealthSourceTabIdsV1`) para que `tabs.onRemoved` omita sondeos de salud y broadcasts al cerrar pestañas ajenas incluso después de que el worker despierte del reposo MV3.

## 0.48.921

- Bloque 3 de consolidación estructural de micro-relés HHR y dieta de `importScripts` del Service Worker (-28 archivos en total, sin cambios de contrato ni visuales):
  - **Consolidación de micro-relés `content-hhr-*.js` (-7 archivos y -7 listeners `window.message` por pestaña HHR):** absorbe 6 relés passthrough (`patient-flow`, `epicrisis`, `patient-documents`, `statistical-discharge`, `statistical-evidence`, `connection-repair`) en `contenido/content-hhr.js` y unifica `content-hhr-exalab-auto.js` en `contenido/content-hhr-exalab.js`, actualizando `manifest.json` y `relay-reinjection-runtime.js`.
  - **Dieta de `importScripts` en el Service Worker (-21 archivos en arranque frío del worker):** consolida Gestión de Camas estadístico (3 → 1 en `gestion-camas-discharge-report-runtime.js`), ExaLab worker (2 → 1 en `exalab-background.js`), Antecedentes clínicos (8 → 2 en `clinical-antecedents-model.js` y `clinical-antecedents-runtime.js`), Urgencia/DAU (9 → 2 en `urgency-dau-runtime.js` y `urgency-auth-runtime.js`), Censo (6 → 2 en `rayen-sync-bundle-runtime.js` y `patient-clinical-bundle-runtime.js`) y calendario clínico (`clinical-history-coverage.js` → `clinical-day-runtime.js`).

## 0.48.920

- Bloque 2 de eliminación de chequeos muertos y utilidades duplicadas en el Service Worker (sin cambios visuales; conserva `eloisa-map-main.js` como resguardo obligatorio contra `crbug/1457040` en `document_start`):
  - **Retiro de chequeos muertos `ensurePdf()` y `ensureSpreadsheet()` (`runtime-loader.js`, `background.js`, `gestion-camas-egreso-report-runtime.js`, `clinical-report-runtime.js`, `clinical-batch-print-runtime.js`, `exam-request-combine-print.js`, `prescription-print-runtime.js`):** elimina los restos de validación síncrona de vendors que ya viven bajo demanda en el documento offscreen.
  - **Unificación de utilidades repetidas del Service Worker (`runtime-loader.js`, `clinical-report-runtime.js`, `clinical-batch-print-runtime.js`, `clinical-handoff-runtime.js`, `clinical-score-runtime.js`, `syslab-runtime.js`, `pabellon-auth.js`, `pabellon-client.js`, `gestion-camas-session.js`):** centraliza `sweepSessionPrefix` (reemplazando 7 barridos duplicados de `chrome.storage.session`), `decodeJwtPayload` (compartido por Pabellón y Gestión de Camas) y la reutilización directa de `bufferToBase64`.

## 0.48.919

- Bloque 1 de bordes clínicos, timeouts unificados de cuerpo HTTP, enrutamiento y smoke MV3 real (sin cambios visuales):
  - **Cancelación y timeout unificados en lectura de cuerpos HTTP (`runtime-loader.js`, `fichamedico-worker-census-runtime.js`, `fichamedico-clinical-client.js`, `gestion-camas-egreso-report-runtime.js`, `gestion-camas-active-beds.js`, `gestion-camas-monthly-cudyr-runtime.js`, `clinical-handoff-runtime.js`, `clinical-score-runtime.js`, `clinical-score-write-runtime.js`):** mantiene `callerSignal` conectado hasta concluir la lectura del cuerpo en `readBodyTimed`, rechaza al instante si el llamador cancela, propaga `controller.signal` y lee `.json()` dentro del gate de concurrencia en el censo del worker, y aplica `readBodyTimed` en descargas de Gestión de Camas, Entrega de Turno y Scores.
  - **Cierre de bordes clínicos y de seguridad (`tab-encounter-authorization.js`, `background.js`, `pabellon-auth.js`, `pabellon-client.js`, `hhr-ficha-surgical-protocol.js`):** aplica purga fail-closed en `chrome.storage.session` también cuando `authorizeResponse()` invalida o reduce permisos bajo error de cuota; exige coincidencia exacta con el episodio abierto en ficha para consultas y desconexión de Pabellón (`authorizeChartEpisode`); evita claves de profesional vacías cuando faltan `practitionerId` y `unique_name`; detecta payloads con deriva (`200 [{}]` sin RUN reconocible y `SyntaxError` JSON) e historial incompleto cuando solo respondieron consultas de un día; verifica la respuesta de `disconnect` en la tarjeta de ficha, limpia caché en toda desconexión/expiración y reduce la caché local de PDFs en Base64 de 3 a 1.
  - **Enrutamiento, origen de Urgencia, limpieza de deriva y smoke MV3 real (`message-contract.js`, `background.js`, `eloisa-drift-reporter.js`, `extension-diagnostic-snapshot.js`, `scripts/smoke-rayen-extension-runtime.mjs`):** valida todos los campos de URL presentes en `sender` (`url`, `origin`, `tab.url`), corrige el origen permitido de Urgencia a `https://urgencia.saludenred.cl`, espera `getLastSummaryAsync()` en salud del worker, retira el código muerto `prescription_dialog_drift`, y ejercita Pabellón mediante `chrome.runtime.sendMessage` real desde pestañas Ficha y HHR en el smoke MV3 de Chromium.

## 0.48.918

- Ola 5 de blindaje de CI, observabilidad de deriva y seguridad de enrutamiento (sin sobreingeniería ni cambios visuales):
  - **Paridad total de CI y smoke MV3 de Pabellón (`.github/workflows/ci.yml`, `scripts/verify.mjs`, `scripts/smoke-rayen-extension-runtime.mjs`):** incorpora en GitHub CI las 3 capturas que faltaban respecto a `verify.mjs` (`capture-nursing-summary`, `capture-nurse-templates` y `capture-medical-round escritorio`), alinea `verify.mjs --runtime` para ejecutar ambos smoke tests MV3 (`smoke-rayen-extension-runtime.mjs` y `smoke-exalab-connect-runtime.mjs`), y agrega verificación MV3 real en Chromium para el flujo de Protocolo Operatorio (estado desconectado, barreras por episodio en `list`/`disconnect` y arranque de `pabellon-login.html`).
  - **Observabilidad 0-PHI persistente tras reinicio del Service Worker (`eloisa-drift-reporter.js`, `extension-diagnostic-snapshot.js`, `pabellon-client.js`, `background.js`):** rehidrata `lastSummary` desde `chrome.storage.local` al despertar el SW y añade degradación `pabellon_payload_drift` ante respuestas malformadas o PDFs sin RUN legible en Gestión Quirúrgica.
  - **Enrutamiento central (`message-contract.js`, `background.js`):** rechaza centralmente orígenes externos no autorizados fuera de Eloísa/HHR/extensión en `permittedSource()` antes de despachar cualquier ruta del Service Worker.

## 0.48.917

- Ola 4 de integridad clínica y resiliencia en turnos de 12 horas (sin sobreingeniería ni cambios visuales innecesarios):
  - **Calendario y hora insular `Pacific/Easter` (`pabellon-protocol-parser.js`, `clinical-handoff-runtime.js`, `clinical-batch-print-runtime.js`, `prescription-print.js`):** convierte también las horas ISO con desfase a `Pacific/Easter` en `normalizeTime()` (junto con la fecha), reemplaza fechas UTC y `getTimezoneOffset()` del sistema operativo por reloj insular al generar nombres de archivo y sellos de entrega de turno, régimen integrado y lotes de recetas, y omite streams PDF `/Subtype /Image` antes de descomprimir.
  - **Integridad de revocaciones y Pabellón (`tab-encounter-authorization.js`, `pabellon-client.js`, `pabellon-auth.js`, `hhr-ficha-surgical-protocol.js`):** serializa escrituras y confirma `revoke()` en `chrome.storage.session` con purga fail-closed si falla por cuota para impedir que una autorización revocada reviva tras reiniciar el service worker; distingue vacío confirmado (`200 []` / `204`) de `404`, `400` agotado o `200` malformado (nunca enmascarados como «Sin cirugías registradas»); exige autorización de episodio en `disconnect`; mantiene la sesión de 12 h de Pabellón ante rotaciones rutinarias del JWT de Ficha Médico; invalida `protocolCache` al pulsar «Actualizar» o perder conexión; y muestra aviso explícito en la tarjeta cuando faltan etapas activas (`partial`).
  - **Cancelación real del transporte HTTP, `Retry-After` y turno largo (`runtime-loader.js`, `fichamedico-clinical-client.js`, `clinical-report-runtime.js`, `clinical-read-error-contract.js`, `gestion-camas-session-verification.js`, `clinical-score-runtime.js`, `nursing-handoff-editor.js`, `health-worker-runtime.js`, `background.js`):** mantiene el `AbortController` de `fetchWithTimeout` conectado hasta concluir `.json()`/`.arrayBuffer()`/`.text()` (abortando realmente el transporte sobre streams bloqueados) y lo aplica también a `fetchOfficialPdf`; respeta `Retry-After` acotado con jitter ante HTTP `429`; barre lotes vencidos `hhr-scores-batch-*` y `hhr-handoff-batch-*` de `chrome.storage.session`; amortigua `saveDraft()` en Entrega de Enfermería (350 ms + volcado inmediato en `blur`/`pagehide`); ignora el cierre de pestañas ya conocidas como ajenas en el monitor de pestañas; y espacia la alarma periódica del SW de 1 a 3 minutos.

## 0.48.916

- Ola 3 de rendimiento en DOM, observadores, layout y cierre de fugas (sin cambios visuales ni sobreingeniería):
  - **Eliminación de reescaneos cuadráticos y barridos globales (`hhr-native-worklist-presentation.js`, `content-exam-request-print.js`, `exam-request-dom.js`, `content-prescription-print.js`, `hhr-medication-actions-runtime.js`, `hhr-discharge-actions-runtime.js`):** ignora mutaciones internas de escalas inyectadas (`.hhr-scale-pair`, `.hhr-scale-tools`) en el observador de listas de trabajo para evitar pases repetidos de tabla y geometría al hidratar enfermería; acota el observador de solicitudes de exámenes a mutaciones sobre el bloque/tabla de exámenes y reutiliza la tabla enlazada; limita la búsqueda de ítems de impresión de epicrisis a menús abiertos, filtra nodos no hoja al detectar rol de enfermería y pospone la detección hasta detectar un menú abierto; y libera `disposeDischargeActions`, `HhrFichaDialogs` y `HhrFichaPrescriptionDialog` al desmontar o reemplazar la instancia de la extensión.
  - **Eliminación de layout forzado y trabajo por tecla/clic (`hhr-history-date-navigation.js`, `hhr-ficha-care-plan.js`, `hhr-ficha-evolution-workspace.js`, `hhr-ficha-dialogs.js`, `hhr-ficha-prescription-dialog.js`, `hhr-ficha-evolution-reader.js`, `hhr-worklist-drawer.js`, `hhr-nursing-worklist.css`):** separa estrictamente lecturas de geometría/estilos computados antes de escribir atributos o variables CSS en navegación de Historial (con listener `scroll` pasivo y controles cacheados), Plan de tratamiento (único pase de lectura antes de mutar todas las tarjetas) y escaneo de diálogos; evita limpiar y reescanear el formulario de evolución en cada pulsación del contador `N/8000` mediante diff y `requestAnimationFrame`; omite consultas de listboxes y `getComputedStyle` en clics fuera del modal de fármacos; estima en lote las filas del lector de Scores con `resize` coalescido en `requestAnimationFrame`; y pausa las animaciones CSS del widget de clima cuando el cajón lateral está cerrado.

## 0.48.915

- Ola 2 de velocidad de navegación, red, concurrencia y sincronización (sin cambios visuales ni sobreingeniería):
  - **Precarga y optimizador MAIN (`hhr-eloisa-net-optimizer-main.js`, `hhr-eloisa-chart-warmup-main.js`, `inject-fichamedico.js`):** separa la precarga especulativa al apuntar de la navegación efectiva para que el *hover* sobre otro paciente no aborte (`AbortError`) lecturas clínicas ya reclamadas por Eloísa; registra el enfriamiento solo cuando efectivamente se lanzan precargas (recupera la precarga tras arranque en frío); exige lista blanca de parámetros en plantillas persistidas; acota `CARE_PLAN_TAB_SELECTOR` a pestañas `[role="tab"]`; aísla el caché estático en `sessionStorage` por alcance de sesión; evita contaminar `lastBackRequest` con descargas `bypass` o lecturas `credentials: 'omit'`; y limpia el optimizador cuando `inject-fichamedico.js` detecta una sesión expirada.
  - **Concurrencia, plazos y cero copias redundantes (`fichamedico-clinical-client.js`, `runtime-loader.js`, `fichamedico-main-census-bridge.js`):** mantiene el cupo de concurrencia y el plazo máximo durante toda la descarga del cuerpo (`json()`/`arrayBuffer()`); evita `structuredClone`/`ArrayBuffer.slice` en lecturas con un único consumidor (conservando copias aisladas cuando concurren dos o más); normaliza aborts del stream de censo en MAIN (`cache: 'no-store'`) y elimina variables de cierre compartidas entre lecturas concurrentes.
  - **Sincronización sin estampidas (`gestion-camas-session-verification.js`, `gestion-camas-monthly-cudyr-runtime.js`, `nursing-handoff-editor.js`, `nursing-handoff-pilot.js`, `syslab-bridge.js`, `relay-reinjection-runtime.js`):** fusiona verificaciones concurrentes de la misma sesión de Gestión de Camas (evitando auto-invalidación de `verificationEpoch`) e invalida tokens ante HTTP `401` en CUDYR mensual; detiene el sondeo ciego cuando Entrega de Enfermería está desvinculada (`HHR_LINK_REQUIRED`), aplica backoff exponencial con jitter ante caídas y coalescencia en vuelo (TTL = 0 ms) en `verifySource`; reinicia `pdfModulePromise` ante fallos transitorios de carga en Syslab y deduplica reinyecciones concurrentes por pestaña.

## 0.48.914

- Ola 1 de estabilidad clínica, memoria y eficiencia (sin cambios visuales ni sobreingeniería):
  - **Protocolo operatorio (Pabellón):** corta en seco las caídas (`5xx`/`429`/red) sin encadenar hasta 10 consultas ni mostrar erróneamente «Sin cirugías registradas»; evita reintentos redundantes cuando el rango completo responde `200 []`; rechaza pacientes con pasaporte antes de consultar y exige RUN verificable dentro del PDF oficial; corrige fechas ISO con desfase a `Pacific/Easter` y aritmética de días segura ante cambios horarios; sustituye el regex cuadrático del lector PDF por barrido lineal O(N); acota y aísla por profesional las cachés en memoria y extiende los timeouts hasta completar la descarga del cuerpo; impide que lecturas pendientes abran el visor o copien al portapapeles tras pulsar «Salir» o cambiar de ficha, y deduplica lecturas simultáneas.
  - **Estabilidad del Service Worker y almacenamiento:** corrige el acuse de recibo (`CLINICAL_WRITE_ACK`) de entregas médicas (`handoff:medical:<encId>`) para liberar la protección local sin bloqueos residuales; espera el borrado de PDFs temporales en `chrome.storage.session` antes de redirigir en `print-pdf.js` y barre trabajos vencidos/fallidos para evitar agotar la cuota de 10 MB; acota el sondeo de descargas en `handleDeviceReportSave` (30 s); evita escrituras innecesarias y poda pestañas expiradas en `HhrTabEncounterAuthorization`; y conserva contadores previos de degradaciones tras reinicios del service worker.

## 0.48.913

- Endurece la recuperación de cirugías de alta en Gestión Quirúrgica (`InterventionDischarge/Facilty/{facId}`): envía el orden exacto de parámetros de la app (`?desde=...&hasta={hoy}&busqueda=...`), aplica repliegue adaptativo cuando Rayen devuelve vacío (`204`/`400`) en rangos amplios (historial completo → 365 días → 30 días/ingreso → consulta puntual por día sin `&hasta=` en fecha de ingreso y últimos 3 días → búsqueda por cuerpo del RUN), elimina el descarte silencioso por diferencias de `patientId` entre Ficha Médico y Pabellón manteniendo validación estricta por RUN en listado y PDF oficial, clasifica cirugías desde la fecha de ingreso dentro del episodio actual y añade diagnóstico técnico sin datos personales al pasar el cursor sobre «Sin cirugías registradas».

## 0.48.912

- Corrige la búsqueda de cirugías de alta en Gestión Quirúrgica (`InterventionDischarge/Facilty/{facId}`): envía explícitamente el rango completo `&desde=2015-01-01&hasta={hoy+1d}` en zona `Pacific/Easter` (sin `hasta`, Rayen filtraba únicamente el día `2015-01-01`), alinea el encabezado `x-user-id` con `healthCarePractitioner.id` y habilita la reutilización en 0 clics de una pestaña abierta de `gestionquirurgica.eloisa.cl` leyendo `bearer` y `facilityId` desde `localStorage` junto al `practitionerId` de Ficha Médico.

## 0.48.911

- Corrige el falso error «Este episodio no coincide con la ficha abierta» al consultar protocolos operatorios en Ficha Clínica: `pabellon-client.js` ahora evalúa correctamente el retorno booleano de `authorizeEpisode`, verifica la sesión de Pabellón antes de solicitar la cabecera del paciente cuando aún no está conectado, conserva el estado real de conexión ante errores sin mostrar «Sin cirugías registradas» y añade una prueba integrada de extremo a extremo sobre el service worker real (`background.js`).

## 0.48.910

- Integra la consulta de protocolos operatorios desde Gestión Quirúrgica (`gestionquirurgica.eloisa.cl`) directo en el Resumen de Ficha Clínica: muestra en una franja compacta las cirugías del episodio actual y el historial quirúrgico previo plegable (fecha, intervención, diagnóstico postoperatorio y 1° cirujano) con acceso en un clic a «Ver protocolo» (resumen estructurado extraído del PDF oficial más vista previa, impresión y descarga de `Protocolo_Operatorio.pdf`) y «Copiar resumen» para Evolución o Epicrisis. Reutiliza automáticamente una sesión ya abierta en `gestionquirurgica.eloisa.cl` o permite conectar una vez por turno (12 h) mediante un diálogo aislado propio (`pabellon-login.html`) con usuario prellenado y autocompletado del navegador, sin almacenar contraseñas y con verificación estricta por RUN y episodio.

## 0.48.909

- Cierra la optimización de apertura y cambio de ficha atacando los dos cuellos de botella restantes en Chromium sin cambios visuales ni sobreingeniería: desbloquea el filtro Bloom de Blink en las dos hojas CSS más costosas del Resumen (`hhr-ficha-themes.css` con `[data-hhr-vital-cell]`, `[data-hhr-time-cell]`, `[data-hhr-exam-table]` y `[data-hhr-secondary-table]`, reduciendo su tiempo CSS en 47 %; `hhr-ficha-round-layout.css` con `[data-hhr-round-care]`, `[data-hhr-round-care-entry]`, `[data-hhr-round-care-pending]` y `[data-hhr-round-empty]`, reduciendo su tiempo CSS en 22 % y el total del Resumen de 77.934 a 77.296 comprobaciones) y elimina el layout sincrónico redundante en `pack()` al presembrar roles de mosaicos en `refresh()` y leer la geometría del marco en Fase 1 antes de escribir. Reduce el reemplazo completo de ficha de 27,4 ms a 22,7 ms p50 (-17,2 %, `RoundLayout.refresh` de 13,2 ms a 10,8 ms), el tiempo de recálculo de estilos por cambio en 20,5 % y la duración de layout en 16,1 %, conservando intactos el diseño, los controles nativos y «Eloísa original».

## 0.48.908

- Continúa simplificando la estructura y acelerando Eloísa sin cambios visuales ni sobreingeniería: reutiliza instancias de `Intl.DateTimeFormat` a nivel de módulo en 18 archivos de fechas/horarios (`Pacific/Easter` y `UTC`, 13,6× más rápido en formateo clínico repetido), elimina escaneos repetidos del DOM en `hhr-care-execution.js`, detección del panel lateral (`content-prescription-print.js`) y plan de tratamiento (`hhr-ficha-care-plan.js` con `TreeWalker`), monta `#hhr-clinical-operations-bar` en el primer cuadro al aparecer `[data-hhr-worklist-layout]` evitando saltos tardíos de 45 px en listas, compacta las 21 validaciones de arranque de `background.js` en una tabla declarativa (-54 líneas) y desbloquea el filtro Bloom / saca reglas del cubo universal en los selectores CSS de arranque temprano y listas de trabajo (`hhr-worklist-boot.css`, `hhr-native-worklist-presentation.js`, `hhr-nursing-worklist.css` y `hhr-worklist-cudyr.css`), reduciendo en ~75–80 % el tiempo CSS de `hhr-worklist-boot.css` al recalcular estilos de la ficha.

## 0.48.907

- Acelera el refresco del Resumen y elimina reflujos y escaneos redundantes del DOM sin cambiar el diseño ni el comportamiento clínico: conserva los accesos de entrada rápida de Entrega y Alertas al cambiar de episodio sobre el mismo DOM (reduciendo las mutaciones por actualización de 444 a 108 y las llamadas de observadores de 108 a 12), agrupa los clics y mediciones de recortes («Leer más») en Fármacos e Indicaciones Libres, lee colores de signos vitales antes de inyectar estilos y reemplaza recorridos completos de árbol por accesos directos por `id` en la ronda, etiquetas, pliegues y novedades. Reduce los layouts por cambio de ficha de 2,6 a 1,0 (-61,5 %) y el refresco de actualización p50 de 5,1 ms a 4,1 ms (p95 de 5,9 ms a 4,4 ms).

## 0.48.906

- Simplifica la estructura y acelera el recálculo de estilos de la ficha: elimina la hoja CSS vacía `ficha/hhr-care-execution.css` del arranque de Eloísa, unifica copias repetidas de normalización de texto sobre `HhrSharedUtils` y reemplaza selectores universales (`> *`, `:first-child` / `:last-child` sin etiqueta y `:is(...)` sin ancla) en las hojas de la ficha, reduciendo las comprobaciones de selectores del Resumen en un 31,5 % (113.746 → 77.934) y acelerando tanto la actualización como el reemplazo completo de ficha, manteniendo intactos el diseño, los controles nativos y «Eloísa original».

## 0.48.905

- Rediseña «Indicaciones - Fármacos» con mayor densidad y sin desplazamiento vertical en escritorio (`DEC-176`): cabecera en una sola línea, antropometría (Peso/Talla/IMC) plegada por defecto en una franja discreta desplegable al hacer clic o al editar, «Tipo de prescripción + Todos» junto a «Medicamento *», «Dosis + Unidad» junto a «Cada + Unidad del tiempo» en la misma fila, los interruptores finales («Dispensación Inmediata», «SOS», «Permanente», «Repetir Receta») en una fila horizontal y contadores breves (`1/50`, `0/2`) ocultos salvo error. Además corrige el cierre instantáneo de los selectores desplegables (Tipo de prescripción, Vía, Unidad, Unidad del tiempo) al hacer clic simple (apretar y soltar) sobre MUI 9, sin afectar el arrastre ni el cierre externo.

## 0.48.904

- Rediseña el cuadro «Indicaciones - Fármacos» en Resumen y Alta para hacerlo más compacto, limpio e intuitivo: elimina el espacio vacío sobre «Agregar», compacta la franja de peso/talla/IMC, alinea los interruptores («Todos», «Permanente») junto a sus campos sin cortar etiquetas y unifica la altura del selector de medicamento. Incorpora el modo «Seguir agregando» (activo por defecto, desactivable en un clic), que permite cargar varios medicamentos seguidos manteniendo la pestaña activa, confirmando el último fármaco agregado, devolviendo el foco al siguiente medicamento y ofreciendo el botón «Listo» para cerrar sin alterar los controles nativos ni «Eloísa original».

## 0.48.903

- Corrige el falso aviso «Firma sin verificar» al validar una firma en Eloísa: reconoce el identificador real del evento devuelto al confirmar (`id` / `enceId` / `confirmed` / HTTP 204) y al verificar en el historial (`enceId`), manteniendo intactos el resguardo de borradores y el rechazo ante errores o discrepancias de episodio.

## 0.48.902

- Las hojas de estilo de la ficha y las reglas de presentación usan selectores directos por clase, etiqueta o atributo en lugar de agrupaciones amplias, reduciendo casi a la mitad las comprobaciones de estilo al abrir o cambiar de ficha. Mantiene intactos el aspecto visual, la lectura en «Eloísa original» y todos los controles nativos.

## 0.48.901

- Al abrir o cambiar de ficha, la visibilidad de las secciones del Resumen y la cabecera de Evoluciones se comprueba antes de aplicar las marcas visuales, y el desplazamiento interno de la nota se mide una vez armada la ronda. Evita recálculos y reflujos intermedios sin cambiar el aspecto ni los controles de Eloísa.

## 0.48.900

- Cuando los horarios visibles empiezan o terminan dentro de un turno, la programación de enfermería indica qué página vecina conviene revisar y destaca la flecha de Eloísa. No cambia de página, mezcla registros ni realiza consultas adicionales.

## 0.48.899

- Si la página inicial de Cuidados termina antes del turno, la extensión consulta una vez la página indicada por Eloísa. Solo usa la respuesta completa si incluye horarios del turno y coinciden episodio, plan, filas y paginación. Ante demoras o diferencias conserva la vista original y la navegación manual.

## 0.48.898

- El selector de turno queda visible al bajar en escritorio. El plan distingue las indicaciones sin horas visibles de una tabla vacía, muestra cuántos horarios se ven y orienta cuando la página no incluye el turno. Las flechas de paginación incorporan nombres sin sustituir los controles de Eloísa.

## 0.48.897

- La programación de tratamientos, medicamentos y cuidados muestra por defecto hasta mañana y destaca el turno de 08 a 20 o de 20 a 08 de Rapa Nui. Se puede elegir solo el turno o la página completa sin alterar las indicaciones. Laboratorio muestra la última fecha y distingue resultados anteriores. Signos vitales integra los avisos del historial en su sección.

## 0.48.896

- Al cambiar de paciente, el resumen comprueba la visibilidad de las firmas y las acciones junto con la pestaña activa, antes de ajustar la presentación. Cada pasada vuelve a medir la ficha actual. Si Chrome detecta una desconexión antes o durante el cambio ON/OFF, el interruptor conserva la página y avisa cómo continuar.

## 0.48.895

- Las flechas de las listas médica y de cuidados mantienen el acceso enfocado debajo de la cabecera fija. Se reutiliza el ajuste de posición del regreso desde la ficha sin abrir episodios ni alterar la búsqueda.

## 0.48.894

- Al comparar dos resultados, el historial muestra las fechas, ambos valores en orden cronológico y la diferencia con su unidad. Una marca distingue las filas seleccionadas de la que señala el gráfico.

## 0.48.893

- El realce breve de una firma confirmada sigue a la tarjeta reemplazada por Eloísa. Si coinciden dos tarjetas se omite el realce hasta resolver la ambigüedad. Se respeta el plazo original y el cambio de ruta lo cancela.

## 0.48.892

- La visibilidad de los controles de Evolución se mide junto a la tarjeta, antes de cambiar sus estilos. Evita forzar otro cálculo de la ficha y conserva el plegado manual y los controles ocultos.

## 0.48.891

- Signos vitales ofrece Reintentar si la consulta supera 20 segundos y descarta respuestas tardías. Al mostrar el panel tras recuperar la conexión reanuda una lectura interrumpida sin tocar el borrador ni reenviar acciones.

## 0.48.890

- Al cambiar de episodio, firmar o cerrar el lector se liberan las esperas invalidadas sin aguardar al vencimiento de cada consulta. Una prueba reproduce 40 lecturas bloqueadas y comprueba que se limpian sus temporizadores.

## 0.48.889

- El banco local de rendimiento admite --compare para alternar ON y OFF con la misma ficha sintética. Mide por separado el trabajo hasta calcular la disposición y el siguiente fotograma, sin atribuir tiempos del servidor a la extensión.

## 0.48.888

- El lector descarta respuestas de otro episodio y lecturas sustituidas incluso al volver a la misma ficha. Una firma invalida también el historial ampliado en curso.

## 0.48.887

- Durante la escritura continua en Evolución se solicita un respaldo local cada dos segundos como máximo. Se conserva el guardado tras una pausa breve y al salir del editor.

## 0.48.886

- Al perder conexión, los formularios solo anuncian el respaldo local si se confirma. Si falla, ofrecen copiar el texto. El contenido vigente de la interconsulta tiene prioridad sobre un envío anterior.

## 0.48.885

- El índice agrupa la sección y sus novedades en una fila con acceso y fijación. Tras firmar se omiten solo confirmaciones genéricas duplicadas y permanecen visibles los avisos de otras acciones.

## 0.48.884

- Cuando la comprobación de firma tarda, se informa en el mismo aviso y se espera hasta ocho segundos. Si no hay confirmación se conserva el respaldo. Los avisos repetidos de la misma operación no generan comprobaciones duplicadas.

## 0.48.883

- Al regresar a la lista médica o de enfermería, las flechas arriba y abajo recorren los enlaces de pacientes visibles en la lista filtrada. Enter abre la ficha elegida.

## 0.48.882

- El índice del Resumen (/) lleva a evoluciones visibles y al laboratorio cuando hay registros posteriores a la visita previa. Los TAC posteriores se distinguen al consultar Evolución. Se usan las lecturas disponibles sin guardar contenido adicional.

## 0.48.881

- Al seleccionar signos para la evolución se indica si hay varios horarios o falta confirmar alguna fecha. El panel descarta fechas inexistentes y mantiene cada grupo separado al copiar.

## 0.48.880

- El resumen identifica resultados de días anteriores al último informe disponible. En Historial se pueden elegir dos valores de la misma serie para comparar su diferencia cronológica, excluyendo límites y mediciones simultáneas.

## 0.48.879

- El panel lateral y el resumen reutilizan la misma lectura verificada del episodio durante un máximo de diez segundos desde la solicitud. Los errores y respuestas de otro episodio quedan excluidos.

## 0.48.878

- Al recuperar la conexión se reintenta una sola vez el historial de signos, balance o dispositivos si falló sin red y sigue abierto en el mismo episodio. Se mantiene el reintento manual.

## 0.48.877

- Cada pestaña conserva su propio borrador de evolución por profesional y episodio. Al recuperar se prioriza el de la pestaña y se advierte si existe otro.

## 0.48.876

- Si se interrumpe la firma de una evolución, se contrasta el evento publicado y el texto íntegro con el borrador del episodio. Si falta evidencia, se conserva el respaldo y se pide revisar el historial. Nunca se repite la escritura.

## 0.48.875

- En Fármacos de la ficha médica, «Impresora» abre el modal de Recetas de la extensión con «Paciente actual» seleccionado, sin abrir otra pestaña ni iniciar la impresión.

## 0.48.874

- Al guardar una evolución, el editor conserva su posición y el panel lateral mientras Eloísa bloquea el campo. Los iconos de enmienda permanecen en el menú ⋮ mientras se reconstruye la nota.

## 0.48.873

- Escalas HHR ofrece cuatro opciones con el nombre completo de cada pauta. Braden y Braden Q conservan sus respuestas por separado y avisan si la fecha de valoración corresponde a otra edad. Se mantienen los títulos de las evoluciones y la lectura de registros previos.

## 0.48.872

- Gestión de cuidados consulta Caídas y LPP para Medicina y Enfermería con el permiso de lectura de instrumentos de Eloísa. Distingue falta de permiso, sesión, conexión y ausencia de registros.
- Si abriste Escalas, al regresar en la misma pestaña se vuelven a consultar las fechas de las filas visibles, empezando por el episodio visitado.

## 0.48.871

- Las cuatro escalas se identifican por su título en la primera línea de la evolución. El historial y las próximas valoraciones siguen reconociendo los formatos anteriores con #.
- Caídas en Pediatría permite consultar las medidas preventivas del formulario institucional según el riesgo. La referencia no se transcribe a la ficha.

## 0.48.870

- Escalas HHR muestra solo los instrumentos incluidos en la extensión. Se retiran el catálogo de pautas de HHR y sus favoritos.
- En Evolución, las escalas se completan en el panel de consulta. Volver recupera la vista anterior sin reemplazar el texto de la evolución.

## 0.48.869

- Mis plantillas solicita acceso al servicio de autenticación de HHR en Santiago y distingue errores de conexión y de cuenta.
- Evolución incorpora Escalas HHR junto a Mis plantillas para elegir una pauta y guardar la evaluación del paciente.
- Indicaciones libres se agrupa en Sin registros cuando Eloísa confirma que está vacía.
- Una impresora por paciente reúne la última receta y las indicaciones de hoy en ambas listas de trabajo.

## 0.48.868

- «Mis plantillas» abre el ingreso personal en una ventana segura de la extensión y verifica al profesional al volver a la ficha.
- Gestión de cuidados y Lista de trabajo médico muestran Fecha ingreso con la hora disponible al pasar el puntero. Entrega de turno conserva su propio editor.
- Recetas y documentos PDF se muestran en la pestaña de origen. La impresión HTML tampoco abre pestañas nuevas.
- Resumen conserva Historial cuando faltan los controles nativos y mantiene Fármacos fuera de las tarjetas plegadas durante la validación.

## 0.48.867

- Último CUDYR conserva la categoría y la fecha mientras verifica al profesional. Si falta la firma, explica el motivo y permite repetir la consulta. Al reconectar Gestión de Camas vuelve a comprobar el episodio sin tocar las respuestas del formulario.

## 0.48.866

- En Evolución, «Mis plantillas» y el botón del panel responden al primer clic con el editor enfocado. Se aclara que la vinculación personal es independiente de la conexión de la pestaña HHR.
- Último CUDYR conserva el reintento al volver durante la primera lectura e indica qué comprobación falló. Mantiene los controles de acceso y de episodio.

## 0.48.865

- Evolución permite ocultar y recuperar el panel de consulta junto a «Mis plantillas». Balance de 24 h se agrupa con Historial y Promedios en Signos vitales. El selector personal omite el menú adicional. Una respuesta interrumpida de Firebase conserva las plantillas locales.

## 0.48.864

- «Último CUDYR» reintenta la lectura al recuperar la conexión o volver a la pestaña. Consulta la sesión abierta de Gestión de Camas y comprueba el episodio y el acceso de la ficha de origen sin modificar el formulario.

## 0.48.863

- Evolución reconoce los tres controles antiguos aunque Eloísa rotule sus contenedores. «Mis plantillas» muestra el estado de la cuenta y permite vincular HHR directamente desde el selector.

## 0.48.862

- «Mis plantillas» muestra solo textos personales, sin ejemplos. El editor distingue crear y editar, permite guardar con ⌘S o Ctrl+S y evita recrear plantillas que ya no pertenecen a la lista activa. Evolución mantiene ocultas las herramientas de plantillas reconocidas aunque Eloísa las vuelva a dibujar.

## 0.48.861

- Mis plantillas permite cerrar una plantilla guardada en el equipo aunque HHR esté sin conexión. Si sigues escribiendo durante el guardado, conserva el aviso de cambios pendientes.

## 0.48.860

- En Dispositivos, «Agregar dispositivo» abre el formulario nativo y «Editar o retirar» lleva a las acciones de la tabla de Eloísa cuando están disponibles. Minimiza Evolución sin enviarla.

## 0.48.859

- En Gestión de cuidados, «Escalas» abre una columna de reevaluación para Caídas y LPP (Braden). Resalta las pautas que tocan hoy y las vencidas, sin confundir una lectura fallida con ausencia de registros.

## 0.48.858

- Evolución reúne el acceso a «Mis plantillas» de HHR y oculta la barra de plantillas nativa reconocida. Distingue el guardado local de la sincronización personal y cancela inserciones si cambia la ficha o el borrador.

## 0.48.857

- Limita los mensajes de la web HHR a operaciones autorizadas de consulta, navegación y conexión. Bloquea las solicitudes de escritura en Eloísa desde HHR antes de ejecutarlas.

## 0.48.856

- Mantiene estable el editor de Evolución cuando se redibuja el resumen del mismo episodio. Marca los resultados seleccionados, aclara las fechas de instalación y permite reintentar consultas lentas de balance y dispositivos.

## 0.48.855

- Refuerza la recuperación de borradores por profesional y episodio. En Evolución permite recorrer notas con flechas, seleccionar resultados visibles e insertar tras revisarlos, consultar el balance de las últimas 24 horas y ver dispositivos con su instalación.

## 0.48.854

- Agrega «Escalas» a Gestión de cuidados para revisar Braden y Caídas por episodio a petición. Diferencia las próximas reevaluaciones, la ausencia de registros recientes y las lecturas sin verificar.
- En la ficha de enfermería permite iniciar la pauta sin una aplicación previa, consultar el gráfico de cada instrumento y abrir la evolución original. El guardado sigue en Eloísa.

## 0.48.853

- Agrega un lector lateral de evoluciones por profesión con regreso al resumen, copia de la nota completa o de una selección y controles de episodio. La consulta se activa a petición, conserva el borrador y usa el lector existente.

## 0.48.852

- Integra los tiempos y el diagnóstico de espera en Velocidad de Eloísa. Distingue esperas, respuestas y problemas de contexto sin exponer información de pacientes.

## 0.48.851

- Observa las lecturas que agotan la espera sin conexión y el retorno de la red. Conserva los plazos, el número de intentos y las protecciones de sesión.

## 0.48.850

- Contiene los fallos síncronos y asíncronos del contexto anterior. Protege el texto escrito y deja una señal local para diagnóstico.

## 0.48.849

- Compara cada acción con sus propias duraciones anteriores y separa los límites, las interrupciones y las esperas de sección. Reutiliza el aviso existente sin sondear la ficha.

## 0.48.848

- Se miden por separado las transiciones de ficha y la espera hasta la respuesta de firma. Solo se conservan tiempos y estados en la memoria de la pestaña.

## 0.48.847

- Evolución presenta un solo aviso cuando la pestaña está vacía y distingue los fallos de consulta. Enfermería, Medicina y Otros conservan por separado las notas con profesión identificada, incluso mientras se actualiza el historial.

## 0.48.846

- Al guardar o volver al Resumen, la transición protege Signos vitales si Eloísa retira por un momento sus mediciones pero deja la cuadrícula. Si falla la recuperación se muestra el aviso con Reintentar. Se mantienen los límites de espera y no se repiten los guardados.

## 0.48.845

- Signos vitales vuelve a ocupar menos espacio en el Resumen. La fecha, hora y autoría de los signos recuperados se consultan al pasar el cursor. Se alinean PA y PAM con las demás mediciones y se conservan los avisos de actualización fallida.

## 0.48.844

- En escritorio, cuando Eloísa vuelve a montar el Resumen completo de una vez, se evita una animación adicional de 160 ms si Diagnóstico, Evolución y Signos vitales siguen siendo los mismos al terminar la espera. Se mantienen los controles de carga, cambio de ficha y errores.

## 0.48.843

- Al volver al Resumen o tras guardar, la vista de escritorio mantiene la transición si Eloísa retira temporalmente una tabla de signos vitales que ya había mostrado. La espera conserva su límite y deja pasar los errores.

## 0.48.842

- Al volver al Resumen o guardar, la vista conserva la fila ya preparada si la cabecera tarda. Espera las secciones principales sin bloquear la ficha por un botón ocupado. Cerrar el aviso de espera permite que otra tarjeta avise si supera sus propios 12 segundos.

## 0.48.841

- El Resumen comparte las precargas que aún están recibiendo datos y descarta las que pierden vigencia. Al cambiar de sesión, una respuesta tardía ya no corta las lecturas nuevas. Un guardado detiene los reintentos obsoletos sin repetir el envío.

## 0.48.840

- Al volver al Resumen o tras un guardado, la vista de escritorio muestra la fila clínica apenas se estabiliza aunque sigan cargando tarjetas inferiores conocidas. Evita revisar dos veces el panel y conserva la espera si hay otra fila, una sección sin identificar o un indicador de progreso en la zona principal.

## 0.48.839

- Si la conexión cae durante la pausa de un reintento, la ficha espera su retorno dentro de un plazo total de 12 segundos. Al reconectar, distribuye las consultas pendientes y descarta esperas obsoletas al guardar o cambiar de sesión. Se conserva un solo reintento para las lecturas permitidas, sin repetir envíos.

## 0.48.838

- El aviso de recarga aparece cuando una misma tarjeta lleva 12 segundos esperando. Las secciones nuevas no heredan la demora de otras. Al volver al Resumen o tras un guardado se comprueba la fila clínica antes del siguiente fotograma. Se mantienen las protecciones de borradores y firmas, sin recargar automáticamente ni repetir envíos.

## 0.48.837

- El refresco posterior a un guardado deja de compartir consultas iniciadas mientras Eloísa procesaba el envío. En primer plano, las lecturas reconocidas que siguen sin respuesta a los 9 segundos pueden reintentarse una vez antes del aviso de recarga. Al volver al Resumen se acorta la transición si la misma fila clínica ya está estable. No se reenvían guardados.

## 0.48.836

- El Resumen puede reintentar una vez la lectura de signos vitales, indicaciones y otras secciones si se interrumpe la conexión o la consulta se bloquea. Los selectores de fecha ocultos e inactivos dejan de impedir la recarga manual. Se mantienen las protecciones para borradores y cambios pendientes. Ningún guardado se reenvía.

## 0.48.835

- El Resumen compacto mantiene las secciones pendientes en una línea y ofrece recargar la ficha si la espera se prolonga. El reintento único de lectura cubre también la ruta corta de entrega de turno, dispositivos, formularios generales y balance con rango de fechas. No se reenvían guardados ni se recarga la página automáticamente.

## 0.48.834

- Al volver de una acción o guardar una evolución, el Resumen compacto reconoce también la sustitución completa del panel sin indicador de carga. La recarga de escritorio comprueba la fila al terminar su montaje, sin esperar otro fotograma para iniciar la comprobación.

## 0.48.833

- En escritorio, la recarga muestra el Resumen en cuanto se confirma que la misma fila está estable, sin otra animación de salida. Se mantienen las comprobaciones de identidad de la fila, carga y estructura. La extensión solo cuenta las precargas en curso como aciertos al recibir una respuesta exitosa. Se comprueba que un HTTP 400 de cabecera no queda en caché ni se reintenta automáticamente.

## 0.48.832

- Si al cambiar de paciente en escritorio la barra de carga da paso directo a un Resumen completo y la ficha anterior ya salió, se muestra la nueva fila en ese mismo fotograma. Las cargas por etapas mantienen su transición.

## 0.48.831

- En escritorio, la recarga de Resumen reutiliza la comprobación de estabilidad de Evolución y Signos vitales para evitar una segunda espera. Si la ficha cambia, hay tareas pendientes en la fila o falta una señal, se conserva la transición habitual.

## 0.48.830

- En escritorio, la fila de Evolución y Signos vitales puede mostrarse cuando su posición está estable, sin esperar a que terminen las secciones inferiores. Se conservan la espera de Diagnóstico, los controles de cambio de ficha y la presentación habitual si falta una señal de carga.

## 0.48.829

- El Resumen comprueba una sola vez la visibilidad de Evolución para preparar su atajo. Al cambiar de ficha se cierra el menú de informes y se liberan las referencias anteriores. Se conservan únicamente los controles vacíos para evitar recalcular la página al retirarlos y volver a insertarlos.

## 0.48.828

- La capa de carga se monta y se retira dentro de un contenedor estable para reducir el recálculo de estilos al cambiar de ficha. Se conservan las comprobaciones de carga y la transición de salida.

## 0.48.827

- Al abrir Resumen, Reposo y Régimen reservan su posición junto a las secciones sin registros antes de medir la grilla. El espaciado del detalle se aplica solo a sus elementos. La medición final sigue comprobando qué secciones están visibles.

## 0.48.826

- Al cambiar de ficha se reutiliza únicamente la distancia de los encabezados de tablas a la barra superior y se vuelve a medir antes de pintar. Se documenta la estructura observada del Resumen.

## 0.48.825

- El control automático de rendimiento limita cambios de estructura y atributos en actualizaciones con la misma grilla. Las pruebas adicionales quedan fuera del cronómetro y del paquete instalado.

## 0.48.824

- Si Eloísa añade un control al título de una tarjeta, la extensión retira el plegado de esa tarjeta y conserva el resto de la vista. Al volver el título simple se recupera la preferencia.

## 0.48.823

- Después de un segundo fallo transitorio de lectura, volver a la ventana no genera consultas indefinidas. Siguen disponibles Reintentar y la recuperación al volver la conexión. Ninguna escritura se repite.

## 0.48.822

- Los cambios de texto simultáneos de Alertas y Entrega de turno activan una sola actualización de etiquetas antes del dibujo. El estado del formulario se actualiza de inmediato.

## 0.48.821

- El cambio de ficha o de sesión cancela de inmediato el temporizador y la espera local de laboratorio. Las respuestas tardías siguen descartándose y las escrituras en curso conservan su seguimiento.

## 0.48.820

- Los exámenes físicos y las solicitudes comparten una comprobación de filas completas. Ante columnas combinadas o desalineadas se conserva la tabla de Eloísa.

## 0.48.819

- Reposo y Régimen solo adoptan el formato de indicación vacía cuando el mensaje corresponde a esa indicación. Un mensaje de otro apartado conserva su texto y formato originales.

## 0.48.818

- Medicina y Enfermería reconocen el título de la nota con el mismo criterio. La extensión respeta encabezados desconocidos y mantiene la edición en manos de Eloísa.

## 0.48.817

- El mapa de Eloísa valida por separado las filas de alertas y entrega de turno. Si encuentra un editor, un diálogo o una fila desconocida deja visibles los controles originales.

## 0.48.816

- La tarjeta de diagnóstico conserva su presentación nativa si Eloísa repite o combina encabezados. La vista compacta usa el mapa común y exige la columna compatible con sus estilos.

## 0.48.815

- Si cambia la ficha mientras espera el inventario de secciones, la nueva ficha dispone de su primer fotograma antes del análisis. Las ráfagas sobre el mismo resumen siguen agrupadas.

## 0.48.814

- La ficha comprueba el acceso nativo a Nueva evolución antes de aplicar estilos a las tarjetas. Al pulsar el acceso se vuelven a validar la ficha y la acción.

## 0.48.813

- El etiquetado aprovecha la tarjeta que el resumen acaba de identificar. Las actualizaciones independientes y los cambios tras desplegar una nota vuelven a consultar la página.

## 0.48.812

- El resumen busca los encabezados de Evolución directamente sin enumerar los hijos de cada tarjeta. Conserva los filtros de impresión, visibilidad y edición.

## 0.48.811

- El banco de pruebas distingue el trabajo de los módulos de Resumen al abrir, actualizar y sustituir la ficha. Las mediciones son opcionales y no se ejecutan en la extensión.

## 0.48.810

- Dispositivos reconoce las fechas por sus encabezados aunque cambie el orden. Conserva los controles nativos, reserva las alertas de caducidad para VVP y retira las marcas si la tabla es ambigua.

## 0.48.809

- La lista de TAC en Evolución queda aislada de estilos externos. Al actualizar conserva la posición y los controles de cada estudio. Al cambiar de acceso descarta la lista anterior.

## 0.48.808

- Laboratorio aísla los estilos de sus resultados en Resumen y Evolución. Al sincronizar conserva los botones de cada examen, actualiza el historial aunque el último valor sea igual y descarta el panel al cambiar de episodio o de acceso.

## 0.48.807

- Signos vitales en Evolución aísla sus casillas de los estilos de Eloísa y conserva los controles al cambiar la selección. El Resumen actualiza solo los signos recuperados que cambian. El lector descarta discrepancias de episodio y evita combinar presiones de registros distintos.

## 0.48.806

- El detalle de Sin registros y Sin permiso aplica sus estilos solo al título y a sus elementos. Al cambiar de paciente se evita propagar esas propiedades a las tablas de la ficha antes del primer fotograma estable.

## 0.48.805

- La guía de arquitectura identifica quién programa el refresco, quién reconoce los controles y qué resuelve CSS. Incluye ensayos reproducibles para distinguir cambios de ficha, reconstrucciones, escrituras y coste de estilos.

## 0.48.804

- El ensayo en Chromium vigila la identidad del acceso a Evolución y del contador de secciones. Al sustituir la grilla completa comprueba que haya una sola instancia de cada acceso y que el detalle se cierre. Las comprobaciones quedan fuera del intervalo cronometrado.

## 0.48.803

- Chromium comprueba que la columna de Alertas sigue alineada con Evolución al crecer y encogerse la entrega de turno sin un refresco manual. También se verifica que se conserven las tarjetas originales.

## 0.48.802

- El cálculo de columnas usa las alturas recogidas al principio de cada pasada y la posición ya calculada para Alertas. Se elimina una ruta de medición repetida y se unifica la limpieza de las secciones plegables al cambiar de ficha o desactivar la vista.

## 0.48.801

- Al cambiar de episodio se descartan el lector abierto, la selección y los filtros. Si Eloísa conserva la cabecera, los botones de acceso se actualizan en su sitio y dejan de quitarse y reinsertarse. Al salir o desactivar la extensión se retiran como antes.

## 0.48.800

- Al cambiar la tarjeta de alta estimada u otros elementos internos se actualizan las marcas y posiciones sin desmontar todos los observadores de columna. Si cambia una columna real, la ronda sigue reconstruyendo sus suscripciones.

## 0.48.799

- Al llegar varias tarjetas de Resumen en ráfaga, la extensión prepara una sola vez la comprobación previa al pintado. Se libera al recibir la notificación o cambiar de vista y se conserva el refresco ordinario.

## 0.48.798

- La ronda identifica sus secciones con un selector compartido en lugar de hacer catorce consultas por actualización. Conserva el alcance de la grilla y reconoce secciones repetidas durante la transición entre vistas.

## 0.48.797

- El lector general respeta los controles Leer más que ya gestiona el lector de indicaciones. Se evita el segundo clic automático mientras Eloísa aún presenta el texto abreviado. El botón nativo sigue disponible si la expansión no termina.

## 0.48.796

- Historial omite la consulta de geometría cuando está inactivo y mantiene la selección visible y los saltos a novedades.

## 0.48.795

- Cuando se sustituye una tabla, se reutiliza únicamente el último desplazamiento visual conocido dentro de la vista de escritorio. Se vuelve a medir la cabecera antes de pintar, se corrige si cambió y se descarta al salir de la ronda.

## 0.48.794

- Las dos columnas usan el mismo mínimo adaptable de CSS. Al cambiar la lista de alertas, se evita pedir al navegador la geometría recién escrita. El texto largo conserva desplazamiento interno y las alertas mantienen sus controles.

## 0.48.793

- La vista aplica los bordes de las tarjetas apiladas mediante selectores CSS. Se elimina el recorrido de hermanos en cada refresco, respetando tarjetas aisladas y elementos intercalados.

## 0.48.792

- El Resumen comprueba de una sola vez qué controles de validación y firmas están visibles. Después aplica la alineación y las marcas de repetición. Se conserva la comparación de autor, fecha y hora del registro nativo.

## 0.48.791

- En el Resumen compacto se evita posicionar la barra de secciones oculta por CSS y medir cada destino al desplazarse. La cabecera, los botones flotantes y las tablas mantienen su posicionamiento. Las barras visibles conservan la navegación.

## 0.48.790

- CSS Grid completa el espacio que queda debajo de la entrega de turno. Se elimina la segunda medición de altura de Evolución y la escritura de un alto en píxeles para Alertas, conservando su mínimo y el desplazamiento interno.

## 0.48.789

- Las propiedades de columna, desplazamiento y posición de cada elemento se resuelven localmente en CSS. Las tablas y los controles internos dejan de heredar coordenadas que solo consume su contenedor. Se conservan los valores de reserva.

## 0.48.788

- El diagnóstico CSS permite comparar una grilla nativa sin marcas con una que ya estaba organizada. Se reutiliza la misma maqueta y el control de CI conserva el escenario anterior.

## 0.48.787

- La opción de diagnóstico --writes cuenta por atributo las escrituras síncronas de cada tipo de cambio en una ficha ficticia. No copia contenido y permanece desactivada en la medición habitual.

## 0.48.786

- El ensayo sintético informa el tiempo síncrono de instrumentos, presentación, fechas, autores y evoluciones para cada tipo de actualización. La instrumentación queda en las pruebas y no se distribuye con la extensión.

## 0.48.785

- La señal de que terminó la carga de una grilla pertenece solo a esa grilla. Si Eloísa la sustituye y retira una tarjeta intermedia, la cubierta se mantiene durante el reemplazo y respeta el indicador de carga del nuevo marco, con los mismos límites de espera.

## 0.48.784

- Una consulta sintética de exámenes verifica que el 401 llega intacto al consumidor en ambos modos, sin reintento automático ni reutilización como resultado vacío. Una lectura posterior explícita debe volver a la red.

## 0.48.783

- Cerrar el selector o su aviso devuelve el foco sin pedir la nómina otra vez tras un error o una espera larga. Pasar el puntero, navegar con teclado y reintentar deliberadamente siguen disponibles.

## 0.48.782

- El indicador opcional de filas visibles deja de recorrer y medir la tabla de fármacos plegada. Al desplegar vuelve a comprobar las filas actuales, conservando el contador del título plegado y los controles nativos.

## 0.48.781

- Evolución, Diagnóstico y Signos vitales reciben sus marcas antes que las secciones secundarias. Para reconocer la estructura exterior de cada tarjeta se inspeccionan solo sus hijos directos, sin recorrer tablas internas ni cambiar el orden clínico.

## 0.48.780

- En las pruebas sintéticas de Chromium se comparan los recálculos de estilo y de distribución por cambio entre el primer y el segundo tramo. La medición queda fuera de la extensión y permite separar el trabajo visual del tiempo de refresco.

## 0.48.779

- En la misma ruta se descartan los cambios internos de nodos ya retirados. El aviso del contenedor conectado sigue llegando al presentar la nueva ficha, incluso si Eloísa reutiliza una tarjeta.

## 0.48.778

- La grilla resuelve el alto de las alertas y la evolución antes de distribuir los detalles. Cuando no hay elementos de «Sin registros» o «Sin permiso» evita volver a medir el marco, los signos y el pseudo-elemento de fondo.

## 0.48.777

- Si Eloísa sustituye una tarjeta dentro de la misma grilla, se conservan las marcas de distribución del contenedor de escritorio durante el recálculo. Al cambiar de grilla o apagar la vista se siguen retirando.

## 0.48.776

- La cubierta de una ficha nueva se retira en 32 ms cuando las columnas, la evolución y los signos ya están listos. Se conservan las comprobaciones de carga, la salida inmediata en cambios directos y el comportamiento con movimiento reducido.

## 0.48.775

- Cada PR compara su Resumen con el de la base en el mismo entorno de Chromium. El informe separa las diferencias de actualización y de reemplazo, sin imponer umbrales de tiempo dependientes de la máquina.

## 0.48.774

- Las pruebas simulan una respuesta tardía al regresar al mismo episodio y una pérdida de conexión seguida de cambio de ficha. Verifican que la consulta vigente sigue disponible y que no quedan reintentos pendientes.

## 0.48.773

- Laboratorio e imágenes comprueban otra vez la pestaña al terminar la verificación del profesional. Si el usuario cambió de ficha durante esa espera se descarta la respuesta.

## 0.48.772

- Si falla el inicio de valoraciones o del rescate de signos vitales, los demás módulos siguen disponibles. El aviso usa el canal de diagnóstico existente y conserva la vista nativa.

## 0.48.771

- Si Eloísa conserva el Resumen pero cambia o duplica el contenedor de Evolución, se usa el aviso de compatibilidad existente tras cuatro segundos. Se ignoran sustituciones breves y tarjetas en carga.

## 0.48.770

- Durante cambios rápidos de paciente, las lecturas sustituidas antes de iniciarse se descartan sin contactar con Eloísa. La consulta vigente sigue compartida por los lectores del Resumen.

## 0.48.769

- Las evoluciones sin cambios permanecen en el documento al incorporar una nota nueva. El lector retira las que ya no corresponden y reemplaza las corregidas sin reconstruir la lista completa.

## 0.48.768

- El inventario de secciones de Eloísa espera al primer cuadro y se ejecuta en tiempo libre. Se cancela al salir del Resumen, incluso cuando el navegador no ofrece tiempo inactivo.

## 0.48.767

- Al insertar evoluciones nuevas, el Resumen localiza la primera nota visible sin medir todas las anteriores y conserva su posición aunque las notas tengan alturas distintas.

## 0.48.766

- La navegación por teclado localiza la nota anterior o siguiente entre los artículos ya dibujados, evita medir toda la lista y reutiliza la posición del destino.

## 0.48.765

- Las reglas compartidas de listas desplegables, menús y calendario parten de su clase o rol específico para reducir comprobaciones en cada sustitución de la ficha.

## 0.48.764

- Los selectores de campos, fechas y botones se resuelven por las marcas de los controles del diálogo. Así se descartan antes los elementos ajenos al modal y se conserva su estilo desde el primer cuadro.

## 0.48.763

- Las filas de cuidados y los estados de las tarjetas se resuelven en su contenedor y con marcas directas. Se mantiene la distribución en las vistas médica y de enfermería.

## 0.48.762

- Los interruptores, las celdas y las etiquetas de signos vitales usan selectores directos. Se conserva el peso de los estilos y se reduce el trabajo al reconstruir el Resumen.

## 0.48.761

- La inspección CSS distingue las hojas activas del paquete cargado en Chromium de la maqueta con todas las vistas. Usa un perfil temporal y una ficha sintética sin conexión clínica.

## 0.48.760

- Chromium distingue el coste de actualizar un episodio del de reemplazar la ficha. La integración continua muestra p50 y p95 por escenario, con límites opcionales para el refresco y el siguiente cuadro.

## 0.48.759

- La prueba larga de Chromium alterna actualizaciones y sustituciones completas del Resumen. Mide memoria tras recolección y comprueba nodos, eventos y suscripciones a lo largo de la ronda.

## 0.48.758

- La cubierta se ajusta en el cuadro siguiente al redimensionar, incluso sin mutaciones de la ficha. Se descartan posiciones transitorias de pestañas que caerían sobre el encabezado.

## 0.48.757

- Cuando la cubierta compacta ya está montada al seleccionarse la pestaña, se devuelve el control sin esperar al temporizador. Una cubierta en retirada no adelanta la transición.

## 0.48.756

- Si Eloísa añade texto clínico al aviso vacío o duplica el contenido de una tarjeta al reconstruirla, la extensión retira la presentación afectada y deja visible la ficha nativa.

## 0.48.755

- Si el historial demora más de diez segundos, el Resumen se une a la lectura en curso. Se mantiene la invalidación por firma y cambio de episodio.

## 0.48.754

- Una falla del rescate deja disponible Reintentar sin disparar nuevas consultas por cada cambio visual. Si ya había mediciones del episodio, se identifican como previas hasta recuperar la lectura.

## 0.48.753

- Al cambiar de episodio se interrumpen los GET compartidos del Resumen anterior y su espera de reconexión. La navegación dentro del mismo episodio conserva las lecturas activas.

## 0.48.752

- El rescate de signos vitales permite reintentar una respuesta incompleta y conserva el mensaje nativo cuando el historial realmente está vacío.

## 0.48.751

- La comparación entre las notas leídas y el texto de Eloísa usa el contenido ya interpretado. Se evita volver a procesar etiquetas y entidades, y se identifican las valoraciones durante la misma pasada sin añadir cachés.

## 0.48.750

- El reloj de cambios de día detiene el temporizador al ocultar la pestaña y comprueba la fecha de Rapa Nui al volver. Si pasó la medianoche, actualiza las vistas una sola vez aunque también llegue una señal de foco.

## 0.48.749

- La tendencia de laboratorio mide el gráfico una vez por fotograma y muestra la última posición del puntero. Un clic, el teclado, el historial y el cierre cancelan el movimiento pendiente.

## 0.48.748

- El selector de pacientes usa el observador común de la página para seguir la señal de cambios sin firmar. Al salir de la ficha libera ambas suscripciones y mantiene un respaldo si el observador común no está disponible.

## 0.48.747

- Al cambiar de minuto se actualizan únicamente los tiempos relativos que hayan variado. Se conservan los valores y las celdas del historial recuperado mientras los datos sean idénticos y se reemplazan al cambiar de episodio.

## 0.48.746

- Al consultar HGT, tendencias o hemodinámica, cambiar de intervalo actualiza el gráfico visible. Las filas, columnas y minigráficos de la tabla se ponen al día al regresar a ella con el último intervalo elegido.

## 0.48.745

- Volver a pulsar la vista o el período ya seleccionado conserva los gráficos, la posición y la selección. Los cambios efectivos de rango o fecha siguen actualizando el historial.

## 0.48.744

- Al colocar el selector de pacientes y el botón de evolución se leen primero las medidas de sus anclas. Se reutilizan los anchos y se evitan escrituras de posición repetidas durante un cambio de tamaño.

## 0.48.743

- Historial, Plan, Alta y herramientas de consulta mantienen la carga anticipada por intención. Si la pestaña desaparece, se deshabilita, se oculta o pierde el contexto antes de activarse, se evita inyectar sus recursos.

## 0.48.742

- El navegador localiza las marcas de valoraciones y acciones de evolución por su atributo directo. Se conservan la prioridad de estilos, el tema activo y la visibilidad de los controles.

## 0.48.741

- El diagnóstico de estilos agrupa los intentos por hoja y selector en toda la ficha de prueba. Permite ordenar por comprobaciones o tiempo y exportar los veinte primeros sin instrumentar sesiones reales.

## 0.48.740

- En la misma maqueta de Chromium se comprueban por separado los estilos de las vistas secundarias y el Resumen completo. Los límites usan recuentos de selectores para que el rendimiento de la máquina de CI no determine el resultado.

## 0.48.739

- En el mismo episodio y pestaña, las notas que mantienen identidad, fecha, autor, rol y texto conservan sus elementos al llegar otras. Las notas editadas se vuelven a renderizar y las retiradas no se reutilizan.

## 0.48.738

- Cuando llega una evolución por encima del texto que se está leyendo, el Resumen conserva la posición de la primera nota visible si sigue intacta. Se respeta el inicio de la lista, el cambio de pestaña y el de paciente.

## 0.48.737

- Los menús y selectores que llegan en dos pasos reciben el estilo al insertarse sus opciones, sin esperar otro fotograma. Se mantienen las exclusiones del menú de cuenta, las ayudas y los paneles propios.

## 0.48.736

- Las pruebas reproducen títulos accesibles, contenedores intermedios y tarjetas reemplazadas en la misma pantalla. Verifican que las marcas siguen al contenido activo, que se limpian las anteriores y que no se alteran los controles de Eloísa.

## 0.48.735

- Si Laboratorio, los autores o el lector de evoluciones no se pueden iniciar, los demás lectores y la ficha nativa siguen disponibles. El fallo se registra sin datos de pacientes y no se repite en cada repintado.

## 0.48.734

- Historial, plan de tratamiento y alta reconocen el nombre accesible exacto de una pestaña sin texto. El identificador y la etiqueta visible conservan prioridad para evitar cargar otra sección.

## 0.48.733

- La lectura del Resumen acepta títulos identificados por su función accesible incluso si cambia la biblioteca visual. Se excluyen los encabezados de tablas, menús, diálogos y fragmentos ocultos durante la navegación.

## 0.48.732

- Al cerrar el Resumen se descartan el episodio activo y las señales pendientes antes de soltar los lectores. Una prueba repite 100 cambios entre ficha médica y de enfermería y comprueba que solo responde la vista actual.

## 0.48.731

- Si vuelve la red con la pestaña oculta, el Resumen espera a estar visible y comprueba de nuevo el episodio antes de leer. Las señales de reconexión pendientes se descartan al cambiar de paciente.

## 0.48.730

- La recuperación de instrumentos, signos y evoluciones se ejecuta por separado. Si un panel falla, el resto puede actualizarse. La firma aceptada sigue provocando solo lecturas.

## 0.48.729

- Las consultas GET autorizadas del Resumen admiten un único reintento ante errores transitorios si el servidor pide esperar uno o dos segundos. Se conservan las restricciones por sesión, ficha, visibilidad y desconexión. Se respetan las esperas más largas y los errores de acceso sin repetir la consulta.

## 0.48.728

- Una carga de herramientas sin respuesta se libera a los 15 segundos para permitir otra solicitud. Una respuesta tardía no vuelve a montar la vista ni desplaza lo abierto.

## 0.48.727

- El Resumen resuelve cada sección una sola vez durante el ajuste de densidad. Al cambiar la ficha vuelve a localizar los elementos de la pantalla actual.

## 0.48.726

- Evoluciones y las valoraciones crean sus lectores de detalle al primer clic. Cada lector se reutiliza y conserva el cierre al cambiar de ficha.

## 0.48.725

- La ficha organiza primero la información clínica. El inventario de secciones desconocidas para el panel técnico se agrupa y espera un momento libre del navegador. Se descarta si la ficha ya se retiró.

## 0.48.724

- El contador opcional de Fármacos deja de medir filas cuando la sección se aleja de la pantalla y se actualiza al volver. Las indicaciones y sus controles permanecen disponibles.

## 0.48.723

- Los campos de las vistas secundarias usan selectores directos para que Chrome descarte antes los elementos que no corresponden. Se conservan los estilos del primer fotograma.

## 0.48.722

- Durante la carga del Resumen se mide la cuadrícula una vez por actualización, después de organizar las columnas. Se descartan mediciones pendientes cuando cambia la ficha o cuando la pantalla ya se ha actualizado.

## 0.48.721

- El Resumen prepara los enlaces y el espaciado antes de medir las columnas. Anticipa el espacio del informe diario cerrado y vuelve a comprobar su visibilidad al distribuir la ficha.

## 0.48.720

- El retorno de la pestaña, el foco y los avisos de acceso comprueban el episodio antes de reactivar referencias. Si cambió la ruta se retira el panel viejo sin solicitar datos del paciente anterior.

## 0.48.719

- Un aviso de reconexión movido a otro formulario ya no puede reactivar una lectura del anterior. Se comprueba la pertenencia al panel antes de iniciar y al recibir la respuesta.

## 0.48.718

- Si Chrome rechaza la apertura de un PDF en la ficha, se retiran el visor y su URL temporal. La lista y el filtro siguen disponibles para reintentar.

## 0.48.717

- Al pasar de un episodio a otro en segundo plano, el evento de foco pendiente deja de provocar una consulta adicional de signos vitales sobre la ficha nueva. Se comprueban los ciclos de entrada y salida.

## 0.48.716

- Una ficha restaurada desde la caché de navegación comprueba el día de Rapa Nui. Si el navegador recupera tres días después una pestaña suspendida, se actualiza una vez y se libera la escucha al cerrar.

## 0.48.715

- Se simulan 200 montajes y desmontajes de ficha con cambios de DOM pendientes. Se comprueba que los observadores compartidos, las entregas por fotograma y los contadores vuelvan a su nivel inicial.

## 0.48.714

- Se reutiliza un solo formateador de Pacific/Easter. La detección del día y el cálculo de la próxima comprobación comparten la misma lectura de reloj.

## 0.48.713

- El cierre del modal y el relevo de la barra de recetas usan la misma función de suscripción y desconexión. Se conserva el observador nativo si el coordinador compartido no está disponible.

## 0.48.712

- Un solo bloque controla el ancho y el espacio para la flecha de estado en cuatro tablas. Interconsulta conserva su tercera columna y el resto la segunda.

## 0.48.711

- El historial compacto espera si hay dos tablas visibles o celdas combinadas. Evita atribuir una hora o una PAM a otra columna y se recupera cuando la tabla se estabiliza.

## 0.48.710

- Las dos listas reconocen Visita y Aislamiento también en cuerpos de tabla separados. Ante columnas duplicadas o filas desalineadas se conservan los indicadores originales.

## 0.48.709

- Solicitud de examen conserva ambos estados si difieren, contienen acciones o su correspondencia es ambigua. Cuando coinciden, se muestra una sola columna.

## 0.48.708

- CUDYR y el detector de novedades usan un índice inequívoco. Si Eloísa duplica un encabezado o lo agrupa, se descarta la coincidencia por posición.

## 0.48.707

- Los estilos de órdenes y solicitudes se aplican por tipo de celda con las mismas posiciones. La prueba de Chromium controla también el coste por hoja de las tablas optimizadas.

## 0.48.706

- Se reduce el trabajo de los estilos de los extremos de tabla en Resumen y Diagnóstico. Se mantienen las excepciones de tablas anidadas, indicaciones y diálogos.

## 0.48.705

- Plan de tratamiento y Ronda limitan la evaluación de estilos a sus celdas. Se respetan las indicaciones libres y las variantes con y sin columna de selección.

## 0.48.704

- La grilla de Alta usa las clases finales de cada campo para acotar el cálculo de estilos, incluso en las variantes de Material UI que comparten el contenedor. Las tablas de Alta y Ejecución conservan el formato de las celdas.

## 0.48.703

- El historial y los instrumentos aplican sus reglas de celda directamente a encabezados y datos. Se mantienen el ancho, los bordes y la primera columna fija.

## 0.48.702

- Laboratorio y el rescate de Signos vitales comparten el mismo criterio para localizar la tarjeta de Medicina y Enfermería. En una transición ambigua esperan una única tarjeta válida.

## 0.48.701

- El diagnóstico local reconoce también las secciones nuevas terminadas en EntryForm. Descarta paneles ocultos, formularios aún cargando y diálogos. Mantiene solo el identificador estructural y los días de detección.

## 0.48.700

- La verificación de Chromium comprueba el coste CSS por componente del Resumen, además del límite global. Identifica la hoja que crece sin depender de la velocidad del equipo.

## 0.48.699

- Las pruebas comprueban que varios avisos de reconexión no dupliquen lecturas ni reactiven el panel anterior mientras se edita una evolución.

## 0.48.698

- Las pruebas de compatibilidad simulan cambios de contenedor, solapamiento de fichas y editores en Medicina y Enfermería. Se comprueba que nunca se intervenga sobre el editor.

## 0.48.697

- La distribución del Resumen identifica los tamaños de pantalla en una pasada y evita retirar estilos del cuadro de estados cuando ya está desmontado.

## 0.48.696

- Ronda reacciona al cambio del formulario o la tabla y libera la escucha al terminar. Solo mantiene el reintento acotado de apertura del selector, sin repetir guardados.

## 0.48.695

- El Resumen identifica una sola vez la tarjeta vacía de signos vitales por pasada y reutiliza las mediciones mientras no cambien. Una medición nativa sigue teniendo prioridad.

## 0.48.694

- Fármacos agrupa las unidades por la estructura del nombre y la posología aunque aparezcan columnas nuevas. Una coincidencia dudosa deja la fila original intacta.

## 0.48.693

- Gestión de cuidados valida los componentes encontrados al cambiar los identificadores internos. Ante un identificador reasignado en Turbopack, prioriza la firma del componente.

## 0.48.692

- Si una sección del Resumen falla durante la presentación, se retiran sus ayudas y las demás siguen disponibles. El siguiente refresco normal permite recuperarla sin repetir escrituras.

## 0.48.691

- Los controles de Laboratorio y Radiología verifican la instancia de ficha que los creó. Al volver de A a B y de nuevo a A se descartan los controles y lecturas anteriores.

## 0.48.690

- El Piloto API comprueba por separado el formato de dispositivos, historial, formularios y alertas. Una respuesta incompatible conserva su error sin invalidar las otras secciones.

## 0.48.689

- El historial de signos vitales conserva la fecha al mover columnas. Si se repite una fecha de cabecera o una variable, se conserva la tabla de origen sin combinar valores.

## 0.48.688

- Ronda identifica la indicación y el paginador por su función. Ante opciones ambiguas o un cambio de episodio se detiene para revisión.

## 0.48.687

- Evolución y Valoración admiten un contenedor adicional de Eloísa. Si dos tarjetas coinciden durante el cambio de ficha, la extensión espera una única tarjeta antes de colocar las notas y sus accesos.

## 0.48.686

- Instrumentos de evaluación mantiene su lugar debajo del bloque principal incluso si ya tiene registros, para que las valoraciones tardías no desplacen Evolución ni Signos vitales.

## 0.48.685

- El Resumen reutiliza sus estilos al cambiar de paciente. La llegada de valoraciones o del botón Reintentar a Instrumentos vacío ya no desplaza Evolución ni Signos vitales. Cuando la ficha anterior ya salió y la nueva está organizada sin espera nativa, se retira la cubierta de inmediato.

## 0.48.684

- La ficha adapta la cubierta al encabezado existente. Cuando el nuevo Resumen ya está organizado, la transición de salida dura la mitad.

## 0.48.683

- Los campos de fecha y texto, las tablas de los diálogos y los botones de ronda comparten reglas de presentación más simples.

## 0.48.682

- En escritorio las evoluciones extensas se actualizan en su propio espacio, con las herramientas visibles al desplazarse al final.

## 0.48.681

- Reposo y Régimen ajustan su posición debajo de los signos vitales sin propagar el cambio de altura al resto del Resumen.

## 0.48.680

- El Resumen identifica directamente los bloques de la ronda y los estados de lectura al aplicar su diseño.

## 0.48.679

- El Resumen deja para el primer uso las gráficas de signos y el estilo del editor. Las herramientas se preparan al acercarse al control o enfocarlo.

## 0.48.678

- El editor de Evolución y el historial de Signos vitales tienen sus propias hojas de consulta. Se reducen las comprobaciones de estilos de diálogos durante el cambio de ficha.

## 0.48.677

- El Resumen, los menús y los controles usan selectores más precisos para reducir el trabajo de estilos durante la navegación.

## 0.48.676

- Al cambiar de paciente, la cubierta puede retirarse antes si el nuevo Resumen ya está organizado y sin indicadores de carga.
- El paso de los minutos en Signos vitales actualiza solo sus tiempos. Se evitan ajustes repetidos de la barra y el contador de Fármacos se calcula al acercarse a la sección.

## 0.48.675

- El Resumen usa las posiciones predeterminadas de la hoja de estilos y solo ajusta las que cambian al mostrar u ocultar secciones. Así evita recalcular estilos heredados al cambiar de ficha.

## 0.48.674

- Al abrir el Resumen o cambiar de ficha, solo la pantalla de carga recibe las medidas de las barras. Conserva su posición al reemplazarla y al desvanecerse sin propagar estos ajustes al contenido clínico.

## 0.48.673

- El Resumen vuelve a pedir una vez las lecturas compatibles ante un corte breve. Las consultas después de guardar ya no comparten una petición clínica iniciada antes del guardado.
- Al recuperar la conexión, la ficha vuelve a consultar Evolución y los signos de respaldo. Laboratorio recupera lecturas interrumpidas y revisa los resultados guardados al volver a la ventana tras tres minutos. No se repiten escrituras ni se recarga la página.

## 0.48.672

- El Resumen agrupa ajustes de diseño al abrir la ficha y limita el recálculo de los encabezados fijos a Fármacos y Procedimientos.

## 0.48.671

- En escritorio, el Resumen reserva las columnas de Evolución y Signos vitales desde el primer cálculo. Si solo cambia la posición de una sección auxiliar, conserva las columnas y actualiza sus medidas.

## 0.48.670

- El Resumen identifica cada tarjeta de signos vitales una vez por actualización. El formato compacto y la copia a Evolución se controlan por separado.

## 0.48.669

- En Signos vitales, Insulina/Cuadrante usa el mismo tamaño de letra, peso y formato de tiempo que las demás mediciones. Se conserva el valor completo de Eloísa.

## 0.48.668

- Si Syslab local deja de responder tras la comprobación inicial, la sincronización, el listado y la apertura de informes pasan al puente del Mac mini. Se descartan las lecturas parciales antes de cambiar de vía. Una identidad dudosa o un informe inválido siguen bloqueando la operación.

## 0.48.667

- Se prepara una variante local de prueba del lector API para alertas y dispositivos. La distribución general conserva el lector habitual y no incluye los contadores del piloto.

## 0.48.666

- El lector experimental reconoce el identificador del control de signos vitales en el historial de Eloísa. Rechaza identificadores contradictorios y permite a HHR asociar mediciones publicadas más tarde. Sigue desactivado.

## 0.48.665

- El paquete clínico evita una consulta de balance hídrico por episodio que el puente descartaba. Mantiene las mismas cuatro secciones y deja intacta la pantalla de balance de Eloísa.
- El lector experimental conserva los signos vitales identificados cuando una escala externa llega incompleta. Esa lectura no acredita cobertura completa ni aporta puntajes parciales. El lector sigue desactivado.

## 0.48.664

- El lector experimental admite actualizaciones de dos días con mediciones identificadas y texto adjunto del mismo control. Conserva Braden y Downton por separado y no usa estas lecturas para borrar datos por ausencia. El texto ambiguo mantiene la advertencia de lectura parcial.
- Dispositivos distingue el retiro de la caducidad. El lector experimental comprueba la fecha y hora de instalación, conserva el desfase original y rechaza cronologías contradictorias o un cambio de día de censo. Sigue desactivado.

## 0.48.663

- El historial mantiene los valores cero en signos vitales y formularios. El lector experimental separa las filas de texto sin título y conserva las mediciones identificables como lectura parcial, sin acreditar cobertura completa. Permanece desactivado.

## 0.48.662

- API HHR-ELOISA · Validación nativa de alertas, historial, formularios y dispositivos para comparaciones sintéticas. El lector nuevo queda desactivado. Se conservan los permisos, la autenticación y el lector habitual.

## 0.48.661

- La ficha aplica una tipografía común en controles y opciones anidadas, menús y listas de selección. Ajusta títulos secundarios, ayudas y avisos, conserva el foco visible y permite leer textos largos sin desbordamiento.

## 0.48.660

- La conclusión del TAC incluye Insertar y Deshacer junto al texto revisado, también para PDF con conclusión identificable. Sin conclusión diferenciada se conserva el informe sin ofrecer la inserción.

## 0.48.659

- Laboratorio permite insertar el texto revisado por día o variable en el cursor del borrador y deshacerlo. Verifica episodio, editor, selección, contenido y espacio disponible. No firma ni guarda. Se conserva la copia manual.

## 0.48.658

- Dos manejadores por historial reemplazan a dos por cada punto. Se verifica que cada fecha, incluidos los resultados simultáneos, conserve su asociación al valor correcto.

## 0.48.657

- La prueba de rendimiento compara el inicio y final de cada sesión, comprueba suscripciones también a mitad de camino y detecta acumulación de nodos al terminar. Se midieron 1.000 cambios en Chromium con datos sintéticos.

## 0.48.656

- La prueba alterna entre fichas médica y de enfermería, vuelve al primer episodio y entrega las respuestas fuera de orden. Vigila en cada cuadro que el panel anterior, el borrador y las consultas vencidas no reaparezcan.

## 0.48.655

- Los diálogos y menús reciben el tema al montarse. Chromium comprueba cada cuadro de apertura y cierre de dos niveles de menú, un diálogo, un selector y un aviso.

## 0.48.654

- La prueba de guardado revisa fotogramas consecutivos durante la espera, la pantalla vacía y el remontaje. Comprueba la cobertura con desplazamiento, el diálogo por delante y que el error de carga quede visible.

## 0.48.653

- La inserción desde el historial comprueba el editor, el texto, ambos extremos de la selección y el límite del campo. Conserva el texto seleccionado y rechaza los cambios de contexto antes de escribir.

## 0.48.652

- El lector de evoluciones indica cuándo hay notas completas en Instrumentos de evaluación, incluso si son las únicas del período. Cada escala identifica la acción que abre su nota original.

## 0.48.651

- Laboratorio y la vista previa de copia indican cuándo se alcanzan los 48 informes del episodio. El aviso queda fuera del texto clínico y conserva los errores de sincronización.

## 0.48.650

- Los gráficos de Centro HHR respetan los intervalos de los informes fechados. Los resultados simultáneos se muestran sin unirlos. Cuando falta una hora verificable se indica que el eje sigue el orden de los informes.

## 0.48.649

- Los gráficos de Centro HHR se ajustan al ancho disponible. Las cifras usan coma decimal, dejan espacio para el trazo y dan prioridad a los extremos. Cada punto conserva el detalle emergente y su indicador de alerta.

## 0.48.648

- En Centro HHR, los valores del eje se alinean con guías finas. El cálculo de la escala considera tanto los resultados como los límites de referencia disponibles y distingue las guías de la banda de referencia.

## 0.48.647

- Las tarjetas de Tendencias de Centro HHR indican solo el primer y el último día en el mismo formato que la ficha. Cada muestra conserva su fecha y hora completas, hasta el minuto, al pasar el puntero.

## 0.48.646

- Con el historial abierto, al recorrer la curva se resalta la fila correspondiente. Pasar el puntero por una fila numérica identifica su punto, incluso si dos informes coinciden en la hora.

## 0.48.645

- Al recorrer la tendencia con puntero, toque o teclado, la fecha, hora, cifra y unidad se leen en una franja inferior. La curva queda despejada y los días reaparecen al salir.

## 0.48.644

- Se reserva espacio para los valores de los extremos y los picos. Las cifras se colocan a un lado de la línea si hace falta. Todas las mediciones siguen disponibles en el cursor y el historial.

## 0.48.643

- Los números y puntos conservan su tamaño al abrir el gráfico en una columna estrecha o cambiar el ancho de la ventana. La selección se mantiene al redimensionar.

## 0.48.642

- Las guías horizontales siguen la escala del examen. Una marca intermedia redondeada facilita la lectura y evita fracciones en los recuentos de plaquetas.

## 0.48.641

- La escala vertical de la ficha muestra el máximo arriba y el mínimo abajo. Una serie constante lleva un único valor central. Los números del eje se mantienen separados de los resultados.

## 0.48.640

- Las tendencias de laboratorio de la ficha y de Evolución indican el primer y el último día graficado. Si coinciden, el día se muestra una sola vez. Al cruzar de año se indican ambos años.

## 0.48.639

- La copia de signos vitales queda en el panel de Evolución. El historial de la ficha conserva filtros y gráficos sin casillas ni barra de copia. Desde el editor se puede seguir insertando una selección en el borrador. Se omiten los tamaños de muestra en pantallas, copias e inserciones de signos vitales.

## 0.48.638

- En el historial de signos vitales y en Evolución se pueden consultar tendencias, intervalos, presión y HGT por horario, seleccionar controles y revisar el resumen antes de copiarlo o insertarlo en el borrador.

## 0.48.637

- El historial compacto abrevia PA, FC, SatO₂, FR, HGT, INS y FiO₂, muestra la PAM redondeada junto a PA y oculta las columnas de temperatura axilar y rectal. Conserva las mediciones originales y los minigráficos.

## 0.48.636

- En Antecedentes, la cubierta de carga se retira cuando el visor externo termina de cargar y la ficha está lista. Se conserva el límite de espera si el visor no responde.

## 0.48.635

- Al volver de Historial, Resumen conserva la presentación compacta cuando Eloísa reconstruye la ficha sin indicador de carga. Los filtros de Historial toman su tamaño y color sin esperar a que lleguen los eventos.

## 0.48.634

- La guía identifica cómo se revalidan los controles y las escrituras, enlaza pruebas y documenta el ensayo de reversión en Chromium aislado. El enlace histórico al contrato de HHR queda fijado a la revisión anterior a su retirada.

## 0.48.633

- Los paneles de signos vitales y TAC comparten las reglas de espaciado, letra y botones. Se mantiene la carga actual de los módulos tras comparar apertura y primer detalle en Chromium.

## 0.48.632

- El ciclo de vida de la interfaz gestiona los observadores del documento, el reemplazo del contenido y los avisos de navegación. Se separa el cálculo de la fecha de diagnóstico del marcado y se comprueba la retirada al desactivar la vista.

## 0.48.631

- La prueba de Chromium repite el recorrido desde una lista sintética hasta Evolución, selecciona un control y abre TAC y PDF. Comprueba el borrador, la limpieza y las respuestas tardías, e informa medianas y percentiles por etapa sin imponer tiempos dependientes del equipo.

## 0.48.630

- Se comparte la carga solo dentro del documento correcto. La ficha comprueba las funciones de montaje y los estilos antes de activarse, conservando la inyección paralela y el formulario nativo.

## 0.48.629

- Las copias distinguen unidades mixtas y agrupan mediciones simultáneas con su procedencia. Los valores redondeados conservan su precisión en el detalle y no muestran una flecha contradictoria.

## 0.48.628

- Al volver al episodio se espera la escritura en curso antes de consultar de nuevo a HHR. Si no hubo confirmación se conserva el aviso, sin reenviar la operación ni guardar copias de resultados.

## 0.48.627

- Al volver a Evolución se verifica el último control, se respeta la selección manual y se descartan respuestas anteriores. Si falla la consulta se indica que el historial no está verificado.

## 0.48.626

- Se separan las mediciones, las interacciones de navegación y las comprobaciones de distribución. Se conservan el comando, los escenarios y los archivos de imagen.

## 0.48.625

- El mapa de la ficha identifica el origen, el responsable y las pruebas de Laboratorio, TAC y signos vitales. El chequeo de contratos detecta enlaces locales rotos. Las cantidades de módulos y rutas se obtienen de los chequeos.

## 0.48.624

- Se eliminan dos alias antiguos del color de las ayudas que ninguna pantalla consume. La paleta conserva el color de las ayudas y sus comprobaciones de contraste.

## 0.48.623

- El chequeo de forma limita las declaraciones forzadas de los estilos inyectados. Los enlaces de la ficha comparten el foco y el fondo entre el estado activo y el paso del puntero.

## 0.48.622

- La guía de la hora actual conserva color y contraste. El fondo y los bordes se definen en la paleta común para evitar ocho valores dispersos.

## 0.48.621

- Los campos ocultos que utiliza Eloísa para medir el texto no cambian el contador del campo visible. Los contadores nativos siguen teniendo prioridad.

## 0.48.620

- Historial, Plan y Alta se resuelven junto al cargador de vistas. El identificador de Eloísa tiene prioridad y solo se usan textos conocidos como alternativa.

## 0.48.619

- La vista de tendencia recibe la serie ya calculada y dibuja el gráfico y el historial. El panel conserva la sesión, las solicitudes y el cierre de la ventana.

## 0.48.618

- La selección, las etiquetas y el redondeo se calculan en un módulo puro compartido entre gráfico, panel y copia. Se preservan las unidades de origen, los límites y los alias propios de cada salida.

## 0.48.617

- El gráfico conserva todos los puntos. En una serie de 48 resultados se evita crear 144 elementos ocultos al abrirlo. Las series sin gráfico muestran la lista desde el inicio.

## 0.48.616

- El ensayo de Resumen reemplaza las tarjetas de Eloísa, comprueba el cierre del detalle y mide hasta el próximo fotograma. CI controla acumulación sin un umbral de tiempo dependiente del equipo.

## 0.48.615

- Cambiar de informe o selección dentro del panel de Evolución ya no solicita un refresco de toda la ficha. Los cambios simultáneos de Eloísa conservan su tratamiento.

## 0.48.614

- La ficha evita medir el panel de secciones mientras está cerrado y comparte el cálculo de la altura de alertas entre distribuciones.

## 0.48.613

- El contador cerrado de secciones se actualiza en su sitio. Al cambiar de ficha se cierra cualquier detalle abierto y se recalculan los totales.

## 0.48.612

- El resultado tardío de una vinculación no puede cancelar la nueva solicitud de otro profesional. Se conserva la recuperación al reiniciar el worker.

## 0.48.611

- Si se interrumpe el envío de informes, se consulta lo confirmado por HHR y se advierte que la sincronización quedó sin confirmar.

## 0.48.610

- Al volver a la ficha, Laboratorio solicita datos vigentes y espera cualquier guardado pendiente del panel sin volver a enviarlo.

## 0.48.609

- Laboratorio ignora las respuestas iniciadas antes del cambio de vinculación y vuelve a consultar tras la confirmación.

## 0.48.608

- La cabecera de Evolución de enfermería prescinde del título repetido, como en la ficha médica.
- Historial de signos vitales en Compacto muestra fecha y hora en una línea, separa los días y mantiene visibles los encabezados y la fecha al desplazarse.
- Diagnóstico muestra el autor y una fecha por fila en formato DD-MM-AAAA. La fecha y hora de actualización se consultan sobre el autor.
- Los exámenes físicos con registros siguen a la fila clínica. Sus contadores y los de Solicitud de examen son más pequeños.

## 0.48.607

- En Evolución, Laboratorio destaca las cifras y las alinea incluso cuando no hay flecha de tendencia.
- El historial y la lectura de TAC usan letra más pequeña. Las tres secciones comparten márgenes y los botones de copia usan un fondo verde suave.

## 0.48.606

- El panel de consulta tiene la misma altura que el editor de Evolución en escritorio. Laboratorio y Signos vitales comparten la posición de «Copiar».
- Imágenes muestra la lista de TAC más recientes primero, con desplazamiento propio. Al elegir uno se lee al lado del borrador y se destaca la conclusión.
- Se conserva el visor PDF con impresión en la misma pestaña. Escape vuelve al panel sin cerrar la nota.

## 0.48.605

- Evolución incorpora Radiología · TAC para consultar MMRAD, copiar el informe o sus conclusiones y ver e imprimir el PDF original en la misma pestaña.
- El botón de plantillas HHR queda encima del campo de escritura. Se conserva el botón de Eloísa.
- El Resumen compacto oculta la temperatura de oído y reserva la copia de laboratorio para el editor. El historial se conserva.

## 0.48.604

- Evolución abre Laboratorio y Signos vitales juntos, con acciones rotuladas y selección de mediciones para copiar.
- Al hacer clic en la fecha se elige otro control del episodio. Se abre el más reciente y se puede volver al último valor de cada signo.
- Cada grupo de signos muestra su fecha y hora en pantalla y en el portapapeles. Si el episodio no permite verificarlas se indica explícitamente.
- Se ocultan el contador y el aviso de cinco caracteres en el editor compacto. Se mantienen la validación, el guardado y los demás errores de Eloísa.

## 0.48.603

- «Signos vitales → Promedios» muestra PAS, PAM y HGT del episodio por intervalo y día, con rangos, cantidad de mediciones y franjas horarias ajustables para HGT. Los datos de laboratorio quedan fuera del cálculo.
- Al escribir una evolución, «Signos vitales» permite seleccionar mediciones del resumen, ver su hora y copiarlas por grupo. El editor gana altura y agrupa las herramientas junto a «Agregar».
- Laboratorio agrupa los duplicados de Creat del mismo informe, abrevia TG y CK, redondea PCR y bicarbonato y presenta las plaquetas por microlitro cuando la unidad lo permite.
- El selector y las dos formas de copia omiten filtración glomerular, HDL, índice COL/HDL, BEecf y diferencial salvo PMN porcentual informado. Los resultados originales y sus PDF se conservan.

## 0.48.602

- Corregimos el editor de Evolución que cubría Laboratorio e interceptaba los clics. Se alinea con la nota desde la carga inicial y aprovecha el espacio libre para escribir.
- El gráfico y la copia se mantienen junto al borrador mientras Eloísa reconstruye Signos vitales en el mismo episodio. Al minimizar se recupera el panel original.
- Laboratorio indica cuándo está consultando. Si falla la lectura, «Reintentar» vuelve a comprobar el episodio sin iniciar una sincronización.

## 0.48.601

- En el Resumen compacto, el editor de Evolución o Valoración se alinea con la columna de la nota y aprovecha la altura disponible. Laboratorio queda a la derecha o debajo en ventanas estrechas.
- Puedes consultar tendencias y copiar resultados sin cerrar el borrador. Al copiar, el cursor vuelve a la nota para que pegues el texto donde prefieras.

## 0.48.600

- En Laboratorio del Resumen, «Copiar resultados» permite elegir variables y copiar una línea por examen con el valor más reciente al final.
- «Por día» genera un párrafo por informe con fecha y hora, abreviaturas y unidades solo para PCR y troponina. Se pueden seleccionar varios días y revisar el texto antes de copiar.
- La selección de copia es temporal. Usa los resultados ya sincronizados del episodio sin modificar los exámenes visibles para el equipo.

## 0.48.599

- «Exámenes realizados» y los PDF pueden consultarse desde la ficha y el Centro HHR por el puente del Mac mini cuando falta acceso local a Syslab. Se usa la vinculación del profesional.
- Cada apertura comprueba la conexión. Si cambia la red, se vuelve a buscar la misma orden por paciente, número, fecha y hora. La ficha conserva su visor e impresión en la misma pestaña.

## 0.48.598

- Al sincronizar Laboratorio en el Resumen, la extensión comprueba la conexión local a Syslab. Si no hay una sesión local con red confirmada, consulta la cola del Mac mini a través del equipo vinculado a HHR.
- Al recuperar la red se vuelve a usar la conexión local en la próxima sincronización. Los informes conservan su identificador en ambas vías. Una respuesta incompleta del puente no reemplaza los resultados guardados.

## 0.48.597

- El Resumen de Enfermería conserva sus columnas al reconstruirse, incluso si la ficha viene sin la barra de secciones.
- En el menú lateral se reserva el espacio de los iconos desde el primer instante. Los nombres mantienen el tamaño y la posición al cambiar de módulo o renovar la lista.
- Los submenús y las listas de selección flotantes se abren y cierran sin deformar las letras, también con movimiento reducido.

## 0.48.596

- Al volver a dibujar el Resumen, Evolución conserva su posición y el espacio de lectura. El panel de instrumentos recupera su lugar en el mismo fotograma.
- El menú del lápiz conserva su ancho y sus colores cuando se reconstruye abierto.
- Las ayudas emergentes mantienen la letra compacta al abrir y cerrar, sin estirar el texto. Respetan la preferencia de movimiento reducido.

## 0.48.595

- El Resumen conserva el formato compacto al reemplazar tarjetas y encabezados, incluso cuando la ficha mantiene su altura. Así se evita que reaparezca por un instante el título de Evolución.
- Los menús y submenús desplegables mantienen la letra de 13 px al abrir y cerrar. En Cuenta e informes diarios, las opciones aparecen sobre un fondo opaco.
- Si una pestaña tarda en cargar, la animación de la vista anterior termina al aparecer la pantalla de carga de HHR para que puedas volver a cambiar de pestaña.

## 0.48.594

- Exámenes físicos y Solicitud de examen se abren desde el título y empiezan plegados en cada ficha. El tipo de examen se destaca en negrita y la descripción continúa en la misma línea.
- Las pestañas de evolución y sus acciones ocupan una sola fila en el Resumen compacto de escritorio.
- Laboratorio admite diez variables por episodio. La vista inicial añade HCO₃ y Cl si hay resultados. Se conservan las selecciones personalizadas.
- El gráfico muestra los valores junto a los puntos y deja espacio entre las cifras en series densas. Se puede consultar cada medición con el puntero, el tacto o el teclado.

## 0.48.593

- «Exámenes realizados» usa nombres abreviados, reúne las etiquetas repetidas de cada informe y permite buscar por nombre o sigla. Se retiran el número de episodio, los sufijos de Syslab y «Imprimir lista».
- «PDF» presenta el informe original y abre la impresión de Chrome en la misma pestaña. Al cerrar el visor se conserva el filtro. Se vuelve a comprobar la identidad del paciente, el episodio y la sesión profesional antes de mostrar el documento.

## 0.48.592

- El portapapeles de Laboratorio abre «Exámenes realizados». Busca por nombre o fecha, abre el PDF original de cada informe o imprime el listado filtrado en una ventana aparte.
- En Laboratorio, recorre la curva con el puntero, el dedo o las flechas para consultar cada valor y su fecha. El último resultado lleva la unidad y los extremos entre corchetes. El historial completo se despliega al pulsarlo.
- Exámenes visibles agrupa las opciones, permite buscar por nombre o abreviatura y omite las variables solicitadas del hemograma y de gases. El cambio solo afecta al resumen y su selector. Los informes de Syslab se conservan íntegros.

## 0.48.591

- Signos vitales y Laboratorio ocupan menos espacio en el Resumen. Los iconos de ajustes y sincronización reúnen las acciones. Cada resultado muestra el valor y la tendencia. Al abrirlo se ven la unidad, la fecha y la hora sin segundos. Se muestra BUN cuando está informado y se omite Uremia.
- La búsqueda por episodio incluye desde siete días antes del ingreso en Rapa Nui. La sincronización reemplaza el límite de seis informes por lotes de hasta 24 y conserva hasta 48 informes validados. El mismo período rige al leer resultados guardados.

## 0.48.590

- Gestión de cuidados y Lista de trabajo médico comparten desde la carga la misma tipografía, peso, interlineado y espaciado de sus encabezados. Las etiquetas internas de Rayen mantienen el formato compacto al cambiar de pestaña.

## 0.48.589

- En Gestión de cuidados y Lista de trabajo médico, la columna Aislado muestra un escudo ámbar con la cantidad a su lado. El detalle de Rayen conserva todos los tipos de aislamiento con letra compacta y ajuste de línea.

## 0.48.588

- En Resumen puedes vincular HHR y sincronizar los seis últimos informes de Syslab. Elige hasta ocho exámenes por episodio y pulsa un valor para consultar su serie con fechas y unidades. El panel retira los resultados al cambiar de ficha o salir de la pestaña.

## 0.48.587

- El servicio de laboratorio identifica el episodio desde la ficha y comprueba la vinculación del equipo con el RUN profesional. El Centro consulta Syslab con el RUN del paciente que confirma Eloísa.

## 0.48.586

- Evolución clínica abre la profesión de la nota actual y conserva tres pestañas. Si no hay coincidencia, usa la profesión de la vista cuando hay notas de ese grupo. Se conservan el acceso al historial, la navegación por teclado y la posición de lectura de cada pestaña.

## 0.48.585

- El nombre abre el selector de pacientes. Se retiran las flechas y el contador de la cabecera y se conservan los atajos, el aviso de cambios pendientes y la pestaña activa. En Dispositivos invasivos solo la VVP muestra caducidad. Los demás dispositivos muestran un guion y mantienen la información de instalación y retiro.

## 0.48.584

- Al archivar desde Resumen se retira la observación de la lista activa cuando Rayen confirma el archivo mediante un aviso específico o un registro archivado coincidente del episodio. Se recalcula el espacio de la tarjeta, sin recargar la ficha ni repetir la escritura. Un error, un aviso genérico o una fila reutilizada dejan el contenido visible.

## 0.48.583

- En Resumen, las observaciones de entrega de turno mantienen el texto de 12 px, la firma y el tiempo en una segunda línea aunque Rayen cambie el tamaño o el contenedor del botón de archivo. El destacado conserva una franja fina y un fondo suave. Se mantiene el botón original con su acción y su foco.

## 0.48.582

- Cuando la pestaña seleccionada ya está protegida por la cubierta compacta, Chrome puede soltar la captura anterior sin esperar el límite de 450 ms. Se mantiene la protección del contenido durante la carga y se retira la escucha temporal al terminar o cancelar el cambio.

## 0.48.581

- La ficha mantiene la cubierta de carga mientras Rayen vacía o sustituye un panel por tarjetas, tablas o formularios sin contenido. Los errores y los campos utilizables siguen a la vista. El fondo del menú lateral y los diálogos comparten el fundido breve y respetan la preferencia de movimiento reducido.

## 0.48.580

- El emblema blanco de Hanga Roa abre el menú lateral de Rayen. El Centro HHR conserva el acceso directo con una cuadrícula y las versiones nuevas se anuncian con un icono de descarga. La barra conserva los textos y atributos que no cambian al actualizar la ficha.

## 0.48.579

- Al volver al Resumen, el foco automático de Alertas ya no desplaza la página al estrenarse un campo vacío. La recarga de las tarjetas mantiene plegados los editores vacíos de Alertas y Entrega de turno. Los calendarios de Balance hídrico usan el estilo compacto desde la apertura y conservan su tamaño durante el fundido.

## 0.48.578

- Los menús y selectores de Rayen conservan el tamaño de las letras durante el fundido. Informes del día vuelve a ser accesible al cerrar otra ventana. En escritorio, las notas largas se desplazan dentro de la tarjeta mientras se carga el historial para evitar saltos del Resumen.

## 0.48.577

- La vista compacta mantiene la presentación de carga cuando Rayen reemplaza el contenedor del panel o muestra indicadores anidados. Los menús, avisos flotantes y pestañas que quedan visibles no adelantan la transición. Los errores del panel y el contenido disponible siguen visibles.

## 0.48.576

- La documentación identifica el módulo responsable de cada etapa de carga, las reglas para recuperar la vista original y las pruebas reproducibles de transiciones y rendimiento.

## 0.48.575

- Las pruebas de empaquetado distinguen un rechazo esperado de un proceso fallido, interrumpido o sin salida. Se conservan los 19 mensajes comprobados y se corrige su clasificación como búsquedas en el código. Cada petición sintética de egresos recibe un identificador propio y libera su escucha al vencer el plazo.

## 0.48.574

- El ensayo de ronda informa el percentil 99, el máximo y los refrescos de 50 ms o más. Permite exigir un límite de p95 en el mismo equipo y detecta crecimiento sostenido de nodos.

## 0.48.573

- La prueba en Chromium comprueba los paneles que se pintan y la posición de las pestañas durante el cambio, también con movimiento reducido. Se verifica que la interacción solo dispare un clic. El ensayo de ronda sin comparador verifica el formato actual de antigüedad y las filas de signos vitales a 1366 y 390 px.

## 0.48.572

- Las pruebas esperan el fotograma del navegador en lugar de un tiempo fijo. También comprueban que retirar una suscripción en vuelo no silencie a las demás.

## 0.48.571

- Cuando la recarga de evoluciones falla o responde otro episodio, se restablece la lectura original de Rayen. Un reintento válido vuelve a presentar el historial sin duplicar notas.

## 0.48.570

- Si las categorías discrepan en el mismo día y una fuente no trae hora, se indica que el último registro no pudo verificarse. Una fecha inválida tampoco autoriza a presentar un registro anterior como vigente.

## 0.48.569

- Si el contexto de la ficha es parcial o la sesión pierde la verificación mientras responde Gestión de Camas, CUDYR indica que no pudo verificarse. Se conserva el formulario nativo.

## 0.48.568

- Una lectura tardía de la primera visita ya no puede sustituir la edad ni el contador de documentos de una visita posterior al mismo episodio. Se conserva el resultado del recuento más reciente.

## 0.48.567

- La cabecera solo acepta datos anticipados del episodio abierto. Al navegar se descartan las referencias anteriores, incluso si después se vuelve a la primera ficha.

## 0.48.566

- Los menús distinguen la opción seleccionada del foco del teclado, incluso en alto contraste. Las explicaciones largas se ajustan al ancho disponible y los iconos mantienen su proporción.

## 0.48.565

- Los diálogos compactos reducen márgenes en ventanas bajas. En esa altura el pie interno vuelve al flujo del formulario para que no tape el campo enfocado ni sus mensajes.

## 0.48.564

- Las pestañas de Evolución clínica conservan el mismo peso y ancho al cambiar de profesión. El subrayado, el contraste y el foco identifican la selección. Se ajustan las firmas largas.

## 0.48.563

- Las opciones del menú diario se adaptan al zoom y a textos largos. Se mantienen áreas amplias en pantallas táctiles y el desplazamiento queda dentro del menú.

## 0.48.562

- El índice respeta el alto disponible y deja espacio al filtro y al cierre. Los títulos largos pasan a otra línea sin empujar la estrella fuera del panel.

## 0.48.561

- Al guardar, un indicador o un aviso dentro de un menú, selector o diálogo no cambia la decisión de mostrar la ficha. Los errores del panel permanecen visibles.

## 0.48.560

- Se reconoce un indicador de progreso indeterminado del panel por su función accesible. Los indicadores con valor y los que están en botones o menús no bloquean la ficha.

## 0.48.559

- Si el navegador interrumpe una transición, el cambio de pestaña se ejecuta como máximo una vez. La limpieza sigue funcionando aunque falle la cancelación de la animación.

## 0.48.558

- Al salir de la página se cancelan esperas, observadores y fundidos pendientes. Al volver desde la caché de navegación se revisa la ruta actual.

## 0.48.557

- Abrir un apartado interno llamado Resumen dentro de un diálogo ya no activa la espera de la ficha completa. La navegación interna conserva su clic nativo.

## 0.48.556

- Las tablas y los textos de pestañas ocultas o diálogos ya no cuentan como contenido disponible mientras Rayen reemplaza el panel.

## 0.48.555

- El Resumen reutiliza la búsqueda de tarjetas directas y revisa cada contenedor de secciones una sola vez por pasada, sin guardar referencias adicionales entre fichas.

## 0.48.554

- Signos, alertas y evolución comparten una sola actualización de geometría por fotograma cuando se modifican a la vez. Los cambios iniciales siguen aplicándose antes de pintar.

## 0.48.553

- El menú diario busca la última pestaña visible desde el extremo derecho. Evita escrituras repetidas de posición y visibilidad al desplazarse.

## 0.48.552

- La barra de secciones identifica el apartado visible con una sola pasada y actualiza la indicación de ubicación solo cuando cambia. Conserva la prioridad del último salto al pie de la ficha.

## 0.48.551

- Se evita retirar y reponer las columnas del Resumen cuando Rayen reutiliza la estructura. Las notas, las solicitudes pendientes y la posición de lectura siguen aisladas por episodio.

## 0.48.550

- Las tarjetas actualizan solo las marcas de disposición que cambian. Los signos y el contador de registros se invalidan al cambiar de episodio y se recalculan desde la vista actual.

## 0.48.549

- Los canales de atributos y de cambios del documento usan el mismo filtro. Los módulos que esperan al siguiente fotograma conservan una sola tarea pendiente.

## 0.48.548

- Un aviso de estructura desconocida se retira al cambiar de ficha o módulo. Se limita el historial en memoria y se cancela el aviso pendiente si vuelve a reconocerse la vista.

## 0.48.547

- El Resumen reconoce su pestaña activa y la barra de secciones antes de aplicar estilos. Ignora las pestañas de diálogos que también se llaman Resumen.

## 0.48.546

- La detección de iconos y los rótulos de impresión quedan separados del recorrido principal. Se conservan los nombres accesibles y las acciones originales de Rayen.

## 0.48.545

- Cada observador local usa la misma configuración para suscribirse y para decidir si puede compartirse. Se evita ordenar dos veces los mismos atributos y confundir filtros distintos.

## 0.48.544

- El adaptador de carga reúne la detección de pestañas, barra superior y espera de Rayen. El coordinador conserva los tiempos y las decisiones de presentación.

## 0.48.543

- Los observadores de la ficha liberan sus tareas pendientes por la misma vía. Al cambiar el día se omiten las suscripciones retiradas por otro módulo durante el aviso.

## 0.48.542

- Al volver a una lista, corrige el desplazamiento si la barra superior llega tarde. La prueba exige que el foco y la fila completa permanezcan visibles durante tres fotogramas consecutivos. Ajusta el ancho de Centro HHR una vez por fotograma y restaura la medida previa si se interrumpe el arrastre. La prueba de impresión espera la carga del PDF antes de cerrar la vista previa.

## 0.48.541

- Una estrella permite priorizar las secciones más usadas en esta pestaña, detrás de las novedades. Solo recuerda nombres del catálogo en memoria y muestra los apartados disponibles en la ficha abierta.

## 0.48.540

- El índice del Resumen permite activar Lectura de ronda en esta pestaña. Aumenta la altura de Evolución clínica en escritorio sin ocultar alertas ni signos, y conserva la ampliación temporal con Intro.

## 0.48.539

- El índice de Resumen agrupa las filas señaladas desde la última visita y permite saltar a la primera de cada sección. El recuento usa solo marcas ya existentes y se comprueba de nuevo antes del salto.

## 0.48.538

- Desde el Resumen compacto, / abre un índice de las secciones visibles. Busca sin tildes por nombre de sección y permite saltar con Intro o las flechas. Se cierra al cambiar de ficha y no lee texto clínico.

## 0.48.537

- Retira el velo y los temporizadores cuando la página se suspende o cuando se vuelve a la pestaña activa sin animaciones. Al regresar, la ficha puede iniciar otra transición sin reproducir la anterior.

## 0.48.536

- El diagnóstico de estructura deja de recorrer el documento al completar su presupuesto, incluso ante miles de filas idénticas, elementos descartados o niveles muy profundos.

## 0.48.535

- Conserva ambas huellas si terminan dos informes a la vez. Mantiene el envío opcional desactivado por defecto y comprueba con un servicio simulado que los reintentos no dupliquen los avisos entregados.

## 0.48.534

- Entrega primero los cambios pendientes a la vista que los recibió, incluso si Rayen vuelve a modificar el DOM antes de la siguiente microtarea. Evita aplicar un estado anterior después del nuevo.

## 0.48.533

- Si falla una mejora del Resumen, intenta restaurar sus atributos nativos de inmediato y continúa con las demás. Los avisos de las pasadas y los observadores omiten el contenido de la excepción.

## 0.48.532

- Descarta tablas ocultas o inactivas y evita mostrar un total parcial mientras se está cargando el panel. Conserva el recuento de cada servicio cuando termina la carga.

## 0.48.531

- La tecla / lleva al buscador de pacientes sin borrar la consulta actual. Respeta la escritura, los atajos con modificadores y las ventanas o menús abiertos en ambas listas.

## 0.48.530

- Conserva la alineación inmediata al abrir y al reposicionar el menú. Agrupa el desplazamiento por fotograma e ignora las mutaciones generadas por el propio ajuste de ancho y posición.

## 0.48.529

- Reajusta la ventana al llegar el detalle de la novedad y permite recorrer textos largos sin arrastrar la tabla. Cierra el detalle anterior si se reutiliza la fila para otra publicación.

## 0.48.528

- Comparte solo las consultas de novedad en curso. Libera el texto y la referencia a la fila al terminar, permite recuperarse de un fallo al volver a la lista y mantiene el máximo de dos consultas simultáneas.

## 0.48.527

- Extiende el desplazamiento interno de los menús de Cuenta y Exámenes a las ventanas anchas de poca altura. Permite ver los últimos elementos con el teclado y evita desplazar la ficha al llegar al borde.

## 0.48.526

- Ajusta la separación en ventanas de poca altura, reserva espacio para el foco y permite que textos y acciones largas se distribuyan en varias líneas.

## 0.48.525

- Evita que la barra anterior reabra Centro HHR si una preferencia llega después del cambio de vista. Agrupa las comprobaciones de foco y cancela eventos y temporizadores al salir.

## 0.48.524

- Permite saltar por inicial entre acciones de Cuenta y Exámenes, omitiendo opciones ocultas o deshabilitadas y respetando los atajos del navegador.

## 0.48.523

- Delimita las ayudas en ventanas pequeñas, permite cerrarlas con Escape y retira los eventos y temporizadores al reemplazar la barra.

## 0.48.522

- Mejora el seguimiento de las filas con teclado, alinea las cifras y permite distribuir textos largos sin cambiar la indicación ni los estados clínicos.

## 0.48.521

- Permite desplegar hasta seis mediciones de una variable ya presentes en la tabla de signos. Solo se ofrece para valores numéricos con fecha completa, hora inequívoca y la misma unidad explícita.

## 0.48.520

- Distingue la estrella de diagnóstico principal cuando Rayen la identifica y permite partir descripciones extensas sin recortar el código ni el estado.

## 0.48.519

- Permite ampliar temporalmente el espacio de lectura con Intro dentro del panel y volver con Escape. El tamaño se restablece al abandonar la ficha.

## 0.48.518

- Al enfocar el texto de Evolución clínica, las flechas arriba y abajo permiten recorrer las notas de la profesión elegida sin desplazar toda la ficha.

## 0.48.517

- Permite repetir hasta mil cambios de ficha con datos ficticios, compara la primera y la última tanda y verifica que los eventos y observadores no crezcan.

## 0.48.516

- Mantiene la presentación de carga cuando solo llegó el aviso de guardado y el panel sigue ocupado. Los errores visibles de la página conservan prioridad.

## 0.48.515

- Descarta el clic pendiente si se vuelve a elegir la pestaña actual antes de la captura. Reconoce también una barra que Rayen haya reconstruido durante la transición.

## 0.48.514

- Vuelve a comprobar la novedad cuando Historial se hace visible sin cambiar el DOM. Detiene la espera al cambiar de episodio o desmontar la ficha.

## 0.48.513

- Verifica la posición tras el foco y corrige desplazamientos al cambiar la altura de la ventana o la fila en ambas listas. El control se libera al interactuar.

## 0.48.512

- Añade npm run sync:installed para instalar el ZIP de la última versión estable con verificación de etiqueta, huellas e identidad, copia de respaldo y restauración si falla la comprobación final.

## 0.48.511

- Valida la sintaxis de los scripts clásicos sin ejecutarlos ni abrir un proceso por archivo, detecta retornos inválidos en el nivel superior y verifica la versión efectiva de los lectores de prueba.

## 0.48.510

- Corrige la carga del modelo antes de resolver campos de plantillas en el proceso de fondo y comprueba las dependencias directas de arranque en cada contexto de la extensión.

## 0.48.509

- Evita cargar módulos al cruzar las pestañas de paso. La pulsación, el foco y la navegación directa siguen cargando de inmediato y la precarga pendiente se cancela al salir.

## 0.48.508

- Reúne 62 declaraciones de títulos, opciones, acciones y etiquetas en cuatro estilos comunes para que menús, diálogos y vistas diferidas conserven las mismas medidas al actualizar.

## 0.48.507

- Unifica el manejo de Escape y el retorno del foco en Exámenes, Cuenta y el diálogo de salida. Las flechas abren cada menú por su primer o último elemento disponible.

## 0.48.506

- Separa el cálculo del espacio disponible, los saltos de línea y el panel de secciones de las escrituras sobre la ficha. Prueba ambas direcciones de apertura.

## 0.48.505

- Separa las marcas de las filas y los controles de médico tratante de la navegación, filtros y menús. Las dos listas siguen usando la misma lógica.

## 0.48.504

- Centraliza las cargas simultáneas por módulo y evita que una instancia reemplazada monte la vista después de recibir una respuesta tardía.

## 0.48.503

- El arranque, las transiciones, la barra y la presentación de la ficha consultan los mismos identificadores de pestañas de Rayen y conservan el reconocimiento por texto.

## 0.48.502

- Comprueba cada fotograma de una transición simulada con presentación tardía del plan, también en movimiento reducido. Detecta si aparece el estilo nativo o se desplazan las pestañas.

## 0.48.501

- Los cambios internos de Centro HHR y los avisos dejan de activar el repintado completo de la ficha. Se conservan las actualizaciones de Rayen simultáneas y los cambios de ruta.

## 0.48.500

- Agrupa los eventos de cada vista por instancia para retirarlos juntos al salir y cancela el refresco diferido de la barra al desmontarla.

## 0.48.499

- Retira los eventos de navegación, ayudas y observadores de la instancia anterior al actualizar, conservando las marcas de la tabla durante el relevo.

## 0.48.498

- Añade una prueba de treinta cambios de episodio simulados que mide el coste del Resumen y detecta acumulación de suscripciones.

## 0.48.497

- Sin registros y Sin permiso se abren en un panel junto al contador. Reposo, Régimen y las secciones siguientes mantienen su posición.

## 0.48.496

- En Laboratorio e Imagenología el buscador reutiliza las opciones del censo mientras el panel está abierto. La cama y el documento se leen sin recortes, la navegación por teclado incluye solo coincidencias y Favoritos avisa qué enlaces abren otra pestaña.

## 0.48.495

- El balance separa los totales de los registros y destaca el neto informado por Rayen. Una mención en Observaciones ya no se presenta como total. Se mantiene la alineación de ingresos y egresos cuando el pie agrupa columnas.

## 0.48.494

- Diagnóstico reserva sitio para el estado completo y la flecha del selector. Se eliminan los separadores dobles entre avisos y se igualan los bordes de Reposo y Régimen aunque uno tenga más texto.

## 0.48.493

- La columna estrecha de Signos vitales alinea las cifras aunque una etiqueta ocupe dos líneas. Los fondos se suavizan y las horas conservan su sitio junto a cada medición.

## 0.48.492

- Las opciones con etiquetas anidadas y los submenús comparten la tipografía compacta desde su apertura. Los menús largos contienen el desplazamiento y los formularios reservan espacio para enfocar los campos sobre el pie fijo.

## 0.48.491

- Al consultar el censo, las flechas de la ficha muestran la posición del episodio en la ronda. El buscador indica por separado el lugar en los resultados filtrados y evita mostrar una posición cuando el episodio no figura en ellos.

## 0.48.490

- En el resumen se distingue la indicación principal de su pauta. Las cifras de las dosis usan anchos uniformes y las acciones mantienen una referencia visual al recorrer la fila con el teclado o el puntero.

## 0.48.489

- La ficha recuerda el punto de lectura de cada pestaña durante la consulta del mismo episodio. El resumen y el lector destacan los encabezados escritos en líneas independientes y conservan el texto íntegro.

## 0.48.488

- Al volver desde la ficha, la lista médica y Gestión de cuidados conservan la fila a la vista aunque se expanda el contenido anterior. Cualquier interacción devuelve de inmediato el control del desplazamiento.

## 0.48.487

- La transición espera cuando Rayen marca el panel como ocupado, incluso si queda texto de la vista anterior. Los indicadores de botones, menús y ventanas independientes no retrasan la ficha y los errores visibles tienen prioridad.

## 0.48.486

- En Evolución clínica, los botones de ampliar y más opciones quedan juntos en la esquina superior derecha. La fecha se ve más pequeña. La hora, el autor y el texto de la nota conservan su tamaño.

## 0.48.485

- La ficha conserva la transición si Rayen reemplaza la pestaña pulsada o deja el panel vacío mientras carga. Tras guardar, la misma protección cubre el intervalo sin contenido y cede ante errores.
- Al actualizar la extensión con una ficha abierta se retiran los controles anteriores de ronda, evoluciones, informes y balance. Se mantiene la protección de los formularios abiertos.

## 0.48.484

- La ayuda se mantiene junto al icono con ratón y teclado, conserva las descripciones de Rayen y se retira si el dato desaparece. Solo escucha desplazamientos mientras está visible.

## 0.48.483

- El fundido comprueba que el módulo siga seleccionado y que la ficha esté lista antes de capturar la vista entrante. Se ignoran los indicadores locales y se mantiene el límite de espera de 450 ms.

## 0.48.482

- Los desplegables de CUDYR se adaptan al ancho del campo incluso al cambiar el tamaño de la pantalla con el menú abierto. Las opciones largas se desplazan dentro del espacio disponible entre el título y los totales.

## 0.48.481

- El menú se cierra si cambia la ficha, la barra o el formulario de destino. Se libera el espacio de la barra anterior y el teclado omite el botón cuando está cubierto.

## 0.48.480

- El lector conserva la fecha durante el desplazamiento y el foco al filtrar. Pulsar de nuevo la profesión activa mantiene la posición de lectura y los filtros largos dejan espacio para leer en pantallas pequeñas.

## 0.48.479

- Al confirmar la firma se inicia una lectura compartida nueva para el episodio. Una respuesta anterior ya no puede sustituirla y se evita repetir la consulta al pintar las evoluciones.

## 0.48.478

- El buscador prepara cada enlace una sola vez por apertura y filtra sobre el listado cargado. Escribir durante un error conserva Reintentar y el selector se ajusta al espacio disponible.

## 0.48.477

- Las flechas de ronda descartan solicitudes superadas, comprueban que la ficha siga activa y revalidan listas vencidas antes de navegar. Una respuesta tardía ya no abre el selector después de salir.

## 0.48.476

- Los observadores de la ficha dejan de enviar cambios anteriores a un menú o una vista recién abiertos. Se conserva la entrega a la vista original y se evita escuchar inserciones cuando solo interesan atributos.

## 0.48.475

- La ficha recupera las etiquetas y los controles originales si Rayen interrumpe un redibujado. Se evitan escrituras repetidas en atributos sin cambios.

## 0.48.474

- **Evolución clínica.** La cabecera deja más espacio para leer y «Otros profesionales» se abrevia a «Otros». Los botones de expansión y menú quedan juntos en la esquina y el signo + está centrado en el círculo.
- **Resumen.** Junto a Reposo y Régimen se muestran los recuentos de secciones sin registros y sin permiso. Al desplegarlos se recuperan los nombres y los filtros de cada sección.

## 0.48.473

- **Resumen compacto.** «Evolución clínica» gana altura debajo de Diagnóstico y deja de mostrar el punto verde. Desde 1152 px de ancho, Signos vitales ocupa el centro y la entrega de turno y las alertas quedan a la derecha. El examen físico de enfermería sigue a los signos.
- **Observaciones.** Título de entrega de turno más pequeño y texto compacto en las observaciones del turno y de signos vitales. Las alertas y las mediciones conservan su tamaño.
- **Lectura por profesión.** «Recientes» conserva la vista conjunta. Las pestañas de Enfermería, Medicina y Otros profesionales filtran las notas disponibles de los últimos 14 días. El icono de expansión abre el lector completo.
- **Alertas.** «No reanimación» deja de mostrar «Sin marcar» cuando está desactivado. Conserva «Marcado» e «Indeterminado» cuando corresponden.
- **Lista médica y Gestión de cuidados.** El desplegable de asignación muestra los nombres al mismo tamaño que «Sin asignación» y permite leer los apellidos largos completos.

## 0.48.472

- **Balance hídrico.** En el Resumen médico y de enfermería, la vista Compacto reduce el espacio que ocupan «Tipo de Registro», «Item», ambas fechas y «Filtrar». Las dos fechas se mantienen juntas cuando falta ancho. Se conservan la hora, los minutos y el acceso a cada calendario.

## 0.48.471

- **Lista médica y Gestión de cuidados.** El nombre y el RUT o pasaporte quedan alineados desde que aparece la fila, incluso si los demás estilos de la lista todavía se están cargando. Las filas con pasaporte mantienen la misma altura que las filas con RUT.

## 0.48.470

- **Lista de trabajo médico.** Se retira la columna «Origen» del encabezado, de las filas y de la vista de carga. El espacio queda disponible para el diagnóstico.
- **Lista médica y Gestión de cuidados.** El RUT o pasaporte empieza justo debajo del nombre. Cuando la edad viene expresada como «0 m y 5 d», se muestra «5 d». Las edades con meses cumplidos se conservan.

## 0.48.469

- **Resumen.** El menú del lápiz se abre de una sola vez. Las filas resaltan sin espera al pasar el puntero o navegar con el teclado. En pantallas táctiles conservan al menos 44 píxeles y los títulos largos pueden ocupar varias líneas.
- **Teclado.** Escape cierra el menú incluso cuando Eloísa solo devuelve el foco al lápiz. En la vista compacta el lector de pantalla anuncia «Acciones del resumen».
- **Rendimiento.** Mientras el menú cubre la ficha se suspenden los cálculos de posición de «Nueva evolución». Al desaparecer el fondo se ajusta de nuevo el acceso.

## 0.48.468

- **Resumen.** El examen físico de enfermería con registros aparece justo debajo de Signos vitales. Conserva todo el ancho para leer el detalle, la fecha y las acciones.
- **Diagnóstico.** La tarjeta conserva su lugar al inicio del Resumen y muestra «Sin registrar» solo cuando Eloísa confirma que no hay diagnósticos. Los avisos de permisos y carga se mantienen separados.
- **Nueva evolución.** En pantallas pequeñas, el botón sigue visible al desplazar la tarjeta hasta el borde de la ventana.

## 0.48.467

- **Lista médica y Gestión de cuidados.** El buscador muestra «Nombre o RUN» cuando está vacío. La lupa y las flechas dejan más espacio para escribir y leer. Al elegir médico, la etiqueta ya no invade la fila anterior.
- **Rendimiento.** Los cambios de la barra y las pestañas conservan el formato de las filas intactas. CUDYR evita revisar las 14 preguntas cuando cambia otra zona de la página. Los cambios de episodio, las opciones y las filas nuevas siguen actualizándose en el momento.

## 0.48.466

- **Gestión de cuidados · CUDYR.** Los selectores, las etiquetas y las opciones usan la misma letra compacta. El menú se ajusta al ancho de cada campo, muestra las respuestas largas en varias líneas y se abre hacia arriba si necesita espacio para dejar visibles los totales.
- **Último CUDYR.** Si no se pudo verificar el registro, se puede abrir Gestión de Camas en otra pestaña y reintentar la consulta sin cerrar el formulario. Un episodio verificado sin registros se identifica por separado.

## 0.48.465

- **Gestión de cuidados y Lista de trabajo médico.** El nombre del médico tratante usa el tamaño de «Actividad», también cuando Rayen abrevia el nombre en el selector.
- **Novedad médica.** Al pasar el cursor o enfocar el icono se muestran las secciones identificadas en la publicación y el tiempo transcurrido. Si el Historial no permite atribuirla con certeza, se indica «Sección sin confirmar». El clic conserva la vista breve y el acceso al Historial.
- **CUDYR.** El panel del último registro y los datos del paciente ocupan el ancho de su columna. En pantallas estrechas pasan debajo de las preguntas. Se mantienen las respuestas, los totales y el guardado de Rayen.

## 0.48.464

- **Apertura de la ficha y las listas.** Si Chrome inicia dos veces la misma interfaz al instalar la extensión, se conserva la que ya está activa. Se evita que reaparezca la vista original o se cierre un menú recién abierto. Una actualización real o una interfaz desconectada sigue activando la recuperación.

## 0.48.463

- **Informes y Ejecución de cuidados.** En Compacto, el estilo se aplica desde el primer dibujo, incluso al volver con el navegador o renovar la pantalla. Informes comparte el aspecto de las pestañas, filtros, búsqueda y tablas de la ficha. Las cinco pestañas se distribuyen en varias filas cuando falta espacio.
- **Menús y submenús.** El panel lateral, los desplegables y las opciones anidadas conservan la tipografía y los tiempos de apertura durante la navegación. La barra HHR deja libre la primera fila mientras reaparece la cuenta. Se respeta la preferencia de movimiento reducido.

## 0.48.462

- **Recargas en Compacto.** La ficha médica, Gestión de cuidados y las listas detectan la sustitución de la pantalla aunque el guardado todavía no se haya confirmado o la carga empiece más tarde. La silueta de carga permanece detrás del diálogo mientras se reconstruyen la cabecera y el contenido. Las alertas y las actualizaciones parciales mantienen prioridad.

## 0.48.461

- **Ficha · Informes del día.** El menú de resumen diario e impresión de indicaciones se abre junto al botón de tres puntos y permanece dentro de la ventana al cambiar su tamaño.

## 0.48.460

- **Gestión de cuidados.** El buscador, el selector «Todos» y el botón de impresión quedan a la misma altura que las pestañas «Pacientes hospitalizados» y «Egresos», incluso cuando Eloísa vuelve a aplicar sus estilos.

## 0.48.459

- **Menú lateral y pestañas.** Los accesos y favoritos comparten márgenes. La sección activa se distingue incluso dentro de las etiquetas grises de Eloísa. Las pestañas de la ficha y las listas conservan su posición al cambiar de selección.
- **Menús y transiciones.** Imprimir y Servicio comparten formato, con una sola transición al abrirse. El menú lateral, Exámenes, Cuenta, Ajustes y Vista respetan la preferencia de movimiento reducido. En Vista, las flechas, Inicio y Fin recorren las opciones y Escape devuelve el foco al botón.
- **Versión instalada.** Cuando la versión instalada supera la que devolvió la última consulta a GitHub, Ajustes distingue ambos datos.

## 0.48.458

- **Gestión de cuidados · CRD.** El formulario CUDYR agrupa las 14 preguntas en Dependencia y Riesgo, con opciones largas legibles, datos del paciente y totales compactos. Eloísa conserva las respuestas, el cálculo y el guardado.
- **Último CUDYR.** Al abrir CRD desde una fila identificada, el panel muestra la categoría, la fecha y hora y el profesional que informa Gestión de Camas para el mismo paciente y episodio. Si solo está disponible el dato de Ficha Médica, indica la fuente y deja claro cuándo falta el autor. Distingue un episodio sin registros de una consulta que no se pudo verificar.

## 0.48.457

- **Lista de trabajo y Gestión de cuidados.** Las pestañas y filtros se alinean con la tabla. «No hay pacientes asignados» se presenta con el mismo estilo en Mis pacientes y en Egresados. El título de interconsultas conserva el servicio y su total. La pestaña muestra entre paréntesis la suma que informa Eloísa, incluso con paginación. El número de visitas se lee junto al icono, sin cubrirlo.
- **Resumen.** La pestaña activa conserva el mismo fondo durante la carga. «Informes del día» sigue la fila de pestañas cuando cambia la cabecera. Los signos vitales se distinguen por un fondo suave y las tablas comparten bordes y cabeceras.
- **Pruebas.** Se comprueban los estados vacíos, los errores de carga, los totales por servicio, las visitas y la navegación con datos ficticios.

## 0.48.456

- **Navegación y guardado en Compacto.** Al cambiar de pestaña se interrumpe el fundido anterior y se espera al contenido dentro de los límites de tiempo existentes. Al cambiar de episodio se cancela el clic pendiente. Después de un guardado aceptado, una recarga completa de Resumen utiliza su silueta de carga. Los datos disponibles y los errores mantienen prioridad. Una lectura tardía de preferencias ya no revierte la última elección. «Informes del día» mantiene los roles de menú y sus opciones también en navegadores con navegación nativa por flechas.
- **Diálogos de Eloísa y Centro HHR.** Títulos, acciones y avisos reciben los estilos comunes desde el primer dibujo. Se corrigen el margen en Alta, las mayúsculas de las confirmaciones y las marcas que quedaban al reutilizar un formulario. Las confirmaciones del Centro distinguen el descarte, ajustan textos largos y mantienen las acciones accesibles en espacios reducidos, incluso junto a una alerta. La barra del Centro y los menús de cuenta y exámenes se ajustan al ancho disponible en pantallas pequeñas. Al recargar la extensión, la nueva barra reemplaza a la anterior sin esperar al siguiente refresco y conserva el estado plegado.
- **Mantenimiento.** Alta y Resumen comparten el marcado de cabeceras, referencias y botones. Se retiran reglas duplicadas de menús y avisos, y se evitan escrituras repetidas de atributos en la ficha. Las pruebas reproducen cambios rápidos, preferencias fuera de orden, reemplazo de formularios y recargas tras guardar.

## 0.48.455

- **Proyección de signos vitales desde el historial clínico hacia HHR sin peticiones adicionales** (`fichamedico/fichamedico-history-read-model.js`, `fichamedico/fichamedico-clinical-client.js`, `contenido/content-hhr.js`, `DEC-161`):
  - **Lectura clínica completa en historial (`vitalEvents`)**: `HhrFichaMedicoHistoryReadModel.project` proyecta las mediciones activas (excluyendo `ARCHIVED` e `IS_CROSSED_OUT`) desde `vitalSignObsResume` y las filas de signos vitales de `evaluationInstrumentsResume` sobre la misma respuesta de `getPatientEncounterHistoryReportServer` que ya descarga la sincronización, manteniendo `events` (solo Braden/Downton) y `nursingActivity` (solo metadatos de dotación, sin valores clínicos) intactos.
  - **Puente hacia HHR**: `fetchHistoryScales` devuelve `vitalEvents: []` ante HTTP 204 y `content-hhr.js` reenvía `vitalEvents` en `HHR_RAYEN_HISTORY_SCALES_RESULT` además del paquete clínico por paciente, restaurando la sincronización cuando Eloísa no entrega formularios `VITAL_SIGNS` por `encounterFormEntry`.
  - **Comprobaciones**: pruebas actualizadas en `fichamedicoClinicalClientExtension.test.ts` (`DEC-161`) y verificación completa (`npm run verify`).

## 0.48.454

- **Pulido visual fino, contraste secundario WCAG AA/1.4.11, escalado en `rem`, blancos táctiles de 24 px, `forced-colors` y cierre de deuda de literales** (`centro/hhr-center-workspace-styles.js`, `centro/hhr-ui-styles.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-modules-styles.js`, `centro/hhr-lab-request-styles.js`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-evolution-authors.css`, `ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-native-ficha-presentation.js`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-nursing-worklist.css`, `listas/hhr-worklist-boot.css`, `entrega-enfermeria/nursing-handoff-editor.css`, `entrega-enfermeria/nursing-handoff-dialog.css`, `clinico/clinical-checklist.css`, `gestion-camas/gestion-camas-connection-indicator.js`, `exalab/exalab-connect.css`, `plantillas/plantillas-login.css`, `urgencia/urgency-login.css`, `syslab-login.html`, `syslab/syslab-login.js`, `DEC-160`):
  - **Contraste secundario (WCAG AA / 1.4.11)**: refuerza las pistas apagadas de `input.hhr-switch` y `.view-toggle-track`, cambia `.hhr-route-change-state.is-synced` a `--hhr-ficha-complete-ink`, encuadra `.hhr-lab-delta.is-up` dentro de `.is-alert` sobre `--hhr-surface`, eleva el texto del selector de médico sin asignar a `--hhr-ficha-muted`, sube las etiquetas de barra de paciente de `opacity:.78` a `.94`, lleva el punto ámbar y la versión del indicador de Gestión de Camas a `--hhr-ficha-flag` / `--hhr-ficha-muted` (`11 px`) y migra el botón de `syslab-login.html` a `--hhr-ficha-action`.
  - **Tokens clínicos, escalado «Cómoda» (`rem`) y limpieza de `!important`**: migra Entrega de enfermería, Pautas clínicas (retirando 15 de sus 16 `!important`), indicador de Gestión de Camas, pestañas de `hhr-native-ficha-presentation.js` y las páginas de acceso (`exalab-connect`, `plantillas-login`, `urgency-login`, `syslab-login`) a `--hhr-ficha-*` y `rem`, reduciendo la línea base global de 356 a 212 colores escritos a mano y de 91 a 28 tamaños en `px`.
  - **Blancos táctiles, CUDYR, movimiento reducido y alto contraste**: eleva a 24 px los ítems `.hhr-labreq-exam`, los marcadores `[data-hhr-patient-novelty]` y `.hhr-source-icon` sin inflar filas; alinea el botón primario `.MuiButton-contained` de CUDYR; incorpora `.brand` a `prefers-reduced-motion:reduce`; y corrige `forced-colors:active` en `.hhr-rongorongo-icon`, `[data-hhr-menu-icon]::before`, menús de evolución y puntos de novedad `tr[data-hhr-new]`.
  - **Comprobaciones**: nueva suite `secondaryContrastScalingAndTokens.test.js` (`DEC-160`), 9 checks estáticos, Vitest completo, 5 capturas Playwright y smokes de Exalab, Urgencia, Pautas, Listas y Laboratorio.

## 0.48.453

- **Validación estructural de módulos Webpack y respaldos semánticos ante cambios de `#menu-appbar` y pestañas** (`listas/hhr-continuous-worklist-main.js`, `ficha/hhr-medication-units-main.js`, `centro/hhr-operations-bar-runtime.js`, `contenido/content-prescription-print.js`, `ficha/hhr-ficha-patient-bar.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-discharge-caret-main.js`, `ficha/hhr-ficha-dialogs.js`, `DEC-159`):
  - **Guardas estructurales en IDs numéricos de Webpack**: `hhr-continuous-worklist-main.js` y `hhr-medication-units-main.js` verifican la forma estructural antes de envolver IDs fijos (`25587`, `61188`, `39741`, `98207`, `20063`, `40767`, `65672`), rechazando módulos ajenos rotados, emitiendo `webpack_drift` y dejando libre la detección dinámica por firma.
  - **Respaldo semántico para `#menu-appbar`**: la barra de operaciones, `content-prescription-print.js`, `hhr-ficha-patient-bar.js`, `hhr-ficha-loading-stage.js` y `hhr-ficha-dialogs.js` resuelven disparador y menú de cuenta mediante `.MuiAvatar-root` + `aria-haspopup`/`[role="menu"]` si cambia el ID `#menu-appbar`.
  - **Respaldo semántico para pestañas `#encounter-event-tab-*`**: la precarga de pestañas (`hhr-eloisa-chart-warmup-main.js`), la navegación desde chips de barra del paciente (`hhr-ficha-patient-bar.js`), el escenario de carga (`hhr-ficha-loading-stage.js`) y el resguardo de cursor de Alta (`hhr-ficha-discharge-caret-main.js`) respaldan los IDs fijos con `[role="tab"]` y texto normalizado.
  - **Comprobaciones**: nueva suite `webpackGuardsAndSemanticFallbacks.test.js` (`DEC-159`), 9 checks estáticos y suite completa de Vitest.

## 0.48.452

- **Escape jerárquico, trampas/restauración de foco, cierre al cambiar de paciente e indicadores `:focus-visible`** (`centro/hhr-document-preview-runtime.js`, `centro/hhr-center-shell-runtime.js`, `contenido/content-exam-request-print.js`, `ficha/hhr-ficha-reminders.js/.css`, `ficha/hhr-ficha-patient-switcher.js`, `clinico/clinical-checklist-dialog.js`, `ficha/hhr-ficha-care-picker.js`, `centro/hhr-center-primitives.js`, `ficha/hhr-ficha-care-plan.css`, `ficha/hhr-ficha-evolution-authors.css`, `ficha/hhr-ficha-dialogs.css`, `centro/hhr-center-workspace-styles.js`, `centro/hhr-center-styles.js`, `centro/hhr-center-modules-styles.js`, `centro/hhr-ui-styles.js`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-nursing-worklist.css`, `DEC-158`):
  - **Vista previa de Centro HHR**: `Escape` vuelve al panel anterior en vez de cerrar todo Centro HHR, restaurando el foco previo; tras imprimir, el botón pasa a «Imprimir nuevamente» y permite sacar una segunda copia en 1 clic.
  - **Modal de combinación de órdenes de examen**: incorpora `Escape`, foco inicial, trampa de `Tab`, restauración de foco, cierre automático al cambiar de episodio SPA y migración completa de sus 22 colores y 6 tamaños en `px` a tokens `--hhr-ficha-*`.
  - **Modales clínicos y teclado**: Recordatorios desplaza `.hhr-reminder-shelf` sobre `--hhr-pending-room`, añade `aria-labelledby`, `aria-label` en hora, navegación por flechas en el `radiogroup`, restauración de foco y cierre en cambio de episodio; `hhr-ficha-patient-switcher.js` atrapa `Tab` en selector y resguardo de firma; `clinical-checklist-dialog.js` restaura foco y escucha `hhr:fichamedico-locationchange`; `hhr-ficha-care-picker.js` añade navegación por flechas + `tabindex` rotativo en pestañas de categoría; y `requestPageConfirmation` atrapa `Tab` y devuelve el foco.
  - **Indicadores de foco completos**: agrega `&:is(:focus-visible, .Mui-focused)` en menús del Plan y anillos `:focus-visible` faltantes en evoluciones, diálogos, Centro HHR, barra de cuenta y listas.
  - **Comprobaciones**: nueva suite `modalEscapeFocusAndKeyboardNav.test.js` (`DEC-158`), 9 checks estáticos, Vitest completo y capturas Playwright (`capture-center`, `capture-care-plan`, `capture-other-views`).

## 0.48.451

- **Corrección de contraste en hover/botones destructivos, reimpresión de Indicaciones y guardas contra doble clic** (`ficha/hhr-ficha-reminders.css/.js`, `clinico/clinical-checklist.css`, `entrega-enfermeria/nursing-handoff-dialog.css`, `centro/hhr-center-modules-styles.js`, `ficha/hhr-ficha-discharge.css`, `nursing-handoff-editor.html`, `entrega-enfermeria/nursing-handoff-editor.css`, `clinico/clinical-batch-print-runtime.js`, `centro/hhr-hospitalized-documents-center.js`, `ficha/hhr-ficha-free-plan-bar.js`, `plantillas/hhr-nurse-templates-manager.js`, `ficha/hhr-ficha-patient-switcher.js`, `centro/hhr-imaging-center.js`, `DEC-157`):
  - **Contraste en hover y botones destructivos**: corrige el hover ilegible blanco sobre menta (`1,14:1`) en «Guardar» de Recordatorios, pestaña activa de Braden y botones llenos de Entrega de enfermería; estabiliza el hover rojo en el filtro activo «Solo alterados»; restaura rojo sobre blanco en acciones destructivas de Alta y activa `data-hhr-ficha-theme="compact"` junto con estilo destructivo rojo en `#confirm-close` («Cerrar sin guardar») del editor de Entrega.
  - **Reimpresión de Indicaciones y purga de lotes en sesión**: mantiene vivo el lote de Indicaciones durante su TTL de 30 min (actualizando `lastUsedAt` para permitir imprimir más de una copia), agrega `sweepIndicationsBatches` para purgar lotes abandonados en `storage.session` y preserva la lista de pacientes ante error renovando automáticamente el lote vencido al pulsar «Reintentar impresión».
  - **Sin duplicados por doble clic ni acciones mudas**: deshabilita acciones en vuelo en Planificación libre, Plantillas (con confirmación de descarte de cambios sin guardar) y Recordatorios (mostrando errores y protegiendo refrescos fuera de orden); impide recargar al clicar el paciente actual en el selector, muestra aviso con «Reintentar» si falla `‹`/`›` y al reconectar tras error de impresión en Imagenología informa «Conexión restablecida. Puedes imprimir.» respetando el contrato de solo lectura de `HhrReadRecovery`.
  - **Comprobaciones**: nueva suite `hoverDangerReprintAndActionGuards.test.js` (`DEC-157`), `clinicalBatchPrintRuntimeExtension.test.ts` y verificación completa local/CI.

## 0.48.450

- **Contraste WCAG AA y unificación del lenguaje visual sobre tokens clínicos** (`ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-controls.css`, `ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-ficha-care-plan.css`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-discharge.css`, `centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`, `centro/hhr-center-modules-styles.js`, `centro/hhr-lab-request-styles.js`, `centro/hhr-center-primitives.js`, `centro/hhr-operations-bar-runtime.js`, `plantillas/hhr-nurse-templates-styles.js`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-nursing-worklist.css`, `estado/extension-status.css`, `DEC-156`):
  - **4 correcciones de contraste/legibilidad WCAG AA y 1.4.11**: elimina `opacity:.68` en signos vitales rescatados antiguos, sube rangos y etiquetas de tendencias de laboratorio a 11 px (`--hhr-ficha-text-tag`) y tinta `--hhr-ink-500`, corrige metadatos/placeholder/sync en Plantillas con tokens AA (`--hhr-ficha-attention-ink`, `--hhr-ficha-muted`) y reemplaza el punto ámbar `#d8a72e` del popup de estado por `--hhr-ficha-flag`.
  - **Un solo idioma visual en toda la extensión**: retira las sobrescrituras de cascada en `hhr-center-workspace-styles.js` (recuperando escalado «Cómoda» coherente), cierra la excepción `pending` de `hoverVeilTokens.test.js`, cambia «Ver resultados» al ícono de gráfico (`results`), añade `tabular-nums` a las tablas de laboratorio, unifica `.MuiSwitch` (`zoom:.75` y tintes clínicos en toda la ficha) y armoniza botones primarios de guardado en formularios, Alta y Planificación.
  - **Reducción de deuda de estilos literales**: migra a tokens clínicos los mayores focos en `centro/`, `plantillas/`, `listas/` y `estado/`, bajando `scripts/style-literals-baseline.json` de 768 colores y 235 tamaños en `px` a 384 colores (−50 %) y 97 tamaños en `px` (−59 %).
  - **Comprobaciones**: nueva suite `contrastAndVisualCoherence.test.js` (`DEC-156`), `hoverVeilTokens.test.js`, pruebas de tokens/geometría y capturas Playwright (`capture-center`, `capture-care-plan`, `capture-other-views`, `capture-summary`).

## 0.48.449

- **Cierre de fugas de listeners, pausa de heartbeat ocioso del Service Worker y reducción de reflujos** (`ficha/hhr-ficha-free-plan-bar.js`, `ficha/hhr-ficha-free-plan.js`, `ficha/hhr-ficha-discharge.js`, `contenido/content-prescription-print.js`, `salud/health-worker-runtime.js`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-instruments.js`, `DEC-155`):
  - **Cero fugas en turnos largos**: poda automática y auto-limpieza de listeners `window.message` en «Planificación libre» al desmontar el diálogo; los 15 listeners globales de cursor en Alta solo permanecen activos mientras el asistente está montado y se limpian en `dispose`.
  - **Service Worker silencioso sin pestañas abiertas**: pausa la alarma de 60 s (`hhr-health-heartbeat`) y evita sondas cuando no hay pestañas Eloísa/HHR abiertas.
  - **Menos reflujos y consultas redundantes**: diferencia objetivos de `ResizeObserver` (eliminando el doble pase por mutación en la ficha), acota con `attributeFilter` + `requestAnimationFrame` los observadores de Alertas/Entrega, agrupa lecturas `getComputedStyle` antes de escribir atributos en las celdas del Plan y añade enfriamiento de 8 s en recargas por `focus`/`visibilitychange` (manteniendo recarga inmediata tras firmar).
  - **Comprobaciones**: nueva suite `shiftEfficiencyAndLeakHygiene.test.js` (`DEC-155`) y suites relacionadas en verde.

## 0.48.448

- **Resiliencia de red/SW, reinyección de ExaLab, errores visibles con reintento y navegación SPA en Next.js 16 App Router** (`centro/hhr-prescription-content-runtime.js`, `salud/relay-reinjection-runtime.js`, `ficha/hhr-ficha-instruments.js`, `ficha/hhr-ficha-reminders.js`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan-ronda.js`, `centro/hhr-operations-bar-runtime.js`, `contenido/content-prescription-print.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `DEC-154`):
  - **Menos fallos en frío del Service Worker y ExaLab**: amplía el reintento automático a las lecturas/cargas seguras (`LOAD_CENTER_BUNDLE`, evoluciones, censo, indicaciones, estado y documentos) e incluye `content-hhr-exalab.js` y `content-hhr-exalab-auto.js` en la reinyección automática tras actualizar la extensión.
  - **Errores visibles en vez de fallos mudos**: muestra estado y botón «Reintentar» en signos vitales rescatados y recordatorios, estado ocupado/aviso en `Libre`, aviso visible en `Ronda enfermería` y notificación de error en el botón `ON/OFF` si falla el guardado.
  - **Navegación fluida entre pacientes en Next.js 16**: resuelve el `AppRouterContext` desde fibras React (`findNextRouter`) para que `‹`/`›` y `Alt+Shift+P` naveguen por SPA sin recarga fría y conserven la precarga en RAM.
  - **Comprobaciones**: nueva suite `resilienceErrorsAndAppRouterSpa.test.js` (`DEC-154`) y batería completa de verificación.

## 0.48.447

- **Foco seguro en confirmaciones destructivas, fix de `skipPrereqs` y cierre de rezagos MUI 9 / Turbopack** (`centro/hhr-ui.js`, `centro/hhr-center-primitives.js`, `contenido/content-prescription-print.js`, `contratos/shared-text-dom.js`, `ficha/hhr-ficha-chrome.css`, `ficha/hhr-ficha-dialogs.js`, `clinico/clinical-checklist-evolution.js`, `ficha/hhr-ficha-free-plan.js`, `ficha/hhr-ficha-history.css`, `listas/hhr-nursing-worklist.css`, `DEC-153`):
  - **Confirmaciones seguras por teclado**: el popover de «Cerrar sesión» y `requestPageConfirmation` ahora ponen el foco inicial en **Cancelar** (nunca en la acción destructiva) y `requestPageConfirmation` se cancela con `Escape`.
  - **Sin reinyección redundante en fichas**: corrige `HhrSharedTextDom` → `HhrSharedUtils` para activar `skipPrereqs` al cargar `ficha-view` (~29 KB ahorrados por apertura) y agrega respaldo por texto (`Plan de tratamiento`, `Alta`) al precargar pestañas diferidas.
  - **Resiliencia MUI 9 / DatePicker v9**: agrega reconocimiento por trazado SVG (`calendar`, `clock`, `person-add`, `logout`, `edit`) en `#menu-appbar`, nuevas evoluciones y «Planificación libre», y completa el estilado de `.MuiPickersInputBase-sectionsContainer` + `:focus-within` en Historial y Listas de trabajo.
  - **Comprobaciones**: nueva suite `safeFocusAndMui9Resilience.test.js` (`DEC-153`) y batería completa de verificación.

## 0.48.446

- **Recarga automática (`F5`) al activar o desactivar el botón ON/OFF de la barra principal** (`centro/hhr-operations-bar-runtime.js`, `ficha/hhr-ficha-themes.js`, `DEC-152`):
  - **Recarga inmediata y sin carreras de almacenamiento**: al pulsar el interruptor `ON`/`OFF` en la barra principal, `HhrFichaThemes.save()` persiste tanto `chrome.storage.local` como `localStorage` (`hhr-eloisa-original` / caché de tema) antes de ejecutar `location.reload()`, aplicando de una sola vez el cambio entre Vista HHR y Eloísa original tanto en ficha clínica como en listas de trabajo (sin requerir F5 manual).
  - **Comprobaciones**: pruebas actualizadas en `viewSwitch.test.js` (`DEC-152`) y recarga real verificada en Chromium con `smoke-nursing-summary-density.mjs`.

## 0.48.445

- **Botón único ON/OFF en la barra principal para apagar los cambios visuales de la extensión dejando solo la barra principal** (`centro/hhr-operations-bar-runtime.js`, `centro/hhr-ui-styles.js`, `centro/hhr-ui.js`, `contenido/content-prescription-print.js`, `centro/hhr-center-settings.js`, `ficha/hhr-ficha-themes.js`, `manifest.json`, `DEC-151`):
  - **Interruptor ON/OFF en el sector principal de la barra**: agrega un interruptor compacto `ON`/`OFF` (`role="switch"`) junto a los módulos clínicos de la barra superior que apaga o reactiva todos los cambios visuales de la extensión en Eloísa (ficha, listas de trabajo y ejecución de cuidados) **manteniendo la barra principal intacta en el encabezado superior** (`header.MuiAppBar-root`), recordando la densidad previa al volver a encender.
  - **Un solo control en toda la extensión**: elimina el antiguo interruptor flotante de esquina (`centro/hhr-view-switch.js`, que además aparecía antes de iniciar sesión en `/auth/`) y retira la opción duplicada `Desactivado · Eloísa original` del selector de densidad en **Centro HHR → Ajustes** (deshabilitándolo con aviso mientras la vista está apagada desde la barra).
  - **Comprobaciones**: pruebas actualizadas en `viewSwitch.test.js` (`DEC-151`), `centerSettingsAndHomeUi.test.js`, `idleRuntimeHygiene.test.js`, `smoke-nursing-summary-density.mjs`, captura visual `capture-center.mjs` (con verificación de escala tipográfica, tintas y respaldo sin tokens) y batería completa de verificación.

## 0.48.444

- **Selector categorizado con «Más frecuentes» y acceso rápido a «Otro» en el modal «Agregar cuidados»** (`ficha/hhr-ficha-care-picker.js`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan-ronda.js`, `contratos/center-bundle-contract.js`, `DEC-150`):
  - **Apertura directa sin paso repetitivo**: al abrir **«Agregar cuidados»** en Compacto (desde Resumen o Plan de tratamiento), selecciona automáticamente **«Todos los cuidados»** (una sola vez por diálogo, respetando cambios manuales y cediendo el paso durante el botón 1 clic *Ronda enfermería*).
  - **«Más frecuentes» + 7 categorías clínicas + limpieza de duplicados**: construido sobre la auditoría 0-PHI de 90 días (248 episodios), abre en **«Más frecuentes»** (~19 cuidados núcleo que cubren ~90 % de las indicaciones + `Otro`), agrupa los 217 cuidados en *Higiene y confort*, *Seguridad y caídas*, *Piel y LPP*, *Signos y controles*, *Dispositivos y sondas*, *Alimentación y fármacos*, *Obstetricia* y *Todos*, y suprime en las categorías los IDs duplicados redundantes sin tocar los nodos de React.
  - **Accesos rápidos y búsqueda global**: incorpora los botones **`+ Otro (texto libre)`** (marca `Otro` y enfoca su cuadro de texto) y **`N seleccionados`** (para revisar lo marcado entre categorías); al escribir en «Buscar cuidado» busca siempre sobre los 217 cuidados completos, y revierte íntegro en **«Eloísa original»**.
  - **Comprobaciones**: nueva suite `fichaCarePicker.test.js` (`DEC-150`), `deferredFichaBundlesWorker.test.ts`, `worklistMui9PatientAndRondaOneClick.test.js` y batería completa de verificación.

## 0.48.443

- **Plan de tratamiento («Libre» junto a «Estándar» y «Única» en el menú `⋮`), esquemas personalizados compartidos en «Planificación libre» y columna «Actividad» en una línea en Gestión de cuidados** (`ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan-ronda.js`, `ficha/hhr-ficha-care-plan.css`, `ficha/hhr-ficha-free-plan.js`, `ficha/hhr-ficha-free-plan-bar.js`, `ficha/hhr-ficha-free-plan-presets.js`, `plantillas/nurse-templates-firebase.js`, `plantillas/nurse-templates-runtime.js`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-nursing-worklist.js`, `DEC-149`):
  - **Intercambio «Única» ↔ «Libre» en Plan de tratamiento**: oculta «Única» de la barra de herramientas, promueve **Libre** junto a **Estándar** (abriendo silenciosamente el diálogo *Planificación libre* en 1 clic) y traslada **Planificación única** al menú `⋮` (retirando la entrada duplicada de *Planificación libre*); totalmente reversible en «Eloísa original».
  - **Esquemas personalizados compartidos para todos los usuarios en «Planificación libre»**: retira el botón fijo «Ronda enfermería (10 d)» del diálogo *Planificación libre* (manteniendo intacto el botón 1 clic «Ronda enfermería» en Programación de cuidados) y permite guardar, editar, aplicar en 1 clic y eliminar esquemas comunes (0-PHI, con nombre opcional y soporte de autoría futura) sincronizados en Firestore (`shared_free_plan_presets` con la cuenta HHR) y cacheados localmente.
  - **Columna «Actividad» en una sola línea en Gestión de cuidados**: reduce el texto de cada fila de `Actividad` al tamaño compacto `--hhr-ficha-text-tag` (11 px) con `white-space: nowrap` y ancho ajustado (`width: 1%`) para que `Última atención 1 h` / `Última novedad 0 h` no salten a dos líneas.
  - **Comprobaciones**: nueva suite `carePlanLibreSharedPresetsAndActivity.test.js` (`DEC-149`), pruebas actualizadas en `fichaCarePlan.test.js`, `fichaFreePlan.test.js`, `roundTabPreserveAndCustomPreset.test.js`, `worklistMui9PatientAndRondaOneClick.test.js` y `deferredFichaBundlesWorker.test.ts`, captura visual `capture-care-plan.mjs` y medición real en Chromium.

## 0.48.442

- **Egresados históricos vía Gestión de Camas en la estadística 0-PHI de cuidados de Plan de tratamiento** (`clinico/care-usage-audit-runtime.js`, `centro/hhr-center-settings.js`, `centro/hhr-center-workspace-styles.js`, `contratos/message-contract.js`, `background.js`, `DEC-148`):
  - **Resolución automática en RAM de altas administrativas**: en **Centro HHR → Ajustes → Ficha clínica**, agrega un selector de período junto a **«Exportar Excel (0-PHI)»** (*Últimos 30 días*, *Mes anterior completo*, *Últimos 60 días*, *Últimos 90 días* y *Solo actuales*). Cuando Gestión de Camas está conectada, el service worker lee `Lista_Pacientes_Alta_Administrativa_Rango_Fecha.xls` del rango elegido, resuelve cada `RUN` deduplicado a sus `encounterId` del período mediante `GET /facility/{facId}/encounter` (respetando ID-01 para pasaportes y cortando al primer tipo con coincidencia), suma sus cuidados a la cohorte `Egresados` y descarta todos los identificadores personales sin escribirlos en el Excel.
  - **Degradación clara sin Gestión de Camas**: si Gestión de Camas no está abierta, continúa exportando los hospitalizados actuales e informa en el estado y en la hoja `Resumen` (`Período de egresados` y `Fuente de egresados históricos`) cómo incluir los egresados.
  - **Comprobaciones**: nuevas pruebas en `careUsageAuditRuntime.test.js` (`DEC-148`, verificando ventanas de período, resolución RUN/pasaporte, filtrado por fecha, degradación sin Gestión de Camas y aserción estricta 0-PHI sobre el `.xlsx`), `centerSettingsAndHomeUi.test.js`, `messageContractExtension.test.ts` y batería completa de verificación.

## 0.48.441

- **Exportación Excel 0-PHI de frecuencia real de cuidados de Plan de tratamiento** (`clinico/care-usage-audit-runtime.js`, `documentos/offscreen-document-worker.js`, `documentos/offscreen-document-client.js`, `contratos/message-contract.js`, `salud/worker-routes.js`, `background.js`, `centro/hhr-center-settings.js`, `contracts/extension-contracts.d.ts`, `DEC-147`):
  - **Auditoría 0-PHI de activos + egresados en un clic**: agrega en **Centro HHR → Ajustes → Ficha clínica** el botón **«Exportar Excel (0-PHI)»** que lee en modo solo lectura el catálogo de cuidados (`GET /api/carePlan/careOfHealthcarePractitioner/getAll`), los episodios hospitalizados actuales (`filterType=3` + listas de enfermería) y los egresados históricos más recientes (`filterType=2`, tope de 400), consultando `GET /api/carePlanAssignedCare/{id}?page=0&limit=1&showAll=true` con concurrencia acotada y tolerancia a fallos parciales.
  - **Libro Excel de 4 hojas sin datos personales**: extiende el worker offscreen con SheetJS (`op: 'write-workbook'` / `buildWorkbook`) para generar un `.xlsx` descargable con **`Ranking cuidados`**, **`Duplicados catálogo`** (comparando los IDs repetidos del catálogo de 217 cuidados), **`Usos de Otro (999)`** (redactando RUN y secuencias numéricas de ≥ 6 dígitos en `otherText`) y **`Resumen`**, sin incluir nombres, RUN, camas ni `encounterId`.
  - **Comprobaciones**: nueva suite `careUsageAuditRuntime.test.js` (`DEC-147`) con validación real del `.xlsx` generado (incluyendo aserción estricta 0-PHI), pruebas ampliadas en `offscreenDocumentPipelineExtension.test.ts`, `messageContractExtension.test.ts`, `workerRoutesTableExtension.test.ts` y `centerSettingsAndHomeUi.test.js`, y batería completa de verificación.

## 0.48.440

- **Corrección del botón 1 clic «Ronda enfermería» al crear el cuidado «Otro» en Eloísa real** (`ficha/hhr-ficha-care-plan.js`, `DEC-146`):
  - **Detección exacta del modal «Agregar cuidados» en React JSX**: `findAddCareDialog` identifica el diálogo por su encabezado (`#form-dialog-title`, `.MuiDialogTitle-root`, `h1–h6`) en lugar de `\b` sobre `el.textContent`, que fallaba en Eloísa real porque React concatena nodos sin espacios (`Agregar cuidadosGrupo de cuidados…`) dejando el modal abierto y vacío.
  - **Apertura y espera confiable del selector MUI 9 «Grupo de cuidados»**: `openComboListbox` despacha `mousedown` + `mouseup` sobre el combobox (consumiendo el listener global de MUI 9 sin cerrar la lista), incorpora respaldo por teclado `ArrowDown` y reabre el menú mientras la carga SWR de «Todos los cuidados» responde en red lenta.
  - **Estabilidad de selección y refresco**: `findOtroCheckbox` prioriza `.MuiCheckbox-root + label`, se amplían los márgenes para evitar doble clic en SpeedDial o paginación prematura tras guardar, y `refresh()` ya no aborta la ejecución activa mientras «Agregar cuidados» o «Planificación libre» estén abiertos.
  - **Comprobaciones**: nuevas pruebas de regresión en `worklistMui9PatientAndRondaOneClick.test.js` (`DEC-146`), verificación en Chromium real con React 19, `capture-care-plan.mjs`, todos los checks estáticos y Vitest completo.

## 0.48.439

- **Navegación de ronda preservando la pestaña activa y acceso en 1 clic al esquema personalizado de «Planificación libre»** (`ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-free-plan.js`, `DEC-145`):
  - **Pestaña conservada entre camas (`< >`, `Alt+Shift+←/→` y selector de paciente)**: guarda temporalmente en `sessionStorage` (0 PHI, 15 s) la pestaña activa de la ficha (*Plan de tratamiento*, *Antecedentes*, *Historial*, *Alta*) al avanzar o retroceder de paciente y la reabre automáticamente en el episodio siguiente; se cancela de inmediato si el profesional pulsa manualmente otra pestaña.
  - **Botón directo para tu esquema personalizado en «Planificación libre»**: si guardaste un esquema propio distinto a *Ronda enfermería (10 d)*, aparece como botón en 1 clic junto al preset principal sin necesidad de abrir el panel «Personalizar».
  - **Comprobaciones**: nueva suite `roundTabPreserveAndCustomPreset.test.js` (`DEC-145`), `fichaPatientSwitcher.test.js`, `fichaFreePlan.test.js`, `worklistMui9PatientAndRondaOneClick.test.js` y todos los checks estáticos y de paquete.

## 0.48.438

- **Diagnóstico claro de caídas de Eloísa (`5xx`/timeout vs sin red local vs sesión vencida) y resguardo de borradores ante fallo de guardado** (`fichamedico/inject-fichamedico.js`, `fichamedico/fichamedico-read-resilience.js`, `salud/hhr-connection-action-model.js`, `salud/hhr-connection-repair-controls.js`, `salud/hhr-connection-presentation.js`, `ficha/hhr-ficha-drafts.js`, `DEC-144`):
  - **Diagnóstico diferenciado en Conexiones y menú de cuenta**: distingue `server_unavailable` (HTTP `5xx` o tiempo de espera agotado en Eloísa → *«Servidor de Eloísa sin respuesta»*) y `network_offline` (`navigator.onLine === false` → *«Sin conexión a red local»*) de `session_expired` (`401/403`), evitando borrar la sesión o pedir falsamente un nuevo inicio de sesión cuando el problema es el servidor de Rayen o la red del equipo.
  - **Resguardo automático de borradores ante error al guardar**: si aparece una alerta de error o se pierde la red (`offline`) mientras hay texto abierto o recién enviado en Evolución, Enmienda, Interconsulta, Cirugía o Entrega de turno, re-persiste el texto en el borrador local y ofrece un aviso inmediato con botón **Copiar texto**.
  - **Comprobaciones**: nueva suite `outageDiagnosisAndDraftSafety.test.js` (`DEC-144`), `fichaMemory.test.js`, pruebas de conexiones y todos los checks estáticos y de paquete.

## 0.48.437

- **Tendencias automáticas con delta respecto al control previo en Laboratorio SysLab** (`syslab/lab-viewer.js`, `centro/hhr-lab-analysis-view.js`, `centro/hhr-center-modules-styles.js`, `DEC-143`):
  - **Cálculo cronológico por muestra sin cruces**: `buildAnalysis` calcula `finding.delta` (`previousResult`, `change`, `pct`, `direction`) comparando cada medición numérica con el control previo del mismo analito y muestra (sin cruzar sangre con orina o LCR).
  - **Indicadores visuales en Comparación y Tendencias**: muestra una insignia compacta de variación (`-1,8`, `-84`, `+1`) junto a cada valor comparado (con el control previo en tooltip) y el desplazamiento neto (`11,2 → 9,4 (-1,8)`) en la cabecera de cada gráfico de Tendencias.
  - **Nuevo modo de copiado «Evolución (→)»**: junto a «Solo alterados» y «Analitos clave», copia en una sola línea la progresión clínica (`Evolución Lab (08/12 → 09/12): Hb 11,2↓ → 9,4↓ (-1,8), PCR 142↑ → 58↑ (-84), …`) lista para pegar en evolución, manteniendo intactos los modos previos.
  - **Comprobaciones**: nueva suite `labAutomaticTrends.test.js` (`DEC-143`), `labAnalysisViewUi.test.js`, `eloisaLabViewerExtension.test.ts` y todos los checks estáticos y de paquete.

## 0.48.436

- **Barrido final de íconos Material en MUI 9, enfoque de pestaña existente al abrir páginas e «Impresión de Indicaciones médicas» también en Lista de trabajo médico** (`contratos/shared-text-dom.js`, `contracts/extension-contracts.d.ts`, `ficha/hhr-ficha-care-plan.js/.css`, `ficha/hhr-ficha-discharge.js/.css`, `ficha/hhr-ficha-dialogs.js/.css`, `ficha/hhr-ficha-reading-labels.js/.css`, `ficha/hhr-ficha-controls.css`, `ficha/hhr-ficha-summary-density.js`, `ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-evolution-authors.js`, `centro/hhr-operations-bar-runtime.js`, `contratos/message-contract.js`, `salud/connection-repair-runtime.js`, `salud/worker-routes.js`, `centro/hhr-ui.js`, `salud/hhr-connection-center-runtime.js`, `centro/hhr-discharge-actions-runtime.js`, `DEC-142`):
  - **Reconocimiento compartido de íconos SVG sin `data-testid` (`HhrSharedUtils.materialIconKind`)**: reconoce por trazado SVG `<path>` (respaldando `data-testid` legado) los íconos de edición, eliminación, `⋮`, impresión, archivo, suspensión, notas, persona, cierre, flecha y advertencia/No reanimación en Plan de tratamiento, Alta, Diálogos, Resumen y barra verde.
  - **Sin pestañas duplicadas al pulsar «Abrir página ↗»**: agrega la ruta segura `OPEN_PAGE_REQUEST` (lista blanca de Ficha Hospitalizados, Gestión de Camas y HHR Hospitalizados) que enfoca la pestaña existente si ya está abierta en Chrome y solo crea una nueva si realmente está cerrada.
  - **Paridad en Lista de trabajo médico**: habilita también **Impresión de Indicaciones médicas** (PDF unificado en orden clínico de camas con nombre `Indicaciones médicas DD-MM-YYYY HH-MM.pdf`) en el menú `🖨 ▾` de Lista de trabajo médico.
  - **Comprobaciones**: nueva suite `mui9IconsFocusTabAndMedicalIndications.test.js` (`DEC-142`) y batería completa de checks estáticos, Vitest y Playwright.

## 0.48.435

- **«Otro (Ronda de enfermería)» en Programación de cuidados y contención/ampliación de la columna de fármacos en Programación de medicamentos** (`ficha/hhr-plan-page-size-main.js`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan.css`, `DEC-141`):
  - **Descripción visible junto a «Otro» en Programación de cuidados**: lee pasivamente `otherText` (con respaldo en `notes`) desde las respuestas nativas `GET /api/carePlanAssignedCare/{encId}` —sin peticiones extra— y, al agregar ronda o al cargar el plan, muestra **`Otro (Ronda de enfermería)`** (o la descripción correspondiente para otros cuidados «Otro», activos o finalizados) mediante `data-hhr-plan-other-detail` y `::after`, sin alterar los nodos de texto de React y revirtiendo íntegro en **«Eloísa original»**.
  - **Indicaciones de fármacos contenidas en su columna y columna más amplia**: anula los anchos fijos de `600 / 500 / 400 px` y `display: inline-flex` del componente de posología expandible de Eloísa dentro de `[data-hhr-plan-indication="cell"]`, permite el salto limpio de etiquetas (`SOS`, `Externo`, `ANTIMIC`, `TACO`) y amplía la columna **Indicación** de **Programación de medicamentos** (`clamp(16rem, 23cqi, 21rem)`) para que todo el texto calce sin desbordar sobre las horas programadas.
  - **Comprobaciones**: nuevas pruebas en `planPageSize.test.js`, `worklistMui9PatientAndRondaOneClick.test.js` y `capture-care-plan.mjs` (verificando 0 px de desborde con cajas de `600 px` y alineación con 14 horas), todos los checks estáticos y Vitest completo.

## 0.48.434

- **Accesos para abrir páginas cerradas, edad RN sin minutos, retiro de «Nombre Social» e impresión unificada de indicaciones médicas** (`centro/hhr-operations-bar-runtime.js`, `salud/hhr-connection-presentation.js`, `salud/hhr-connection-center-runtime.js`, `centro/hhr-ui-styles.js`, `centro/hhr-center-modules-styles.js`, `centro/hhr-ui.js`, `listas/hhr-worklist-print-column.js`, `ficha/hhr-ficha-patient-bar.css/.js`, `centro/hhr-discharge-actions-runtime.js`, `contenido/content-prescription-print.js`, `centro/prescription-print.js`, `documentos/pdf-print.js`, `documentos/offscreen-document-client.js`, `documentos/offscreen-document-worker.js`, `documentos/print-pdf.js`, `clinico/clinical-report-runtime.js`, `clinico/clinical-batch-print-runtime.js`, `salud/worker-routes.js`, `DEC-140`):
  - **Botón/hipervínculo para abrir páginas cerradas**: muestra enlaces directos (`Abrir Ficha Hospitalizados ↗`, `Abrir Gestión de Camas ↗`, `Abrir HHR Hospitalizados ↗`) debajo de **Conexiones HHR** en el menú de cuenta cuando alguna página está cerrada o pendiente, además del acceso `Abrir página ↗` en cada tarjeta desconectada del módulo **Conexiones**.
  - **Edad de recién nacidos sin minutos**: en la columna **Edad** de **Lista de trabajo médico** (y respaldo en barra de ficha) suprime los minutos de vida en RN `< 24 h` (`5 Horas 37 min.` → `5 h`, `0 Horas 42 min.` → `< 1 h`).
  - **«Nombre Social» oculto en ficha médica (Lista de trabajo médico y Gestión de cuidados)**: corrige la especificidad de la regla flex de `.MuiStack-root:first-child > .MuiStack-root` en `ficha/hhr-ficha-patient-bar.css` que anulaba `display:none` en `[data-hhr-bar-social-name]`, ocultando por completo `Nombre Social : ...` en la barra verde de ambas vistas y en listas de trabajo.
  - **«Impresión de Indicaciones médicas» unificada en Gestión de cuidados**: agrega la opción en el menú de impresión (`🖨 ▾`) de **Gestión de cuidados** para reunir y unir en un único PDF las indicaciones médicas de todos los pacientes hospitalizados (en orden clínico de camas), con título `/Title` y nombre predeterminado `Indicaciones médicas DD-MM-YYYY HH-MM.pdf` en hora local de Rapa Nui (`Pacific/Easter`).
  - **Comprobaciones**: nueva suite en `worklistIndicationsSocialAgeLinks.test.js` (`DEC-140`), verificación real en Chromium de `display:none` sobre «Nombre Social» y enlaces de páginas cerradas, y batería completa de checks, Vitest y Playwright.

## 0.48.433

- **Lista de trabajo MUI 9 («Paciente», chip «Nuevo» y alineación RUN/Pasaporte) + «Ronda enfermería» en 1 clic con carga confiable de fechas/horas en `@mui/x-date-pickers` v9** (`listas/hhr-worklist-print-column.js`, `listas/hhr-native-worklist-presentation.js`, `ficha/hhr-ficha-free-plan.js`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan.css`, `DEC-139`):
  - **Columna «Paciente» más amplia, chip «Nuevo» independiente y RUN/Pasaporte alineados**: reconoce los nombres en negrita movidos a `sx: { fontWeight: 'bold' | '700' }` en MUI 9 (limpiando espacios sueltos junto al chip «Nuevo»), amplía la columna «Paciente» en escritorio (`clamp(16.5rem, 22vw, 22rem)` sin partir palabras por la mitad), fija el tamaño compacto e independiente de la etiqueta «Nuevo» (`18 px`, `align-self: center; flex: none`) y alinea tanto RUN como Pasaporte / Número de Identificación con el inicio del nombre del paciente.
  - **Fechas y horas correctas en «Planificación libre» (`@mui/x-date-pickers` v9)**: activa cada `spinbutton` con `mousedown` + `focus` y usa pegado atómico (`paste` de fecha/hora completa o por sección) y respaldo de un solo evento sin doble tipeo, corrigiendo el llenado inválido (`09/02/0006` y `hh:00`), acotando la fecha inicial a hoy y conservando el respaldo por selector emergente de reloj.
  - **Botón de 1 clic «Ronda enfermería» en «Programación de cuidados»**: aparece en el encabezado de la tarjeta (sin selección) o justo al lado de «Planificación estándar» (con fila seleccionada) sin duplicarse; agrega automáticamente «Otro · RONDA DE ENFERMERÍA» si aún no existe, selecciona la fila (incluyendo tablas paginadas), abre `⋮ → Planificación libre` y precarga los 10 días (`10:00`, `17:00`, `01:00`, `03:00`) dejando listo el formulario para que el profesional solo revise y pulse **«Listo»**. Revierte íntegro en **«Eloísa original»**.
  - **Comprobaciones**: nuevas pruebas en `worklistMui9PatientAndRondaOneClick.test.js`, verificación directa en Chromium sobre pickers `@mui/x-date-pickers` v9 (`38/38` horarios válidos sin errores) y batería completa de checks, Vitest y Playwright (`capture-medical-worklist`, `capture-care-plan`, `capture-real-structure`).

## 0.48.432

- **Barra superior compacta de una sola fila en Balance hídrico** (`ficha/hhr-ficha-themes.css`, `DEC-138`):
  - **Una sola barra de ~45 px en escritorio (`>= 70 rem` de ancho de tarjeta)**: reúne en una única franja el título **Balance hídrico**, los filtros («Tipo de Registro», «Item», fechas y «Filtrar») y el bloque derecho (**Balance Hídrico Indicado** + imprimir), recortando a menos de la mitad la altura previa de ~92 px.
  - **Sin huecos muertos ni desalineación**: retira anchos fijos y márgenes residuales de los wrappers `.MuiBox-root` entre los selectores de fecha y «Filtrar», conserva el espacio fecha-hora (`white-space:pre` en `.MuiPickersInputBase-sectionAfter`) y mantiene un repliegue limpio de dos filas ceñidas (~72 px) en pantallas más angostas.
  - **Comprobaciones**: prueba en `eloisaMui9PolishAndVitalsRescue.test.js`, inspección visual directa en Chromium a 1440 / 1280 / 1100 px (45 px en escritorio sin recortes y 72 px en repliegue angosto) y batería completa de checks, Vitest y Playwright.

## 0.48.431

- **Selectores de fecha/hora `@mui/x-date-pickers` v9 unificados en Balance hídrico y vistas de ficha** (`ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-chrome.css`, `ficha/hhr-ficha-views.css`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-care-plan.css`, `ficha/hhr-ficha-discharge.css`, `ficha/hhr-ficha-reading-labels.js`, `DEC-137`):
  - **Balance hídrico**: aplica la misma altura compacta (`var(--hhr-ficha-control)`), tipografía (`13 px` con `tabular-nums`), radio (`6 px`), color de borde, foco e ícono de calendario a los dos selectores de fecha/hora (`.MuiPickersInputBase-root`, `.MuiPickersOutlinedInput-notchedOutline`, `.MuiPickersInputBase-sectionsContainer`) para que alineen al píxel con «Tipo de Registro», «Item» y el botón «Filtrar».
  - **Paridad en toda la ficha**: extiende los estilos duales `.MuiPickers*` al foco global, Alta, Ejecución de cuidados, Plan de tratamiento y diálogos nativos, y protege `fieldset.MuiPickersOutlinedInput-notchedOutline[aria-hidden=true]` en el limpiador de etiquetas.
  - **Comprobaciones**: nueva prueba en `eloisaMui9PolishAndVitalsRescue.test.js`, verificación geométrica en Chromium sobre el DOM real de Balance hídrico MUI 9 (los 5 controles alineados a 28 px de altura y 6 px de radio) y batería completa de checks, Vitest y Playwright.

## 0.48.430

- **Ajustes finos post-migración MUI 9 en Resumen: Evolución (`⋮`), alineación de «Sin datos» y rescate de Signos vitales** (`ficha/hhr-ficha-evolution-authors.js/.css`, `ficha/hhr-ficha-reading-labels.js/.css`, `ficha/hhr-ficha-controls.css`, `ficha/hhr-ficha-care-plan.js`, `clinico/clinical-checklist-evolution.js`, `ficha/hhr-ficha-round-layout.css`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-native-ficha-presentation.js`, `ficha/ficha-evolution-notes.js`, `ficha/hhr-ficha-instruments.js`, `ficha/hhr-ficha-reading-surfaces.js`, `plantillas/hhr-nurse-templates-fields.js`, `contratos/message-contract.js`, `DEC-136`):
  - **«Enmendar» y «Ver enmendados» de vuelta en el menú `⋮` superior derecho de Evolución**: añade reconocimiento por trazado SVG Material y `aria-label` (para `MoreVert`, `LocalPrintshop`, `Archive`, `Cancel` y `SpeakerNotes`) luego de que MUI 9 / Turbopack retirara los `data-testid` de los SVG. Oculta los botones de enmienda del cuerpo de la nota, colapsa su fila vacía (`data-hhr-evo-tucked-row`) y los inyecta en el menú `⋮` junto a «Imprimir evolución» y «Recordatorio…».
  - **Alineación uniforme y contraste en «Sin datos»**: excluye `#vitalSignEntryForm` vacío del relleno reservado a tarjetas activas, elimina el desfase de línea base entre títulos, solicitudes vacías («Exámenes», «Cirugía») y puntos separadores (`display:flex; align-items:center` en `status-card` y `.MuiCardHeader-content`), y corrige el color del interruptor de «Mostrar suspendidos» en **Producto no farmacológico** (`var(--hhr-ficha-ink-soft)` en `.MuiSwitch-switchBase`) para que sea visible sobre fondo claro.
  - **Rescate de Signos vitales cuando la tarjeta nativa viene vacía**: al leer los últimos 14 días del historial (`includeVitals: true`), proyecta los últimos signos vitales por parámetro desde `vitalSignObsResume` / `evaluationInstrumentsResume` (con respaldo automático al endpoint `VITAL_SIGNS` solo si el historial no devuelve signos), calcula PAM, los muestra dentro de `#vitalSignEntryForm` vacío y promueve la tarjeta a la banda `[data-hhr-round="vitals"]` y a las plantillas de enfermería. Cede automáticamente si Eloísa vuelve a mostrar signos nativos y revierte íntegro en **«Eloísa original»**.
  - **Comprobaciones**: nuevas pruebas unitarias en `eloisaMui9PolishAndVitalsRescue.test.js`, validación directa en Chromium contra un volcado saneado de Resumen MUI 9 (0 px de desfase en los 12 ítems de «Sin datos», traslado completo al menú `⋮` y promoción de signos rescatados) y batería completa de checks, Vitest y Playwright.

## 0.48.429

- **Compatibilidad completa con la actualización de Eloísa a Next.js 16.3.4 (Turbopack) + `@mui/material` 9.4.0 + `@mui/x-date-pickers` 9.13.0** (`ficha/hhr-ficha-*.js/.css`, `ficha/hhr-eloisa-sections.js`, `plantillas/hhr-nurse-templates-fields.js`, `listas/hhr-continuous-worklist-main.js`, `listas/hhr-nursing-worklist.js`, `ficha/hhr-medication-units-main.js`, `DEC-135`):
  - **Restauración del Resumen clínico y demás vistas de ficha en MUI 9 Grid v2**: sustituye `.MuiGrid-item` por selector dual compatible con Grid v1 y v2 (`.MuiGrid-item,.MuiGrid-root:not(.MuiGrid-container)`), evitando que **Diagnóstico** y las tarjetas pares colapsen a 1/12 de ancho, volviendo a ocultar la barra superior de enlaces de sección (`data-hhr-round-rail`) y manteniendo intactos Historial, Alta y Ejecución de cuidados.
  - **Reportes del día (`⋮`), DatePicker v9 e IDs renombrados**: soporta `.MuiPickersTextField-root` / `.MuiPickersInputBase-root` (`spinbutton`) y `div.MuiDivider-vertical` de MUI 9 en el menú **Informes del día**, además de reconocer `#vitalSignEntryForm`, `#physicalExamEntryForm` («Exámenes Físicos») y `#physicalExamEntryNurseForm` («Exámenes Físicos Enfermera») junto a los IDs previos para la banda de signos vitales, plantillas de enfermería y el plegado en «Sin datos».
  - **Listas continuas en una sola página y unidades de fármacos en Turbopack**: intercepta `globalThis.TURBOPACK` (tanto la cola inicial `Array` como el `{ push }` del runtime tras el arranque) y los factories `(ctx, mod, exp)` con `ctx.i` / `ctx.r` / `ctx.c.namespaceObject` / `ctx.M`, devolviendo las listas médicas y de enfermería sin paginación de 10 filas, la columna de impresión, el orden por cama/estadía y el resaltado de dosis en fármacos sin perder compatibilidad con Webpack.
  - **Comprobaciones**: nuevas pruebas unitarias en `eloisaMui9TurbopackCompat.test.js`, validación directa en Chromium contra un volcado saneado de Resumen MUI 9 y contra los chunks reales de Turbopack, y suite completa de checks y Playwright.

## 0.48.428

- **Programación rápida en «Planificación libre» (opción Otro) de Plan de tratamiento** (`ficha/hhr-ficha-free-plan.js`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan.css`, `contratos/center-bundle-contract.js`, `AGENTS.md`, `DEC-134`):
  - **Botón directo «Ronda enfermería (10 d)»**: al abrir el modal **Planificación libre**, muestra una barra compacta fija bajo el título (fuera del `<form>` nativo) que agrega las filas necesarias, rellena 10 días con los horarios `10:00`, `17:00`, `01:00` y `03:00` siguiendo el ciclo clínico día→madrugada en `Pacific/Easter` (omitiendo por defecto las horas ya pasadas del día en curso) y completa **Observación** con `RONDA DE ENFERMERÍA`.
  - **Desplegable «Personalizar» y control total**: permite ajustar días (1–30), horarios (24 h o 12 h `am/pm`), observación y si se omiten horas ya pasadas hoy, guardando la última configuración personalizada en el perfil. Incluye botón **«Detener»** en curso, avisa con recuento real si Eloísa impone un tope de filas o falla un campo, y **nunca pulsa «Listo» automáticamente** para que el clínico revise y confirme.
  - **Compatibilidad de campos MUI y reversión íntegra**: soporta entradas de texto MUI (24 h y 12 h `a. m. / p. m.`), secciones accesibles `spinbutton`, inputs nativos y respaldo con el reloj emergente; se retira por completo en **«Eloísa original»**. También se ajusta la pauta de `AGENTS.md` para permitir inyección acotada e idempotente de controles cuando una función lo requiera.
  - **Comprobaciones**: nuevas pruebas unitarias y de integración en `fichaFreePlan.test.js`, actualización del paquete diferido en `deferredFichaBundlesWorker.test.ts` y `centerLazyBundleExtension.test.ts`, y validación interactiva y visual en Chromium dentro de `capture-care-plan.mjs`.

## 0.48.427

- **Limpieza puntual del Resumen clínico: Alertas, Signos vitales y Evolución** (`ficha/hhr-ficha-news.js`, `ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-ficha-vital-strip.js`, `clinico/clinical-checklist-evolution.js`, `ficha/hhr-ficha-evolution-authors.css`, `DEC-133`):
  - **Sin puntos verdes transitorios en Alertas ni Observaciones de entrega de turno**: se retira `#alertEntrySection` del marcado transitorio `data-hhr-new` y su regla CSS `::before`, eliminando el punto verde que se superponía sobre el inicio del texto de cada fila y desaparecía al pasar el puntero.
  - **Tamaño y formato uniforme para «Peso» y el resto de variables de Signos vitales**: se amplía el catálogo de `HhrFichaVitalStrip` con **Peso**, **Talla**, **IMC**, superficie corporal, perímetros (cefálico, abdominal/cintura, torácico, braquial), temperaturas (rectal, timpánica, oral, central, frontal/cutánea/infrarroja, esofágica, vesical, incubadora), oxigenación y ventilación (`FiO₂`, saturación pre/postductal, capnografía/`EtCO₂`, `PEEP`, flujometría, Score de Tal), hemodinamia y perfusión (pulso, `PAS`/`PAD`/`PAM`, `PVC`/`PIC`/`PPC`/`PIA`, llene capilar), metabólico (glicemia, cetonemia, lactato, Hb capilar), dolor/sedación/alertas (`Dolor`/`ENA`/`FLACC`/`NIPS`/`CHEOPS`/`PAINAD`/`BPS`/`CPOT`, `RASS`/`SAS`/`Ramsay`, `NEWS`/`NEWS2`/`PEWS`/`MEWS`, pupilas), obstetricia/neonatología (`LCF`/`FCF`, `DU`, `AU`, `Apgar`, bilirrubina transcutánea) y eliminación/balance (`Diuresis`, `Balance hídrico`). Todas conservan su rótulo nativo, adoptan el mismo tamaño de cifra (`15 px`, peso `600`, `tabular-nums`), normalizan su antigüedad (`hace X h`) y participan en la deduplicación de antigüedad compartida del encabezado, sin alterar la barra de tabla ni tarjetas no clínicas.
  - **Sin botón de hoja con ticket en la tarjeta Evolución**: `.hhr-checklist-trigger` deja de montarse sobre la tarjeta de lectura **Evolución** (evitando el botón suelto encima de las notas apiladas) y aparece solo cuando hay un editor activo (diálogo nativo de evolución/valoración o campo editable en línea), conservando además el acceso directo desde **Instrumentos de evaluación → «Aplicar»** (`DEC-033`). Revierte íntegro en **«Eloísa original»**.
  - **Comprobaciones**: nuevas pruebas en `fichaMemory.test.js`, `fichaMedicalVitalCards.test.js` y `clinicalChecklistExtension.test.js`, además de aserciones actualizadas en `capture-admission-round.mjs` y `smoke-clinical-checklists.mjs`.

## 0.48.426

- **Ajuste fino visual y responsivo de la barra verde del paciente** (`ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-patient-switcher.css`, `DEC-132`):
  - **Separación real entre campana y cápsula HHR**: el selector del encabezado se acota bajo `#menu-app-bar-element` para imponerse al `gap: 8 px` de `hhr-ficha-chrome.css` y mantener `16 px` (`14 px` en `<= 1280 px`) con la divisoria de `1 px` centrada y aire limpio incluso con notificaciones activas.
  - **Sin colisión de íconos en portátiles (`1180–1280 px`)**: se ciñe el ritmo en `<= 1280 px` (`4 px` entre campos y herramientas, `12 px` de margen lateral) y se adelanta el salto flexible de `900 px` a `1120 px`, evitando que Gestor documental y Notificaciones se superpongan cuando coinciden las 3 píldoras clínicas.
  - **Contadores y peso óptico unificados**: los tres contadores de herramientas (Aislamiento, Gestor documental y Notificaciones) comparten exactamente la misma esquina (`16 px`, `top: 0`, `right: -1 px` sobre la caja de `32 px`) y «Ver más información» adopta un chevrón dentro de círculo (`17 × 17 px`, trazo `1,8`) del mismo peso visual que escudo, carpeta y campana.
  - **Tipografía y móvil más limpios**: subrayado punteado más sutil en nombre y RUN (`1 px`, `4 px` de separación, `42 %` en reposo), compensación óptica de `-2 px` en el ícono de sexo para alinearlo con el primer dígito del RUN, mayor especificidad en `[data-hhr-round-nav-host]` y salto limpio en móvil (`<= 600 px`) manteniendo el ícono de sexo junto al nombre. Revierte íntegro en **«Eloísa original»**.
  - **Comprobaciones**: `capture-real-structure.mjs` suma verificación geométrica a `1180 px`, separación mínima sin colisión entre las 4 herramientas y holgura real entre la campana y la cuenta/cápsula.

## 0.48.425

- **Simetría, alineación óptica y orden de la barra verde del paciente** (`ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-patient-switcher.css`, `DEC-131`):
  - **Sin ícono DNR nativo duplicado ni salto de «No reanimación» entre herramientas**: solo los bloques reales de metadatos clínicos previos a las herramientas se marcan con `data-hhr-bar-meta` y proyectan sus ítems en la fila 2. Así el contenedor `MuiStack` del triángulo nativo de «No reanimación» entre Aislamiento y Gestor documental ya no vence a `display: none` ni secuestra el anclaje de las píldoras clínicas; «No reanimación» queda siempre en la fila 2 junto a RUN · Cama · FI · Días, nunca en medio de los íconos derechos.
  - **Alineación y simetría de fila 1 y fila 2**: el ícono de sexo (`♀`/`♂`) se normaliza a 16 px centrado verticalmente con el nombre y alineado en el mismo eje izquierdo que el RUN; la edad deja de heredar el subrayado punteado del nombre; el RUN/número de identificación y `FI` se alinean en la misma línea base exacta que Cama, fecha y horas/días (corrigiendo el desplazamiento vertical que producía `font-size: 0` en el `span` inline); y los botones `‹ ›` junto a todas las píldoras de estado/alerta (`Sin firmar`, `Alergias`, `No reanimación`, `Sin validar`) comparten la misma altura (22 px) y ritmo horizontal (8 px), anulando márgenes residuales de `<Stack spacing>` de MUI.
  - **Bloque derecho uniforme y márgenes balanceados**: la barra usa márgenes laterales simétricos (`16 px`), el botón de menú y los 4 íconos de herramientas (`∨`, Aislamiento, Gestor documental y Notificaciones) comparten cajas de 32 × 32 px, eje vertical y separación uniforme (`6 px`), con íconos `documents` y `alarm` centrados ópticamente, contadores centrados con flex y una divisoria sutil de 1 px antes de la cápsula de cuenta/operaciones. Revierte íntegro en **«Eloísa original»**.
  - **Comprobaciones**: nueva prueba unitaria en `fichaPatientBar.test.js` y aserciones geométricas en `capture-real-structure.mjs` (1440 px y 390 px) que verifican ocultamiento real del DNR nativo, anclaje de la píldora en fila 2, alineación del ícono de sexo, eje izquierdo compartido y uniformidad vertical y horizontal de los 4 íconos.

## 0.48.424

- **Íconos del set en vez de caracteres de texto** (`ficha/hhr-ficha-tokens.css`, `ficha/hhr-ficha-folds.css`, `plantillas/`, `clinico/clinical-checklist*`, `listas/`, `nursing-handoff-editor.html`, `DEC-128`):
  - **Un solo set, en todas partes**: los íconos `--hhr-icon-*` se declaran en `:root`, así «Mis plantillas», las pautas, las listas de trabajo y el editor de entrega los dibujan también con «Eloísa original» y dentro de un shadow root. El set suma cerrar, check, estrella (vacía y rellena), recargar y chevrón a la derecha, con el mismo trazo que los demás.
  - **«Mis plantillas»**: la × de cerrar es el ícono de cerrar; «Insertar dato ▾» es «Insertar dato» con un chevrón; los ▸/▾ de «Mis campos», de la vista previa y del menú de datos son chevrones que giran al abrir.
  - **Pautas clínicas**: ☆/★ de fijar la pauta favorita y ↻ de actualizar plantillas son la estrella (rellena cuando está fijada) y recargar, a 16 px, con el mismo nombre accesible.
  - **Ficha y listas**: el ▸ de una tarjeta plegada es un chevrón tras su número («· 4 ›»); la × de «Un día como hoy» y la del editor de entrega de turno son el ícono de cerrar; el ✓ de entrega guardada es el ícono de check.
  - **Lo que sigue igual**: un carácter que es parte de un texto («✓ Guardado en HHR», «×2» en el diagnóstico de la extensión) se queda. Centro HHR queda para su propia fase.
  - **Comprobaciones**: `glyphIcons.test.js` falla si un control vuelve a usar ⋮ × ✕ ▾ ▼ ▸ ★ ☆ ✓ ↻ como ícono, si una hoja usa un ícono que no está declarado o si uno nuevo no sigue el trazo. La captura nueva `scripts/capture-glyph-icons.mjs` dibuja cada control con las hojas de la revisión y mide su ícono; `capture-nurse-templates` y `capture-summary` comprueban los de plantillas y el de la tarjeta plegada.

## 0.48.423

- **Tres alturas de control** (`ficha/hhr-ficha-tokens.css` y 24 hojas de `ficha/`, `listas/`, `entrega-enfermeria/` y `clinico/`, `DEC-126`, regla 48 de `docs/estilo-ficha.md`):
  - **Alturas por su papel**: 24 px para una etiqueta, una herramienta de fila, un enlace pequeño o el adorno de un campo (`--hhr-ficha-control-small`); 28 px para un botón de icono o un control en una línea de controles (`--hhr-ficha-control`); 32 px para lo primario: un campo de una línea, la acción o la pestaña de un diálogo, un ítem de menú o una herramienta de la barra (`--hhr-ficha-control-large`). `--hhr-ficha-form-control` lee la de 32 y sigue en 44 px con puntero táctil. Había 88 alturas de control escritas a mano (24, 26, 28, 30 y 32 px); quedan las dos imágenes (el avatar de la cuenta y el icono Rongorongo).
  - **La línea de Eloísa se conserva**: sus botones y el selector de estado de una fila de tabla miden 26 px en Compacto (`--hhr-ficha-button`, reglas 15 y 25). Lo que se alinea con ellos lee ese token y no cambia: la impresión junto a las lecturas, los filtros del Plan y del Historial, el acceso al historial de signos vitales, el botón de los signos, la navegación por fechas, el botón para anular del Plan y la barra y el enlace de desconexión de Entrega de turno.
  - **Lo que cambia (2 px)**: el campo suelto del formulario diario pasa de 26 a 28, como los demás de su fila. La herramienta «⋮» de la receta de Alta y el adorno de calendario de un campo pasan de 26 a 24, como las herramientas de fila del Resumen, y la fila de la receta se acorta 2 px. Los campos y «Filtrar» de Balance hídrico pasan de 30 a 28, como sus otros controles. El campo de una alerta o una observación de turno y su botón pasan de 30 a 32, como su «Agregar». También pasan de 30 a 32 las acciones de un diálogo de Eloísa y del detalle del Plan, la búsqueda del cambio de paciente y los botones del editor de Entrega de turno.
  - **Sin cambios**: los blancos táctiles de 44 px, las etiquetas de 18 a 22 px y las filas que contienen un control (`calc(var(--hhr-ficha-control) + 2px)`, 30 px).
  - **Comprobaciones**: `controlHeightTokens.test.js` fija las alturas y falla si en esas cuatro carpetas una altura de 24, 26, 28, 30 o 32 px se escribe a mano, o si en toda la extensión el respaldo de una altura difiere de su token. `capture-summary` mide «Filtrar» en 28 px.

## 0.48.422

- **Cuatro esquinas, dos sombras y capas con nombre** (`ficha/hhr-ficha-tokens.css` y 28 hojas de `ficha/`, `listas/`, `entrega-enfermeria/` y `clinico/`, `DEC-125`, regla 47 de `docs/estilo-ficha.md`):
  - **Esquinas por su papel**: 4 px para una etiqueta, un campo, una marca pequeña o un tooltip (`--hhr-ficha-radius-small`); 6 px para un botón, un control o una herramienta de fila (`--hhr-ficha-button-radius`); 8 px para una tarjeta, una ventana, un menú o un recuadro (`--hhr-ficha-radius`); y la píldora nueva `--hhr-ficha-radius-pill`, que en una caja cuadrada es un círculo. Había 14 radios distintos escritos a mano; quedan `0`, los 2 px de una marca o de un anillo de foco y los 10 px de la silueta de la cápsula de Centro HHR, que calca la suya.
  - **Esquinas que cambian**: los 5 px pasan a 6 en los filtros de autor de las evoluciones, el menú y los botones de documento de la lista y el campo y la silueta de Entrega de turno; y a 4 en el tooltip de Eloísa en la ficha, las ranuras del pronóstico y el tooltip de novedades. Las pestañas de la ficha pasan de 7 a 6 px; copiar RUN y el ícono de fuente, de 3 a 4; el panel de hospitalizados (12), el recuadro del clima y la vista previa de novedades (9), a 8; los enlaces de sección y el filtro del lector de evoluciones, a píldora. En el editor de Entrega de turno, la tarjeta del paciente y «Descartar» son recuadros (de 6 a 8 px).
  - **Dos elevaciones**: `--hhr-ficha-raised-shadow` (elevada: una parte apenas sobre su superficie, como el turno elegido o el recuadro del clima) y `--hhr-ficha-floating-shadow` (flotante: menú, ventana, aviso, tooltip). El tooltip de Eloísa en la ficha (antes `0 4px 12px`) y la vista previa de novedades de la lista (antes `0 8px 24px`) flotan como los menús; el respaldo de los recordatorios es ya el valor del token. Las tarjetas siguen sin sombra (regla 8) y la barra de cambios pendientes conserva su sombra hacia arriba.
  - **Capas con nombre** (`--hhr-layer-*`): `content` y `sticky` dentro de una caja; `veil`, `menu`, `notice`, `veil-full` y `top` en la página, frente a las capas de Eloísa (1100 a 1400). Había 14 capas escritas a mano y ninguna queda. Cambian solo cinco: las dos partes del velo de carga a 850 pasan a 950, como el resto del velo (siguen bajo la barra verde); el resultado de la firma pasa de 1200 a 1300 y ya no queda bajo un cajón abierto; la línea de secciones de la ficha pasa de 25 a 3 (sigue sobre las cabeceras fijas de Eloísa, a 2); la cabecera de fecha del historial pasa de 1 a 3, como toda cabecera fija; y el tooltip de novedades, de 1400 a 1300.
  - **Comprobaciones**: `geometryTokens.test.js` fija los valores de los tokens y falla si en esas cuatro carpetas aparece otra esquina, una sombra proyectada o un `z-index` escritos a mano, o un respaldo distinto del valor de su token. Las capturas de Centro HHR, la lista y casi toda la ficha salen idénticas; las diferencias son las esquinas anteriores (como mucho 0,01 % de cada captura) y las escenas del tooltip, la vista previa de novedades, el recuadro del clima y Entrega de turno.

## 0.48.421

- **«Mis plantillas» pregunta con su propio diálogo** (`plantillas/hhr-nurse-templates-confirm.js`, `plantillas/hhr-nurse-templates-manager.js`, `plantillas/hhr-nurse-templates-styles.js`, `DEC-127`), regla 35 de `docs/estilo-ficha.md`:
  - **Sin el cuadro gris del navegador**: eliminar una plantilla o un campo propio, y cerrar la sesión de plantillas en el equipo, ya no usan `confirm()`. Ahora preguntan en un diálogo de la extensión, como las confirmaciones de la ficha: la pregunta (15 px), su frase en tinta suave, «Cancelar» solo en palabras y la acción con una línea.
  - **Cada botón dice lo que hace**: «Eliminar plantilla», «Eliminar campo», «Cerrar sesión» y «Cancelar», en vez de «Aceptar» y «Cancelar».
  - **Enter nunca elimina por accidente**: cuando la acción pierde algo, va en rojo y el foco empieza en «Cancelar». Esc es «Cancelar» y cierra solo la pregunta: «Mis plantillas» y el formulario de Eloísa que está detrás siguen abiertos.
  - **Cerrar sesión dice lo que se pierde**: si hay cambios que aún no llegan a la cuenta HHR (por ejemplo, sin conexión), la frase lo dice («Un cambio aún no llega a tu cuenta HHR: se pierde al cerrar la sesión.»), la acción va en rojo y el foco empieza en «Cancelar». Sin cambios pendientes, la frase sigue siendo «Tus plantillas siguen en tu cuenta HHR.».
  - **Accesible**: `role="alertdialog"`, con la pregunta como nombre y la frase como descripción; es modal sobre «Mis plantillas».
  - **Comprobaciones**: `nurseTemplatesConfirm.test.js` (sintética) prueba nombre, frase, verbos, foco, Esc y respuesta, y falla si un archivo de `plantillas/` vuelve a llamar a `confirm()`. `capture-nurse-templates` elimina con Esc, «Cancelar» y la acción, y cierra sesión con y sin un cambio pendiente; además mide que el diálogo tenga el alto de lo que dice.

## 0.48.420

- **Tres valores con nombre: la acción llena y la línea bajo el puntero, y el velo de las ventanas** (`ficha/hhr-ficha-tokens.css`, `centro/hhr-ui-styles.js`, `DEC-130`). Nada cambia de aspecto:
  - **Tokens nuevos**: `--hhr-ficha-action-fill-hover` (`#1f4d48`, el botón principal de una ventana, una guarda o una página de la extensión bajo el puntero), `--hhr-ficha-button-line-hover` (`#9dbfb5`, la línea de un botón bajo el puntero) y `--hhr-ficha-veil` (`rgb(17 38 34 / 32%)`, el velo bajo una ventana, de Eloísa o de la extensión).
  - **26 copias en 17 hojas leen su token**: diálogos, alta, Plan de tratamiento, temas, barra, vistas, controles, etiquetas de lectura, autores de evolución, recordatorios y cambio de paciente en la ficha; la lista de enfermería; Entrega de turno; las pautas; «Mis plantillas» y la página de estado. Donde los tokens no están en alcance, y en todo `::backdrop` (antes de Chrome 122 no hereda nada de la página), el respaldo del `var()` es el valor del token.
  - **Centro HHR**: `HhrUiStyles.roles` suma los papeles `actionFillHover`, `buttonLineHover` y `veil`. La ventana de Centro (`centro/hhr-center-styles.js`) conserva sus copias hasta que se fusione su fase (PR #361).
  - **Comprobaciones**: `hoverVeilTokens.test.js` falla si una hoja vuelve a escribir uno de los tres valores a mano, si un respaldo no es el valor del token o si un `::backdrop` lee el velo sin respaldo. `check:style` ya no cuenta como escrito a mano un `rgb()` o una sombra que es el respaldo de un `var()`, como ya hacía con un hexadecimal; la línea base baja en 18 hojas.

## 0.48.419

- **La ventana de Centro HHR habla el idioma de la ficha** (`centro/hhr-center-styles.js`, `centro/hhr-ui-styles.js`, `DEC-129`), segunda fase de la regla 38 de `docs/estilo-ficha.md`:
  - **Cada color por su papel**: el encabezado, el menú lateral, la barra del paciente, el selector del censo, Recetas, Hospitalizados, las tablas, los botones y los avisos de la ventana leen los tokens de la ficha (`HhrUiStyles.roles`). El respaldo de cada `var()` es el valor del token, así que la ventana se ve igual donde los tokens no están en alcance. Se agregan dos papeles, la línea de botón y la banda de completado, sin crear tokens.
  - **Cambios casi invisibles**: 191 colores pasan a un papel y ninguno se mueve más de ΔE 6,7. 155 quedan iguales (ΔE ≤ 0,5); de los otros 36, 28 se mueven menos de 4. Lo más visible: la nota de sincronización de Recetas, el aviso de la tabla y la etiqueta «Distinto al episodio abierto» usan la banda de atención de la ficha.
  - **Una escala**: ya no hay textos de 10, 10,5, 11,5, 12,5, 13,5 ni 15,5 px, ni pesos 500, 550, 650 o 700. Todo texto mide 11, 12, 13 o 15 px, con peso 400 o 600. El texto secundario de 10 a 11 px pasa a 11 px, para que las filas del censo no se aprieten a 400 px. El × de la ventana de aviso conserva sus 20 px porque es un ícono.
  - **Un ritmo**: pasar el puntero y enfocar cambian en `--hhr-motion-fast` con la curva única (`DEC-123`); antes eran 120 o 150 ms con `ease`. Con `prefers-reduced-motion` ya no se animan.
  - **Avisos de página con un solo dueño**: la ventana deja de llevar una copia, que no se usaba, de los estilos de los avisos. Los sigue dibujando `centro/hhr-center-primitives.js`.
  - **Cada texto con el papel de su oficio**, aunque se mueva más (`DEC-129`):
    - El texto secundario (pestaña menor, horas, prescriptores, datos del censo, conteo de caracteres) usa el gris de la ficha. Eran 10 grises verdosos distintos; cuatro no llegaban a 4,5:1 y ahora todos dan 5,7:1.
    - Las tablas de Hospitalizados escriben como las de la ficha: celdas en tinta y encabezado en tinta suave.
    - La nota de sincronización, el aviso de la tabla y el cambio de vía pendiente usan la tinta de atención; el cambio de vía dudoso, la alarma.
  - **Quedan 6 tonos escritos a mano**, los mismos que la ficha escribe a mano porque no tienen papel: la acción llena bajo el puntero, la línea al pasar el puntero, el velo, la sombra del formato elegido y las dos barras de desplazamiento.
  - **Captura de la ventana** en `scripts/capture-center.mjs`: Inicio, Recetas, Hospitalizados, el selector del censo y una tabla, a 1440 y 400 px, con pacientes sintéticos. Mide la escala y compara el dibujo con y sin los tokens en alcance.
  - **Comprobaciones**:
    - `centerFichaRoles.test.js` fija los respaldos, la lista de tonos a mano y la escala.
    - `motionTokens.test.js` ahora recorre la ventana.
    - `check:style` en `hhr-center-styles.js`: de 228 a 6 colores y de 64 a 1 tamaño en px.

## 0.48.418

- **La barra de Centro HHR habla el idioma de la ficha** (`centro/hhr-ui-styles.js`, `ficha/hhr-ficha-tokens.css`, `ficha/hhr-ficha-chrome.css`, `DEC-124`), primera fase de la regla 38 de `docs/estilo-ficha.md`:
  - **Cada color por su papel**: la barra de operaciones, su menú de exámenes, el menú de cuenta, la confirmación de cierre de sesión y su ayuda leen los tokens de la ficha (tinta, tinta suave, gris, acción, hover, banda, línea, foco, bandera, atención, alarma). Donde los tokens no están en alcance (**«Eloísa original»**, una página sin ficha), el respaldo de cada `var()` es el valor del token, así que la barra se ve igual.
  - **Estados de conexión legibles**: en orden es el acento de la ficha, degradada su bandera ámbar y caída su alarma. Como punto sobre blanco, el verde y el ámbar de antes no llegaban a 3:1 (3,05 y 2,21); ahora llegan (4,30 y 3,64). El aviso «Actualizar» usa la banda y la tinta de atención de la ficha (6,8:1).
  - **Una escala**: sin 12,5, 11,5, 10,5, 9,5, 13,5 ni 14 px ni pesos 650 o 700. Todo texto de la barra mide 11, 12, 13 o 15 px, con peso 400 o 600. El nombre en el menú de cuenta y el título de la confirmación son títulos (15 px), como en los diálogos de la ficha.
  - **Una sola ayuda**: el globo de la barra es el de Eloísa en la ficha. Sus dos colores son ahora los tokens `--hhr-ficha-tip` y `--hhr-ficha-tip-ink`, que también lee `hhr-ficha-chrome.css`.
  - **El resto de Centro HHR, por papel**: los nombres `--hhr-*` que aún leen las otras hojas de Centro (verde, ámbar, rojo, la sombra flotante) valen ya un papel de la ficha. Por eso los avisos, la leyenda de velocidad y las tarjetas de Conexiones toman los mismos tonos.
  - **Captura nueva** `scripts/capture-center.mjs` (CI, `capture-diff` y `npm run verify`): la barra a 1440 y 400 px, en el encabezado de Eloísa y flotante, con sus menús, la confirmación y la ayuda. Mide la escala y las tintas, y compara el dibujo con y sin los tokens en alcance.

## 0.48.417

- **Un solo ritmo para el movimiento de la ficha y las listas** (`ficha/hhr-ficha-tokens.css`, `ficha/hhr-ficha-transitions.css`, `ficha/hhr-ficha-loading.css`, `ficha/hhr-ficha-chrome.css`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-evolution-stack.css`, `ficha/hhr-ficha-summary-actions.css`, `listas/hhr-native-worklist-presentation.js`, `clinico/clinical-checklist.css`, `DEC-123`):
  - **Pasos con nombre**: las duraciones y la curva del movimiento se leen de `hhr-ficha-tokens.css`. `--hhr-motion-fast` (120 ms) para pasar el puntero, enfocar y presionar, y para menús y tooltips; `--hhr-motion-fade` (150 ms) para avisos y capas que se atenúan solas; `--hhr-motion-standard` (160 ms) para disolver la carga; `--hhr-motion-view` (170 ms) para la llegada de un módulo; `--hhr-motion-highlight` (900 ms) para la sección recién firmada. Una sola curva, `cubic-bezier(.2, 0, 0, 1)`; solo la vista que se va acelera (`ease-in`). Lo que fijaban DEC-070, DEC-094, DEC-118 y la regla 44 conserva su valor.
  - **Menos valores sueltos**: en la ficha, las listas y sus diálogos había 10 duraciones y 5 curvas escritas a mano; quedan 2 esperas de la carga que saltan sin deslizarse (1,2 s y 4,5 s) y los giros y brillos continuos, que conservan su paso.
  - **Ajustes mínimos de ritmo**: la vista vieja se va en 120 ms (antes 110 ms); la barra de cambios pendientes aparece en 150 ms, como el aviso de firma (antes 140 ms); el velo que se levanta solo revela el módulo en 160 ms con la curva única (antes 140 ms `ease-out`); el menú del lápiz, la flecha de «Sin asignación» y las casillas de Braden pasan de `ease` a la curva única, con los mismos 120 ms.
  - **Movimiento reducido**: el menú del lápiz del Resumen y las casillas de Braden dejan de animar su color con `prefers-reduced-motion`. Las demás hojas animadas ya tenían su guarda.
  - **Comprobaciones**: `motionTokens.test.js` recorre las hojas y falla si aparece una duración o una curva fuera de los tokens, un respaldo distinto del valor del token o una hoja animada sin guarda. `capture-transitions` mide en Chromium la salida, la llegada, el velo y los pasos de puntero y de capa, y entra en `npm run verify`.

## 0.48.416

- **Dispositivos invasivos sin etiquetas encimadas** (`ficha/hhr-ficha-reading-labels.css`, `DEC-122`):
  - En la ficha de cuidados, la etiqueta de días de la instalación («9 d») ya no sale de su columna ni queda bajo «vence hoy» o «vencido»: cuando la columna de unos 103 px de Eloísa no da ancho para la fecha con su hora y la etiqueta, la etiqueta pasa bajo su fecha, dentro de su celda; con ancho, ambas siguen en una línea.
  - La fecha de caducidad con hora y su etiqueta siguen la misma regla. No se oculta ninguna etiqueta (`DEC-078`), no se tocan los anchos de Eloísa ni se agrega `!important`; todo revierte en **«Eloísa original»**.
  - `capture-summary` mide las cajas de ambas etiquetas (con el protocolo de DevTools, porque un `::after` no tiene caja en el DOM) y exige que cada una quede en su columna y que no se crucen.

## 0.48.415

- **Una sola paleta: los tonos casi iguales escritos a mano leen su token** (`DEC-121`, 13 hojas de `ficha/`, `listas/`, `entrega-enfermeria/` y `clinico/`):
  - **Fondo al pasar el puntero** (`#edf4f1`, `#edf5f2`) → `--hhr-ficha-action-hover` en lecturas, «Ver evoluciones», lista de verificación, barra verde y cambio de paciente. La banda en reposo de «Ver evoluciones» y la silueta de carga de Entrega de turno → `--hhr-ficha-table-band`.
  - **Silueta de las listas de trabajo** (`#e6eeec`) → `--hhr-ficha-line-soft`, el mismo gris de la silueta de la ficha.
  - **Realce cálido** (`#fff4e0` sobre `#704200`) → `--hhr-ficha-attention-band` y `--hhr-ficha-attention-ink` en antimicrobiano ≥ 7 d, dispositivos, «vence hoy», paciente sin validar, insignia de la barra verde y cambio de paciente. El contraste queda en 6,8:1.
  - **Contorno de foco** `#247c73` → `--hhr-ficha-focus`, como los otros 64 de la extensión. **Acento lateral** del menú activo y de la fila devuelta → `--hhr-ficha-accent` (actualiza el literal de `DEC-119`).
  - Los respaldos de `var()` de esos tokens son ahora el valor del token (dos de foco y dos de línea suave estaban desfasados).
  - El degradado de la barra verde (`#0f7b6e` → `#12887b`) no cambia: es el de Eloísa y la carga debe calzar con él (`DEC-094`).
  - Ningún cambio supera ΔE 6,7, y la mayoría queda bajo 2,5: a simple vista la ficha se ve igual. `paletteTokens.test.js` impide que vuelvan los tonos retirados.

## 0.48.414

- **Un solo ⋮ y «Sin datos» en la línea de Signos vitales** (`ficha/hhr-ficha-daily-reports.js`, `ficha/hhr-ficha-daily-reports.css`, `ficha/hhr-ficha-round-layout.css`, `DEC-120`):
  - **Mismo ícono de «más acciones»**: el menú que sigue a las pestañas (Resumen diario del paciente, Imprimir indicaciones del día) deja el texto «•••» en una caja con borde y usa el ⋮ de 16 px de Evolución y Plan de tratamiento, sin borde y con fondo solo al pasar el mouse o con el menú abierto. Conserva su tamaño, su posición, su nombre accesible «Informes del día» y su teclado.
  - **«Sin datos» alineado**: junto a Signos vitales, el título «Sin datos» quedaba 9 px por encima del título de la tarjeta. Ahora se lee en la misma línea, y sus grupos («Sin registros», «Sin permiso») bajan con él hasta la línea de las primeras mediciones. Sin signos, o con las secciones vacías a lo ancho, no cambia nada.

## 0.48.413

- **Barra verde sin Nombre Social, «Sin asignación» sutil en listas de pacientes y sección activa uniforme en menú lateral** (`ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-nursing-worklist.css`, `contenido/content-prescription-print.js`, `DEC-119`):
  - **Barra verde más limpia**: oculta la línea de **Nombre Social** en la cabecera verde de la ficha (`data-hhr-bar-social-name`) sin tocar el nombre legal ni el modal «Ver más información», recuperando la altura compacta de dos líneas.
  - **«Sin asignación» discreto en Lista de trabajo médico y Gestión de cuidados**: presenta visualmente las celdas sin médico asignado con un guion suave `—` y oculta la flecha del selector en reposo (revelándola con transición suave al pasar el puntero o enfocar), preservando el texto y control nativo de Eloísa en el DOM.
  - **Sección activa consistente en el menú lateral**: destaca **Gestión de cuidados** con el mismo estilo activo Compacto (cápsula teal `#e3f1ec`, borde izquierdo `#247c73` y texto nítido sin atenuado de `.Mui-disabled`) que **Lista de trabajo médico**, **Ejecución de cuidados** e **Informes**, también al abrir una ficha desde cada lista y con reversión completa en **«Eloísa original»**.

## 0.48.412

- **Transiciones de pestaña sincronizadas, regreso continuo a Resumen y fluidez post-firma** (`ficha/hhr-ficha-transitions.js`, `ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`, `ficha/hhr-ficha-instruments.js`, `ficha/hhr-ficha-evolution-stack.js`, `ficha/hhr-ficha-evolution-stack.css`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-dialogs.css`, `DEC-118`):
  - **View Transitions sincronizadas con Compacto**: `hhr-ficha-transitions.js` espera a `presented(tabId)` también dentro de `startViewTransition` (con techo corto de `160 ms` tras `aria-selected`), evitando el cross-fade hacia un cuadro todavía sin marcar.
  - **Regreso continuo a Resumen y cero spinner crudo en cambios rápidos**: `hhr-ficha-loading-stage.js` cubre también la vuelta a `Resumen` usando la silueta de ficha (`data-hhr-stage-kind="ficha"`) cuando hay carga pendiente o ronda llegando, y aplica `data-hhr-tab-pending` durante el debounce de `180 ms` para silenciar visualmente spinners/skeletons desnudos de MUI.
  - **Post-firma sin caché vieja ni doble aviso**: al confirmar una firma (`SIGNATURE_RESULT` aceptado), `hhr-ficha-instruments.js` invalida de inmediato la caché tibia de `10 s` y recarga tanto la tabla de Scores como la pila de **Evolución** (`data-hhr-evo-refreshing` con transición suave de opacidad); `hhr-ficha-dialogs.js` unifica el aviso `.hhr-signature-result` con borde teal y entrada suave, suprime el toast verde genérico duplicado de Eloísa mientras el aviso está activo y destaca por `900 ms` la tarjeta actualizada en Resumen (`data-hhr-just-saved`, respetando movimiento reducido y reversible en **«Eloísa original»**).

## 0.48.411

- **Cero flash de MUI en portales (cuadro 0), tooltips/micro-detalles clínicos y base preventiva en listas de trabajo** (`ficha/hhr-ficha-chrome.css`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-dialogs.css`, `DEC-117`):
  - **Superficies nativas Compacto desde el cuadro 0**: aplica desde la hoja temprana `hhr-ficha-chrome.css` el borde fino (`1 px`), radio (`8 px`), telón (`32 %`) y tipografía clínica a diálogos, menús, listas desplegables, autocompletado y avisos flotantes (`MuiSnackbar`) en ficha, listas de trabajo y Ejecución de cuidados, evitando el destello de 1 cuadro de MUI crudo antes del primer `rAF`, con entrada suave por opacidad (`120 ms`, respetando movimiento reducido).
  - **Micro-delatores de MUI unificados**: estiliza los tooltips nativos (`.MuiTooltip-tooltip` en tono clínico `#17322d`), atenúa y tiñe sutilmente el ripple de clic (`.MuiTouchRipple-root`), unifica los spinners dentro de botones a `currentColor`, extiende scrollbars finos a tablas/diálogos/menús y extiende `markPopups()` (menús, pickers y toasts) a listas de trabajo y Ejecución de cuidados.
  - **Compactación preventiva de listas de trabajo**: aplica la cabecera `#eaf1ee` y densidad de texto/celdas de Compacto a tablas recién montadas al cambiar de pestaña antes del primer barrido de JS, con reversibilidad completa en **«Eloísa original»**.

## 0.48.410

- **Evolución a ancho completo en Ficha Clínica Resumen y diagnóstico editable directamente en pantalla en todas las solicitudes de exámenes** (`ficha/hhr-ficha-reading-flow.css`, `centro/hhr-lab-request-patient.js`, `centro/hhr-lab-request-styles.js`, `centro/hhr-lab-center.js`, `centro/hhr-imaging-request-view.js`, `centro/hhr-imaging-center.js`, `centro/hhr-center-modules-styles.js`, `contratos/message-contract.js`, `salud/worker-routes.js`, `clinico/worker-clinical-handlers.js`, `DEC-047`, `DEC-116`):
  - **Evolución aprovecha todo el ancho de la tarjeta**: retira el límite de `60 ch` en `hhr-ficha-reading-flow.css` (`max-inline-size: none`), permitiendo que tanto la evolución actual como las anteriores utilicen todo el ancho disponible de la tarjeta en Resumen compacto manteniendo el margen libre para el botón circular `+`.
  - **Diagnóstico por defecto editable directamente en pantalla**: añade un cuadro de texto **Diagnóstico** (`autocomplete="off"`, precargado con el diagnóstico del episodio de Eloísa) visible en línea al solicitar **exámenes de sangre (Laboratorio)**, **Solicitud de imágenes**, **Encuesta de medio de contraste** y **Consentimiento informado**, manteniéndolo visible y editable en la barra compacta de Imágenes incluso tras marcar sobre la hoja.
  - **Impresión y vista previa sincronizadas sin alterar pedidos manuales ni en blanco**: editar o vaciar el diagnóstico actualiza al instante las vistas previas de los 3 formularios de imagenología, persiste en el borrador en memoria del mismo episodio y se envía en la impresión de Laboratorio y en `IMAGING_FORM_PRINT_REQUEST` (validado hasta `180` caracteres en `worker-clinical-handlers.js`), manteniendo aislados los pedidos *Personalizados* y *Sin identificación*.

## 0.48.409

- **Etiquetas de conexiones alineadas a «Ficha Hospitalizados» y «Gestión de Camas»** (`salud/hhr-connection-presentation.js`, `salud/hhr-connection-center-runtime.js`, `DEC-115`):
  - Retira el mensaje **«Recetas y egresos conectados»** (y variantes centradas en recetas/egresos) tanto del menú de cuenta como del resumen superior del panel **Conexiones**, mostrando directamente el estado de **Ficha Hospitalizados** y **Gestión de Camas** y nombrando la tarjeta de ficha como **Ficha Hospitalizados**.

## 0.48.408

- **Fidelidad clínica en Resultados de Laboratorio SysLab: rangos verbales en español (`Hasta` / `Menor a` / `Mayor a`), desambiguación de muestras no sanguíneas (`orina` / `LCR`) y cobertura sin tildes de analitos clave** (`syslab/lab-result-parser.js`, `syslab/lab-viewer.js`, `DEC-114`):
  - **Rangos de referencia verbales en español**: reconoce límites unilaterales reales de informes SysLab (`Hasta 5,0`, `Menor a 500`, `Menor o igual a 0,04`, `Mayor a 60`, `Desde …`) tanto en `referenceBounds` / `findingDirection` como en `splitReportUnitAndReference`, evitando omitir valores alterados (como PCR o VFG) en alertas, tendencias y resumen copiado.
  - **Seguridad clínica de muestra en el resumen copiado**: califica siempre hallazgos de orina o LCR/líquidos en `clinicalSummaryClipboard` (p. ej. `Leucocitos (orina) 40↑`, `Glucosa (LCR) 22↓`, manteniendo `RAC`/`RPC` limpios) para impedir que un hallazgo urinario o de LCR se lea como sanguíneo al pegarlo en Evolución.
  - **Analitos clave y abreviaturas sin sensibilidad a tildes/variantes**: incorpora `VFG`, `Procalcitonina` (`PCT`), `Bilirrubina Total` (`BT`), `Bilirrubina Directa` (`BD`), `LDH` y emparejamiento sin tildes/familias (`Albúmina` → `Alb`, `Fósforo` → `P`, `Dímero D` → `DD`, `Troponina I/T` → `Trop`), corrige coma decimal con comparadores dobles (`<=0,02`, `>=60,0`) y baja la línea base de forma de `103` a `101` líneas anchas.

## 0.48.407

- **Una sola fuente de verdad en utilidades compartidas (`copyText`, normalización sin tildes) y cierre de los últimos colores foco/enlace heredados** (`contratos/shared-text-dom.js`, `contracts/extension-contracts.d.ts`, `centro/hhr-lab-analysis-view.js`, `salud/hhr-connection-repair-controls.js`, `ficha/hhr-ficha-patient-bar.js`, `contenido/content-prescription-print.js`, `clinico/clinical-checklist-assessment-view.js`, `centro/hhr-eloisa-speed.js`, `ficha/hhr-ficha-validator.js`, `ficha/hhr-ficha-drafts.js`, `estado/eloisa-drift-skeleton.js`, `clinico/clinical-checklist-evolution.js`, `centro/hhr-view-switch.js`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-history-date-navigation.js`, `plantillas/plantillas-login.css`, `urgencia/urgency-login.css`, `installation.html`, `DEC-113`):
  - **Portapapeles único y resiliente (`HhrSharedUtils.copyText`)**: consolida la copia al portapapeles con respaldo automático `<textarea>` + `execCommand('copy')` (limpiando el nodo en `finally` incluso si la Clipboard API rechaza el permiso en el equipo hospitalario), eliminando las copias duplicadas en Laboratorio y Conexiones y extendiendo el respaldo a RUN, Pautas clínicas y Velocidad de Eloísa.
  - **Elimina normalizaciones NFD duplicadas**: reemplaza 5 implementaciones locales de `.normalize('NFD')` por `HhrSharedUtils.foldLower` / `plain` en `hhr-lab-analysis-view.js`, `hhr-ficha-validator.js`, `hhr-ficha-drafts.js`, `eloisa-drift-skeleton.js` y `clinical-checklist-evolution.js`.
  - **Cierre de rezagados de paleta**: alinea los últimos 6 focos/enlaces heredados (`#0b6e66`, `#11675b`, `#17665b`, `#0f766e`) al par clínico canónico `#086b63` / `#285f59`.

## 0.48.406

- **Higiene de runtime ocioso (Wu Wei): elimina sondeo de 10 s en el menú lateral, observador global innecesario en el cargador de pautas, listener perpetuo en entrega de turno y escaneos repetidos de portales** (`listas/hhr-worklist-drawer.js`, `clinico/clinical-checklist-loader.js`, `entrega-enfermeria/nursing-handoff-loader.js`, `centro/hhr-view-switch.js`, `centro/hhr-center-panel-runtime.js`, `DEC-112`):
  - **Cero `setInterval` ni reflujos en el menú lateral (`hhr-worklist-drawer.js`)**: reemplaza el sondeo cada `10 s` (que llamaba `getClientRects()` estando cerrado) por `IntersectionObserver` sobre la tarjeta de clima y un único `setTimeout` al vencimiento real solo mientras está visible, desconectado al cerrar o retirar.
  - **Cargadores diferidos que se retiran al montar**: `clinical-checklist-loader.js` deja de suscribir `HhrDomObserverHub.watchTree` en listas de trabajo (usa `hhr:fichamedico-locationchange`, `popstate` y `hashchange`) y retira todos sus listeners de ventana y `chrome.storage.onChanged` al cargar el paquete; `nursing-handoff-loader.js` retira su listener de captura `click` en `document` apenas monta el diálogo.
  - **Agrupación de portales y resguardo defensivo**: `hhr-view-switch.js` agrupa ráfagas de mutaciones en una sola comprobación microtarea e ignora callbacks tras `dispose()`, y `hhr-center-panel-runtime.js` verifica existencia del nodo objetivo antes de observar identidad al minimizar.

## 0.48.405

- **Recordatorios personales del turno: vista consolidada 0-PHI, acceso rápido (`Alt+Shift+M` y menú de cuenta) y corrección en pestañas abiertas en segundo plano** (`ficha/ficha-memory-runtime.js`, `ficha/hhr-ficha-reminders.js`, `ficha/hhr-ficha-reminders.css`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-ui.js`, `centro/hhr-center-settings.js`, `DEC-111`):
  - **Despertar confiable sin polling en pestañas de segundo plano**: corrige el caso en que una pestaña abierta en segundo plano (o antes de montar `data-hhr-ficha-theme`) omitía la primera lectura y quedaba ciega al volver al frente; ahora recuerda si ya realizó la primera consulta (`checkedOnce`) y se despierta por evento de visibilidad o atributo raíz sin sondeos periódicos.
  - **Vista consolidada 0-PHI de pendientes del turno**: agrega la acción de solo lectura `allReminders` (aislada por profesional en este equipo, sin nombre del paciente — solo cama, hora y texto) para mostrar **«Otros pendientes del turno (N)»** dentro del diálogo de ficha y abrir **«Recordatorios del turno»** desde listas de trabajo o cualquier página de Eloísa con `Abrir ficha`, `En 15 min` y `Quitar`.
  - **Acceso rápido sin recargar la barra**: añade **«Mis recordatorios»** dentro del menú unificado de cuenta y el atajo `Alt+Shift+M` (compatible con macOS vía `event.code`, bloqueado en campos editables/diálogos y documentado en `Ajustes`).

## 0.48.404

- **Navegación rápida de ronda desde teclado (`Alt+Shift+P`, `Alt+Shift+L`, `Alt+Shift+R`) y referencia compacta en Ajustes** (`ficha/hhr-ficha-patient-switcher.js`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-center-settings.js`, `centro/hhr-center-workspace-styles.js`, `DEC-110`):
  - **Atajos de ronda fuera de campos editables (macOS/Windows/Linux vía `event.code`)**: extiende el selector de pacientes con `Alt+Shift+P` (`KeyP`) para abrir el buscador de cama/paciente con foco directo y navegación `↑`/`↓`/`Home`/`End` + `Enter`, y añade en la barra operativa `Alt+Shift+L` (`KeyL` → Resultados de laboratorio) y `Alt+Shift+R` (`KeyR` → Documentos y recetas), bloqueados automáticamente dentro de campos de texto o diálogos abiertos y liberados limpiamente en `dispose()`.
  - **Referencia compacta de atajos en Ajustes**: incorpora la lista visual de los 4 atajos de ronda (`Alt+Shift+←/→`, `Alt+Shift+P`, `Alt+Shift+L`, `Alt+Shift+R`) dentro de la tarjeta *Ventana y barra HHR* en `Ajustes`.

## 0.48.403

- **«Copiar resumen clínico» de Laboratorio con selector *Solo alterados* / *Analitos clave*, filtro en comparación y banda de referencia en tendencias** (`syslab/lab-result-parser.js`, `syslab/lab-viewer.js`, `centro/hhr-lab-analysis-view.js`, `centro/hhr-center-modules-styles.js`, `DEC-109`):
  - **Resumen clínico listo para Evolución y Entrega de turno**: agrega `findingDirection` (`high`/`low`/`abnormal`) y `clinicalSummaryClipboard(analysis, { mode: 'altered' | 'key' })` con abreviaturas clínicas chilenas (`Hb`, `Leu`, `Plaq`, `PCR`, `Crea`, `BUN`, `Na`, `K`, `GOT`, `GPT`, `INR`, etc.), flechas `↑`/`↓`, desambiguación horaria en exámenes del mismo día y mensaje limpio cuando no hay valores fuera de rango.
  - **Selector rápido y vista comparativa más ágil**: incorpora el conmutador *Solo alterados* / *Analitos clave* junto al botón primario **Copiar resumen clínico** (manteniendo **Copiar tabla** TSV), agrega filtro **`Solo alterados (N)`** y buscador en vivo por analito/sección en la tabla comparativa con flechas `↑`/`↓`, y añade banda suave de rango de referencia normal (`#e8f2ef`) con trazo clínico `#285f59` en los gráficos de **Tendencias**.
  - **Línea base de forma del código mejorada**: reduce líneas anchas totales de `104` a `103` en `scripts/code-shape-baseline.json`.

## 0.48.402

- **Modularización preventiva de `hhr-center-styles.js`, cierre al 100 % del dialecto visual y diagnóstico visible de deriva 0-PHI** (`centro/hhr-center-modules-styles.js`, `centro/hhr-center-styles.js`, `contratos/center-bundle-contract.js`, `centro/hhr-ui-styles.js`, `centro/hhr-center-workspace-styles.js`, `estado/extension-status.css`, `salud/hhr-connection-center-runtime.js`, `salud/hhr-connection-repair-controls.js`, `background.js`, `DEC-108`):
  - **Extracción modular de CSS (`795 → 596` líneas en `hhr-center-styles.js`)**: separa las hojas de Resultados de laboratorio, Conexiones e Imágenes en `centro/hhr-center-modules-styles.js` (`236` líneas) preservando el punto exacto de cascada y dando más de `200` líneas de holgura bajo el techo de `800`.
  - **100 % del dialecto visual alineado en las últimas 3 superficies**: migra los tokens de la barra operativa y su menú de exámenes (`centro/hhr-ui-styles.js`) y el popup del ícono de Chrome (`estado/extension-status.css`) a la paleta clínica de la ficha (`#285f59`, `#e8f2ef`, `#dce5e2`, radios `8 px`/`6 px`, foco `#086b63`); acota el ancho flotante de **Conexiones** a `min(860 px, calc(100vw - 28 px))`, enmarca el resumen de capacidades y sustituye las siglas `EXT`/`FM`/`GC`/`HHR` por íconos SVG de trazo fino.
  - **Diagnóstico visible de deriva 0-PHI en Conexiones**: expone el resumen 0-PHI `eloisaDrift` (`failureCode · target · build`) en el reporte de salud del worker (`background.js`), lo muestra como aviso discreto en **Conexiones** únicamente cuando la sesión activó un respaldo estructural y lo incluye al pulsar **Copiar diagnóstico**.

## 0.48.401

- **Refinamiento visual y unificación de controles en `Recetas`, `Laboratorio` e `Imágenes` de Centro HHR** (`centro/hhr-prescription-center.js`, `centro/hhr-hospitalized-documents-center.js`, `centro/hhr-center-styles.js`, `centro/hhr-lab-request-styles.js`, `DEC-107`):
  - **Documentos (Recetas e Indicaciones) sin redundancia y pestañas segmentadas homogéneas**: titula la barra compartida como **Documentos** junto al conmutador `[Recetas | Indicaciones]` (eliminando la repetición visual «Recetas | Recetas · Indicaciones» y evitando el título «Recetas» al abrir Indicaciones), unifica las pestañas `.hhr-rx-module-tabs` y `.hhr-rx-scope-tabs` a la misma geometría clínica (`#f2f6f4`, borde `#e1e9e6`, radio `6 px`, pastilla activa blanca `#285f59`) y alinea la barra de formatos `.hhr-rx-format-bar` al mismo lenguaje.
  - **Laboratorio e Imágenes en el mismo dialecto clínico**: unifica `.hhr-labreq-chip` y `.hhr-census-trigger` a controles de radio `6 px`, borde `#c4d8d1` y selección `#e8f2ef`/`#285f59`, armoniza las tarjetas del catálogo `.hhr-labreq-section` (`8 px`, `#dce5e2`, cabecera `#f2f6f4`) y alinea el selector de ajuste de hoja `.hhr-imaging-fit`, el lienzo `.hhr-imaging-stage` y el selector de censo `.hhr-patientbar-picker` sin perder densidad de exámenes visibles ni altura útil de formulario.
  - **Línea base de forma del código mejorada**: reduce las líneas anchas totales de `105` a `104` en `scripts/code-shape-baseline.json`.

## 0.48.400

- **Rediseño visual y estructural de `Ajustes`, `Velocidad de Eloísa` e `Inicio` en Centro HHR** (`centro/hhr-center-settings.js`, `centro/hhr-eloisa-speed.js`, `centro/hhr-operations-bar-runtime.js`, `centro/hhr-center-workspace-styles.js`, `centro/hhr-center-styles.js`, `listas/hhr-favorite-links.js`, `DEC-106`):
  - **Ajustes en 3 tarjetas semánticas, interruptores accesibles y barra de versión contextual**: acota el ancho del diálogo flotante de `Ajustes` e `Inicio` a `min(860 px, calc(100vw - 28 px))`, agrupa las preferencias en **Ficha clínica** (ancho completo con `<select>` amplios sin truncamiento), **Módulos clínicos** y **Ventana y barra HHR** (2 columnas en escritorio, 1 columna en panel lateral/móvil), sustituye las casillas crudas por interruptores CSS accesibles (`input.hhr-switch` con descripciones `aria-describedby`), convierte **Favoritos** dentro de Ajustes en una fila horizontal limpia (sin alterar el cajón nativo de listas) e integra **Descargar ZIP** en la barra de estado de versión (promovido a acción primaria `#285f59` únicamente cuando hay actualización publicada).
  - **Velocidad de Eloísa e Inicio más claros**: ensancha el panel de `Velocidad de Eloísa` (`46 rem`) con leyenda inline de umbrales (`< 1 s`, `1–3 s`, `≥ 3 s`), jerarquía primaria/secundaria en los botones de copia y gráfica en superficie limpia; renueva **Inicio** con tarjetas 2×2 con contenedor de ícono `36 × 36`, subtítulos descriptivos y barra inferior con accesos rápidos externos (`SysLab`, `MMRAD`, `Gmail`) y enlace directo a **Revisar conexiones**.
  - **Línea base de forma del código mejorada**: reduce las líneas anchas totales de `109` a `105` en `scripts/code-shape-baseline.json`.

## 0.48.399

- **Unificación visual de la carcasa de Centro HHR, menú de acciones rápidas y diálogos propios con el sistema de diseño de la ficha** (`centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`, `centro/hhr-center-shell-runtime.js`, `centro/hhr-center-panel-runtime.js`, `ficha/hhr-ficha-summary-actions.css`, `clinico/clinical-checklist.css`, `entrega-enfermeria/nursing-handoff-dialog.css`, `DEC-105`):
  - **Paleta, bordes y controles unificados en Centro HHR**: alinea las variables y superficies del modal `#hhr-prescription-print-modal` con la paleta clínica de la ficha (`#285f59` acción, `#31877c` acento, `#e8f2ef` acento suave, `#dce5e2` bordes, radios `8 px` / `6 px`, botones `30 px` y paridad visual entre `.hhr-center-action-primary` y `.hhr-rx-action-primary`), corrige la grilla móvil de navegación a `6` columnas (`repeat(6, minmax(0, 1fr))`) y armoniza la cabecera con el riel lateral de `92 px`, separadores finos alrededor de `Vista ▾` e íconos SVG de trazo limpio en minimizar y cerrar.
  - **Menú de acciones rápidas y diálogos propios en el mismo dialecto**: unifica el menú desplegable del botón flotante SpeedDial (`hhr-ficha-summary-actions.css`) con `.account-menu` (sin líneas divisorias por fila, selección suave en cápsula `#e8f2ef` de `6 px`) y migra los verdes legados de pautas clínicas (`clinical-checklist.css`, con cabecera ordenada y cierre discreto) y entrega de turno (`nursing-handoff-dialog.css`) a los tokens CSS de la ficha clínica, sin tocar **«Eloísa original»**.

## 0.48.398

- **Auto-envío nativo por Google Workspace / Gmail en la plantilla de alertas 0-PHI de Eloísa** (`scripts/eloisa-drift-webhook-template.mjs`, `docs/alerta-deriva-eloisa.md`, `DEC-104`):
  - Agrega transporte SMTPS directo sobre `node:tls` (`smtp.gmail.com:465`, cero dependencias externas, codificación RFC-2047 UTF-8 y Base64, protección contra inyección CRLF) y Gmail REST API con OAuth2 (`refresh_token`), con auto-detección (`smtp` → `gmail_api` → `resend`) y destino por defecto igual al remitente (`ALERT_EMAIL_TO || SMTP_USER`) para auto-enviarse alertas desde la propia cuenta institucional sin proveedores de correo de terceros.

## 0.48.397

- **Reporte estructural 0-PHI de deriva de Eloísa (cero ejecución remota en vivo) y plantilla serverless de diagnóstico IA + alerta por correo** (`estado/eloisa-drift-skeleton.js`, `estado/eloisa-drift-reporter.js`, `estado/extension-diagnostic-snapshot.js`, `contratos/message-contract.js`, `salud/worker-routes.js`, `background.js`, `contenido/content-fichamedico.js`, `contenido/content-prescription-print.js`, `scripts/eloisa-drift-webhook-template.mjs`, `docs/alerta-deriva-eloisa.md`, `DEC-103`):
  - **Esqueleto DOM estrictamente 0-PHI**: ante `hhr-eloisa-drift` (respaldos/deriva Webpack) o `hhr-view-unrecognized`, `HhrEloisaDriftSkeleton` captura únicamente estructura HTML por lista blanca cerrada (etiquetas, clases `Mui*`/`hhr-*`, IDs de vocabulario de desarrollador, `data-testid` de íconos y estados ARIA cerrados; cero texto clínico, valores de formulario, RUNs, correos ni IDs de episodio) y envía `RAYEN_ELOISA_DRIFT_REPORT` al service worker.
  - **Reporte opt-in, deduplicado y sin ejecución remota**: `HhrEloisaDriftReporter` revalida el esquema `hhr-eloisa-drift-v1` y rechaza cualquier patrón de PHI al entrar al worker, guarda siempre el último reporte 0-PHI localmente (resumido en **Copiar diagnóstico técnico**) y solo si se habilita explícitamente un webhook HTTPS en `chrome.storage.local` envía un `POST` unidireccional deduplicado por `eloisaBuildId|failureCode|target|routePattern`, ignorando por completo la respuesta.
  - **Plantilla serverless lista para desplegar + guía en español**: `scripts/eloisa-drift-webhook-template.mjs` (Netlify Functions / Cloudflare Workers, cero dependencias) valida token Bearer en tiempo constante y 0-PHI, deduplica por huella, consulta a Anthropic/OpenAI/Gemini junto a `eloisa-map.js` y envía por correo (Resend) el diagnóstico de causa raíz y una propuesta de parche para revisión humana en PR (`docs/alerta-deriva-eloisa.md`).

## 0.48.396

- **Cobertura unitaria directa de 5 runtimes críticos (`+30` pruebas deterministas 0-PHI)** (`salud/relay-reinjection-runtime.js`, `salud/worker-routes.js`, `syslab/offscreen-coordinator.js`, `centro/prescription-pdf.js`, `documentos/audit-documents-runtime.js`, `DEC-102`):
  - **Reinyección y tabla de rutas del service worker**: agrega `relayReinjectionRuntimeExtension.test.ts` (validación fail-closed contra `manifest.json`, orden `MAIN → ISOLATED → companion`, verificación de versión UI, `incompatible_reader`, `tab_uninjectable`, Syslab multi-frame y serialización `ensureReinjected` con `force: true`) y `workerRoutesTableExtension.test.ts` (tabla congelada, despacho de salud, revocación garantizada en `finally` de `HHR_SESSION_CHANGED`, coerción estricta `=== true` y campos acotados en escrituras clínicas).
  - **Coordinador offscreen, generación PDF y auditoría documental**: agrega `offscreenCoordinatorExtension.test.ts` (`OFFSCREEN_BUSY`, documento ajeno, timeout de handshake, cancelación `AbortSignal`, generaciones obsoletas y `close({ force })`), `prescriptionPdfExtension.test.ts` (conversión `Pacific/Easter`, folio oficial, paginación y validación real `%PDF-` con `jsPDF` en recetas, Braden y regímenes integrados) y `auditDocumentsRuntimeExtension.test.ts` (validación de RUT, seguridad de identidad `ID-03`, `TIME-02`, neutralización de fórmulas CSV, reintento HTTP 500, entrega por bloques y cancelación `cancelAll()`).

## 0.48.395

- **Poda de CSS ansioso en `manifest.json` (`-78,1 KB` / `-54,9 %` en cada ruta de Ficha Médico)** (`extension/manifest.json`, `contratos/center-bundle-contract.js`, `ficha/hhr-ficha-chrome.css`, `ficha/hhr-ficha-controls.css`, `listas/hhr-worklist-boot.css`, `listas/hhr-nursing-worklist.css`, `DEC-101`):
  - **CSS de ficha diferido al paquete `ficha-view`**: extrae el cromo compartido transversal (`#menu-appbar`, `[data-hhr-ops-header]`, foco `.MuiOutlinedInput-root` y `.hhr-favorite-links`) a `ficha/hhr-ficha-chrome.css` (`7,1 KB`, `0` `!important`, `0` `:has()`) y mueve `ficha/hhr-ficha-themes.css` (`40,7 KB`) + `ficha/hhr-ficha-controls.css` (`13,2 KB`) al inicio de `bundles['ficha-view'].css` (`15 → 17` hojas), preservando exactamente la cascada y los estilos de Ejecución de cuidados y listas.
  - **CSS de presentación de listas diferido al paquete `worklist`**: separa el arranque mínimo de listas (`7,0 KB`, `0` `!important`, `0` líneas anchas: tabla compacta de carga, separadores de sector e ícono Rongorongo, intactos también en **«Eloísa original»**) en `listas/hhr-worklist-boot.css` (`MAIN document_start`) y difiere `listas/hhr-nursing-worklist.css` (`25,4 KB` de panel lateral, mascota Moa, clima, efemérides, tooltip de novedad y diálogos CUDYR) a `bundles.worklist.css`, bajando la línea base de `listas/hhr-nursing-worklist.css` (`!important` `20 → 16`, líneas anchas `2 → 1`).

## 0.48.394

- **Respaldo estructural ante rotación de IDs Webpack de Eloísa y captura 0-PHI de `buildId`** (`listas/hhr-continuous-worklist-main.js`, `listas/hhr-nursing-worklist.js`, `ficha/hhr-medication-units-main.js`, `DEC-100`):
  - **Resolución estructural en cliente sin red ni costo**: mantiene los IDs conocidos de Webpack (`95155`, `12115`, `20063`, `25587`, `61188`, `39741`, `98207`) como vía rápida O(1) y agrega resolución de respaldo por firma estructural (`jsx`/`jsxs`, `React` en `require.c`, navegación, rutas de listas médicas/enfermería y renderizadores de dosis en `webpackChunk_N_E.push` / `require.m`) para sobrevivir cambios de build de Next.js en Rayen sin caer en modo degradado.
  - **Señal 0-PHI de deriva con `buildId`**: expone `HhrEloisaBuildId.read()` (desde `__NEXT_DATA__.buildId` o `/_next/static/<buildId>/_buildManifest.js`, sanitizado 0-PHI) y emite `hhr-eloisa-drift` (`{ code, target, buildId }`) ante cualquier deriva no resuelta, conservando degradación segura a Eloísa nativa y 100 % de reversibilidad en **«Eloísa original»**.

## 0.48.393

- **Cero polling de 30 s en recordatorios, lecturas puras sin escritura a disco y protección contra listeners zombis** (`ficha/ficha-memory-runtime.js`, `ficha/hhr-ficha-reminders.js`, `ficha/hhr-ficha-drafts.js`, `ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-news.js`, `ficha/hhr-ficha-folds.js`, `ficha/hhr-ficha-evolution-authors.js`, `ficha/hhr-ficha-instruments.js`, `contenido/content-exam-request-print.js`, `centro/hhr-ui.js`, `centro/hhr-operations-bar-runtime.js`, `contenido/content-prescription-print.js`, `DEC-099`):
  - **Lecturas puras sin reescribir `chrome.storage.local`**: `ficha-memory-runtime.js` enruta `peek`, `draft`, `dischargeDraft`, `contextDraft`, `reminders`, `due` y `folds` por `readOnly()` (solo persiste si la poda realmente retiró entradas vencidas) y entrega `nextDueAt` cuando `due` recibe `withNext: true`.
  - **Recordatorios guiados por eventos (0 despertares con 0 pendientes)**: `hhr-ficha-reminders.js` reemplaza `setInterval(30_000)` por un único `setTimeout` exacto al próximo vencimiento (`0` temporizadores si no hay pendientes) más sincronización entre pestañas con `chrome.storage.onChanged`, evitando despertar el service worker MV3 cada 30 s por pestaña abierta.
  - **Cero listeners zombis tras actualizar la extensión**: añade propietario en `documentElement.dataset`, verificación `chrome.runtime?.id`, `AbortController` y `dispose()` a los 8 módulos con listeners globales persistentes (`hhr-ficha-drafts.js`, `hhr-ficha-patient-bar.js`, `hhr-ficha-reminders.js`, `hhr-ficha-news.js`, `hhr-ficha-folds.js`, `hhr-ficha-evolution-authors.js`, `content-exam-request-print.js` y `enableBarTooltips` en `hhr-ui.js`), invocados automáticamente al sustituirse el orquestador.

## 0.48.392

- **Menos `:has()` en el Resumen (`7 → 2`) y 100 % de los archivos bajo el techo de 800 líneas** (`ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-ficha-reading-labels.js`, `centro/hhr-ui-styles.js`, `centro/hhr-ui.js`, `ficha/hhr-ficha-loading-stage.js`, `scripts/code-shape-baseline.json`, `DEC-098`):
  - **Selectores `:has()` en `hhr-ficha-reading-labels.css` reducidos de `7` a `2`** (`18 → 13` en toda la extensión): reemplaza los 3 `:has()` de «No reanimación» por el atributo explícito `data-hhr-resuscitation-state` (`unchecked`/`checked`/`mixed`, sincronizado en refrescos y en vivo ante eventos `change`, y retirado en **«Eloísa original»**) y elimina los 2 `:has(button:disabled)` redundantes en los formularios plegables de Alertas/Entrega (ya cubiertos por `data-hhr-entry-folded`), fijando el nuevo límite en `scripts/code-shape-baseline.json`.
  - **Modularización de `centro/hhr-ui.js` (`866 → 356` líneas)**: extrae los tokens de diseño, íconos SVG y hoja Shadow DOM a `centro/hhr-ui-styles.js` (`550` líneas, `0` líneas anchas), eliminando la única excepción `"lines": 867` de `scripts/code-shape-baseline.json` y reduciendo las líneas anchas totales (`113 → 110`).
  - **Margen limpio bajo 800 líneas en carga y etiquetas**: simplifica bloques repetitivos en `ficha/hhr-ficha-loading-stage.js` (`798 → 721` líneas) y `ficha/hhr-ficha-reading-labels.js` (`798 → 791` líneas) preservando al 100 % su comportamiento y reversibilidad.

## 0.48.391

- **División del paquete `ficha-view`: pestañas secundarias diferidas bajo demanda (`~151 KB` menos al abrir el Resumen)** (`contratos/center-bundle-contract.js`, `ficha/hhr-native-ficha-presentation.js`, `contenido/content-prescription-print.js`, `DEC-097`):
  - **Tres paquetes independientes por pestaña**: extrae `ficha-history` (`hhr-history-date-navigation.js` + `hhr-ficha-history.css`, `46,1 KB`), `ficha-care-plan` (`hhr-ficha-care-plan.js` + `hhr-ficha-care-plan.css`, `57,6 KB`) y `ficha-discharge` (`hhr-ficha-discharge.js` + `hhr-ficha-discharge.css`, `47,1 KB`) fuera del paquete inicial `ficha-view`, recortando `~150,8 KB` (`81,1 KB` JS y `69,7 KB` CSS, ~28 % del CSS de `ficha-view`) en la carga inicial de cada ficha.
  - **Pre-carga anticipada y cero destellos**: `content-prescription-print.js` inyecta cada paquete al apuntar, presionar o enfocar la pestaña (`pointerover`/`pointerdown`/`focusin`), al activarla o al navegar con `#hhr-ultima-publicacion` (incluyendo **«Eloísa original»** para el navegador de fechas del Historial), mientras `HhrNativeFichaPresentation` instancia `HhrFichaCarePlan` bajo demanda sin falsos avisos de vista no reconocida y retiene el velo de transición hasta cargar el paquete secundario.

## 0.48.390

- **Navegación SPA real al cambiar de paciente (`‹` / `›` y desplegable) y precalentamiento en *hover* de pestañas secundarias** (`salud/hhr-eloisa-chart-warmup-main.js`, `ficha/hhr-ficha-patient-switcher.js`, `DEC-096`):
  - **Cambio de paciente sin recarga en frío**: `HhrFichaPatientSwitcher` enruta los clics de `‹`/`›` y del listado desplegable a través del router SPA de Next.js de Eloísa (`HHR_SPA_NAVIGATE` → `window.next?.router?.push`, con lista blanca estricta de rutas de ficha y respaldo automático en `120 ms` a `location.assign` si el router no está disponible), conservando el 100 % del caché en memoria precalentado al apuntar (manteniendo Cmd/Ctrl-clic en nueva pestaña y el resguardo de cambios sin firmar).
  - **Precalentamiento por *hover* en pestañas secundarias**: `HhrEloisaChartWarmup` agrega precalentamiento en `pointerover` con *debounce* de `80 ms` (cancelado en `pointerout`, ignorando la pestaña activa y tacto) y extiende el aprendizaje de rutas GET de lectura de un solo uso a **Antecedentes** y **Ejecución de cuidados**; todo revierte en **«Eloísa original»**.

## 0.48.389

- **Optimización GPU del estado de carga, arranque en `document_end` y cero micro-saltos en `F5`** (`ficha/hhr-ficha-loading.css`, `ficha/hhr-ficha-loading-stage.js`, `manifest.json`, `ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `DEC-095`):
  - **Brillo compositado en GPU y aislamiento `contain: strict`**: reemplaza la animación CPU de `background-position` sobre 6 tarjetas por un único barrido compositado en GPU (`transform: translate3d`) sobre el contenedor de silueta y un pulso `opacity` GPU en `[data-hhr-round-arriving]` (todos desactivados con `prefers-reduced-motion: reduce`), reduciendo repintados durante la hidratación React.
  - **Arranque más temprano sin esperar `document_idle` y observador más liviano**: pasa el bloque orquestador de Ficha Médico en `manifest.json` a `document_end`, cortocircuita el `MutationObserver` del estado de carga cuando ya existe un cuadro RAF pendiente, cachea el nodo del stage y usa `getElementById` O(1) para `#menu-app-bar-element`.
  - **Cero micro-salto vertical de pestañas (`104 px`) y silueta translúcida en la barra verde**: alinea la franja de pestañas de carga con la altura real de `[data-hhr-ficha-primary]` (`40 px`, `104 px` totales) y añade una silueta translúcida discreta (`.hhr-loading-topbar-hint`) dentro de la barra verde antes de revelarse la cabecera estilizada.
  - **Metadatos fijos en la barra verde**: ancla las píldoras clínicas (`Alergias`, `No reanimación`, `Sin validar`) al final de la fila 2 (después del último bloque de metadatos, con aparición suave de `150 ms`) para que `RUN · Cama · FI · Días` nunca se desplacen al llegar el Resumen; todo revierte por completo en **«Eloísa original»**.

## 0.48.388

- **Recarga `F5` fluida y estable de cuadro 0 a Resumen, con barra verde consistente y sin saltos de íconos ni posiciones** (`ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`, `ficha/hhr-native-ficha-presentation.js`, `contenido/content-prescription-print.js`, `listas/hhr-native-worklist-presentation.js`, `DEC-094`):
  - **Barra verde consistente sin parpadeo nativo**: `HhrNativeFichaPresentation.refresh()` aplica el formato Compacto de la barra verde (`HhrFichaPatientBar` y ocultamiento de `Diagnóstico:`) de inmediato al montarse `#menu-app-bar-element`, sin esperar a que `<main>` monte las pestañas; `content-prescription-print.js` hidrata `fichaTheme` síncronamente desde caché y acopla `#hhr-clinical-operations-bar` en el primer cuadro RAF.
  - **Un único estado continuo de carga sin vacíos grises ni doble transición**: `HhrFichaLoadingStage` monta la silueta al instante de crearse `document.body`, mantiene activa la etapa durante toda la brecha `cabecera → pestañas` (sin confundir `.MuiSpeedDial-root` con contenido visible), retiene cubierta la barra verde y las pestañas MUI nativas hasta que reciben sus marcas Compacto (`data-hhr-patient-header`, `data-hhr-ops-header` y `data-hhr-ficha-primary`, con tope de seguridad de `900 ms`) e invalida la altura cacheada de pestañas al aplicarse el estilo.
  - **Mismo tono verde, misma geometría de Resumen y aparición serena**: unifica el gradiente verde (`#0f7b6e → #12887b`) entre carga, ficha y listas de trabajo, alinea la silueta de carga con el Resumen real (Diagnóstico, bloque unido Evolución + Entrega de turno/Alertas, Signos vitales + Sin datos y Cuidados) y oculta `.MuiSpeedDial-root` y la barra operativa sin acoplar durante la carga con transición suave de `150 ms` (respetando `prefers-reduced-motion`); todo revierte por completo en **«Eloísa original»**.

## 0.48.387

- **Barra verde de la ficha más limpia y organizada, sin duplicación de «No reanimación», con `FI:` y «Trazabilidad del paciente» en «Ver más información»** (`ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-dialogs.js`, `DEC-093`):
  - Oculta el ícono nativo repetido de advertencia («Orden de no reanimación») y su tooltip, conservando únicamente la píldora roja **«No reanimación»** (que además se activa como respaldo si el ícono nativo está presente antes de pasar por Resumen).
  - Oculta el botón de **«Trazabilidad del paciente»** (y su `<form>` envoltorio) de la barra verde y lo traslada al pie del cuadro desplegable **«Ver más información»** (`.MuiDialog-paper[data-hhr-patient-details]`), desde donde cierra el cuadro y ejecuta sincrónicamente la acción nativa.
  - Abrevia visualmente el rótulo **«Fecha de Ingreso»** a **`FI:`** (con `title="Fecha de ingreso"` y texto nativo intacto).
  - Reorganiza la barra verde en dos zonas limpias con pista elástica (`--hhr-bar-cols`): identidad clínica y metadatos compactos a la izquierda sin estirarse, y herramientas alineadas (`⌄`, Aislamiento, Gestor documental y Notificaciones) agrupadas a la derecha sin márgenes residuales de MUI; todo revierte en **«Eloísa original»**.

## 0.48.386

- **Deduplicación de sondeos del service worker al abrir fichas y diferido ocioso del badge inicial** (`salud/health-worker-runtime.js`, `salud/hhr-connection-badge-runtime.js`, `DEC-092`):
  - En `HhrHealthTabEventsRuntime`, recuerda la última URL por pestaña fuente para omitir `source-tab-updated` durante transiciones SPA internas del mismo origen fuera de `/auth/*` (como abrir una ficha o cambiar de paciente con `‹`/`›`) y evita sondeos ociosos al recargar o activar `/auth/*`, manteniendo revalidación inmediata al entrar/salir de Eloísa, cruzar `/auth/*` (inicio o cierre de sesión) o completar una recarga fuera de `/auth/*`.
  - En `HhrConnectionBadgeRuntime`, difiere el primer sondeo pasivo de estado hasta `requestIdleCallback` (`timeout: 450 ms`, respaldo `180 ms`) para no competir con la primera pintura y cancelarlo por completo si el service worker entrega `RAYEN_EXTENSION_HEALTH_PUSH` antes (manteniendo respuesta inmediata cuando `force: true`).

## 0.48.385

- **Eliminación del churn de tooltips y pasadas ociosas en diálogos y borradores** (`ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-drafts.js`, `DEC-091`):
  - Filtra inserciones y eliminaciones de `.MuiTooltip-popper`, `[role="tooltip"]`, `.MuiTouchRipple-root` y `.hhr-signature-result` en los observadores de hijos directos de `document.body` de ambos módulos, evitando recalcular portales o encolar 20 cuadros RAF por cada tooltip al pasar el cursor (en pruebas CDP, `fichaRippleTooltip40x` baja el tiempo JS de `1,20 ms` a `0,14 ms`).
  - En `hhr-ficha-dialogs.js`, eleva los formateadores `Intl.DateTimeFormat` y `Intl.NumberFormat` a ámbito de módulo, omite `inside.disconnect()`/`observe()` en `watchPortals()` cuando el conjunto de modales no cambia y salta `onPlanOrDischarge` y `HhrFichaDischarge.refreshDialogs()` cuando no hay diálogos abiertos ni marcas previas.
  - En `hhr-ficha-drafts.js`, detiene el bucle `tick()` tras el primer cuadro de limpieza cuando no queda ningún `.MuiModal-root`/`.MuiDialog-paper` montado.

## 0.48.384

- **Lecturas sticky en dos fases y menor coste de recorrido en listas de trabajo** (`listas/hhr-native-worklist-presentation.js`, `DEC-090`):
  - Separa `refreshTables` en fase de lectura (clasificación de tablas y geometría sticky/scrollport de `header.MuiAppBar-root`) y fase de escritura (`markLayout`, atributos de tabla, `markPage`, `markLines`), evitando reflujos forzados entre tablas de resultados e interconsultas.
  - Omite el recorrido de scrollports cuando no hay tablas válidas o la barra superior es `static`, memoriza `getComputedStyle(parent).overflowY` por ancestro compartido dentro de la pasada y guarda escrituras de `markLayout`/`toggleAttribute` para emitir cero mutaciones en refrescos estables.
  - Elimina asignaciones de arreglos/sets intermedios en `affects` y `markLines` y reutiliza la lista de tablas ya clasificadas.

## 0.48.383

- **Caché de fecha hospitalaria (`Pacific/Easter`), reutilización de observadores de sección y lectura lineal de alergias** (`ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-reading-surfaces.js`, `ficha/hhr-ficha-patient-bar.js`, `DEC-089`):
  - Cachea por minuto UTC el día calendario de Isla de Pascua (`today`, `todayUtc` y `yesterday` bajo demanda) en `hhr-ficha-reading-labels.js` y `hhr-ficha-reading-surfaces.js`, evitando decenas de llamadas repetidas a `Intl.DateTimeFormat.formatToParts` en cada refresco de ficha.
  - Reutiliza un mapa persistente de observadores sobre `#alertEntrySection` y `#shiftChangeEntrySection` en `hhr-ficha-reading-labels.js` en lugar de desmontarlos y volver a suscribirlos en cada `refresh()`, ignorando mutaciones propias `data-hhr-entry-*` y liberando todo en `clear()`.
  - Reemplaza el escaneo cuadrático `[...candidates].some(...)` de `readAllergySection` en `hhr-ficha-patient-bar.js` por `node.querySelector(...)` sin asignaciones intermedias.

## 0.48.382

- **Menor trabajo de observadores ante ripples/tooltips de MUI y reposo en `/auth/*`** (`ficha/hhr-dom-observer-hub.js`, `contenido/content-prescription-print.js`, `DEC-088`):
  - En `HhrDomObserverHub`, los suscriptores `coalesce: 'raf'` ya agendados omiten el filtrado de `records` sin asignar arreglos, el formateador `Intl.DateTimeFormat` del cambio de día se reutiliza en caché y se expone `isEphemeralNoiseRecord`.
  - En `content-prescription-print.js`, se ignoran mutaciones puras de `.MuiTouchRipple-root`, `.MuiTouchRipple-ripple` y `.MuiTooltip-popper`, se agrupa por cuadro la recolocación de la barra operativa, y la extensión queda inactiva en `/auth/*` (sin barra ni temporizadores `[400, 1500]` durante el inicio de sesión, activándose al instante al ingresar a `/dashboard/*`).

## 0.48.381

- **Empaquetado por lotes en `hhr-ficha-round-layout.js` sin reflujos forzados en bucle** (`ficha/hhr-ficha-round-layout.js`, `DEC-087`):
  - Separa en dos fases limpias las lecturas geométricas (`getComputedStyle`, `getClientRects`, `getBoundingClientRect`) y las escrituras de variables/atributos `--hhr-round-*` dentro de `pack()`, eliminando lecturas tras escritura en los bucles de `peers` y `ordered` tiles y reutilizando `getComputedStyle(frame)` y `signs.getBoundingClientRect()`.
  - Agrupa los observadores internos de tarjetas (`watchContent`) por cuadro (`coalesce: 'raf'`), recortando en pruebas CDP los recálculos de estilo de 44 a 35 y el montaje de ficha de ~292 ms a ~241 ms sin cambios visuales.

## 0.48.380

- **Eliminación de selectores `:has()` de alto alcance en `body`, `main` y marcadores de ronda** (`centro/hhr-view-switch.js`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-loading.css`, `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-round-layout.js`, `DEC-086`):
  - Sustituye `body:has(...)` en el conmutador de esquina por `data-hhr-overlay-open` observado únicamente sobre hijos directos de `body`/portales.
  - Sustituye `main:has(...)` y `header.MuiAppBar-root:has(...)` en `hhr-ficha-themes.css` por marcas explícitas (`data-hhr-ficha-framed` y `data-hhr-ficha-tabbar`, con respaldo solo previo a scripts en `hhr-ficha-loading.css` cortocircuitado por `:not([data-hhr-ficha-framed])`) y el par `:has()` dentro de `[data-hhr-round="frame"]` por `data-hhr-round-placeholder`.
  - Reduce el total de `:has()` de toda la extensión de **22 a 18** (0 `:has()` en `hhr-view-switch.js` y `hhr-ficha-themes.css`, bloqueado en `scripts/code-shape-baseline.json`).

## 0.48.379

- **Inyección en paralelo de paquetes diferidos, omisión de prerequisitos ya cargados y precalentamiento de `worklist` en `document_start`** (`salud/runtime-loader.js`, `contratos/message-contract.js`, `contenido/content-prescription-print.js`, `ficha/hhr-ficha-loading-stage.js`, `DEC-085`):
  - Despacha `chrome.scripting.insertCSS` y `chrome.scripting.executeScript` en paralelo vía `Promise.all` en lugar de encadenar la espera serial CSS→JS.
  - Agrega `skipPrereqs: true` al contrato `LOAD_CENTER_BUNDLE` para que el llamador `document_idle` (`content-prescription-print.js`) no vuelva a reinyectar ni re-evaluar los 3 prerequisitos `ISOLATED` ya presentes al cargar `ficha-view`.
  - Precalienta el paquete `worklist` en `document_start` al recargar o aterrizar en `/dashboard/encounter-list` o `/dashboard/encounter-list-nurse` (y en `pointerdown` sobre enlaces a listas), respetando **«Eloísa original»**.

## 0.48.378

- **Persistencia sin PHI del precalentamiento entre recargas y semilla post-sync para Gestión de cuidados** (`salud/hhr-eloisa-chart-warmup-main.js`, `DEC-084`):
  - Reacciona al evento no-PHI `phase: 'session'` para hidratar contexto numérico (`facId`, `hcpId`, `roleId`, `tid`) y disparar `warmPreSync` inmediatamente al recargar (`F5`) una ficha médica o de enfermería.
  - Persiste en `sessionStorage` únicamente plantillas `{encId}` validadas por la lista blanca estricta (cero IDs de episodio ni PHI, acopladas al hash de sesión y borradas en `/auth/*`, `401`/`403` o `clear()`).
  - Habilita en `buildPostSyncSeed` las lecturas compartidas de Resumen para **Gestión de cuidados** desde la primera ficha (excluyendo `observationEntry`, exclusivo de ficha médica).

## 0.48.377

- **Preconexión al backend, fusión del arranque de sesión y siembra de precalentamiento tras recargas** (`salud/hhr-eloisa-net-optimizer-main.js`, `fichamedico/inject-fichamedico.js`, `DEC-083`):
  - Inyecta `<link rel="preconnect" crossorigin>` y `dns-prefetch` hacia `fichamedicoback.rayensalud.cl` en `document_start` (desactivado en **«Eloísa original»**), adelantando el handshake TCP/TLS tanto al iniciar sesión como al recargar.
  - Normaliza las claves de `Accept` JSON y `credentials` por defecto (`same-origin`) para fusionar en un único RTT el sondeo pasivo de arranque de `inject-fichamedico.js` con `/api/auth/session` de NextAuth, mantiene `cache: 'no-store'` obligatorio en lecturas autoritativas de estado, captura y escritura, y silencia sondeos pasivos en `/auth/*` con enfriamiento de 8 s en `/dashboard/*`.
  - Siembra en memoria `lastBackRequest` y emite un evento no-PHI (`facId`, `hcpId`, `roleId`, alcance hasheado) desde `/api/auth/session` vigente para habilitar el precalentamiento inmediato tras recargas en frío.

## 0.48.376

- **Rendimiento del estado único de carga: observador agrupado por cuadro, sin clonación profunda ni reflujos forzados** (`ficha/hhr-ficha-loading-stage.js`, `DEC-082`):
  - Agrupa las ráfagas de mutaciones durante la hidratación de recargas y aperturas de ficha en un único pase por cuadro (`requestAnimationFrame`), ignorando mutaciones propias de `#hhr-ficha-loading-stage` y manteniendo respuesta inmediata al cambiar a **«Eloísa original»**.
  - Sustituye `cloneNode(true)` en `hasNonScriptBodyContent` por un recorrido iterativo sin asignaciones de nodos DOM.
  - Lee y cachea `getBoundingClientRect` de la barra superior y de pestañas antes de escribir atributos/variables CSS en `:root` (invalidando solo al redimensionar o cambiar de nodo), reduciendo en pruebas CDP de 120 a 2 los reflujos de hidratación.

## 0.48.375

- **Contadores ocultos y en cero de Aislamiento y Notificaciones en la barra verde** (`ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `DEC-081`):
  - Corrige la regresión de `0.48.372` donde `transform: none` sobre `.MuiBadge-badge` anulaba `.MuiBadge-invisible` y mostraba el número `0` superpuesto sobre los íconos de **Aislamiento** y **Notificaciones**.
  - Mantiene ocultos todos los contadores `.MuiBadge-invisible`, vacíos o en `0` (`data-hhr-bar-badge-zero`), y posiciona fuera del ícono (esquina superior derecha, simétrico al contador de Gestor documental) únicamente los avisos activos `>= 1`.

## 0.48.374

- **«No reanimación» y «Sin validar» en la barra verde, guarda completa de cambios pendientes y columna de hora actual en Plan de tratamiento** (`ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan.css`, `DEC-080`):
  - **Barra verde del paciente**: proyecta las píldoras **`No reanimación`** (rojo clínico cuando el interruptor de `#alertEntrySection` está marcado) y **`Sin validar`** (ámbar cálido cuando `#medicationEntrySection` indica tratamiento sin validar) junto a la cama y Alergias, sin consultas HTTP extra, con persistencia en memoria entre pestañas del mismo episodio y salto directo a su sección (enfocando «Validar tratamiento» en Fármacos).
  - **Guarda completa de «Cambios pendientes»**: `Alt+Shift+←/→` con cambios sin firmar abre el mismo resguardo con foco seguro en **«Revisar firma»** en lugar de ignorar la tecla, y `beforeunload` protege contra cierre o recarga accidental únicamente mientras existen cambios sin firmar (sin doble confirmación al elegir explícitamente **«Cambiar igual»**).
  - **Columna de hora actual en «Plan de tratamiento»**: destaca discretamente la columna correspondiente al día y hora actuales en `Pacific/Easter` (filete superior teal en cabecera y guía vertical continua en las filas, respetando intactos los iconos y marcas nativas), actualizándose automáticamente al cambiar la hora; todo revierte en **«Eloísa original»**.

## 0.48.373

- **Guarda visible de cambios sin firmar al cambiar de paciente y protección extendida de cursor y borradores locales** (`ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-patient-switcher.css`, `ficha/hhr-ficha-discharge-caret-main.js`, `ficha/ficha-memory-runtime.js`, `ficha/hhr-ficha-drafts.js`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-reading-labels.css`, `DEC-079`):
  - **Guarda de cambios sin firmar en la barra verde**: cuando existe la barra inferior nativa de «Cambios pendientes» de Eloísa, muestra un aviso compacto `• Sin firmar` junto a los controles `‹ ›` del conmutador de ronda (su clic enfoca y abre directamente la acción nativa de término/firma) e intercepta el cambio a otro paciente por `‹`/`›` o lista desplegable con una confirmación de un paso cuyo foco por defecto es **«Revisar firma»** y ofrece **«Cambiar igual»** como confirmación explícita.
  - **Estabilidad de cursor (`MAIN` world) extendida**: amplía `hhr-ficha-discharge-caret-main.js` para preservar la posición del cursor durante re-renders de React/MUI en diálogos clínicos (Enmendar evolución, Interconsulta, Solicitud quirúrgica) y en las tarjetas de **Observaciones de entrega de turno** y **Alertas / Gestión de visitas**, permaneciendo completamente inactivo en **«Eloísa original»**.
  - **Borradores locales por contexto (24 h, por paciente y episodio)**: extiende `ficha-memory-runtime.js` y `hhr-ficha-drafts.js` para guardar y ofrecer recuperación de borradores en **Enmendar evolución**, **Interconsulta**, **Solicitud quirúrgica**, **Observaciones de entrega de turno** y **Alertas / Gestión de visitas** (ignorando el texto automático «No reanimación» de Eloísa), descartándolos al guardar o enviar y limpiándolos al salir; todo revierte en **«Eloísa original»**.

## 0.48.372

- **Ejecución de cuidados corregida, foco único global, días de Dispositivos invasivos (IAAS) y armonización de barra verde, Alergias y confirmaciones** (`ficha/hhr-ficha-views.css`, `ficha/hhr-ficha-controls.css`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-ficha-reading-surfaces.js`, `ficha/hhr-ficha-order-details.css`, `ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-themes.css`, `DEC-078`):
  - **Ejecución de cuidados (`/dashboard/care-plan-execute`)**: corrige el selector compuesto en `hhr-ficha-views.css` (`html:is([data-hhr-ficha-theme="compact"], [data-hhr-care-owns-view])`) para que la vista independiente desde el menú lateral reciba íntegramente las reglas Compacto de filtros, tarjetas, botones y tablas.
  - **Foco único global en `MuiOutlinedInput`**: elimina el doble borde de foco verde desde `hhr-ficha-controls.css` para todos los campos outlined en vistas compactas y Ejecución de cuidados, manteniendo un único anillo limpio en `.MuiOutlinedInput-notchedOutline`.
  - **Chevron discreto y selector de «Estado» unificados**: extiende el chevron sin texto (`⌄`/`⌃`) y el centrado/ajuste del selector `<Select>` de «Estado» a **Solicitud de examen**, **Órdenes de atención**, **Interconsultas**, **Quirúrgica**, **Dispositivos invasivos** y **Alergias/RAM**.
  - **Dispositivos invasivos (IAAS)**: muestra los días transcurridos desde la instalación en hora `Pacific/Easter` junto a la fecha (con resalte cálido `>= 7 d` análogo a los días de ATB), señala caducidad (`vence hoy` / `vencido`) y libera el ancho fijo de `300 px` en observaciones para eliminar desbordamiento horizontal.
  - **Barra verde, Alergias/RAM pobladas y diálogos de confirmación**: armoniza las herramientas de la barra verde (`32×32`) y la insignia de **Aislamiento** (píldora cálida de `16 px` simétrica al contador de **Gestor documental**), da ritmo compacto con punto rojo discreto y píldoras activas/graves a las tablas pobladas de **Alergias / RAM**, y normaliza a tipo oración (`Cancelar`, `Continuar`) los botones en mayúsculas de diálogos de confirmación en ficha, listas y cuidados; todo revierte en **«Eloísa original»**.

## 0.48.371

- **Pulido visual y compactación de Diagnóstico, Alertas/Visitas y Procedimientos en el Resumen** (`ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-round-layout.css`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-reading-labels.css`, `ficha/hhr-ficha-order-details.css`, `ficha/hhr-ficha-controls.css`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-tokens.css`, `DEC-077`):
  - **Diagnóstico más compacto, estrellas alineadas y selector de «Estado» ceñido**: reúne descriptor clínico y código CIE-10 en una sola línea con separador `·` incluso cuando MUI extiende `.MuiBox-root` al `100 %`, alinea en el mismo eje vertical la estrella principal rellena y las estrellas secundarias interactivas (`0 px` de desfase), y ajusta el cuadro selector de «Estado» al contenido exacto sin márgenes vacíos ni desfase superior.
  - **Formularios de «No reanimación» y «Gestión de visitas» compactos**: reduce la altura del campo y del botón de envío («Agregar alerta», «Agregar observación de visita») a `30 px` (`13 px` / `12 px`), retira la colisión visual con la etiqueta flotante `Observaciones` y su muesca `legend`, alinea a ras campo y botón y elimina el doble borde de foco verde dejando un único anillo limpio en `.MuiOutlinedInput-notchedOutline`, junto a interruptores más compactos (`zoom: .72`).
  - **Procedimientos con chevron discreto y columna «Estado» alineada y ceñida**: reemplaza el texto repetido «Ver más» por un icono chevron sutil de `24×24` (`--hhr-icon-chevron-down`, con `title="Ver más"`/`"Ver menos"` y nombre accesible nativo intacto) y mantiene centradas en el mismo eje (`<= 1 px`) las etiquetas «Solicitada» y «Realizada», con un cuadro selector ajustado sin espacios vacíos laterales; todo revierte en **«Eloísa original»**.

## 0.48.370

- **Barra HHR integrada en la cabecera verde reemplazando el botón de usuario de Eloísa, con cierre de sesión integrado** (`centro/hhr-operations-bar-runtime.js`, `centro/hhr-ui.js`, `salud/hhr-connection-labels.js`, `salud/hhr-connection-presentation.js`, `contenido/content-prescription-print.js`, `ficha/hhr-ficha-controls.css`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-transitions.css`, `DEC-076`):
  - Reemplaza visualmente el botón de usuario nativo de Eloísa (`button[aria-controls="menu-appbar"]`) en la barra verde superior por nuestra barra de extensión como una cápsula blanca elevada (`36 px`, radio `10 px`, claramente diferenciada del resto de la aplicación y siempre nítida sin atenuación por inactividad), manteniendo la campana de notificaciones a su izquierda, el árbol de React intacto y la barra detrás del menú lateral izquierdo (`z-index: 1160 < 1200`).
  - Organiza los controles en dos zonas claras: herramientas HHR (`Centro HHR`, `Recetas`, `Exámenes`) y cuenta/sesión (`Nombre Apellido ▾` + acceso directo de cierre de sesión), liberando la fila de pestañas en ficha y la fila de filtros en listas de trabajo.
  - Al pulsar el usuario se abre un menú unificado en estilo Compacto con identidad completa (nombre, cargo y establecimiento), **Conexiones HHR** con estado vivo, **Ajustes y vista**, **Añadir cuenta** y **Cerrar sesión** en tinta de alarma ejecutando la acción nativa de Eloísa; el botón directo de salida en el extremo derecho ofrece una confirmación discreta de un paso para evitar cierres accidentales.
  - Adapta la distribución en pantallas angostas (`<= 1024 px` y móvil `390 px`) sin desbordamiento y revierte por completo al botón original de Eloísa al activar **«Eloísa original»**.

## 0.48.369

- **Cuadro de diálogo de usuario (`#menu-appbar`) y botón de cuenta en estilo Compacto** (`ficha/hhr-ficha-controls.css`, `ficha/hhr-ficha-tokens.css`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-discharge.js`, `DEC-075`):
  - Rediseña el menú desplegable de cuenta de Eloísa (`#menu-appbar`) en listas de trabajo, ficha clínica y Ejecución de cuidados al lenguaje visual Compacto: tarjeta de radio `8 px` con borde fino `#dce5e2` y sombra flotante suave, banda superior `#f7f9f8` para identidad profesional (`15 px / 600` nombre, `12 px / 600` cargo y `12 px` establecimiento en una línea), divisor fino y acciones compactas de `32 px` con iconos de contorno de `16 px` (`--hhr-icon-user-add`, `--hhr-icon-logout`) alineados al margen de lectura de `16 px` y **«Cerrar sesión»** en tinta de alarma.
  - Armoniza el botón de usuario de la barra verde superior con avatar compacto traslúcido (`26 px`) y corrige la legibilidad del cargo (blanco suave en lugar de negro sobre verde oscuro), con reversión completa en **«Eloísa original»**.

## 0.48.368

- **Cursor estable y borradores locales en Alta, más etiqueta «Alta médica» unificada en Lista de trabajo Médico** (`ficha/hhr-ficha-discharge-caret-main.js`, `ficha/hhr-ficha-discharge.js`, `ficha/hhr-ficha-discharge.css`, `ficha/hhr-ficha-drafts.js`, `ficha/ficha-memory-runtime.js`, `contratos/message-contract.js`, `listas/hhr-worklist-print-column.js`, `listas/hhr-native-worklist-presentation.js`, `DEC-074`):
  - Evita que el cursor salte al final del texto al pausar la escritura sobre campos preexistentes en la sección **Alta**: protege sincrónicamente la selección y el desplazamiento ante resincronizaciones programáticas de `.value` en mundo MAIN y revierte saltos no solicitados de selección o foco en el mundo aislado, sin interferir con navegación explícita por teclado o clic ni con **«Eloísa original»**.
  - Guarda localmente en este equipo —aislados por profesional y episodio, con vencimiento a las 24 h y sin mezclarlos con borradores de Evolución— los textos ingresados en **todos los campos editables de Alta** (con volcado rápido al escribir y al salir de cada campo, cambiar de paso, cerrar la pestaña o pulsar atrás en el navegador), ofreciendo **«Recuperar borrador»** o **«Descartar»** al volver y retirando el respaldo al descartar o confirmar el alta.
  - Unifica la etiqueta **«Alta médica»** en **Lista de trabajo Médico** («Pacientes egresados de alta») al mismo formato compacto y minimalista que en Gestión de cuidados (`18 px`, radio `4 px`, `11 px / 600`, verde suave `#e8f3ee` / `#225a45` con borde `#b9d6c8`, alineada al borde del nombre cuando baja de línea).

## 0.48.367

- **Etiqueta «Externo» minimalista, barra de extensión detrás del menú lateral y cabecera unificada de Evolución** (`ficha/hhr-ficha-order-details.js`, `ficha/hhr-ficha-order-details.css`, `ficha/hhr-ficha-discharge.js`, `ficha/hhr-ficha-discharge.css`, `centro/hhr-ui.js`, `ficha/hhr-ficha-daily-reports.css`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-evolution-stack.js`, `ficha/hhr-ficha-evolution-stack.css`, `ficha/hhr-ficha-evolution-authors.js`, `ficha/hhr-ficha-evolution-authors.css`, `DEC-073`):
  - Compacta la etiqueta **«Externo»** en **Fármacos** (y en **Receta de Alta**) al mismo formato minimalista de `18 px`, radio `4 px`, `11 px / 600` y tinte suave en línea junto al nombre del medicamento, tanto si Eloísa la dibuja como `MuiChip` o como `MuiBox`.
  - Ajusta el `z-index` de la barra flotante de extensión (`1250 → 1150`) y del botón de informes del día (`1201 → 1151`) para mantenerse sobre el AppBar (`1100`) pero **detrás del menú lateral izquierdo** de Eloísa (`MuiDrawer`, `1200`), pasando a segundo plano bajo el telón oscuro al abrir la barra lateral.
  - Deja únicamente **«Evolución»** en el título de la tarjeta (tanto en ficha médica como en Gestión de cuidados) y presenta siempre la fecha, hora y autoría de la primera evolución en el mismo formato unificado (`Hoy/Ayer · dd-mm-aaaa` + `Médico/Enfermería  HH:MM · Autor`) que el resto de las evoluciones, incluso antes de cargar la pila o cuando la nota actual no coincide con la ventana de 14 días.

## 0.48.366

- **Horario exacto de Rapa Nui en todas las evoluciones y primera evolución sin duplicar** (`ficha/ficha-evolution-notes.js`, `ficha/hhr-ficha-evolution-stack.js`, `ficha/hhr-ficha-evolution-reader.js`, `DEC-072`):
  - Corrige el desfase de **−2 horas** que afectaba todas las evoluciones (médicas, de enfermería y del resto de profesiones, tanto en la pila del Resumen como en el lector «Ver evoluciones»): las marcas sin offset (`OBE_PUBLISH_DATETIME` / `publishDatetime`) que entrega el historial de Eloísa ya vienen en hora local de Rapa Nui (`Pacific/Easter`) y ahora se leen sin restar 2 horas (incluidas las de madrugada entre `00:00` y `01:59`, que antes retrocedían al día anterior), mientras las marcas con offset explícito (`Z` o `±HH:MM`) siguen convirtiéndose con `Intl`.
  - Elimina la repetición de la primera evolución en la tarjeta **Evolución** (en ficha médica y en Gestión de cuidados / Valoración): al coincidir la hora con la cabecera nativa de Eloísa y blindar el emparejamiento frente a nombres completos (`HCP_LEGAL`) vs. abreviados, cruce de minuto (±1 min), entidades HTML, rótulos `Evolución:`/`Valoración:` y vistas truncadas con «Leer más», la nota actual se muestra una sola vez al inicio en el formato unificado.

## 0.48.365

- **Signos vitales sin solapamiento de «· Exámenes», Examen Físico Enfermera y Balance Hídrico en estilo Compacto** (`ficha/hhr-ficha-round-layout.css`, `ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-reading-surfaces.js`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-table-axes.css`, `DEC-071`):
  - Acota las reglas de media columna de solicitudes vacías a `:not([data-hhr-round-side])`, eliminando la colisión de especificidad que dibujaba el texto «· Exámenes» encima de `T° ax.` en **Signos vitales** cuando el paciente no tenía Reposo ni Régimen.
  - Reconoce **Examen Físico Enfermera** (y **Examen físico** poblado, `data-hhr-reading="physical-exam"`) con tarjeta limpia de `1 px`, título en tipo oración (`15 px / 600`), encabezado `#edf3f0` alineado al eje de lectura del Resumen, `Fecha realización` discreta, columna `Acciones` compacta con iconos grises suaves y reversibilidad total en **«Eloísa original»**.
  - Unifica **Balance hídrico** con registros al lenguaje minimalista de Compacto: tabla *full-bleed* sin marco gris interno ni sangría vacía, encabezados `#edf3f0` alineados a cada columna, cifras tabulares derechas en `Ingreso`/`Egreso`, controles de filtro de `30 px` con bordes suaves y banda inferior limpia (`#f2f6f4`) para `Total Ingresos y egresos` y `Balance Neto` en acento teal.

## 0.48.364

- **Estado de carga y transiciones compartidas con barra verde continua entre ficha médica y Gestión de cuidados** (`ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`, `listas/hhr-worklist-print-column.js`, `listas/hhr-continuous-worklist-main.js`, `listas/hhr-nursing-worklist.js`, `listas/hhr-nursing-worklist.css`, `DEC-070`):
  - Preserva la **barra verde superior de Eloísa en todo momento** al recargar o navegar entre listas y fichas (médicas y de Gestión de cuidados): se pinta desde el cuadro 0 en `html` y el escenario de carga mientras no existe la cabecera real, y pasa de inmediato a `data-hhr-loading-topbar` para dejar viva y descubierta `header.MuiAppBar-root` o `#menu-app-bar-element` en cuanto está montada (0 px de salto vertical).
  - Unifica el estado de carga de **Lista de trabajo Médico** y **Gestión de cuidados** (incluyendo Hospitalizados, Egresos e Interconsultas) en un único constructor compartido (`HhrWorklistPrintColumn.loadingTable`) y una sola hoja de estilos: columnas ya adaptadas desde el primer instante (`Imprimir` en lugar de `GES`, sin salto horizontal), 5 filas compactas de `34 px` con brillo suave y sin el bloque gris de paginación en `tfoot`.
  - Corrige el cierre prematuro del escenario de carga en listas (reconoce `header.MuiAppBar-root` sin `id`, evita confundir filas con `.MuiSkeleton-root` por filas reales y cede limpiamente a la tabla compacta compartida) y unifica la disolución en `160 ms cubic-bezier(.2, 0, 0, 1)` (instantánea con `prefers-reduced-motion: reduce` y 100 % desactivada en **«Eloísa original»**).

## 0.48.363

- **Higiene CSS y ajuste de línea base de forma del código** (`ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-views.css`, `ficha/hhr-ficha-history.css`, `ficha/hhr-ficha-order-details.css`, `ficha/hhr-ficha-tokens.css`, `ficha/hhr-ficha-*.css`, `ficha/hhr-ficha-*.js`, `scripts/code-shape-baseline.json`):
  - Reduce en **117** los `!important` heredados (`420 → 303`, `-28 %`) resolviendo colisiones por especificidad limpia sin cambios visuales: `hhr-ficha-themes.css` (`134 → 89`), `hhr-ficha-views.css` (`23 → 0`), `hhr-ficha-history.css` (`47 → 9`) y `hhr-ficha-order-details.css` (`18 → 7`).
  - Reduce las líneas anchas (`> 160` caracteres) de **`182 → 118`** (`-35 %`): lleva toda la carpeta `extension/ficha/` (CSS y JS) a **`0` líneas anchas** y todas las hojas `.css` de la extensión de `45 → 2` (dejando solo los dos íconos PNG en base64 de `hhr-nursing-worklist.css`), y retira la declaración duplicada de `--hhr-icon-notes` en `hhr-ficha-tokens.css`.
  - Actualiza `scripts/code-shape-baseline.json` para impedir regresiones futuras y deja documentada la auditoría de los `22 :has()` residuales (todos activos para esqueletos de frame 0 o estados sincrónicos sin JS).

## 0.48.362

- **Compactación de las tablas de «Receta de Alta»** (`ficha/hhr-ficha-discharge.js`, `ficha/hhr-ficha-discharge.css`, `DEC-068`):
  - Alinea las tablas internas de `Fármacos`, `Producto no farmacológico` e `Indicaciones libres` dentro de Alta al ritmo visual de `Fármacos` del Resumen: traduce el encabezado «Indication» a **«Indicación»**, reemplaza el triángulo grande de «Tiempo» por cifras tabulares compactas (`0 d`, `1 d`), normaliza la etiqueta `Alta` (y `ATB`/`SOS`) a `18 px` / `4 px` / `11 px` en línea junto al medicamento, expande o muestra «LEER MÁS» en minúsculas discretas (`Leer más`) y estiliza los títulos y botones de fila.
- **Vista dedicada para «Antecedentes» y modal «CUDYR» en listas** (`ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-views.css`, `listas/hhr-nursing-worklist.css`, `DEC-069`):
  - Registra la pestaña `encounter-event-tab-antecedents` como `main[data-hhr-ficha-view="antecedents"]` con tarjetas sin sombra y borde de `1 px`, títulos `15 px / 600`, tablas compactas de `13 px`, etiquetas `18 px` y controles de `26/28 px`.
  - Aplica la geometría minimalista de Compacto (`8 px`, borde `1 px`, sombra flotante estándar, telón al `32 %`, controles de `28/32 px`) al modal nativo «CUDYR» y demás diálogos nativos abiertos desde las listas de trabajo (Gestión de cuidados y lista médica), preservando intacto el alto de las filas de la lista y la reversibilidad total en **«Eloísa original»**.

## 0.48.361

- **Unificación minimalista de todos los cuadros emergentes propios de la extensión** (`centro/hhr-center-styles.js`, `centro/hhr-center-primitives.js`, `clinico/clinical-checklist.css`, `entrega-enfermeria/nursing-handoff-dialog.css`, `entrega-enfermeria/nursing-handoff-editor.css`, `ficha/hhr-ficha-reminders.css`, `plantillas/hhr-nurse-templates-styles.js`, `ficha/hhr-ficha-evolution-authors.css`, `ficha/hhr-ficha-patient-switcher.css`, `listas/hhr-nursing-worklist.css`, `DEC-067`):
  - Alinea **Centro HHR** y sus avisos flotantes (`#hhr-clinical-page-notices`) al lenguaje visual de Compacto: radio de `8 px`, borde de `1 px`, sombra flotante estándar (`rgb(17 38 34 / 18%)`), telón al `32 %` sin desenfoque pesado, título de `15 px / 600`, botón de cierre de `28 px` y tipografía `Inter`.
  - Alinea **Pautas clínicas** (Braden, Braden Q, Caídas adulto/pediátrico, preservando el ajuste sin desplazamiento en `1280 × 720` de `DEC-053`), **Entrega de turno de enfermería**, **Recordatorios personales**, **Plantillas de enfermería**, **Lector de evoluciones / Scores**, **Selector de pacientes** y **«Un día como hoy»** a la misma geometría, paleta `--hhr-ficha-*` y encabezados blancos limpios.

## 0.48.360

- **Unificación global de cuadros emergentes nativos de Eloísa en la ficha** (`ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-dialogs.css`, `ficha/hhr-ficha-themes.css`, `DEC-066`):
  - Extiende el estilo minimalista de Compacto a todos los formularios nativos del Resumen, Antecedentes y Ejecución de cuidados (encabezado blanco `15 px / 600`, controles `28 px`, rótulos encima de los campos, franja antropométrica en Fármacos, pie fijo `[data-hhr-form-footer]` y botones en minúsculas).
  - Unifica los diálogos nativos de solo lectura o detalle sin inputs (p. ej. historial de signos vitales, «Leer más», gestor documental) con `[data-hhr-detail-dialog]`, tablas compactas y botón de cierre `28 px`.
  - Alinea al mismo estilo todos los menús (`⋮`), listas `<Select>`, autocompletado (`[data-hhr-ficha-menu]`), selectores de fecha y hora MUI (`[data-hhr-ficha-picker]`), confirmaciones generales (borde `1 px` y sombra estándar) y avisos flotantes `MuiSnackbar` (`[data-hhr-ficha-toast]`), limpiando el 100 % de las marcas al volver a **«Eloísa original»**.
- **Robustez de carga del paquete diferido `ficha-view`** (`contratos/center-bundle-contract.js`, `contratos/shared-text-dom.js`, `contratos/clinical-formatters.js`, `ficha/hhr-dom-observer-hub.js`): hace idempotentes las utilidades base y las antepone en `ficha-view` para evitar fallos si el precalentamiento en `document_start` llega antes que `document_idle`.

## 0.48.359

- **Unificación visual de todos los cuadros de diálogo de la sección Alta** (`ficha/hhr-ficha-discharge.js`, `ficha/hhr-ficha-discharge.css`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-dialogs.css`, `DEC-065`):
  - Extiende el estilo Compacto a todos los diálogos abiertos desde Alta —no solo «Indicaciones - Fármacos», sino también diálogos secundarios de formulario o detalle (p. ej. Producto no Farmacológico), confirmaciones, menús y listas desplegables/autocompletado— manteniendo intactos los diálogos ajenos (Confirmar firma, Datos del paciente y el editor de Evolución/Valoración) y limpiando el 100 % de las marcas al volver a **«Eloísa original»**.
  - Limpia el encabezado con fondo blanco de `15 px`, separador fino y controles de ventana de `28 px`; contiene la franja antropométrica (`Última actualización`, `Peso[kg]`, `Talla[cms]`, `IMC` tabular e icono de edición de contorno de `16 px`) en una banda suave; compacta interruptores (`Todos`, `Permanente`, `Medicamento externo al hospital`), casillas, radios y botones en minúsculas; y fija el pie de acciones para evitar cortes en pantallas bajas.
  - Corrige el contador duplicado de caracteres (`0/4000` y `0 / 4.000`) omitiendo `data-hhr-chars` cuando Eloísa ya muestra un contador nativo en `.MuiFormHelperText-root`.

## 0.48.358

- **Alergias y RAM siempre visibles en la barra verde** (`ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-patient-bar.css`, `ficha/hhr-eloisa-sections.js`, `DEC-063`):
  - Detecta Alergias o RAM registradas en el Resumen sin realizar llamadas HTTP adicionales ni persistir datos en almacenamiento, y proyecta una píldora discreta de alto contraste junto a la cama en la barra verde (con resumen en el tooltip y salto directo a la sección al hacer clic, volviendo automáticamente a Resumen si se está en otra pestaña).
  - Conserva la etiqueta en memoria dentro del mismo episodio al desplazarse por `Fármacos` o cambiar a `Plan de tratamiento`, limpiándola de inmediato al cambiar de paciente o al volver a **«Eloísa original»**.
- **Micro-jerarquía de stewardship en `Fármacos`** (`ficha/hhr-ficha-reading-surfaces.js`, `ficha/hhr-ficha-order-details.css`, `DEC-064`):
  - Diferencia visualmente el chip **`ATB`** (tinte teal suave) del chip **`SOS`** (tono neutro de menor jerarquía).
  - Resalta de manera discreta los días de tratamiento cuando un antimicrobiano lleva `≥ 7 d` (`data-hhr-atb-days="prolonged"`), manteniendo cifras tabulares, contraste `≥ 4,5:1` y la paleta cerrada de la vista.
- **Disolución suave (`120 ms`) del estado único de carga (`DEC-061`)** (`ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`):
  - Desvanece la silueta de carga en `120 ms` con `pointer-events: none` tras liberar de inmediato la interactividad de la ficha (retiro instantáneo en `0 ms` bajo `prefers-reduced-motion: reduce` o al volver a **«Eloísa original»**).

## 0.48.357

- **Desacople de módulos al borde del techo de 800 líneas y reducción de `!important` en CSS** (`ficha/hhr-ficha-round-map.js`, `ficha/hhr-ficha-round-layout.js`, `ficha/hhr-ficha-themes.css`, `ficha/hhr-ficha-controls.css`, `manifest.json`, `contratos/center-bundle-contract.js`):
  - Extrae el reconocedor puro de lectura del DOM de la ronda a `ficha/hhr-ficha-round-map.js` (`322` líneas, `0` líneas anchas), bajando `ficha/hhr-ficha-round-layout.js` de `796` a `508` líneas (`0` líneas anchas).
  - Separa los controles, botones unificados, selectores de estado y foco en `ficha/hhr-ficha-controls.css` (`209` líneas con **`0` `!important`**, `0` `:has()` y `0` líneas anchas), bajando `ficha/hhr-ficha-themes.css` de `779` a `575` líneas y de `151` a `134` `!important` (`-17`).
- **Eliminación de los 27 selectores `:has()` de UI propia de la extensión (`49` → `22` en todo el repositorio)** (`entrega-enfermeria/nursing-handoff-editor.*`, `centro/hhr-center-styles.js`, `centro/hhr-center-workspace-styles.js`, `centro/hhr-lab-request-styles.js`, `contenido/content-exam-request-print.js`, `scripts/code-shape-baseline.json`):
  - Reemplaza los `13` `:has()` del editor de entrega de enfermería por marcas explícitas de estado (`data-empty`, `data-conflict`, `data-loading`, `data-comparing-empty`) sincronizadas por `syncUiState()`.
  - Reemplaza los `13` `:has()` de Centro HHR (`hhr-center-styles.js`, `hhr-center-workspace-styles.js`, `hhr-lab-request-styles.js`) y el `:has()` de combinación de órdenes de exámenes por clases `.is-checked`, `:focus-within` y marcas estructurales (`data-imaging-summary`, `data-group-editing`, `data-has-items`, `data-has-route`).
- **Corrección de colisión de atributo DOM**: renombra `data-hhr-patient-name-row` en `ficha/hhr-ficha-patient-switcher.*` a `data-hhr-round-nav-host` para no superponerse con `listas/hhr-native-worklist-presentation.js`.

## 0.48.356

- **Reducción de carga JS eager en cada página de Eloísa (~90 KB menos en `document_idle`) y corrección de inyección `document_start`** (`manifest.json`, `contratos/center-bundle-contract.js`, `contratos/eloisa-map-main.js`, `salud/relay-reinjection-runtime.js`, `contenido/content-prescription-print.js`):
  - Elimina la carga duplicada de `contratos/message-contract.js`, `contratos/eloisa-map.js` y `ficha/hhr-ficha-themes.js` entre `document_start` y `document_idle` (`-30,3 KB`), asegurando la paridad de reinyección en `salud/relay-reinjection-runtime.js`.
  - Separa la ruta del mapa de Eloísa en mundo `MAIN` (`contratos/eloisa-map-main.js`, con paridad byte a byte verificada por `check:contracts` y guardia anti-colisión `MAIN`/`ISOLATED` en `check:load-order`), corrigiendo el recorte silencioso de Chromium cuando una misma ruta aparece en ambos mundos en `document_start` y garantizando `HhrEloisaMap` desde el primer frame para `hhr-ficha-themes.js` y `hhr-ficha-loading-stage.js` (`DEC-061`).
  - Difiere `centro/hhr-clinical-write-client-runtime.js` (`-10,2 KB`) y el panel completo de conexiones (`salud/hhr-connection-action-model.js`, `salud/hhr-connection-repair-controls.js`, `salud/hhr-connection-center-runtime.js`, `-28,2 KB`) al bundle bajo demanda `center`, dejando en el arranque únicamente el indicador liviano `salud/hhr-connection-badge-runtime.js` (`~2,5 KB`).
  - Separa los auxiliares DOM de solicitud de exámenes (`centro/exam-request-dom.js`, `~1,8 KB`) del extractor PDF del service worker (`centro/exam-request-print.js`, `15 KB`) y mueve `contenido/content-exam-request-print.js` al bundle diferido `ficha-view`.
- **Consolidación de observadores DOM y temporizadores de cambio de día en `ficha/hhr-dom-observer-hub.js`** (`contracts/extension-contracts.d.ts`, `ficha/hhr-dom-observer-hub.js`):
  - Incorpora `watchElement()` (multiplexado por nodo/configuración con conteo de referencias y desconexión automática en cero) y migra los observadores sueltos de `contenido/content-prescription-print.js`, `ficha/hhr-ficha-reading-labels.js`, `ficha/hhr-ficha-round-layout.js` y `ficha/hhr-ficha-summary-actions.js`.
  - Incorpora `watchDayChange()` basado en un único `setTimeout` calculado hasta la medianoche de Rapa Nui (`Pacific/Easter`) más despertar al volver a la pestaña, reemplazando los sondeos `setInterval(..., 60_000)` de `ficha/hhr-ficha-evolution-reader.js` y `ficha/hhr-ficha-evolution-stack.js`.

## 0.48.355

- **Plan de tratamiento: primera columna más angosta y prioridad visual a la programación horaria** (`ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan.css`, `DEC-062`):
  - Acota la columna «Indicación» a `14–16 rem` (`224–256 px`) con separador vertical suave para que los campos de programación horaria ocupen la mayor parte del ancho de la tarjeta (~76–82 %) y se repartan proporcionalmente por día (`--hhr-plan-day-hours`) con alineación exacta entre encabezados y casillas (mínimo `3,75 rem` por hora antes de desplazar horizontalmente).
  - Corrige la abreviación de días con fecha de un dígito (`Ayer (1/12/2026)` → `Ayer 01/12`) y unifica el peso tipográfico de las indicaciones de cuidados.
- **Unificación visual de todos los cuadros emergentes, menús y listas del Plan de tratamiento** (`ficha/hhr-ficha-care-plan.js`, `ficha/hhr-ficha-care-plan.css`, `ficha/hhr-ficha-tokens.css`, `ficha/hhr-ficha-dialogs.js`, `ficha/hhr-ficha-themes.css`, `DEC-062`):
  - Rediseña el cuadro emergente de detalle de cada hora programada (tanto `Dialog` como `Popover`), reemplazando la barra verde sólida de Eloísa por un encabezado blanco con separador fino, título de `15 px`, marca horaria tabular de `12 px`, botones de acción de `28 px` con iconos de contorno de `16 px` (realce rojo suave en eliminar) y filas de detalle de `13 / 12 px`.
  - Extiende el estilo Compacto a todos los diálogos secundarios del Plan (edición, suspensión, omisión, ejecución, eliminación de series con radios y confirmaciones con foco seguro), así como a los menús de opciones (`⋮`) y listas desplegables (`listbox`) asociados, 100 % reversibles al volver a **«Eloísa original»**.

## 0.48.354

- Reduce el costo de recálculo de estilos de Chrome eliminando **48 selectores `:has()` estructurales** en la ruta caliente de la ficha clínica (`97` → `49` en todo el repositorio, fijando la nueva línea base en `scripts/code-shape-baseline.json`):
  - Reemplaza `:has()` de contenedores, tablas, diálogos y línea de tiempo por marcas `data-hhr-*` asignadas en O(1) dentro de los pases JS existentes (con limpieza automática al salir de Compacto) en `ficha/hhr-ficha-themes.css` (`18` → `2`), `ficha/hhr-ficha-reading-labels.css` (`18` → `7`), `ficha/hhr-ficha-reading-labels.js` (`2` → `0`), `ficha/hhr-ficha-care-plan.css` (`6` → `1`), `ficha/hhr-ficha-evolution-authors.css` (`6` → `0`), `ficha/hhr-ficha-history.css` (`4` → `0`), `ficha/hhr-history-date-navigation.js` (`2` → `0`), `ficha/hhr-ficha-order-details.css` (`1` → `0`) y `ficha/hhr-ficha-views.css` (`1` → `0`).
  - Conserva intactas las reglas CSS previas a JS de `ficha/hhr-ficha-loading.css` y los selectores de estado vivo en hojas de formularios (`:checked`, `:placeholder-shown`, `:disabled`, `tfoot` dinámico).

## 0.48.353

- **Navegación cama por cama en la barra verde** (`ficha/hhr-ficha-patient-switcher.js`, `ficha/hhr-ficha-patient-switcher.css`):
  - Agrega controles compactos `‹` y `›` junto al nombre del paciente para recorrer la ronda en orden del censo activo (mostrando la cama vecina en el tooltip y deshabilitando limpiamente los extremos), además del atajo `Alt+Shift+←` / `Alt+Shift+→` protegido contra campos de edición, diálogos abiertos y avisos de cambios pendientes sin firmar de Eloísa.
  - Al apuntar o enfocar `‹`, `›` o cualquier paciente del selector desplegable, envía `HHR_WARMUP_ENCOUNTER` al optimizador en `MAIN` para precalentar en paralelo cabecera, estado de alta y aislamientos antes del clic.
- **Carga calma en recargas `F5` de lista de trabajo y cambios lentos de pestaña** (`ficha/hhr-ficha-loading-stage.js`, `ficha/hhr-ficha-loading.css`):
  - Extiende el estado único de carga (`DEC-061`) a `/dashboard/encounter-list` y `/dashboard/encounter-list-nurse` (ocultando el splash `logo-simple.png`, la barra lineal y los esqueletos de tabla bajo una silueta calma de tabla hasta que llegan las filas reales; `0 ms` si la tabla ya está dibujada y 100 % inactivo en **«Eloísa original»**).
  - En cambios lentos a pestañas secundarias (`Plan de tratamiento`, `Historial`, `Antecedentes`) que siguen cargando tras `180 ms`, muestra una silueta discreta bajo las pestañas sin parpadear en cambios rápidos ni bloquear diálogos.

## 0.48.352

- Acelera el arranque, cambio de pestañas y asentamiento final de la ficha clínica (**Ola C**):
  - **Precalentamiento anticipado del bundle `ficha-view`** (`ficha/hhr-ficha-loading-stage.js`): solicita `LOAD_CENTER_BUNDLE('ficha-view')` en `document_start` al abrir o recargar una ficha y en `pointerdown` primario sobre cualquier enlace de paciente en la lista de trabajo (respetando **«Eloísa original»**), para que la presentación compacta ya esté inyectada cuando Eloísa termine de montar el Resumen.
  - **Cero llamadas redundantes a `patientHeaderData` y evoluciones precalentadas en paralelo** (`salud/hhr-eloisa-net-optimizer-main.js`, `salud/hhr-eloisa-chart-warmup-main.js`, `ficha/hhr-ficha-patient-bar.js`, `ficha/hhr-ficha-instruments.js`, `contenido/content-prescription-print.js`):
    - Reutiliza en memoria la pista cosmética de edad y cama del `patientHeaderData` `200 OK` de Eloísa (sin propagar nombre, RUN ni diagnóstico, con respaldo en `hhr-ficha-loading-stage.js` ante cargas en frío y fallback intacto a `readHeader`), ahorrando una lectura duplicada al service worker por ficha.
    - Al resolver `encounter/sync/<id>` `200 OK`, precalienta en paralelo las evoluciones de 14 días (`EVOLUTION_NOTES_REQUEST`) compartidas por la pila de evolución y los instrumentos, con ranura en memoria de `10 s` invalidada ante recarga o cambio de episodio.
    - Extiende el precalentamiento de un solo uso en `pointerdown` a la pestaña **Historial** (`RolesHistoryEntry`, `categoryEntryListHistory` y `getPatientEncounterHistoryReportServer` aprendido por sesión) y expone `HHR_WARMUP_ENCOUNTER` para precalentar episodios vecinos.
  - **Asentamiento exacto de la ronda sin sobreespera de sondeo** (`ficha/hhr-ficha-round-layout.js`): reemplaza el intervalo fijo de `60 ms` por temporización exacta del tiempo restante hasta los `200 ms` de quietud (`DEC-022`), disparada de forma reactiva desde `pack()`.

## 0.48.351

- Unifica la apertura y recarga de la ficha en Compacto en un **único estado visual de carga** (`DEC-061`), eliminando el logo pulsante de Eloísa y las transiciones encadenadas previas:
  - Carga `ficha/hhr-ficha-tokens.css`, `ficha/hhr-ficha-loading.css` y `ficha/hhr-ficha-loading-stage.js` en `document_start`, y aplica síncronamente la vista guardada desde `localStorage` en `ficha/hhr-ficha-themes.js` (respetando **«Eloísa original»**).
  - Oculta el splash de logo de Eloísa (`logo-simple.png`), los 5 bloques grises de pestañas en carga y la barra lineal indeterminada (`MuiLinearProgress`), manteniendo una sola silueta quieta del Resumen en la misma posición exacta (`0 px` de salto) mientras llegan cabecera, pestañas y tarjetas —sin saltos intermedios aunque `Diagnóstico` o `Signos vitales` lleguen vacíos— y liberándola de inmediato al asentarse la ficha (con tope automático de seguridad en JS y CSS).

## 0.48.350

- Corrige el diseño del Resumen compacto cuando **Signos vitales aún no tiene registros** (típico en pacientes recién ingresados, `00 h`) en `ficha/hhr-ficha-round-layout.js` y `ficha/hhr-ficha-round-layout.css`:
  - Mantiene el bloque **«Sin datos»** en su mismo lugar y formato agrupado compacto (`Sin registros` / `Sin permiso`, con `Exámenes`, `Cirugía` y `Signos vitales` dentro del grupo) junto a `Reposo` y `Régimen` —arriba de `Fármacos`— en vez de desplazar las secciones vacías al pie de la página con el fallback antiguo.
  - Elimina el fondo blanco residual en `Examen físico` y el icono de suspendidos desplazado en `Procedimientos`, y cubre el caso sin signos ni cuidados a ancho completo (`data-hhr-round-side="tiles full"`).
- Corrige el recorte del texto en el borde inferior del cuadro de **Evolución** (`ficha/hhr-ficha-evolution-stack.css` y `ficha/hhr-ficha-reading-flow.css`): agrega un margen de recorte inferior de superficie (`8 px`) sobre `#evolution[data-hhr-evo-stacked]` y atenúa suavemente la pista de desplazamiento (`18 px`, conservando `DEC-049`) para que la última línea visible nunca toque ni sobrepase el borde redondeado del cuadro.

## 0.48.349

- Incorpora el optimizador de red **Ola B** en `salud/hhr-eloisa-chart-warmup-main.js` y el canal de precalentamiento de un solo uso (`warm` / `clearWarm` / `onRequestEvent`) en `salud/hhr-eloisa-net-optimizer-main.js` (`world: MAIN`, `document_start`, 100 % reversible con **«Eloísa original»**) para romper la cascada serial de `2,04 s` al abrir una ficha clínica sin riesgo de datos clínicos obsoletos:
  - **Pre-sync en `t = 0`** (`pointerdown` primario sobre un enlace de ficha, transición SPA `pushState`/`replaceState` o inicio de `patientHeaderData` en la ficha activa, ignorando barridos de censo en lista): precalienta en paralelo `patientHeaderData`, `dischargeStatus` e `isolationEncounter` antes de que arranque `encounter/sync/<id>`.
  - **Post-sync estricto** (disparado en el milisegundo exacto en que `GET /api/encounter/sync/<id>` resuelve `200 OK`): lanza en paralelo `entrySummary/*`, `encounterFormEntry/*`, `lastEncounterEvent`, `getEstimatedDischarge`, `getFinishRegister` y `getPatientMedicalProblem` durante los `~618 ms` de montaje React previos a la Etapa 5, garantizando datos frescos posteriores a `sync`.
  - **Auto-aprendizaje por sesión (Médico y Enfermería)**: aprende las plantillas `GET` de solo lectura efectivamente usadas por el perfil activo (excluyendo consultas con `dateTimeFrom`/`dateTimeTo` y cualquier ruta con efectos laterales) y precalienta las 4 consultas de Plan de tratamiento en `pointerdown` de la pestaña, respetando el `limit` elegido en Ajustes.
  - **Consumo estricto de un solo uso (`TTL = 12 s`, solo en memoria)**: cada respuesta precalentada se entrega una única vez y se elimina al instante; las llamadas concurrentes se acoplan sobre el vuelo existente sin duplicarse, y cualquier escritura (`POST`/`PUT`/`PATCH`/`DELETE`), salida de ficha, `401/403` o cambio de sesión invalida y aborta de inmediato todo precalentamiento pendiente.

## 0.48.348

- Incorpora el optimizador de red **Ola A** en `salud/hhr-eloisa-net-optimizer-main.js` (`world: MAIN`, `document_start`, antes de `hhr-plan-page-size-main.js` e `inject-fichamedico.js`, 100 % reversible con el interruptor **«Eloísa original»**) para eliminar tráfico redundante de Eloísa sin retener jamás datos clínicos vencidos:
  - **Coalescing en vuelo (`TTL = 0 ms`)** para consultas `GET` idénticas simultáneas en `*.rayensalud.cl`, con aislamiento de `AbortSignal` por llamador y clonación síncrona de `Response` (elimina el 100 % de duplicados simultáneos en Plan de tratamiento, `3× core/setting`, `3× login/claim/getAllInApp` y ráfagas de arranque de `/api/auth/session`).
  - **Caché de sesión 0-PHI (`10 min`)** en memoria y `sessionStorage` de pestaña exclusivamente para catálogos estáticos de establecimiento y permisos (`core/setting`, `login/claim/getAllInApp`, `core/hospitalDepartment/facility`, `core/healthCarePractitioner/healthCarePractitionerRole`, `core/periodicitySchemaFacility`, `encounter/informedConsent`, `bedManagement/nurseStation` y catálogos `/api/core/*` de alergias/RAM), acelerando también recargas `F5`.
  - **Caché en memoria (`2 min`, invalidada ante cualquier escritura)** para la cuota global de adjuntos `evolutionaryfileblob/getTotalUsed` (`1,6–2,7 s` por ficha).
  - **Micro-caché en memoria (`4 s`, nunca persistida)** para `GET /api/auth/session`, respetando estrictamente `cache: 'no-store' | 'reload'` (preservando lecturas autoritativas de `inject-fichamedico.js`), omitiendo rutas de efectos laterales (`sync`, `discard*`, `set*`) y limpiando toda caché ante cambio de token, `401/403`, ruta `/auth` o mutaciones.

## 0.48.347

- Incorpora un perfilador de red **estrictamente 0-PHI por ruta normalizada** en `centro/hhr-eloisa-speed.js` (botón **«Copiar perfil de rutas (0-PHI)»** en Centro HHR → Ajustes → *Velocidad de Eloísa*, conservando intacto el botón «Copiar resumen» para reportes a Rayen):
  - Sanitiza todas las URLs de `*.rayensalud.cl` eliminando query strings, fragmentos, IDs numéricos, UUIDs y tokens (`normalizeRoute`).
  - Mide pico de concurrencia simultánea (`burstMax`), consultas idénticas duplicadas en vuelo (`inFlightDuplicates`), frecuencia de catálogos `/api/core/*`, protocolos observados y el ranking de rutas por tiempo acumulado y repetición (`profileReport`).

## 0.48.346

- Da holgura real bajo el techo de 800 líneas a los cuatro archivos troncales que quedaban cerca del límite, moviendo bloques cohesivos a sus hermanos existentes (y un solo módulo nuevo para gráficos/análisis de laboratorio):
  - `contenido/content-prescription-print.js`: **796 → 693 líneas** (`-103` líneas y `-4,5 KB` de JS eager), moviendo la composición diferida de Centro HHR (`createBundle`) a `centro/hhr-center-panel-runtime.js` (`163 → 319` líneas, dentro del paquete diferido `center`).
  - `clinico/clinical-checklist-dialog.js`: **793 → 676 líneas** (`-117` líneas), moviendo campos, recibo y cambio de versión a `clinico/clinical-checklist-assessment-view.js` (`35 → 191` líneas).
  - `centro/hhr-lab-center.js`: **792 → 562 líneas** (`-230` líneas), extrayendo el render puro DOM/SVG de análisis y tendencias Syslab a `centro/hhr-lab-analysis-view.js` (`245` líneas, en el paquete diferido `center`).
  - `background.js`: **789 → 716 líneas** (`-73` líneas), consolidando `withTimeout`, `fetchWithTimeout`, codificación Base64 y `createDeferredBundleLoader` en `salud/runtime-loader.js` (`48 → 157` líneas).

## 0.48.345

- Unifica los 4 `MutationObserver` globales restantes de Ficha Médico sobre `ficha/hhr-dom-observer-hub.js` (`centro/hhr-prescription-ui-lifecycle.js`, `ficha/hhr-ficha-transitions.js`, `clinico/clinical-checklist-evolution.js` y `entrega-enfermeria/nursing-handoff-dialog.js`), manteniendo aislamiento de errores y presupuesto de latencia (`perf()`) compartidos, con fallback limpio en pruebas aisladas.
- Protege `syncTree()` y `syncAttr()` en `ficha/hhr-dom-observer-hub.js` drenando `takeRecords()` antes de reconfigurar `attributeFilter`, evitando perder mutaciones en vuelo cuando un suscriptor efímero se registra o se desuscribe.

## 0.48.344

- Reduce el peso síncrono de `world: MAIN` en `document_start` de Ficha Médico de **22 a 16 scripts** (**162,8 KB → 123,2 KB**, **-39,6 KB / -24,3 %**) y acelera la reinyección de `contenido/content-fichamedico.js` (`16 → 10` scripts `MAIN`), difiriendo los 8 módulos de lectura/normalización de censo de respaldo (`HhrCenterBundleContract.mainCensusFallbackFiles`) para que se inyecten bajo demanda en `MAIN` únicamente si se invoca la ruta de respaldo `RAYEN_READ` (`fichamedico/fichamedico-transport-runtime.js`).
- Extrae `fichamedico/fichamedico-session-dom-helpers.js` (compartido sin duplicación entre `MAIN document_start` y `fichamedico/fichamedico-normalization.js`, que baja de `305` a `193` líneas) y `fichamedico/fichamedico-main-census-bridge.js` desde `fichamedico/inject-fichamedico.js` (que baja de `766` a `624` líneas).
- Conecta también la impresión por lote de hospitalizados (`clinicalBatchPrintRuntime` en `background.js`) al censo primario del service worker (`fichaWorkerCensusRuntime.readPrimary`) en lugar de depender de `RAYEN_READ` en la pestaña.
- Amplía `check:load-order` (**30 mundos**, incluyendo el paquete diferido `MAIN` `fichamedico-census-fallback`), `check:contracts` (**9 interfaces / 71 miembros**) y `check:release` (valida todas las carpetas declaradas en `contratos/center-bundle-contract.js`).

## 0.48.343

- Elimina todas las pruebas residuales que leían código fuente en suites de runtime (`scripts/source-tests-baseline.json` baja de **45 a 20**, **-92,7 %** acumulado desde `275`; **0 pruebas de runtime** leen texto fuente; solo permanecen las 2 pruebas de integridad de empaquetado y versión): migradas las 13 suites restantes (`clinicalAge`, `clinicalScoreWriteModel`, `fichaEvolutionNotes`, `nursingHandoffConnection`, `nursingHandoffEditor`, `exalabConnection`, `centerShellRuntime`, `clinicalBatchPrintRuntime`, `clinicalWriteClientRuntime`, `dischargeActionsRuntime`, `fichamedicoClinicalClient`, `medicationActionsRuntime`, `runtimeGeneration`) a verificación conductual real.
- Poda selectores CSS `:has()` en los árboles más calientes de listas de trabajo, menú lateral, historial y evoluciones (`scripts/code-shape-baseline.json` baja de **135 a 97 `:has()`**, **-48,4 %** desde `188`) sustituyéndolos por atributos `data-hhr-*` O(1) con limpieza completa al salir de ruta: `listas/hhr-native-worklist-presentation.js` (`10 → 0`), `listas/hhr-nursing-worklist.css` (`6 → 0`), `ficha/hhr-ficha-history.css` (`15 → 4`), `ficha/hhr-ficha-evolution-authors.css` (`14 → 6`) y `ficha/hhr-ficha-themes.css` (`21 → 18`).
- Incorpora medición ligera de latencia de callbacks (`perf()` y `resetPerf()`) en `ficha/hhr-dom-observer-hub.js` (contrato `HhrDomObserverHubPerf` en `contracts/extension-contracts.d.ts`, `9 interfaces / 70 miembros` en paridad exacta) y valida el presupuesto real de latencia DOM en `scripts/capture-evolution-reader.mjs` (`maxMs < 250 ms` y `totalMs < 1.500 ms`).

## 0.48.342

- Tercera ola de carga diferida por ruta en Ficha Médico (`contratos/center-bundle-contract.js` + `contenido/content-prescription-print.js`, sin agregar archivos ni permisos nuevos):
  - **`worklist`** (`listas/hhr-worklist-drawer.js`, `worklist-return-navigation.js`, `hhr-native-worklist-presentation.js`, ~61 KB JS): cargado solo en rutas de lista de trabajo o al abrir el cajón lateral `.MuiDrawer-anchorLeft`.
  - **`ficha-view`** (36 módulos JS + 18 hojas CSS exclusivas de ficha clínica, ~427 KB JS + ~188 KB CSS): cargado solo al abrir una ficha clínica (`resolveEncounterId`), manteniendo `hhr-ficha-reminders`, avisos y `hhr-care-execution` disponibles en toda Eloísa.
- Reduce el peso inicial eager de Ficha Médico `document_idle` de **752,7 KB a 264,8 KB de JS** (`73 → 34` scripts, **-64,8 %**; **-78,5 %** acumulado desde `1.229 KB`) y de **266,1 KB a 77,9 KB de CSS** (`25 → 7` hojas, **-70,7 %**).
- Coalesce de cargas concurrentes por `(tabId, frameId, bundle)` y manejo silencioso de pestañas cerradas o navegadas durante la inyección (`tab_uninjectable`) en `background.js`; orden garantizado `ficha-view → checklists` en `clinico/clinical-checklist-loader.js`.
- Actualiza `scripts/check-load-order.mjs` (**29 mundos**), `scripts/ficha-capture-harness.mjs` y las pruebas de paquetes diferidos.

## 0.48.341

- Blinda los hooks `MAIN` sobre React/Webpack de Eloísa para que un error o cambio de estructura jamás tumbe la página clínica («Oops, algo salió mal.»):
  - En `listas/hhr-worklist-print-column.js`, envuelve `HhrSortedTable` en `HhrWorklistBoundary` con degradación automática a la tabla nativa sin modificar.
  - En `listas/hhr-nursing-worklist.js`, envuelve `Worklists` en `WorklistBoundary` con fallback al layout nativo de Eloísa.
  - En `listas/hhr-continuous-worklist-main.js` y `ficha/hhr-medication-units-main.js`, agrega `try/catch` fail-safe en los adaptadores JSX y verificación estructural de los módulos React/JSX de Webpack (degradando silenciosamente a Eloísa nativo ante deriva de IDs).
- Incorpora un registro circular de degradaciones **estrictamente 0-PHI** (lista blanca de códigos técnicos + contador + marca temporal, persistido en `chrome.storage.session`) en `estado/extension-diagnostic-snapshot.js` y la ruta `RAYEN_REPORT_DEGRADATION`, visible al pulsar **«Copiar diagnóstico técnico»** en el popup.

## 0.48.340

- Corrige el cierre inesperado («Oops, algo salió mal.» — `TypeError: Cannot read properties of undefined (reading 'map')` en `sectorRows` / `HhrSortedTable`) en la Lista de trabajo Médico cuando Eloísa renderiza la tabla en carga o sin un arreglo de filas: `listas/hhr-continuous-worklist-main.js` solo envuelve tablas efectivamente adaptadas con arreglo de filas y `listas/hhr-worklist-print-column.js` protege `HhrSortedTable`, `sectorRows`, `byStay` y `orderRows` ante entradas no-arreglo o filas incompletas.
- Evita el ruido repetitivo en la consola del service worker (`Frame with ID 0 is showing error page` en `salud/relay-reinjection-runtime.js`): las pestañas en página de error de Chrome o cerradas se omiten limpiamente como `tab_uninjectable` sin saturar `console.warn` ni bloquear el cierre de la reinyección de sesión (si la pestaña vuelve a cargar, `tabs.onUpdated` la repara automáticamente).

## 0.48.339

- Extiende la carga bajo demanda de Ficha Médico (`contratos/center-bundle-contract.js` + `RAYEN_LOAD_CENTER_BUNDLE` con selección de paquete por lista blanca e inyección `insertCSS` + `executeScript`) a tres flujos adicionales:
  - **`templates`** (`plantillas/`, 10 módulos JS, ~79 KB): cargado recién al enfocar o escribir en un campo editable mediante `plantillas/hhr-nurse-templates-entry.js`.
  - **`checklists`** (`clinico/clinical-checklist-*`, 4 módulos UI JS + `clinical-checklist.css`, ~55 KB): cargado solo cuando `hhr-clinical-checklists-enabled` está activo en una ficha o al invocar un instrumento mediante `clinico/clinical-checklist-loader.js` (manteniendo los lectores de Braden/caídas disponibles para el lector de evoluciones).
  - **`nursing-handoff`** (`entrega-enfermeria/nursing-handoff-dialog.js` + `.css`, ~27 KB): cargado recién al primer clic de usuario en la tabla o botón de entrega de enfermería mediante `entrega-enfermeria/nursing-handoff-loader.js`.
- Reduce el peso inicial de Ficha Médico `document_idle` en otros **-122,9 KB** de JS (`875,6 KB → 752,7 KB`, `86 → 73` scripts; **-38,8 %** acumulado desde los `1.229 KB` originales) y **-15,6 KB** de CSS eager.
- Amplía `check:load-order` (**27 mundos**, 792 archivos), `check:contracts` (9 interfaces / 67 miembros), `check:release` y agrega pruebas conductuales del worker (`deferredFichaBundlesWorker.test.ts`).

## 0.48.338

- Centraliza las últimas 8 copias locales de rutas de ficha/lista en `contratos/eloisa-map.js` (`exactEpisodeOf`, `positiveEpisodeOf`, `chartEpisodeOf`, `routeOf`, `isEncounterLink`, `chartDestination`), llevando `scripts/eloisa-map-baseline.json` a **0 archivos con copias propias**.
- Elimina todos los `:has()` y los últimos 4 ids ficticios (`:not(#hhr-…)`) de `ficha/hhr-ficha-round-layout.css` (`26 → 0` `:has()`, `4 → 0` ids ficticios, `9 → 0` líneas anchas), todos los `:has()` de `ficha/hhr-native-ficha-presentation.js` (`25 → 0`, `4 → 0` líneas anchas) y reduce `ficha/hhr-ficha-themes.css` de 854 a 779 líneas (**0 archivos > 800 líneas en toda la extensión**), bajando los `:has()` totales de 188 a 135 (-28 %) con todas las capturas visuales en verde.
- Migra 7 suites de runtime (`clinicalPanelRuntime`, `fichamedicoPatientContext`, `imagingCenterRuntime`, `messageContract`, `clinicalHandoffRuntime`, `gestionCamasConnectionIndicator`, `prescriptionCenterRuntime`) a verificación conductual mediante `loadWorker()` y ejecución directa, reduciendo `scripts/source-tests-baseline.json` de 82 a **45** (-45 %; -84 % acumulado desde 275).

## 0.48.337

- Agrega el botón **«Copiar diagnóstico técnico»** en el popup (`extension-status.html`) respaldado por una lista blanca estricta sin datos clínicos (0 PHI) (`estado/extension-diagnostic-snapshot.js` + ruta `RAYEN_EXTENSION_DIAGNOSTIC_REQUEST` restringida exclusivamente a páginas propias de la extensión): incluye versión, identificador del paquete, protocolo, generación del worker, estado resumido de Ficha Médico/Camas/HHR, contadores de `syslab-offscreen` y modo/duración/código del último censo.
- Poda quirúrgicamente `ficha/hhr-ficha-themes.css` reemplazando 35 selectores `:has()` costosos (incluyendo la cadena de 9 `:has()` en tablas de prescripciones) por marcas estructurales O(1) en `hhr-ficha-round-layout.js` y `hhr-ficha-reading-surfaces.js`: `:has()` baja de 58 a 23 (-60 %), `!important` de 177 a 151 (-15 %), líneas anchas de 28 a 1 (-96 %) y largo de 925 a 854 líneas, con las 13 capturas visuales en Chromium sin regresión.
- Registra `HhrExtensionDiagnosticSnapshotApi` en `contracts/extension-contracts.d.ts` y `check:contracts` (9 interfaces / 65 miembros / 78 rutas del worker).

## 0.48.336

- Carga bajo demanda los 21 módulos del modal de Centro HHR (`contratos/center-bundle-contract.js` + ruta `RAYEN_LOAD_CENTER_BUNDLE` validada por origen estricto `https://fichamedico.rayensalud.cl`), reduciendo en ~298 KB la carga inicial de JS (`1.165 KB → 867 KB`) y evitando inyectar los 64 KB de CSS del modal en `<head>` mientras el usuario no abra Centro HHR.
- Divide `contenido/content-prescription-print.js` (`1.009 → 747` líneas, 0 líneas anchas) extrayendo `centro/hhr-center-primitives.js` (avisos, confirmaciones, filtro de pacientes y trampa de foco) y `centro/hhr-operations-bar-runtime.js` (barra flotante en Shadow DOM y pantalla Inicio), retirando el último archivo `.js` sobre 800 líneas de `code-shape-baseline.json`.
- Amplía `check:load-order` (24 mundos incluyendo `centro diferido`), `check:contracts` (8 interfaces / 61 miembros / 77 rutas) y `check:release` para custodiar el bundle diferido en cada publicación.

## 0.48.335

- Extrae los formateadores clínicos puros (`contratos/clinical-formatters.js`, 6 KB) y retira `official-pdf-reading.js` y `prescription-print.js` de los content scripts de Ficha Médico, reduciendo en ~64 KB (-1.417 líneas) la carga inicial de cada pestaña de Eloísa.
- Divide `centro/prescription-print.js` (980 → 448 líneas) extrayendo la derivación de escalas clínicas, nutrición y entrega de turno a `clinico/clinical-scales-derivation.js`, sacándolo de las líneas base de forma (`check:shape`) y mapa de Eloísa (`check:eloisa-map`), y registra `HhrClinicalFormattersApi` en `check:contracts`.
- Evita trabajo innecesario en pestañas en segundo plano agregando guardia `document.hidden` en los temporizadores de 60 s del lector y la pila de evoluciones.

## 0.48.334

- Unifica los 9 observadores globales del DOM en Ficha Médico en un concentrador compartido con conteo de referencias y aislamiento de errores (`ficha/hhr-dom-observer-hub.js`, 3 observadores compartidos en total), reduciendo trabajo repetido ante mutaciones de la interfaz.
- Extrae las utilidades duplicadas de normalización de texto y creación de nodos en un solo módulo común (`contratos/shared-text-dom.js`), consolidando 18 copias locales entre `ficha/`, `fichamedico/`, `gestion-camas/`, `plantillas/` y `centro/`.
- Consolida los micro-archivos internos de `extension/salud/` (10 archivos → 3 módulos cohesivos: `relay-reinjection-runtime.js`, `runtime-generation.js` y `health-worker-runtime.js`), saca `clinical-checklist-dialog.js` de la línea base de archivos largos y asegura los contratos compartidos en la reinyección MAIN de Ficha Médico.

## 0.48.333

- Traslada las librerías pesadas de Excel y PDF (`xlsx`, `jspdf`, `pdf-lib` y sus generadores, ~1,9 MB) fuera del arranque en frío del service worker hacia el documento compartido `syslab-offscreen.html`, reduciendo en ~65 % el peso de cada despertar MV3 (de 2.932 KB a 1.031 KB).
- Extrae los manejadores clínicos (`clinico/worker-clinical-handlers.js`) y la tabla de rutas por dominio (`salud/worker-routes.js`) desde `background.js`, dejándolo en 745 líneas (fuera de la línea base de archivos largos).

## 0.48.332

- La captura del censo Eloísa → HHR corre ahora directamente desde el service worker como vía primaria (sin consultas cross-origin CORS desde la pestaña), tomando de la pestaña solo la sesión verificada y las pistas visibles de médico tratante y tipo de documento.
- Unifica la clasificación y reintento de errores transitorios de red/HTTP en `clinical-read-error-contract.js`, agrega cuota compartida de concurrencia y deduplicación de `GET` idénticos en vuelo en `fichaMedicoClinicalClient`, y refresca proactivamente la salud de HHR al reconectar o volver de reposo.

## 0.48.331

- Sincronización Eloísa ↔ HHR más estable ante cortes de red, pestañas en reposo o sesiones prolongadas: corrige la ruta de respaldo de la lista médica (`/api/encounter/list/filter`) y agrega respaldo directo desde el service worker cuando la pestaña de Ficha Médico falla por red o CORS sin relajar la verificación de sesión ni identidad.
- Reduce ráfagas simultáneas en la lectura del censo y agrega reintentos acotados ante microcortes o respuestas transitorias (HTTP 429/502/503/504) en lecturas del censo, cliente clínico, verificación de Gestión de Camas, relés ausentes y despertar en frío del service worker.

## 0.48.330

- En el menú del lápiz de Eloísa, toda la fila activa el formulario de la opción elegida. La viñeta, el texto y el extremo derecho comparten el mismo botón nativo.

## 0.48.329

- El «+» de Evolución evita los controles flotantes en pantallas estrechas. El lápiz de Eloísa sigue accesible cuando hay cambios pendientes, también para recuperar una nota tras una firma rechazada.

## 0.48.328

- El botón circular de nueva evolución acompaña la esquina de su tarjeta desde que aparece, incluso al cambiar su tamaño. Respeta la carga, los paneles superpuestos, los botones de enmienda y el foco al volver del editor. La maqueta dibuja sus renglones sin superponer el separador de columnas.

## 0.48.327

- La maqueta de Evolución ocupa su columna y su altura de lectura. La carga de Instrumentos evita desplazar la nota antes de conocer sus resultados.

## 0.48.326

- La ronda se muestra cuando sus propias tarjetas están listas, aunque otro panel siga cargando. Las actualizaciones repetidas comparten una sola comprobación de estabilidad.

## 0.48.325

- El detalle del paciente empieza por nombre, identificador y edad. Hospitalización reúne diagnóstico y cama. Contacto resume en una línea los dos teléfonos vacíos.
- Evolución y «Ver evoluciones» muestran una cabecera por día de Rapa Nui y ordenan las atenciones por hora. Cada firma conserva profesión y autor.
- Entrega de turno y Alertas tienen una acción «Agregar» de texto con foco visible. Una entrega vacía ocupa una línea y la observación de visita queda junto al interruptor.
- Procedimientos alinea al primer renglón los datos de cada fila. En Fármacos, la dosis y su unidad permanecen juntas al ajustar el ancho.
- Las listas ordenadas por cama muestran una separación al cambiar de sector. Al ordenar por estadía desaparece la separación.

## 0.48.324

- Evolución conserva una altura mínima de lectura cuando faltan entregas de turno o alertas. El botón circular «+» abre una nota nueva desde la esquina inferior derecha.
- La flecha de la barra verde abre los datos del paciente en tres secciones compactas, con las etiquetas y los valores alineados.
- En la barra blanca, el menú «Informes del día» reúne el resumen diario del paciente y la impresión de indicaciones del día. El resumen conserva su selector de fecha. La impresión del recetón sigue en Fármacos.
- «Gestión de visitas» abre y enfoca el campo «Observación de visita». Cambiar el interruptor conserva el texto escrito.
- «Mostrar suspendidos» muestra un ojo abierto cuando los registros están visibles y un ojo tachado cuando están ocultos.

## 0.48.323

- La barra conserva el verde de Eloísa con un degradado suave. El código aparece como «Cama: Neo2» y la edad se lee en un tamaño menor.
- La edad muestra días antes de los 30 días, meses y días antes del año, años y meses hasta antes de los 4 años y solo años a partir de los 4.
- Alertas vuelve a mostrar «Gestión de visitas» junto a «No reanimación», con los controles de Eloísa.
- «Velocidad de Eloísa» pasa de la barra a una pestaña de Ajustes de Centro HHR. Conserva el gráfico de la última hora, los tiempos de la extensión y «Copiar resumen».

## 0.48.322

- El menú del lápiz usa una viñeta discreta por acción. Toda la fila responde al puntero y conserva el foco visible.
- En Procedimientos, «Solicitada» y «Realizada» se alinean bajo Estado. En Fármacos, la etiqueta «ATB» vuelve a ser legible.
- Entrega de turno y Alertas ocultan sus barras de desplazamiento y conservan el acceso a las entradas anteriores.
- «Nueva evolución» abre el editor nativo desde la esquina inferior derecha de la tarjeta.
- Braden adulto y Q caben en una ventana de 1280 × 720 con el borrador colapsado. «Copiar borrador» sigue a la vista.

## 0.48.321

- «Cambios pendientes» reserva su espacio al pie del Resumen compacto. «Revisar firma» abre la confirmación y «Volver» devuelve el foco a ese botón.
- «Firmando» mantiene visibles el paciente, el diagnóstico y las secciones revisadas. El resultado se muestra cuando responde Eloísa.
- Un rechazo conserva el texto para recuperarlo en Evolución o Valoración. Una firma confirmada retira el borrador asociado al envío.

## 0.48.320

- En el Resumen de escritorio, Evolución, Entrega de turno y Alertas comparten un marco con dos separadores interiores. Las notas de Evolución usan el mismo ancho de lectura.
- Los encabezados de Fármacos y Procedimientos quedan bajo las pestañas al recorrer su tabla. Una sombra fina distingue el encabezado fijo.
- Evolución, Alertas y «Confirmar firma» muestran una sombra inferior mientras queda contenido por leer.
- En Fármacos, «Tratamiento sin validar» se lee junto a «Validar tratamiento» cuando la tarjeta tiene espacio para ambos.

## 0.48.319

- El Resumen compacto usa un fondo gris verdoso y tarjetas blancas con bordes finos. Evolución, Entrega de turno y Alertas alinean sus títulos y acciones.
- Fármacos, Indicaciones libres y Procedimientos comparten encabezados y separadores. Los nombres se leen con más contraste. «Alta médica», «Nuevo», «SOS» y los estados de procedimientos comparten altura y esquinas. En Procedimientos, «Realizada» se distingue en verde suave.
- La fecha, «Imprimir» y los iconos de Centro HHR quedan a la misma altura. Una línea fina separa las acciones de Eloísa de las de la extensión.
- Evolución y Alta toman los márgenes, las esquinas y el pie de acciones de «Confirmar firma». Los campos de una línea y los iconos de calendario y selector comparten tamaño.

## 0.48.318

- «Confirmar firma» conserva la vista compacta mientras Eloísa muestra «Firmando». El detalle de secciones sigue disponible durante la espera.
- La cabecera de la firma muestra el nombre del paciente y el diagnóstico que figura en la ficha del episodio, junto a la fecha y hora.

## 0.48.317

- El aviso de cambios del Resumen pregunta «¿Confirmar los cambios?» en una barra compacta con «Descartar» y «Terminar».
- «Confirmar firma» da prioridad a las secciones modificadas junto a la fecha y hora. Las secciones sin cambios se cuentan y se pueden desplegar. «Volver» y «Firmar» quedan a la vista durante la revisión.

## 0.48.316

- La primera nota de la tarjeta Evolución empieza con su texto. Se retira el rótulo nativo que repite el encabezado de la tarjeta.
- El lápiz del Resumen compacto abre un solo panel con filas pulsables. La barra de Centro HHR queda oculta hasta que se retira el fondo gris de Eloísa.

## 0.48.315

- Alta compacta reúne los campos cortos en dos columnas cuando hay espacio. Las etiquetas se leen encima y Evolución conserva todo el ancho. La receta y la ventana de indicaciones usan los mismos controles de la ficha.
- En Gestión de cuidados, el borde de «Alta médica» empieza debajo del nombre del paciente, también cuando el nombre ocupa dos líneas.

## 0.48.314

- «Aplicar» abre la pauta correspondiente desde la última columna de Instrumentos de evaluación. El nombre de la escala abre la nota original.
- Las tablas de ancho completo del Resumen compacto alinean su primera columna de lectura con el nombre de los fármacos. «Indicación» de Procedimientos y sus registros empiezan en esa misma vertical.

## 0.48.313

- «Instrumentos de evaluación» muestra el nombre y apellido del profesional. La tabla se lee debajo del encabezado de la sección y oculta el bloque de formularios de nutrición aunque contenga registros.
- En el resumen compacto, Evolución mantiene el encabezado horizontal al desplazarse. La nota actual y las anteriores se leen en filas con el mismo formato.

## 0.48.312

- «Instrumentos de evaluación» reúne las valoraciones de Caídas y Braden registradas en evoluciones de medicina y enfermería. La tabla muestra la fecha, el puntaje, el riesgo, la próxima valoración y la profesión de origen.
- Una evolución con una escala reconocida se aparta completa de la vista «Evoluciones», aunque incluya texto clínico. «Ver Scores», en «Instrumentos de evaluación», permite consultar la nota original.

## 0.48.311

- Las pautas de Caídas y Braden registran solo la fecha de valoración en el formulario y al copiar o insertar la evolución.
- La ventana de Scores ajusta su altura a las valoraciones visibles. «Reevaluar hoy» aparece en ámbar junto a la fecha que corresponde al día de Rapa Nui.

## 0.48.310

- El puntaje, el riesgo y los botones de la pauta quedan a la vista. Scores presenta filas completas y pagina si el espacio es corto.
- «Insertar en evolución» abre el editor de una nota nueva de Eloísa. Un borrador que ya está abierto queda disponible para el profesional.
- La vista de la extensión oculta «Protocolo de investigación» en el editor de evolución y valoración.

## 0.48.309

- **Caídas y Braden usan el mismo formato de evolución.** Cada variante empieza con su propio `#Escala-…`. La fecha, la hora, el puntaje y el riesgo tienen una línea cada uno. Scores lee las valoraciones del formato nuevo y del anterior, incluidas las que solo traen fecha en el formato nuevo.

## 0.48.308

- **Barra verde del paciente, más clara y con más datos:**
  - **La edad entre paréntesis junto al nombre:** «Paciente Ejemplo (71 años)». Sale de la misma cabecera del paciente que usan las solicitudes de laboratorio, y se lee una vez por ficha.
  - **La identificación es solo su valor:** ya no dice «Número de Identificación:» ni «RUN:». Se sigue copiando con un clic, tal como está escrita.
  - **La fecha sin rótulo al final ahora dice «En sala desde»:** es el día en que el paciente llegó a la sala actual. Si es el mismo día del ingreso, no se repite.
  - **Íconos nuevos, de línea y del mismo blanco,** para «Ver más información», «Aislamiento», «Trazabilidad del paciente», «Gestor documental» y las notificaciones. Al apuntarlos se marca su fondo. Los botones, menús y contadores siguen siendo los de Eloísa.
  - **El Gestor documental muestra cuántos documentos tiene el paciente,** en la esquina de la carpeta. Se cuentan solo los que tu usuario puede ver, y se lee solo el número, no los documentos. El conteo se actualiza al cerrar el Gestor.
- **Menú ⋮ de la Evolución con un solo aspecto:** todas sus opciones con la misma letra y altura, cada una con su ícono, y una línea que separa las de la vista de la de Eloísa («Agregar notas»).

## 0.48.307

- **Corregido: con muchas evoluciones, la tarjeta Evolución crecía hasta más de 3.000 px y arrastraba a Alertas.** Ahora mide siempre lo mismo que la entrega de turno más Alertas, y su contenido se recorre por dentro con una sola barra de desplazamiento:
  - la cabecera, con «Ver evoluciones» y el ⋮, queda fija arriba;
  - al bajar se pasa de la nota de Eloísa a las anteriores;
  - la nota ya no tiene su propio desplazamiento.
  - Medido en la página que guardó el dueño: de 3.127 px a 624 px, la altura del bloque.

## 0.48.306

- **Corregido: con la pila de evoluciones, los íconos de enmendar y ver enmendados volvían a dibujarse bajo la nota, y el ⋮ perdía esas acciones.** La vista reconocía la tarjeta solo si tenía exactamente dos partes; la pila es una tercera. Ahora la pila no cuenta, y una verificación lo cuida.
- **Corregido: en enfermería quedaba un hueco entre la nota y las evoluciones anteriores.** La nota reservaba 14 líneas, pensadas para cuando estaba sola. Con la pila, ocupa solo las líneas que tiene.
- **Se devuelven los `!important` quitados en la 0.48.293 y la 0.48.294** (173 en cinco hojas). Uno de ellos sostenía la altura de la Evolución, y las páginas de prueba no lo detectaron. Cuáles sobran no se puede saber sin la página real; la herramienta de medición queda para una próxima vez con esa validación.

## 0.48.305

- **La tarjeta Evolución muestra más de una evolución** (DEC-023). Mantiene la altura de la entrega de turno más Alertas, pero ya no queda vacía con una nota breve:
  - arriba, la nota de Eloísa, como siempre;
  - debajo, la última evolución de la otra profesión: la médica en la ficha de enfermería y la de enfermería en la ficha médica;
  - después, las anteriores de todas las profesiones, de la más reciente a la más antigua, hasta llenar la altura.
  - Cada una dice su profesión, «hoy / ayer · hora · Nombre Apellido» y su texto. La que no cabe se desvanece en el borde, y «Ver evoluciones» las abre todas.
  - Con una nota larga se ve solo la nota, como antes.
  - Las notas son las mismas que lee «Ver evoluciones» (últimos 14 días), sin los Scores ni las notas tachadas. Se leen una vez por cada nota de la tarjeta y no se escribe nada.

## 0.48.304

- **Corregido: la Evolución vuelve a tener la altura de la entrega de turno más Alertas.** Una nota breve terminaba antes que las tarjetas de su lado. Lo causó la reducción de `!important` de la 0.48.294: quitó el que estiraba la nota, porque las páginas de prueba tenían una nota larga que ya llenaba la altura. Una verificación nueva prueba con una nota breve sin «Leer más», como las de enfermería.
- **Indicaciones libres y Fármacos muestran todo el texto, sin «Leer más».** La vista abre una vez el «Leer más» de Eloísa y oculta el «Leer menos», como en Alertas, la entrega de turno y Diagnóstico.
- **La carga se mueve y espera menos.** Un brillo suave recorre la forma del Resumen mientras Eloísa trae los datos; no se muestra para quien pide menos movimiento. La espera máxima baja de 3 a 2,5 s, y la quietud requerida, de 300 a 200 ms.
- **Ejecución de cuidados queda como la dibuja Eloísa.** Se retiran la grilla de tarjetas por hora, el conteo de pacientes, «Ahora» y «Próxima», el gris de las horas pasadas y el botón flotante «Ir a ahora». Se mantienen la letra y el espaciado compactos de la vista.
- **Se quita el ícono «Agregar evolución»** de las listas de pacientes (Lista de trabajo médico y Gestión de cuidados), junto con el módulo de la ficha que abría el editor al llegar desde él. El ícono de la ficha sigue en su lugar.

## 0.48.303

- **Una ficha llega sin saltos** (DEC-022). Eloísa llena el Resumen sección por sección durante 2 o 3 segundos, y cada llegada movía lo que ya se leía. En tu página se midieron Alertas 235 px más abajo, Signos vitales 192 px y las tarjetas vacías 800 px más arriba, con un puntaje de desplazamiento (CLS) de 0,77.
  - Ahora, en la primera carga de cada ficha en escritorio, la ronda se arma igual que antes pero no se dibuja.
  - Mientras tanto se ve una forma quieta del Resumen: tarjetas blancas en el lugar del diagnóstico, la nota, la entrega de turno, las alertas, los signos y los cuidados.
  - Cuando no queda ningún marcador de Eloísa y la ronda lleva 300 ms sin cambiar, se dibuja entera de una vez. Si Eloísa tarda más de 3 s, se dibuja como esté.
  - Volver a una ficha ya cargada no espera. En una ventana angosta la carga sigue como antes.

## 0.48.302

- **Una sola escala tipográfica** (DEC-021): todo texto de la ficha usa un tamaño de la vista (11, 12, 13, 15 o 16 px) y uno de sus dos pesos (400 o 600). Se corrigieron las excepciones encontradas en la página real:
  - las pestañas inactivas estaban en peso 500; ahora en 400, y la abierta en 600;
  - la PAM redondeada estaba en negrita 700; ahora en 600;
  - la etiqueta «Evolución:» de la nota de enfermería estaba en 14 px y 700; ahora en 13 px y 600.
  - Una verificación nueva (`typeScale` en `scripts/visual-quality.mjs`) recorre cada texto del Resumen y falla con cualquier otro tamaño o peso.

## 0.48.301

- **«Médico tratante» se lee «Nombre Apellido» en la lista de Gestión de cuidados.** Eloísa escribía «Dra. Ana Rojas» en algunas filas y «Ana Rojas» en otras. El selector conserva su valor y su menú; solo cambia lo que se dibuja.
  - Revisado en la página real: en el Resumen, Historial y las firmas, los profesionales ya se leían «Nombre Apellido».

## 0.48.300

- **La etiqueta de antimicrobiano vuelve a decir solo «ATB»,** por indicación del dueño. Los días de tratamiento se leen en la columna «Tiempo» de su fila.

## 0.48.299

- **Una línea, una esquina, sin sombras.** Auditoría de la ficha:
  - Las filas de las tablas usan el mismo gris suave que las filas de la entrega de turno y de Alertas. Antes usaban el gris propio de MUI.
  - La última fila de una tabla ya no dibuja línea: se leía como un segundo borde, 6 a 9 px por encima del de la tarjeta.
  - Las superficies que contienen las tablas tenían esquinas de 12 px y recortaban la banda de encabezados. Ahora usan la esquina de 8 px de toda tarjeta.
  - Los grises sueltos de la ronda (#d6e2dd, #d6e4df y #dce5e2 escrito a mano) pasan a los dos grises de la vista.
  - Dentro de la ronda no hay sombras, y una verificación nueva lo cuida.

## 0.48.298

- **Las fechas de las tablas dicen hace cuánto,** como las alertas y las firmas (DEC-007): «hoy», «ayer», «hace 16 d»; las futuras, «mañana» o «en 3 d». La fecha exacta aparece al pasar el mouse. Una fecha a 100 días o más conserva sus cifras, porque «hace 400 d» dice menos que la fecha.
- **ATB dice sus días de tratamiento:** «ATB · 12 d». Es el número de la columna «Tiempo» de su fila, con la misma unidad, sin reinterpretarlo.

## 0.48.297

- **Títulos limpios.** La flecha ▾ de plegar, que se repetía después de cada título, aparece ahora solo al apuntar el título o al llegar a él con el teclado. Su lugar se reserva, así que nada se mueve al aparecer. Una tarjeta plegada sigue mostrando «· 8 ▸».
- **Una tarjeta vacía dice «Sin registros».** Antes mostraba la frase de Eloísa («No se presenta orden de atención solicitada para este paciente», «No presenta alergias registradas»…) en las vistas angostas y en las tarjetas fuera de la ronda. Ahora tiene el mismo texto, tinta y tamaño en todas, y las solicitudes vacías ya no dicen «Sin solicitudes». La frase de Eloísa sigue en la página para los lectores de pantalla.

## 0.48.296

- **Fechas y números de orden sin espaciado.** En las tablas, «13-11-2026» y «31846» se veían espaciados letra por letra: el «1» de ancho fijo de Inter ocupa lo mismo que un «0», y MUI les agregaba 0,15 px de interletra. Ahora se leen con sus anchos propios y sin interletra. Las cantidades, horas y medidas siguen con cifras de ancho fijo.
- **«Solicitante» con un solo borde.** Los nombres que la vista abrevia empezaban 3 a 4 px más adentro: las letras ocultas del nombre completo conservaban su interletra. Lo mismo se corrigió en «hace N d» y en las firmas.
- **Un solo anillo de foco.** Todo lo que se puede presionar en la ficha muestra el mismo anillo verde con el teclado, incluidos los controles propios de Eloísa. Seis reglas con colores escritos a mano pasan al color único de la vista. La barra verde conserva su anillo blanco.

## 0.48.295

- **«Observaciones de entrega de turno» y «Alertas» se leen igual.**
  - Cada una lleva una marca junto al título: ámbar en Alertas, azul en la entrega de turno.
  - «hace 1 d» va al final de la fila, junto a archivar, en las dos.
  - Las filas tienen el mismo espacio y el mismo relleno.
  - El botón de agregar es igual en las dos: «+ Agregar», más compacto (22 px), en la esquina superior derecha. En Alertas antes decía «Agregar alerta» y estaba al pie de la tarjeta.
- **En Indicaciones libres, toda indicación empieza con mayúscula**, aunque se haya escrito con minúscula. El texto de Eloísa no cambia, solo cómo se dibuja.
- **Solicitud de examen más ordenada.**
  - Sus columnas siguen los ejes de Indicaciones libres: «Examen(es)» empieza donde «Programación» y «Observaciones» donde «Solicitante».
  - Los encabezados se leen desde el inicio de su columna.
  - Su primer ícono cae en el eje de «suspender» de Fármacos e Indicaciones libres. En la ficha médica, archivar, imprimir y ⋮ quedan en los ejes de suspender, notas y ⋮. En Gestión de cuidados, imprimir queda en el eje de suspender.
  - Un nombre de examen de más de unos 60 caracteres puede ocupar dos líneas.
- **El lector de evoluciones ya no ofrece «Ver más antiguas (últimos 60 días)».** Muestra los últimos 14 días, y su pie solo aparece para avisar un error.

## 0.48.294

- **Sin cambios visibles.** Es un cambio interno: 108 `!important` menos en tres hojas más de la ficha.
  - `hhr-ficha-order-details.css`: de 18 a 0.
  - `hhr-ficha-reading-labels.css`: de 48 a 18.
  - `hhr-ficha-round-layout.css`: de 92 a 38.
  - Se eligieron con el mismo método de la 0.48.293.
  - En la ronda se repusieron 4 líneas: las necesitan las capturas de la carga y de la ronda médica (escritorio, lectura e ingreso), páginas que la medición no dibuja.

## 0.48.293

- **Sin cambios visibles.** Es un cambio interno: 82 `!important` menos en dos hojas de la ficha.
  - `hhr-ficha-themes.css`: de 180 a 109.
  - `hhr-ficha-evolution-authors.css`: de 23 a 12.
  - Se quitaron solo los que no cambian nada en ningún elemento. Se midieron en el Resumen sintético y en los dos Resúmenes con estructura real, tanto con la imitación de MUI como con los estilos reales de Eloísa.
  - Una regla que la medición daba por quitable sí se necesitaba en la ronda de ingreso, y se mantuvo: el encabezado sin rótulo de «Acciones».
  - `scripts/inspect/important.mjs --apply` quita de una hoja el grupo más grande de candidatos que juntos no cambian nada.

## 0.48.292

- **Solicitud de examen muestra el estado una sola vez.** Eloísa lo repetía en «Estado Orden» y «Estado». Queda «Estado Orden», en la ficha médica y en Gestión de cuidados. La columna «Estado» sigue en la página, pero no se dibuja.
- **Corregido: la etiqueta de «Estado Orden» se veía más grande (13 px) que los demás estados (11 px).** Ahora tiene el mismo tamaño que en todas las tablas.
- **Barra del paciente en Gestión de cuidados.** Ahora reconoce «Número de Identificación» y «Días» y los ordena como el RUN y las horas de la ficha médica.
  - La identificación se copia con un clic, tal como está escrita.
  - El botón dice «Copiar identificación»: puede ser un pasaporte, y nunca se lee como RUT.
- Interno: `scripts/inspect/important.mjs` mide qué `!important` cambian el dibujo.
  - Puede medir contra los estilos reales de Eloísa (`--eloisa-css`).
  - Descuenta lo que varía solo entre dos dibujos iguales.

## 0.48.291

- **Ficha clínica de HHR.** La ficha puede mostrar las evoluciones mientras el listado de documentos queda disponible al abrir su gestor. Las versiones anteriores de HHR conservan la lectura conjunta.

## 0.48.290

- **Informes de Syslab.** HHR recibe el estado de validación de cada orden y puede reutilizar los resultados ya leídos cuando Syslab mantiene ese estado.

## 0.48.289

- **Corregido: en Gestión de cuidados, las «Observaciones de entrega de turno» no tenían el formato de las alertas.** Ahora cada observación se lee como una alerta:
  - el texto arriba;
  - debajo, quién la escribió (nombre y apellido, sin el cargo) y hace cuánto («hace 10 d»);
  - archivar a la derecha;
  - una línea entre dos observaciones.

  Eloísa dibuja las dos con la misma estructura, pero el formato solo se aplicaba a las alertas. Ahora la fila se reconoce con una marca en vez de dos `:has()`.

## 0.48.288

- **Sin cambios visibles.** Es un cambio interno: tres partes del service worker pasan a archivos de su tema. Son la impresión combinada de solicitudes de examen, las marcas de tiempo de los registros clínicos y los permisos de la sesión de Ficha Médico.
  - Cada una recibe con nombre lo que necesita.
  - `background.js` baja de 1432 a 1217 líneas y queda solo con la composición y la tabla de rutas.

## 0.48.287

- **Sin cambios visibles.** Es el cierre de la etapa 2, para mantener la extensión con más facilidad:
  - Una prueba nueva monta la vista también sobre la estructura de un Resumen real de enfermería, con texto sintético. Verifica, entre otras cosas, que «Valoración» se lea «Evolución».
  - El módulo de etiquetas de la ficha, el más grande, marca la página con la forma única de la versión 0.48.286.
  - El mapa de Eloísa se carga también en las listas de pacientes, y cinco módulos más lo usan. Quedan 9 archivos con su propia copia, y no pueden aparecer copias nuevas.

## 0.48.286

- **Sin cambios visibles.** Es un cambio interno: una sola forma de marcar la página de Eloísa (`ficha/hhr-ficha-marks.js`).
  - Cada módulo dice qué marca en cada pasada, y lo que deja de marcar vuelve solo a como Eloísa lo tenía. Si el atributo era de Eloísa, se restaura su valor original; antes, algunos módulos lo borraban.
  - Las pasadas de los módulos corren una vez y cada una por su cuenta: si una falla, las demás siguen.
  - Ya usan esta forma «lo nuevo desde tu visita», las tarjetas plegables y la barra del paciente.

## 0.48.285

- **Corregido: en Órdenes de atención, el estado («Solicitada») mostraba la caja de su selector en reposo.** Ahora se lee como etiqueta, igual que en las demás tablas. La caja aparece al apuntar la fila.
- **Corregido: en Órdenes de atención, «Indicaciones» volvía a quedar angosta.** En la página real, el ajuste de la 0.48.283 anulaba el 40 % que la vista ya le reservaba. Ahora tiene un 41 % explícito.
- Ambos errores los encontró una prueba nueva que monta la vista sobre la estructura de un Resumen médico real con texto sintético. La genera `scripts/fixtures/from-saved.mjs` desde una página guardada, con una verificación de que no queda ningún dato del original.

## 0.48.284

- **Sin cambios visibles.** Es un cambio interno para mantener la extensión con más facilidad:
  - Un solo módulo, el mapa de Eloísa (`contratos/eloisa-map.js`), sabe ahora dónde está cada cosa: la ruta de una ficha, la barra verde, las tarjetas, las ventanas y las columnas por su nombre.
  - Nueve módulos lo usan en vez de su propia copia: borradores, novedades, recordatorios, validador, memoria por persona, plantillas, barra del paciente, selector de pacientes y ventanas de Eloísa.
  - Un chequeo nuevo impide copias nuevas. Los 14 archivos que aún tienen la suya se migrarán de a poco.

## 0.48.283

- **Órdenes de atención, en el ritmo de las demás tablas.** Eloísa le da 10 % a cada columna y solo 20 % a «Indicaciones». Por eso los valores cortos quedaban muy separados, las indicaciones se cortaban en muchas líneas y «Acciones» era el doble de ancha que en las otras tablas.
  - Ahora Profesional, Estado, Fecha, Asignado y Motivo ocupan lo que necesitan.
  - «Indicaciones» toma el resto: más del 40 % del ancho, desde 1280 px.
  - Su texto termina donde termina «Solicitante» en Fármacos, y sus íconos caen en el mismo eje.
- **Diagnóstico alinea sus íconos con las demás tablas.** Terminaba su fila 9 px más a la derecha.

## 0.48.282

- **Plegar una tarjeta larga y que lo recuerde.** Con un clic (o Enter) en el título de una tarjeta con registros (Fármacos, Indicaciones libres, Órdenes de atención, Procedimientos, Solicitud de examen y otras), la tarjeta queda en una línea con su cantidad: «Indicaciones libres · 8 ▸». Otro clic la abre. Lo plegado queda guardado para quien lo pliega (según su sesión de Eloísa) y vale para todos los pacientes. «Fármacos (14)» ya dice su cantidad y no la repite.
- **Corregido: «Tratamiento sin validar» se veía como una etiqueta vacía** desde la 0.48.278. Ahora se leen sus palabras.

## 0.48.281

- **Recordatorios personales.** Desde el menú ⋮ de Evolución, «Recordatorio…» abre una ventana para escribir qué recordar («Revisar potasio») y cuándo: en 1, 2 o 4 horas, mañana a las 08:00 o a una hora. La misma ventana muestra los pendientes de ese paciente.
  - A su hora, en cualquier página de Eloísa abierta (ficha o lista), aparece un aviso abajo a la izquierda con la cama y el texto, nunca el nombre del paciente. Ofrece «Abrir ficha», «En 15 min» y «Listo».
  - Son solo de quien los escribe (según su sesión de Eloísa) y quedan en este equipo. Se borran al marcarlos listos o una semana después de su hora.
  - No usan notificaciones del sistema: la extensión no pide permisos nuevos. Si Eloísa no está abierta a esa hora, el aviso aparece al abrirla.

## 0.48.280

- **El paciente en la barra verde, con jerarquía.** El nombre va primero y más grande. Debajo, en una línea y más pequeño: RUN, ubicación, fecha de ingreso y horas. El RUN se copia con un clic (o con Enter) y dice «Copiado».
- **La carga dibuja la forma de lo que viene.** Mientras Eloísa carga:
  - la evolución muestra líneas de texto;
  - los signos vitales muestran dos filas de valores cortos;
  - las alertas y el diagnóstico muestran filas.

  Los demás apartados conservan su única línea, porque muchos llegan vacíos y la página no debe encogerse después. Todos los marcadores respiran despacio, salvo si el sistema pide menos movimiento.
- **Un mismo ritmo de espacios.** El título de cada tarjeta empieza a 7–8 px de su borde en Diagnóstico, Signos vitales, Fármacos, Indicaciones libres, Órdenes de atención (antes a 2 px) y Balance hídrico (antes a 12 px). El modo «Compacto» sigue siendo más denso que «Equilibrado». Reposo y Régimen tienen las mismas esquinas que las demás tarjetas. La separación entre tarjetas ya era de 12 px en todas.

## 0.48.279

Tres ideas aceptadas por el responsable:

- **Lo nuevo desde tu última visita.** Al abrir una ficha, un punto verde pequeño marca lo que no estaba la última vez que *tú* la abriste en este equipo: una fila de Fármacos o de Indicaciones libres, una alerta, la evolución. La marca se va al apuntarla o al llegar a ella con el teclado. La primera visita no marca nada.
  - El equipo solo guarda huellas cortas de lo que se vio, nunca el texto, por profesional (según la sesión de Eloísa) y por 30 días. En un equipo compartido, cada uno ve solo lo suyo.
- **El borrador de una evolución no se pierde.** Lo que se escribe en la ventana «Evolución» («Valoración» en Gestión de cuidados) queda guardado en este equipo, solo para quien lo escribe y solo para ese paciente.
  - Si la ventana se cierra o la página se recarga antes de guardar, al abrirla de nuevo se ofrece «Recuperar borrador» o «Descartar».
  - El borrador se borra al guardar la nota en Eloísa, al descartarlo o a las 24 horas.
- **Las listas con «Estadía» se ordenan por cama o por días.** Basta un clic en el encabezado «Ubicación» o «Estadía». El orden elegido lleva su flecha y queda recordado en el equipo. Por días, primero la estadía más larga. La lista de enfermería no tiene «Estadía» y sigue ordenada por cama, como antes.

## 0.48.278

Un mismo lenguaje en cuatro detalles (pedido del responsable):

- **Un solo formato de tiempo.**
  - La antigüedad se dice igual en toda la ficha: «hace 35 min», «hace 2 h», «hace 3 d». Así se leen ahora las alertas (antes «2 horas»), cada signo vital (antes «4h» o «50min») y el título de Signos vitales.
  - Una firma de hoy o de ayer dice «hoy · 09:12» o «ayer · 21:40», con la fecha exacta al pasar el mouse. Un día anterior conserva su fecha completa. El día es el de Isla de Pascua.
- **Los estados son una misma etiqueta en todas las tablas.**
  - «Confirmado», «Sospecha», «Solicitada», «Realizada», «Solicitado», «Ingresada»… se ven como la etiqueta de Régimen.
  - Un estado que se puede cambiar conserva su menú: la flecha aparece al apuntar la fila, sin mover la palabra, y sigue igual de fácil de pulsar (24 px).
  - Solo lo que pide atención lleva color cálido: suspendido, anulado, rechazado, pendiente y «Tratamiento sin validar».
- **Tamaño de letra en Centro HHR · Ajustes.** «Compacta», como hasta ahora, o «Cómoda»: un punto más grande (13 → 14 px) y con más aire entre filas, para pantallas que se leen de lejos. La vista «Eloísa original» no cambia.
- **Los avisos de la extensión, en un mismo tono.** Cuando no se puede leer la lista de pacientes, las evoluciones o una lista de Gestión de cuidados, el aviso dice el motivo con palabras («Sin sesión de Eloísa.»), en el tono cálido de lo que pide atención, y ofrece «Reintentar». Cada aviso aparece donde ocurrió la falla.

## 0.48.277

- **Un solo juego de íconos en la ficha** (pedido del responsable: el mismo tamaño, trazo y color en todas las tarjetas).
  - Un ícono solo mide 16 px, en una caja de 24 px en una fila (Suspender, ⋮, Ver notas, Archivar, Imprimir orden, Agregar notas) y de 28 px en el encabezado de una tarjeta (el ⋮ de Evolución, Imprimir y Filtrar de Balance hídrico, Historial y el plan de cuidados). Antes había íconos de 15, 16 y 18 px, en cajas de 24, 26 y 28 px.
  - Un ícono junto a sus palabras mide 14 px: «Imprimir indicaciones», «Imprimir recetón», «Ver evoluciones» y «Historial».
  - Archivar una alerta usa el gris de las demás herramientas de fila y se pone verde al apuntarlo, como el resto.
- **Cada ícono dice su nombre al pasar el mouse.** Eloísa ya nombra sus íconos para el lector de pantalla («Suspender», «Validar», «Ver notas», «Archivar», «Imprimir»), pero el mouse no mostraba nada. Ahora el botón muestra ese nombre, y el ⋮ dice «Más opciones». Los botones que ya muestran sus palabras no repiten el nombre.

## 0.48.276

- **El ⋮ de Evolución abre el menú con todas sus opciones.** Eloísa no indica qué menú abre ese botón, así que la extensión no encontraba dónde agregar las opciones. Ahora usa el menú que se abre con el clic: Enmendar, Ver enmendados e Imprimir evolución aparecen antes de las opciones de Eloísa («Agregar notas»).
- **El ⋮ queda en el borde derecho de la tarjeta de Evolución**, al final de su primera línea.
- **Enfermería: la tarjeta «Valoración» se titula «Evolución»**, como en la ficha médica. En la lista de Gestión de cuidados, la acción junto a la ficha dice «Agregar evolución». El lector de pantalla sigue leyendo el título de Eloísa.
- **Signos vitales:** el título dice «· hace 4 h», sin «medidos».
- **Historial:** desaparece la etiqueta «Original» de las notas que no fueron enmendadas. Las enmendadas conservan su etiqueta.
- **La lista de pacientes de enfermería ya no muestra el botón «Entrega de turno».** La entrega queda apagada por defecto. Se puede activar en Centro HHR · Ajustes («Entrega de turno en Gestión de cuidados»).

## 0.48.275

- **Corregido: «Médico validador» podía nombrar a una enfermera.**
  - La línea de Fármacos es la de Eloísa, que muestra su última validación del tratamiento, la haya hecho quien la haya hecho. Por ejemplo, después de que enfermería registra una indicación libre.
  - Ahora la extensión pregunta el rol de esa validación. Si no fue de un médico, la línea dice «Última validación:» y agrega el rol después del nombre («· Enfermera(o)»).
  - La validación de un médico sigue diciendo «Médico validador:».
  - Si no hay respuesta, o la respuesta nombra a otra persona, la línea queda como la muestra Eloísa.
  - Eloísa solo entrega la última validación, así que la extensión no puede mostrar al último médico que validó antes.

## 0.48.274

- **Un mismo eje para las tablas del Resumen** (pedido del responsable: alinear sin forzar). Se compararon con páginas de Eloísa sin la extensión.
  - **«Acciones»** tiene el mismo ancho en las nueve tablas (Fármacos, Diluciones, Indicaciones libres, Procedimientos, Diagnóstico, Interconsulta, Órdenes de atención, Solicitud de examen y Quirúrgica), con sus íconos al final. El último ícono de cada fila cae en una misma vertical a lo largo del Resumen. Antes, cada tabla lo dejaba en otra posición.
  - **«Solicitante» de Procedimientos** tiene el ancho que ya tenía en Fármacos e Indicaciones libres, y empieza en el mismo lugar.
  - Estado y fecha conservan su lugar en cada tabla: alinearlos entre tablas sería forzado.
- **Títulos en un mismo registro:** «Indicaciones libres», «Balance hídrico», «Eventos adversos», «Producto no farmacológico» y «Examen gíneco obstétrico», en vez de las mayúsculas internas de Eloísa. El lector de pantalla lee el texto de Eloísa.

## 0.48.273

- **Procedimientos, Solicitud de interconsulta y Solicitudes de intervención quirúrgica con registros** se leen como Órdenes de atención (pedido del responsable):
  - Los estados, las fechas y los valores cortos van centrados: el estado como selector («Solicitada»), «Para», «Nº de sesiones», «Destino» y «Tipo de solicitud».
  - Los encabezados de fechas y de tipo quedan en una línea.
  - Las columnas se leyeron en dos fichas guardadas por el responsable, sin datos del paciente.
  - Dispositivos invasivos, Balance hídrico y Examen físico con registros quedan para cuando haya una ficha guardada que los tenga.

## 0.48.272

- **Centro HHR más sobrio:**
  - **Recetas:** las filas van separadas por una línea fina, no como una tarjeta cada una. Una lista larga se lee más liviana.
  - **«Formato de impresión»:** es un selector de dos opciones, como «Recetas | Indicaciones». La elegida va teñida y el cambio es inmediato. El radio sigue ahí para el teclado y el lector de pantalla.
  - **Etiquetas en palabras:** «Formato de impresión», «Paciente», «Procedencia» y los encabezados de tabla van en minúsculas, sin mayúsculas ni espaciado.

## 0.48.271

- **Tres pendientes visuales:**
  - **Lista médica:** «Estadía» ocupa una línea: «3 días» o «5 horas», sin ceros a la izquierda y en singular cuando corresponde. La fecha de ingreso aparece al pasar el mouse y la lee el lector de pantalla.
  - **Íconos de Imprimir:** se leen. Antes quedaban al 22 % de opacidad fuera de la fila apuntada; ahora usan un gris con contraste 3,7:1 y el verde de la acción al apuntar la fila.
  - **Historial:** la hora del margen dice «08:15», sin «hrs», con el mismo ancho de margen. Eloísa conserva su texto para el lector de pantalla.

## 0.48.270

- **Diálogos de Eloísa con el lenguaje de la vista** (pedido del responsable), en la ficha médica y en la de Gestión de cuidados:
  - **Formularios:** Evolución, Valoración, Alertas, Entrega, Alergias, Signos y los demás del botón de formularios.
    - Encabezado limpio, con el paciente y la hora en que se abrió bajo el título, y las herramientas discretas.
    - Campos con línea suave y el verde del foco.
    - El texto a tamaño de lectura, con un contador discreto de caracteres.
    - Un solo botón principal en verde; los demás en palabras, sin mayúsculas.
    - Eloísa conserva sus campos, su orden, sus validaciones y sus botones.
  - **Confirmaciones:** la acción que elimina o descarta va en rojo, y el foco queda en «Cancelar» o «No», para que Enter nunca borre por accidente.

## 0.48.269

- **Plantillas de enfermería, más simples a la vista** (pedido del responsable): lo de todos los días se ve; lo avanzado aparece cuando se busca.
  - **El «/» muestra solo la lista.** «Guardar este texto como plantilla», «Mis plantillas» y «Datos de este paciente» quedan detrás de un ⋯. El estado aparece solo si algo lo necesita: envíos pendientes, sesión vencida o sin conexión. Las plantillas se resumen en palabras, sin códigos.
  - **El ícono del campo** aparece solo si el campo está vacío o con el puntero encima.
  - **«Mis plantillas»:**
    - Sin códigos ni llaves: los datos se ven como pastillas en palabras («Presión · 08:00», «Antibióticos»).
    - Se agregan con «Insertar dato ▾», en cinco grupos plegados: Fecha y hora, Signos vitales, Medicamentos, Diagnóstico y Mis campos.
    - Lo avanzado pide lo que necesita con un pequeño formulario: un signo de una hora fija, o un fármaco elegido entre los del paciente.
    - Los campos propios van plegados en «Mis campos», separados de las plantillas.
    - La sincronización es un punto de color; «Sincronizar con mi cuenta HHR» y «Eliminar» son enlaces discretos.
    - La primera vez se ven ejemplos para empezar.
    - Hay una vista previa plegada, «Cómo se verá con este paciente».
  - **«Datos de este paciente»:** cada dato muestra lo que dice la ficha y un enlace «Cambiar». Un valor propio queda marcado «tuyo», con «Quitar».
  - **El texto guardado no cambia:** las plantillas existentes siguen igual.

## 0.48.268

- **Plantillas de enfermería: campos nuevos**, pedidos por el responsable.
  - **Campos propios:** con «+ Nuevo campo» en «Mis plantillas», el enfermero crea campos como `{firma}`, con su propio texto, y los usa en cualquier plantilla. Siguen al enfermero con su cuenta HHR.
  - **Signos con su hora:** si una plantilla lee signos y hoy hay más de una toma, al insertarla se pregunta de qué toma (la última, marcada). `{PA@08:00}` usa la toma más cercana a las 08:00 de hoy (dentro de dos horas). `{hora-signos}` escribe la hora de la toma usada.
  - **Fármacos y días de antibiótico:**
    - `{ATB}` escribe los antimicrobianos activos con su día.
    - `{dias-atb}` escribe el día del antimicrobiano, si hay uno solo.
    - `{farmaco:ceftriaxona}` y `{dias:ceftriaxona}` escriben un fármaco y su día.
    - `{farmacos}` escribe todos los activos.
    - Se cuenta en hora de Rapa Nui desde la primera indicación del fármaco en el episodio; ese día es el «día 1».
  - **Diagnóstico:** `{diagnostico}`, `{cie10}`, `{diagnostico-cie10}` y `{diagnosticos}`.
  - **Campos de este paciente:** muestra qué escribe cada campo para el paciente abierto y permite darle un valor propio. Ese valor vale solo para ese enfermero y ese paciente, se guarda en ese equipo (no se sincroniza) y se olvida tras 60 días sin uso.
  - **De dónde salen los datos:** Eloísa, solo para la pestaña que tiene abierto ese paciente. Lo que Eloísa no entrega queda escrito, seleccionado, para completarlo.

## 0.48.267

- **Plantillas de enfermería**, pedidas por el responsable.
  - **Insertar:** en cualquier campo de texto de Eloísa, «/» (o el pequeño ícono del campo enfocado) abre las plantillas propias. Se insertan con la fecha, la hora y los signos vitales de la ficha ya escritos, y el primer dato que falta queda seleccionado.
  - **Administrar:** «Mis plantillas» permite crearlas, editarlas y eliminarlas, y guardar como plantilla lo que se acaba de escribir.
  - **De quién:** cada usuario de Eloísa ve solo las suyas, también en un equipo compartido.
  - **Sin cuenta HHR:** se guardan en el equipo.
  - **Con la cuenta individual de HHR**, ingresada una vez por equipo (decisión del responsable), se sincronizan con HHR y siguen al enfermero en cualquier equipo. La clave se escribe en una página propia de la extensión, que Eloísa no puede leer, y no se guarda.
  - **Sin permisos nuevos:** la actualización no deshabilita la extensión en ningún equipo.
  - **Depende de HHR:** la sincronización necesita las reglas de HHR (`nurse_templates`) publicadas. Mientras no lo estén, las plantillas quedan en el equipo.

## 0.48.266

- «Agregar evolución» desde las listas, pedido por el responsable. En la lista de trabajo médico y en Gestión de cuidados, cada fila tiene, junto al ícono de la ficha, un ícono para agregar una evolución («Agregar valoración» en Gestión de cuidados). Abre la ficha del paciente, y la ficha pulsa la acción «Evolución» del botón de formularios de Eloísa, que abre su editor. La extensión no escribe ni guarda nada: el texto y el «Guardar» siguen siendo de Eloísa. Si Eloísa no muestra esa acción en 15 s, un aviso lo dice.

## 0.48.265

- Más ajustes pedidos por el responsable, en la ficha médica y en la de Gestión de cuidados:
  - En la tarjeta de Evolución y de Valoración, Enmendar, Ver enmendados e Imprimir evolución pasan al menú ⋮ de Eloísa, junto a sus propias opciones (como agregar notas). La tarjeta muestra solo «Ver evoluciones» y el ⋮. Cada opción del menú pulsa el botón de Eloísa de siempre.
  - Signos vitales sin mediciones se leen bajo «Sin datos», como las demás secciones vacías.
  - Instrumentos de evaluación sin registros también va a «Sin datos», aunque Eloísa envuelva su tarjeta una vez más.
  - El menú de pautas (Braden, Caídas) se queda en la fila de herramientas de la evolución aunque sus íconos pasen al ⋮, y sigue abriendo el editor de Eloísa con el lápiz oculto.

## 0.48.264

- Ajustes pedidos por el responsable, en la ficha médica y en la de Gestión de cuidados:
  - La barra de la extensión queda debajo de los diálogos de Eloísa (z-index 1250) y ya no tapa el encabezado de Evolución ni de Valoración.
  - El editor de Evolución y de Valoración se ajusta a la ventana: a lo más 86 % de alto y 56 rem de ancho, con su texto a 14 px.
  - La fila activa de las tablas de órdenes se marca con una franja de fondo suave, sin el borde verde.
  - La etiqueta SOS es más sutil: borde completo, fino y redondeado, en vez de una línea al comienzo.
  - En Órdenes de atención, Estado, Fecha, Asignado, Motivo y Acciones van centrados.
  - En Diagnóstico, la columna ENO ya no se muestra, y cada diagnóstico se lee completo, sin la flecha de «Ver más».

## 0.48.263

- Corrige la ficha de Gestión de cuidados sin Valoración. Antes de la primera valoración, Eloísa dibuja la tarjeta «Valoración» (`#evolution`) sola, sin la sección que la rodea cuando hay notas. La vista Compacta no encontraba la nota, no armaba el Resumen y avisaba «La vista Compacta no reconoció el Resumen de esta ficha». Ahora también reconoce la nota por `#evolution`. Se comprobó sobre una ficha real guardada por el responsable: con la corrección, el Resumen se arma completo. No se tomaron capturas de esa página porque contiene datos del paciente.

## 0.48.262

- Corrige un error de la 0.48.258 a la 0.48.261. Al actualizar la extensión con Eloísa abierta, la ficha podía quedar sin la vista Compacta, con varios avisos «La vista Compacta no reconoció el Resumen de esta ficha». La copia anterior de la extensión, al retirarse, borraba las marcas que la copia nueva acababa de poner sobre los mismos nodos de Eloísa. Ahora la copia que se retira deja esas marcas. La copia nueva vuelve a presentar la página a los 0,4 s y a los 1,5 s de tomar el control, y solo ella muestra avisos, así que salen una vez y no una por copia.

## 0.48.261

- Ajustes de lectura pedidos por el responsable:
  - El lector «Ver evoluciones» ya no marca las evoluciones archivadas con «Archivada» ni las muestra en texto más claro, ni en Evoluciones ni en Scores. Una evolución tachada sigue diciéndolo.
  - La etiqueta «Antimic» de los fármacos se lee «ATB». El lector de pantalla sigue diciendo «Antimic».
  - El ícono de archivar de Observaciones de entrega de turno mide 18 px, como el de Alertas.
  - En Signos vitales, la antigüedad de una medición anterior («4h») se lee más pequeña (11 px) y sin negrita.
  - El ícono de rongorongo que abre la ficha desde las listas de pacientes mide 24 px en vez de 16, para que su dibujo se distinga.
  - En Solicitud de examen, las columnas cortas (Nro. orden, Estado orden, Fecha, Estado y Acciones) se ajustan a su contenido en una línea. El grupo, los exámenes y las observaciones se reparten el resto.

## 0.48.260

- Menos ruido en el Resumen y en el Historial. Una tarjeta de recetas firmada igual que la de arriba ya no dice «↑ misma firma»: no dice nada, y la firma sigue apareciendo al pasar el mouse. En el Historial, la categoría que tienen casi todas las entradas (por ejemplo «Médica») deja de repetirse bajo cada una; solo se oculta si cubre al menos la mitad. Las entradas de otra categoría conservan su etiqueta, porque es la que informa.

## 0.48.259

- Plan de tratamiento más simple. Las horas se leen en 24 h («20:00» en vez de «08:00 p. m.»), más cortas y sin ambigüedad, como se escribe en Chile. Cada hora ocupa 60 px en vez de 80, así que en 1280 px ya caben 14 horas. Las dos planificaciones quedan bajo un solo rótulo, «Planificar · Estándar · Única», en vez de dos botones largos repetidos en cada sección; al pasar el mouse conservan su nombre completo de Eloísa. El lector de pantalla sigue oyendo la hora como la escribe Eloísa.

## 0.48.258

- Al instalar o actualizar la extensión con Eloísa abierta queda una sola barra de Centro HHR. Antes podían quedar dos: la extensión se carga en la pestaña dos veces (la carga de Chrome y la que el worker repite en las pestañas abiertas), y la copia anterior, ya retirada, volvía a poner su barra al llegarle la respuesta de «¿hay versión nueva?». Tras recargar la extensión, la copia nueva corre aparte y no ve a la anterior: ahora la anterior se retira sola cuando la nueva toma la página (`data-hhr-ui-active-instance`) y devuelve lo que marcó, sus estilos y enlaces, sin tocar lo de la nueva (tampoco el estilo del interruptor «Vista HHR», que la nueva reutiliza). Un Centro HHR con datos sin guardar sigue protegido: la copia nueva no toma la página hasta que se cierra. La barra que deja una copia de 0.48.257 o anterior también se quita.
- Al volver de Alta al Resumen, `main` ya no conserva `data-hhr-ficha-view="discharge"`, y el nombre de vista que dejó otra copia se quita: el Resumen ya no se lee con el estilo de Alta hasta recargar la página.
- El humo de la extensión empaquetada abre una ficha mientras la extensión se instala y otra vez tras recargarla, y exige una sola barra, la de la copia vigente.

## 0.48.257

- Sin cambios visibles. Las hojas de la extensión usan menos `:has()`, el selector que Chrome vuelve a comprobar cada vez que la página cambia: de 285 a 231 (en las hojas CSS, de 212 a 177; contados sin comentarios). Se quitaron los que obligaban a Chrome a recorrer mucho de la página. `html:has(…)`, que miraba toda la página, ahora lee una marca en la raíz: `data-hhr-care-owns-view` (Ejecución de cuidados) y `data-hhr-worklist-page` (listas). La cuadrícula de la ronda, que contiene Fármacos y sus tablas, ya no pregunta qué tiene: la ronda lo escribe en `data-hhr-round-holds` al armarse. Las mediciones de Signos vitales (`data-hhr-vital-cell`), las tablas con columnas estrechas (`data-hhr-narrow-table`), las celdas de días de tratamiento (`data-hhr-time-cell`) y la cuadrícula del Historial (`data-hhr-history-grid`) también llevan su marca. Dos `:has()` de la hoja de las listas se aplicaban también en la ficha: `.MuiPaper-root:has(#search-encounter-list)` recorría cada tarjeta buscando el buscador de las listas, y `[role="tabpanel"] :has(+ * > …)` tenía como sujeto cada nodo del panel. Ahora son marcas que la vista de listas pone junto con las de sus tablas. Se mantienen, a propósito, los de la carga (`hhr-ficha-loading.css` y los márgenes de `main`), que deben funcionar antes de que corra la vista. El estilo calculado de cada elemento en las 40 capturas de la CI es idéntico antes y después. `npm run check:shape` cuenta ahora los `:has()` de cada hoja y del CSS que escriben los scripts, y no deja que suban.

## 0.48.256

- Más fluidez en Eloísa:
  - Chrome recuerda por 2 horas (antes 10 minutos, y 2 horas es el máximo que admite) el permiso que pide antes de cada consulta a la API. Una ficha que se vuelve a abrir durante el turno ya no repite esa pregunta.
  - El panel de velocidad de la barra dice también cuánto trabaja la extensión: «Extensión: 12 pasadas en el último minuto, 3,1 ms cada una (la más larga, 9,0 ms) · 0,06 % del tiempo». Se mide en cada pasada de la vista y en cada lectura de cambios de la página.
  - La extensión ya no lee cada cambio de texto de toda la página, sino solo los del contenido principal (`main`), donde están los rótulos que presenta. Los relojes y contadores de Eloísa fuera de él ya no le cuestan nada.
  - Con la pestaña oculta, el reloj y el clima del menú, el monitor de velocidad y Ejecución de cuidados no trabajan. Se ponen al día apenas la pestaña vuelve a verse.
  - Las iniciales y el «Vence en…» de la conexión pasan a `salud/hhr-connection-labels.js`.

## 0.48.255

- Eloísa responde más rápido en consultas repetidas. Antes de cada consulta a su API, Chrome hace una pregunta previa (`OPTIONS`, CORS) que el servidor no le deja recordar. En el HAR del 28-11-2026 fueron casi la mitad del tráfico (92 de 195), y las dos peores esperas (13 s y 3,2 s) fueron esa pregunta, no los datos. Una regla de la extensión le dice a Chrome que recuerde la respuesta por 10 minutos. El sondeo que Eloísa hace cada 10 s y volver a abrir una ficha ya no repiten la pregunta: en una prueba con la extensión real, 4 consultas iguales hicieron 1 pregunta previa en vez de 4. Solo se aplica a esas preguntas, desde las páginas de Eloísa a las APIs de Rayen, y no toca datos. Usa el permiso `declarativeNetRequestWithHostAccess`, que no muestra advertencia ni amplía los dominios de la extensión.

## 0.48.254

- Interruptor discreto abajo a la izquierda en todas las páginas de Eloísa: «Vista HHR» (encendido) o «Eloísa original» (apagado). Apagado, la ficha, Ejecución de cuidados y las listas de trabajo se ven como las dibuja Eloísa, y queda así en ese perfil de Chrome hasta que alguien lo vuelva a encender. Es para quien todavía no confía en la extensión o se topa con un error. Al encenderlo vuelve la vista que había antes (Compacto si no había otra). La barra, el Centro HHR y sus módulos siguen disponibles, porque son herramientas aparte y el camino de vuelta. Las listas terminan de volver a su forma original al recargar la página: lo que las cambia corre antes que Eloísa y se decide al cargar. Es la misma opción que «Desactivado · Eloísa original» en Ajustes, que ahora también deja las listas como las dibuja Eloísa.

## 0.48.253

- Ejecución de cuidados se lee por hora, con la vista Compacta, tanto en la página del menú como en la pestaña de la ficha de Gestión de cuidados. Las horas, que Eloísa pone en una sola columna larga (unas 230 filas en la página leída), se ordenan en una grilla de tarjetas. Cada hora dice cuántos pacientes tiene. La hora en curso (±30 min) lleva «Ahora» y borde verde; si no hay ninguna en curso, la siguiente lleva «Próxima». Las pasadas solo cambian el fondo del encabezado, sin atenuarse, porque pueden tener cuidados no hechos. El botón «Ir a ahora · 17:00», abajo al centro, lleva a esa hora sin mover el foco a ningún control de Eloísa. Las casillas y los botones siguen siendo los de Eloísa. La página del menú también recibe ahora el estilo que antes solo tenía la pestaña de la ficha.

## 0.48.252

- Al pulsar la velocidad de Eloísa en la barra se abre la última hora: una barra por minuto, con su color (verde bajo 1 s, ámbar hasta 3 s, rojo sobre 3 s), y un resumen: mediana por minuto, cuántos minutos estuvo sobre 3 s y la respuesta más lenta con su hora. «Copiar resumen» deja en el portapapeles una frase para reportar a Rayen con datos. Ejemplo: «Velocidad de Eloísa medida en un equipo del hospital, 28-11-2026 10:05–11:05: mediana por minuto 1,2 s; 8 de 52 minutos con mediana sobre 3 s; respuesta más lenta 8,2 s a las 10:42». Es solo de esa pestaña y se borra al cerrarla. Se cierra con Escape o con un clic fuera.

## 0.48.251

- La barra de la extensión muestra cuánto tarda Eloísa en responder, con un número y un color: «● 0,8 s». Mientras la barra ofrece una versión nueva, ese aviso ocupa su lugar. Verde si la mediana de las respuestas de los últimos 3 minutos baja de 1 s, ámbar hasta 3 s y rojo sobre 3 s; gris si no hubo consultas. Al pasar el mouse dice la mediana, la respuesta más lenta y que es lo que tardan los servidores de Eloísa y la red, no la extensión. Se mide con los tiempos que Chrome ya registra para cada consulta de la página a `*.rayensalud.cl` (Resource Timing). No envía nada, no cambia ninguna consulta y guarda solo duraciones, en memoria. Lo calcula `centro/hhr-eloisa-speed.js`.

## 0.48.250

- La ventana de estado de la extensión (el icono en la barra de Chrome) avisa cuando Eloísa muestra en el Resumen una sección que la extensión no conoce. Por ejemplo: «Eloísa mostró una sección que la extensión aún no conoce: `…EntrySection`. Vista por última vez el 28-11-2026». Esa sección queda como la dibuja Eloísa; el aviso sirve para saber que Eloísa cambió antes de que algo se vea mal. Se guarda solo el id de la sección, con el primer y el último día en que se vio, nunca su contenido, el paciente ni el episodio, y a lo más 40. Lo anota `ficha/hhr-ficha-section-report.js` comparando con el catálogo de secciones.

## 0.48.249

- Sin cambios visibles. Las respuestas del worker al menú de recetas del Centro HHR pasan de `background.js` a `centro/prescription-print-runtime.js`: qué recetas tiene el episodio (una por prescriptor y las externas), el PDF de la elegida y el informe de indicaciones. Las opciones y la impresión ya no repiten los cuatro pasos que arman los grupos por prescriptor. `background.js` baja de 1.567 a 1.432 líneas. Siete pruebas nuevas ejercitan el módulo; entre ellas, que no imprime la receta de un prescriptor sin identidad verificada o sin una fecha atribuible con certeza.

## 0.48.248

- Sin cambios visibles. La lectura de los PDF oficiales de Eloísa (la receta con sus fármacos, su folio y su prescriptor, y la receta de alta y el próximo control en la epicrisis) pasa de `centro/prescription-print.js` a su propio archivo, `centro/official-pdf-reading.js`. `prescription-print.js` baja de 1.550 a 979 líneas y sigue ofreciendo las mismas tres funciones. Las pruebas con PDF sintéticos (`officialPdfReading.test.js`) dan lo mismo antes y después.

## 0.48.247

- Sin cambios visibles. Lo que la extensión sabe de las secciones del Resumen de Eloísa queda en un solo archivo, `ficha/hhr-eloisa-sections.js`: el id de cada una, si tiene lectura propia en la ronda, estilo común o nada, y qué leyenda de la barra lleva a ella. La presentación ya no tiene su propia lista. Una prueba falla si un archivo escribe un id de sección que el catálogo no tiene, o si se empieza a usar una sección marcada como no tocada sin cambiar su marca. Así, dar lugar a una sección nueva (Alergias, RAM) empieza por una línea del catálogo.

## 0.48.246

- Sin cambios visibles. El estilo calculado de cada elemento en las 40 capturas del CI es el mismo antes y después, y pasan las medidas que esas capturas verifican. El CSS de temas (`hhr-ficha-themes.css`) pasa de 274 a 180 `!important` (en total, de 576 a 482). Se quitó en las declaraciones que ganan en todos los nodos sin él, según DevTools. Para evitar que alguna pierda contra otra de la misma hoja, se buscó el conjunto que no cambia ningún ganador. Además, el selector de cada declaración que perdió su `!important` pesa más que cualquier regla de Eloísa: el `sx` más pesado de su código y de sus hojas pesa (0,3,0) o (0,3,1). Siguen con `!important` las que compiten con el CSS que escribe la presentación, con un estilo en línea o con otra hoja, y las que ninguna ficha de prueba alcanza o cuyo selector es liviano.

## 0.48.245

- Sin cambios visibles. Se comprobó el estilo calculado de cada elemento en las 40 capturas del CI, más las medidas que esas capturas verifican: es el mismo antes y después, y las imágenes son iguales byte a byte. El CSS de la ronda (`hhr-ficha-round-layout.css`) pasa de 161 a 92 `!important` (en total, de 645 a 576). Para cada declaración se usó DevTools para ver qué regla gana en cada nodo, con y sin `!important`. Se quitaron las que ganan igual sin él. Quedan las que compiten con un `!important` de `hhr-ficha-themes.css`, `hhr-ficha-reading-labels.css` o del CSS que escribe la presentación, o con un estilo en línea; también las que ninguna ficha de prueba alcanza. En la página real, el código del Resumen de Eloísa no declara estilos en línea ni `!important` para estas propiedades.

## 0.48.244

- En «Ver evoluciones → Scores», el lector construye únicamente el contenido de la vista activa. Ambas vistas comparten el historial que ya leyó el lector. Al volver a Evoluciones se conserva el filtro y el punto de lectura.

## 0.48.243

- Sin cambios visibles. Los archivos de `extension/` están en carpetas por tema (`ficha/`, `listas/`, `centro/`, `clinico/`, `fichamedico/`, `gestion-camas/`, `censo/`, `documentos/`, `entrega-enfermeria/`, `urgencia/`, `syslab/`, `exalab/`, `salud/`, `contenido/`, `contratos/`, `estado/`, `vendor/`) en vez de 267 archivos en una sola carpeta. En la raíz quedan el manifiesto, el worker, `vendor-lock.json` y las páginas, que se abren por su dirección. El manifiesto, `importScripts` y las páginas cargan los mismos archivos en el mismo orden; el paquete tiene los mismos 293 archivos, cambian solo sus rutas (y con ellas la huella). El reparto está en `docs/arquitectura.md` y lo hizo `scripts/move-extension-files.mjs`.

## 0.48.242

- Sin cambios visibles (el estilo calculado de cada elemento del Plan, también al apuntar, con foco, en la barra de selección, la ventana de planificación y su menú, es el mismo antes y después; las capturas del Plan son iguales píxel a píxel). El CSS del Plan de tratamiento (`hhr-ficha-care-plan.css`) deja de usar `!important`: 100 → 0 (745 → 645 en total). En la página real, las reglas de Eloísa para el Plan y sus ventanas son clases de emotion (`sx`) sin `!important` ni estilos en línea, y pesan menos que las de la vista. El rótulo del día («Sáb 28/11») ya no recibe la regla de los rótulos de hora, que le daba tamaño; dice él mismo su letra. La ficha de prueba del Plan da los 1000 px de la celda de horas con una clase, como Eloísa, y no con `style`.

## 0.48.241

- Sin cambios visibles. La presentación de la ficha (`hhr-native-ficha-presentation.js`) escribe su CSS con una regla por bloque, y sus etiquetas (`hhr-ficha-reading-labels.js`) no tienen líneas de más de 160 caracteres: la expresión de los cargos de una firma se arma desde una lista (comprobada igual a la anterior) y las condiciones largas tienen nombre. Cinco selectores largos de la presentación quedan en una línea: partidos en sus comas, aunque Chrome los lee igual, la prueba de la extensión en Chromium se detiene. Líneas anchas: 284 → 267.

## 0.48.240

- Sin cambios visibles. El CSS escrito dentro de JavaScript (Centro HHR, laboratorio, espacio de trabajo y la barra) tiene una regla por bloque en vez de reglas de hasta 1.762 caracteres en una línea; se comprobó que el CSS resultante es el mismo. Las bibliotecas de terceros (jsPDF, pdf-lib, xlsx) dejan de contar en la forma del código. Líneas anchas: 416 → 284.

## 0.48.239

- Sin cambios visibles (comprobado con las capturas de todas las vistas y, para cada regla tocada, con las medidas antes y después). Tres reglas del CSS dejan de ganarle a otra con ids escritos solo para pesar más (`:not(#hhr-a)`): la regla que compite ya no se aplica a ese elemento (la PAM redondeada, el formulario de Alertas y Entrega, la primera columna de Indicaciones libres). Quedan dos, en Reposo y Régimen, explicadas. El CI vigila además que ningún archivo CSS sume `!important` ni ids de ese tipo.

## 0.48.238

- Sin cambios visibles. El worker (`background.js`) se lee mejor: ninguna línea pasa de 160 caracteres (antes 25 de hasta 457) y la autorización por episodio que se repetía en tres lecturas es una sola función con nombre. Las rutas, dependencias y mensajes son los mismos.

## 0.48.237

- «Próxima valoración» en Scores muestra la fecha del turno de día. Para Braden, Braden Q y ambas pautas de caídas se suman 1, 3 o 7 días calendario a la fecha de valoración, según el riesgo.

## 0.48.236

- «Acciones de evolución» incorpora las pautas institucionales de caídas en adultos (desde los 15 años) y pediátricas. Cada formulario calcula el puntaje y el riesgo y prepara una nota `#EscalaCaidas` para guardar en Eloísa.
- «Scores» reúne las valoraciones de caídas y de Braden del episodio. Muestra la próxima valoración en hora de Rapa Nui según el protocolo HHR y deja en «Evoluciones» las notas de caídas incompletas o inconsistentes.

## 0.48.235

- Plan de tratamiento muestra más horas a la vez. Eloísa pide al servidor siete horas por página (`limit=7`, leído en la página el 27-11-2026); en la vista compacta la extensión pide las que caben en la ventana con la grilla angosta: 10 a 1280 px, 12 a 1440 px y hasta 14. Eloísa dibuja lo que recibe: sus páginas, sus flechas e «Ir a Hoy» siguen funcionando (comprobado en la página). Solo cambia el tamaño de página de las cuatro lecturas del Plan; nada más va distinto al servidor.
- Ajustes de Centro HHR: «Horas por página en Plan de tratamiento», automática (según la ventana) o fija entre 7 y 14. Se aplica al abrir el Plan o al cambiar de página.

## 0.48.234

- Plan de tratamiento pensado para leer el tiempo (pedido del dueño, 27-11-2026). Las horas son una grilla angosta: 80 px cada una, su hora en una línea («07:00 a. m.») y el día abreviado («Sáb 28/11»), con una línea fina donde empieza un día. La columna de horas mide lo que sus horas y la indicación toma el resto de la línea, así que su nombre y su posología se leen enteros.
- Indicaciones libres: su nombre va en negrita como el de un medicamento, y cuando Eloísa lo repite en la segunda línea se lee una vez.
- Barra de una fila elegida (Gestión de cuidados): una banda sobria de 36 px en vez del bloque salmón de 72 px; «1 item(s) seleccionado(s)» en 13 px, «Cancelar» en palabras y cada planificación como botón con su nombre, igual que en la ficha médica.
- Ventanas de planificación (estándar, única, libre y las del menú): encabezado blanco con el título a 15 px y su cierre, campos de 32 px con su nombre encima, «Listo» y «Agregar programación» en palabras y no en mayúsculas, «Listo» como el botón con línea de la vista. El menú de las otras planificaciones, en filas de 32 px a 13 px. Los campos, reglas y validaciones de Eloísa no cambian.

## 0.48.233

- Documentos extranjeros y pasaportes numéricos: consulta los identificadores oficiales de Eloísa (`prefferedPeridentId` 3, 9, 10 y 11) en egresos de Gestión de Camas e informes de hospitalización/epicrisis, manteniendo la separación estricta con RUN chileno (ID-01).
- Reconoce automáticamente `preferredPeridentId` 3, 9, 10 y 11 como `Pasaporte` al normalizar pacientes de Ficha Médico y utiliza `/api/encounter/patientHeaderData/{encId}/true` como respaldo cuando `/false` devuelve HTTP 204 en episodios ya egresados.

## 0.48.232

- CUDYR de Gestión de Camas: identifica el rol de Matrona (`healthCarePractitionerRoleId: 8`) en los registros de categorización y marca `metadataStatus` como `partial` cuando la captura informa advertencias de formularios no reconocidos (`snapshotWarnings`).

## 0.48.231

- «Ver evoluciones → Scores» muestra las valoraciones válidas `#EscalaBraden` del episodio con su fecha, puntaje, riesgo y próxima valoración en hora de Rapa Nui. El nombre de la escala abre la nota original. Las notas que aparecen en Scores se apartan de la lista de Evoluciones.
- Braden adulto y Braden Q abren desde Acciones de evolución con las pautas incluidas en la extensión. Braden Q está disponible desde los 30 días y hasta antes de los 15 años. La valoración se inserta en una evolución vacía con el encabezado `#EscalaBraden` y se guarda con los controles de Eloísa.

## 0.48.230

- Cambiar de pestaña en la ficha (Resumen, Plan de tratamiento, Historial, Alta…) se lee como una sola página. En Chrome, el clic llega a Eloísa dentro de una transición de vista: la vista anterior queda en pantalla mientras Eloísa dibuja la nueva, y la nueva entra con un fundido de 170 ms. La barra verde, la línea de pestañas y la barra de Centro HHR no se mueven.
- Donde no hay transiciones, o con «reducir movimiento», lo que está bajo las pestañas espera velado hasta que la vista presenta el módulo nuevo (450 ms como máximo); el velo se levanta solo aunque la extensión se detenga.
- En CI, `scripts/capture-transitions.mjs` comprueba los tres casos: con transición (Eloísa recibe un solo clic, dentro de la transición, y las pestañas no se mueven), con velo, y el velo que se levanta solo; y que con movimiento reducido no hay transición.

## 0.48.229

- Plan de tratamiento (medido en la página el 27-11-2026): la tarjeta pierde el relleno propio de Eloísa (16 × 32 px) y lee desde el mismo borde que las demás; las horas ocupan el ancho de la tabla (antes 100 px cada una, con la mitad derecha vacía), cada una sobre su casilla; una hora programada va en la banda de los encabezados con una línea fina, no en salmón con borde naranjo; cada fila mide lo que su texto (las casillas de 49 px fijaban 50 px por fila). Una tarjeta sin filas no dibuja sus horas.
- La barra de Centro HHR va sobre la línea blanca de pestañas, con su misma altura y su mismo final, sin borde ni sombra (antes colgaba 6 px más abajo y 11 px por fuera de ella).
- Filtros de Historial: cada campo es su nombre pequeño encima y una línea fina alrededor de su valor, de 28 px; sin el nombre montado en el borde.
- Indicaciones libres lee su indicación donde Fármacos lee la suya, después de los días de tratamiento.
- El cambio de paciente nombra solo el código de la cama (H1C1, que ya dice la sala); se puede seguir buscando por sala.
- Sin el botón «Nota completa» ni su ventana: una evolución larga se lee desplazándose dentro de su tarjeta (también con el teclado) o en «Ver evoluciones».
- Alertas y Observaciones de entrega de turno se leen enteras: la vista abre una vez el «Leer más» de Eloísa en cada texto que corta y no dibuja la flecha para volver a cortarlo. Sin la vista compacta, los textos vuelven a como los dibuja Eloísa.
- «No reanimación» se lee como los demás interruptores: interruptor pequeño, nombre en 12 px y su estado después. Marcada, su nombre va en la tinta de alarma y en peso 600, sin la caja ámbar.
- Signos vitales sin rojo: un valor fuera de rango se lee en la tinta de todo valor.
- «Sin datos»: ningún nombre dibuja una caja blanca, sea cual sea la forma en que Eloísa lo trae (se vio en Examen físico).
- «No reanimación» y «Agregar alerta» vuelven a compartir una línea: al ocultar «Gestión de visitas» habían quedado en dos.
- «Solicitante» empieza en el mismo lugar en Fármacos y en Indicaciones libres (antes 60 px de diferencia); un nombre más largo ensancha su columna.
- Ventana angosta (600 a 1099 px): «Resumen diario paciente» es el campo compacto de escritorio (antes el campo grande de Eloísa) y las fechas, estados y acciones de Diagnóstico no se parten en dos líneas.

## 0.48.228

- Corregido: la lista de pacientes del nombre en la barra verde quedaba en «El relé de Ficha Médico perdió conexión con la extensión.» cuando la pestaña aún no confirmaba su conexión. Ahora se pide la sesión otra vez un momento después, el error trae «Reintentar» sin cerrar la lista y la lista se empieza a leer al apuntar el nombre.
- Instrumentos de evaluación sin registros va bajo «Sin datos» con las demás secciones vacías, también cuando Eloísa lo dibuja antes de la nota.
- Observaciones de entrega de turno y Alertas tienen más ancho: cinco doceavos de la línea desde 1360 px (antes cuatro).
- Signos vitales: cada medición es su nombre, debajo su valor al comienzo y bajo el valor, en una línea, la PAM y la hora. Los valores de una fila quedan en la misma línea, y la medición no crece: menos de 52 px, como antes.
- Los números de la vista usan cifras de ancho fijo: se leen en columna.
- Ventana angosta (600 a 1099 px, notebook chico o tablet): el Resumen es una sola columna en el orden de escritorio, con las tarjetas con su aspecto de escritorio.
- Plan de tratamiento: «Planificación estandar» y «Planificación única» son botones con su línea, como «Validar tratamiento», y la fila bajo el puntero se marca a lo largo de sus horas.

## 0.48.227

- Las listas de trabajo (médica y de Gestión de cuidados) usan las tintas y tamaños de la ficha. Medido en la página con el estilo aplicado a mano (27-11-2026): la lista médica pasa de 9 tintas de texto a 4 y de 4 tamaños a 2; la de cuidados, de 11 tintas a 6 y de 6 tamaños a 3; ninguna conserva texto de bajo contraste (había un gris de 3,9:1) y el alto de las filas no cambia. Encabezados en 12 px y tinta suave, celdas en 13 px, nombre y cama en peso 600, el filtro elegido en el verde de acción. «Nuevo» conserva su verde, el mismo en ambas listas.
- Centro HHR (recetas, documentos y sus ventanas) se lee como la ficha: esquina de 8 px y sombra suave, títulos de 15 px, botones de 30 px (lo que se pide con una línea, la vuelta en palabras), etiquetas de 11 px.
- Corregido: en una ventana angosta (menos de 1100 px) el Resumen abría desplazado hasta el campo de alertas, que Eloísa enfoca al cargar; ahora abre arriba, como en escritorio. Y el nombre «Reposo» de «Sin datos» ya no aparece suelto en esa ventana.
- En CI: cada cambio compara sus capturas con las de la versión base y deja las diferencias en magenta como artefacto («capturas-diferencias»), con una tabla en el resumen del trabajo. Es informativo: no detiene un cambio. Y el Resumen se comprueba también a 1024 px: sin desborde lateral, con contraste y controles suficientes, y abierto arriba.

## 0.48.226

- Un solo juego de controles. Los iconos de «Mostrar suspendidos» miden 26 px, como los de Plan (antes 28). Los botones de lectura comparten la esquina de los demás botones.
- Dos tintas para un icono: el verde de lo que se pulsa y el gris tenue de una herramienta de fila (`--hhr-ficha-tool`). «Archivar» de las alertas, el calendario de la fecha diaria y el filtro de Balance Hídrico pasan a ese gris; antes usaban tres grises distintos.
- Menos ruido en las filas: el icono de comentario que Eloísa deja deshabilitado (no hay comentario) ya no se dibuja en cada fila de Fármacos, Indicaciones libres y Diagnóstico; deja su lugar vacío, así que las columnas no se mueven.
- El valor de Régimen («Común») es una etiqueta como las demás: 16 px y letra de etiqueta (antes 18 px y 13 px).
- Plan separa sus tarjetas con 12 px, como el Resumen (antes 8).
- La pestaña activa usa el verde de acción.
- Nueva comprobación en CI: todo texto del Resumen (ambas fichas), Plan, Historial, Alta y Ejecución de cuidados usa una de las tintas de la vista (texto, texto suave, apagado, acción, alarma, deshabilitado y las dos marcas de una indicación).

## 0.48.225

- Reposo sin indicación se lee bajo «Sin datos», con las demás secciones sin registros, como pediste para todo lo vacío. Su tarjeta queda en su lugar, fuera de la vista y con la frase de Eloísa para un lector de pantalla, y Régimen ocupa la línea bajo Signos vitales. El bloque que Eloísa comparte entre Reposo y Régimen no se desarma.
- La impresión de la evolución va en su tarjeta: un icono junto a «Ver evoluciones» que pulsa el icono de Eloísa. Ese icono sale de la fila diaria, que queda con la fecha y la impresión del resumen diario.
- Corregido: la PAM de la 0.48.223 se leía «87.3387»; la cifra de Eloísa no se ocultaba. Ahora se lee «87», y una comprobación en CI lo vigila.
- Balance Hídrico vacío sigue en su línea: tiene el interruptor «Balance Hídrico Indicado», que se usa.

## 0.48.224

- Las confirmaciones se leen con un solo estilo, simple. En el código de Eloísa hay más de veinte (leído el 27-11-2026): «Validar tratamiento», «¿Descartar Evolución?», «¿Descartar alta medica?», «¿Deseas renovar tu sesión?», «¿Confirmar aislamiento del paciente?», «¿Cancelar registro?», «¿Desea confirmar los cambios ingresados?» y otras. Todas usan el mismo diálogo de Eloísa, y ahora se leen así: la pregunta en 15 px, su frase en 13 px en tinta suave, una caja angosta con la esquina de la vista, lo que se pide con una línea alrededor de sus palabras y la vuelta («Salir», «Volver», «Cancelar») solo en palabras, sin mayúsculas. Eloísa conserva el orden, las palabras y las acciones. Un diálogo con un campo para escribir es un formulario y no cambia.
- Las dos confirmaciones propias de la extensión («Cambios sin guardar» y «Revisión del último guardado») se leen igual.
- Cambiar de plantilla con respuestas en Aplicar pauta pregunta dentro de la misma ventana, con «Volver» y «Descartar», en lugar del cuadro del navegador, que no se podía ajustar.
- Nueva comprobación en CI: una confirmación con la estructura de Eloísa toma este estilo, con su contraste y el tamaño de sus botones, y un diálogo con un campo conserva el suyo.

## 0.48.223

- Cambio rápido de paciente: en la ficha abierta desde la lista de trabajo médico o desde Gestión de cuidados, el nombre del paciente en la barra verde abre la lista de pacientes hospitalizados, con buscador por nombre, sala o cama. Cada paciente es un enlace a la misma vista de su episodio, y el actual va marcado. La lista sale de una sola lectura del censo activo (nombre, servicio, sala y cama; nada clínico), se guarda un minuto y solo se entrega a la propia ficha. Se mueve con las flechas y se cierra con Escape.
- La barra verde ya no muestra el diagnóstico: el Resumen empieza con él. Sus palabras siguen en la página.
- La PAM se lee como número entero (Eloísa la escribe con dos decimales, leído en la página el 27-11-2026); la cifra de Eloísa sigue en la página.
- En Alertas, quien escribió se lee con su nombre y apellido, sin el cargo («Elena Ejemplo», no «Enfermera(o) Elena Ejemplo»).
- El Resumen ya no muestra «Gestión de Visitas», a pedido del responsable. El interruptor sigue en la página, fuera de la vista.
- La ventana de Evoluciones es más compacta: texto de 14 px (antes 16), cabecera, filtros y márgenes más bajos y los botones de la vista. Conserva el tamaño de la ventana.

## 0.48.222

- Alta (ficha médica) y Ejecución de cuidados (ficha de Gestión de cuidados) usan el mismo estilo que el Resumen: títulos de 15 px, tarjetas con la esquina de la vista y sin sombra, campos a la altura de una línea, el botón único sin relleno ni mayúsculas, interruptores del tamaño de los demás y texto a la letra del Resumen. Seguían con el aspecto original de Eloísa.
- Ejecución de cuidados: los Filtros se leen como en Historial, cada día encabeza sus horas y cada hora es una tarjeta con su tabla al ritmo del Resumen. Medido en la página con el estilo aplicado a mano (27-11-2026): la vista pasa de 3481 a 2035 px de alto y cada fila de 96 a 61 px; la hora de cada tarjeta, que Eloísa escribía en un gris de 3,9:1, se lee a 16:1.
- El icono de impresión de cada hora entra en la familia de iconos de contorno.
- Antecedentes no cambia: en la ficha leída no tenía contenido que mostrar.
- Nueva captura en CI (`scripts/capture-other-views.mjs`) que comprueba ambas vistas, también su contraste y el tamaño de sus controles.

## 0.48.221

- Plan de tratamiento se ve igual en la ficha de Gestión de cuidados que en la de lista de trabajo médico. Ahí Eloísa abre cada tabla, salvo Procedimientos, con una columna de casillas para seleccionar filas (leído en la página el 27-11-2026), y la vista no la reconocía: tres de las cuatro tarjetas quedaban con títulos de 24 px, interruptores de 38 px y botones en mayúsculas. Ahora se reconocen las cuatro; la columna de selección mide lo que su casilla y la indicación se lee como en la ficha médica.

## 0.48.220

- Cuando la vista Compacta no reconoce el Resumen o el Plan de tratamiento de una ficha ya cargada, lo avisa una vez por paciente y vista: «La vista Compacta no reconoció el Resumen de esta ficha y lo muestra como lo dibuja Eloísa. Puede que Eloísa haya cambiado su página.». Antes volvía al aspecto de Eloísa sin avisar. Espera a que la página quede quieta 4 segundos y, mientras no la reconoce, deja `data-hhr-view-unrecognized` en la página.
- El aviso de versión nueva («Actualizar» en la barra de Centro HHR) llega antes: la respuesta de GitHub vale una hora en vez de seis. En la página, con la 0.48.211 instalada y la 0.48.218 publicada, la barra todavía no avisaba (27-11-2026); con versiones publicadas varias veces al día, seis horas de respuesta guardada dejaban la instalada atrasada sin aviso.

## 0.48.219

- Una sola familia de iconos. Los iconos rellenos de Eloísa (imprimir, archivar, suspender, comentarios y agregar nota) se dibujan con el contorno de los de la vista (trazo de 1,8 y puntas redondeadas), como Enmendar, Pautas o «Mostrar suspendidos». Conservan su lugar, su tamaño y su nombre.
- La barra de Centro HHR va en la línea de pestañas como parte de ella: una línea fina y sin la sombra que la hacía flotar.
- Nueva comprobación en CI: en el Resumen de ambas fichas, en Plan y en Historial, todo texto debe leerse a 4,5:1 o más (3:1 si es grande) y todo control debe medir 24 px o dejar 24 px libres a su alrededor (WCAG 2.2, 1.4.3 y 2.5.8). Hoy las tres vistas la cumplen.

## 0.48.218

- Cada impresión del Resumen dice qué imprime, con un solo aspecto: el icono y sus palabras en la tinta de una acción, como «Imprimir indicaciones». El icono de la fila diaria, que Eloísa llama solo «Imprimir», se lee «Evolución»: imprime el reporte de evolución (leído en la página el 27-11-2026). El icono al final de Fármacos se lee «Imprimir recetón». Sus nombres para el lector de pantalla siguen siendo los de Eloísa.
- Balance Hídrico sin registros guarda su filtro tras un icono, después de «Sin registros». El icono lo abre y lo cierra, y al abrirlo el foco pasa al filtro. Con registros, el filtro vuelve a ser el de Eloísa.
- Los signos vitales ya no van en cajas grises: cada medición se lee sobre la tarjeta, separada por una línea fina.
- Vale igual para la ficha de lista de trabajo médico y la de Gestión de cuidados; en esta última Eloísa no dibuja el icono de evolución ni Fármacos.
- Verificado en la página real, con el estilo aplicado a mano: con «Evolución», la fila diaria sigue en la línea de pestañas con 130 px libres antes de la barra de Centro HHR, y la cabecera de Fármacos no crece.

## 0.48.217

- Plan de tratamiento e Historial hablan el idioma del Resumen. En Plan, el interruptor de cada tarjeta es un icono de 26 px con su nombre al apuntarlo: el de pausa para «Mostrar Suspendidos» (el mismo del Resumen) y un ojo para «Mostrar realizados, no realizados, archivados y suspendidos» y «Mostrar Finalizados». «Mostrar todos los ocultos», arriba de las tarjetas, queda como una nota pequeña. Las etiquetas «SOS» y «Externo» van al tamaño de etiqueta de la vista (11 px).
- Programación de procedimientos ahora se reconoce: Eloísa deja vacía la primera columna de su tabla (leído en la página el 27-11-2026), y la tarjeta quedaba con su aspecto original. La reconoce su título.
- En Historial, el panel de Filtros se lee como una tarjeta de la vista: título de 15 px, campos a la altura de una línea y «Filtrar» como el botón único del Resumen (línea, sin relleno). Los valores que Eloísa escribe en peso 300 junto a su rótulo («Posología», «Dosis»…) se leen con el peso del texto; los rótulos conservan el suyo. Los detalles en el gris de Eloísa (3,9:1) pasan a la tinta suave de la vista, y «Nuevo» y las demás etiquetas van a 11 px (antes 10 px).
- Un signo vital que Eloísa marca en rojo fuera de rango se lee en el rojo de alarma de la vista (`#c62828`, 5,2:1 sobre blanco), también en la presión.
- Verificado en la página, con el estilo aplicado a mano: las cuatro tarjetas de Plan reconocidas; en Historial, 130 valores y detalles ajustados, 80 rótulos con su peso, ningún texto en el gris de 3,9:1.

## 0.48.216

- El estado de un diagnóstico, de un procedimiento o de una orden de examen se lee como el texto de su columna: sin caja ni flecha, y alineado con las demás celdas (antes 14 px más adentro). Al apuntar su fila o llegar a ella con el teclado aparecen su caja y su flecha, sin que la palabra se mueva; abierto, las conserva. El selector de Eloísa, su menú y lo que escribe no cambian.
- Así Diagnóstico se lee igual en las dos fichas: en la de Gestión de cuidados Eloísa ya escribe el estado como texto (leído en la página el 27-11-2026), y en la de lista de trabajo médico ahora se ve igual hasta que se apunta.
- Verificado en la página, con el estilo aplicado a mano: en reposo sin línea ni flecha y la palabra en el borde de su celda; con el foco, la línea y la flecha de nuevo en el mismo lugar.

## 0.48.215

- «Sin datos» se lee en pocas líneas: un grupo por estado. «Sin registros» y, a continuación, los nombres de las secciones sin registros o sin solicitudes, uno tras otro y separados por un punto; luego «Sin permiso» con los suyos. Cada sección ya no repite su estado. En la página, con el estilo y la colocación aplicados a mano, el grupo pasa de 7 líneas y 179 px a 3 líneas y 71 px en la ficha médica, y de 6 líneas y 153 px a 3 y 71 en la de Gestión de cuidados.
- Los nombres de un grupo empiezan en una misma columna, también al saltar de línea, y se leen en la tinta de lo que explica, sin negrita.
- «Exámenes» y «Cirugía» sin solicitudes van en el grupo sin registros, como las demás.
- El icono de «Mostrar suspendidos» sigue al nombre de su sección.
- Vale igual para la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados.

## 0.48.214

- Alertas se lee como el resto del Resumen. Cada alerta es una fila: su texto en la tinta y el peso de lo que se lee (antes en negrita), quién la escribió y cuándo en gris, y una línea entre dos filas. La barra ámbar que llevaba cada fila pasa a ser una sola marca junto al título «Alertas», que aparece cuando hay alertas. En la página, con el estilo aplicado a mano, una fila pasa de 49–50 a 45–46 px en las dos fichas.
- «No reanimación» se lee como el interruptor de al lado mientras no está marcada: sin su barra ni su negrita. Marcada, lleva el fondo y la marca de una alerta. No se mueve al marcarla.
- La tarjeta de Alertas mide al menos lo que su lista necesita, hasta unas seis alertas: con una evolución breve, la lista ya no se corta a mitad de una alerta. Más allá, se desplaza dentro. La nota sigue terminando en el mismo borde.
- Vale igual para la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados.

## 0.48.213

- Un solo botón en el Resumen de la vista Compacta. Eloísa dibuja «Imprimir» y «Filtrar» con relleno verde y «Validar tratamiento» con relleno naranja, y la vista agregaba «Agregar» y «Agregar alerta» con contorno: cuatro aspectos. Ahora todos son una línea alrededor de sus palabras, en la tinta de lo que se puede pulsar, con la misma esquina y la misma letra. Miden 26 px de alto; «Filtrar» mide los 30 de los campos de su fila.
- Un botón deshabilitado se lee en una tinta más clara. Los botones que solo abren una lectura («Ver evoluciones», «Nota completa», «Historial») siguen sin línea.
- No cambian las palabras ni lo que hace cada botón, ni los botones de las filas de una tabla o de las ventanas de Eloísa.
- Vale igual para la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados: se aplicó a mano en las dos, en la página.

## 0.48.212

- Revisión de la carga de las dos fichas con la 0.48.211 instalada, cuadro por cuadro en la página. La ronda ya se armaba desde el primer cuadro; quedaban tres saltos de un instante, y se corrigen:
  - La parte alta de la ronda ya no espera a la línea de enlaces de sección, que Eloísa dibuja y llena después: Diagnóstico empezaba 60 px más abajo y subía al llegar la nota, los enlaces se alcanzaban a ver unos 160 ms y la fecha del resumen diario aparecía un instante en su propia línea antes de acoplarse. Con las reglas nuevas aplicadas en la página, Diagnóstico queda en su lugar desde el primer cuadro, la nota se mueve 6 px y la fecha pasa directo a la línea de pestañas, en la ficha médica y en la de Gestión de cuidados.
  - Lo que Eloísa dibuja dentro del mismo cuadro, después del turno de la vista, también se presenta antes de pintarse. Signos vitales se vio un cuadro con 624 px de alto en lugar de 134, y Diagnóstico con 130 en lugar de 82.
  - El marcador de carga de Diagnóstico mide lo que dos diagnósticos.

## 0.48.211

- «Ver evoluciones» vuelve a funcionar al entrar a la ficha desde la lista. Decía «Las evoluciones no fueron autorizadas para el episodio de esta pestaña»: Eloísa pasa de la lista a la ficha sin cargar una página, y la extensión comparaba el episodio con la dirección de la lista. Ahora usa la dirección de la pestaña, que el navegador mantiene. Comprobado en la página: desde la lista fallaba siempre y con la ficha cargada directamente leía sus notas.
- Se quita «Imprimir selección (n órdenes)» de Solicitud de examen en la vista Compacta, como pidió el responsable. Cada orden conserva la impresión de su fila.
- «Mostrar suspendidos» es un icono (un círculo con una pausa) en lugar del interruptor con su texto, en Fármacos, Indicaciones libres, Producto no farmacológico y Procedimientos. Es la misma casilla de Eloísa: se lee pulsado mientras muestra lo suspendido, responde al teclado y conserva sus palabras como nombre y como ayuda al pasar el puntero.
- Una evolución breve ya no termina antes que Entrega de turno y Alertas: su tarjeta mide al menos lo que ellas, y el bloque tiene un solo borde inferior.
- Las herramientas de cada fila (suspender, notas, menú, archivar una alerta) esperan en una tinta más tenue y toman su color al apuntar la fila o al llegar con el teclado: una lista se lee primero como su texto.
- Vale igual para la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados.

## 0.48.210

- La ronda del Resumen se arma desde el primer cuadro de la carga, con los marcadores que Eloísa dibuja mientras llegan los datos: Diagnóstico arriba, Evolución (o Valoración) con Entrega y Alertas a su lado, y Signos vitales debajo, cada uno con el espacio de lo que lo reemplaza. Cada apartado aparece donde se lee. Con la 0.48.209 instalada, medido en la página, la nota, Alertas y Reposo se veían unos 200 ms en la cuadrícula de Eloísa hasta que llegaba la entrega de turno, y Diagnóstico empujaba todo al llegar.
- La fecha del resumen diario se acopla en la línea de pestañas en el mismo pase que arma la ronda; antes esperaba a la línea de enlaces y se veía un instante en su propia línea. El icono «Imprimir indicaciones» no se dibuja solo en su línea mientras Fármacos carga.
- Evolución y Valoración ya no muestran la flecha que contraía la nota, en la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados. La nota se lee entera. Si Eloísa la entrega cortada y la vista no puede desplegarla, «Leer más» aparece con las demás acciones.
- Toda sección sin registros o sin permiso se lee siempre bajo «Sin datos». Se quitan «Ver vacías» y «Ocultar vacías»: nada se pliega.
- En «Sin datos», una solicitud sin registros (Exámenes, Cirugía) se lee como las demás: su nombre y, enseguida, su estado, en la misma línea que su vecina. El filtro «Mostrar suspendidos» de una sección vacía empieza donde empieza la segunda columna.
- Fármacos e Indicaciones libres comparten bordes y ritmo: la tabla de Fármacos llega al borde de su tarjeta como la de Indicaciones libres y sus columnas empiezan bajo el título (antes 7 px más adentro); el número de días se lee en la línea del medicamento (Eloísa lo dejaba 4 px más abajo); y una fila mide 31 px en las dos tablas (antes 39 en Fármacos y 27 en Indicaciones libres). El mismo ritmo vale para las demás tablas del Resumen.
- Todo vale igual para la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados.

## 0.48.209

- La ficha ya no se ve pasar del aspecto de Eloísa al de la vista Compacta al abrirse, al recargarse o al actualizarse una tarjeta. Lo que Eloísa dibuja toma la presentación de la vista en el mismo cuadro en que se pinta; antes la tomaba 80 ms después, y cada tarjeta se alcanzaba a ver en su forma original.
- Mientras la ficha carga, cada apartado es una línea con su título (50 px) en lugar de la tarjeta de 176 px de Eloísa. En la ficha leída el 26-11-2026 la página en carga mide 1.659 px en vez de 4.047, cerca de los 1.419 con que termina: llega a su tamaño en lugar de encogerse.
- La fecha del resumen diario e «Imprimir» no se dibujan en su línea de Eloísa mientras la ronda se arma: aparecen en la línea de pestañas. La espera termina sola a los 1,2 s si la ronda no llega a formarse, y la fila queda donde Eloísa la pone, con sus controles.
- Al recargar la página, la vista guardada se nombra antes de que Eloísa dibuje su primera tarjeta.
- Evolución (Valoración en la ficha de Gestión de cuidados) reúne sus acciones en una sola línea, en el encabezado: «Ver evoluciones», «Nota completa», las herramientas de Eloísa como iconos de una familia (Enmendar, Ver enmendados, Pautas), la flecha que contrae o despliega la nota y el menú. Ya no hay una fila de botones bajo el texto.
- «Nota completa» reemplaza a «Leer nota completa» y aparece cuando la nota no cabe en la tarjeta. La flecha es el «Leer más / Leer menos» de Eloísa, en su mismo lugar del árbol.
- La nota tiene más espacio: nunca menos de catorce líneas, y una nota larga crece hasta lo que la ventana deja antes de Signos vitales, que siguen en la primera pantalla (16 líneas a 800 px de alto, 21 a 900, 27 a 1.011 y hasta 30 en una pantalla más alta).
- Las ventanas de lectura son más grandes: «Nota completa» y «Ver evoluciones» abren a 1.216 px de ancho (antes 960) y con el texto a 16 px.
- Vale igual para la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados.

## 0.48.208

- En el Historial de la vista Compacta, quien firma cada evento se lee con su primer nombre y su primer apellido, como en el Resumen: «Daniel Opazo Damiani» se lee «Daniel Opazo». El nombre completo sigue en la página.
- El filtro «Evoluciones por profesional» del Historial usa el mismo nombre corto. Si dos profesionales se leyeran igual, cada uno conserva su nombre completo.
- El Plan de tratamiento no cambia: no muestra nombres de profesionales.

## 0.48.207

- En el Resumen de la vista Compacta ya no se muestra la barra de enlaces de sección (Alertas, Diagnóstico, Indicaciones libres, Fármacos, Régimen, Evolución o Valoración, Reposo, Dispositivos invasivos, Signos vitales…), ni en la ficha abierta desde la lista de trabajo médico ni en la de Gestión de cuidados. El responsable pidió quitarla. La ficha empieza donde estaba la barra.
- «Ver vacías», que estaba en esa barra, pasa al final de la línea del rótulo «Sin datos»: sigue desplegando y plegando las secciones vacías.
- El cuadro del resumen diario ya no dibuja «Imprimir» sobre la fecha. Eloísa da 180 px a ese campo y, con su nombre delante, el botón quedaba 101 px encima; ahora cada control sigue al anterior: nombre, fecha con su calendario, «Imprimir» y el icono.
- Los profesionales se leen con su primer nombre y su primer apellido, sea médico, enfermera, kinesiólogo u otro: en la firma de cada tarjeta, en quién escribió una alerta, en «Solicitante» y en el lector de evoluciones. «Daniel Opazo Damiani» se lee «Daniel Opazo». El nombre completo sigue en la página para el lector de pantalla, la búsqueda y la impresión.
- La firma de Diagnóstico dice el día y quién, sin la hora.
- En Fármacos e Indicaciones libres, la columna que Eloísa titula «Indication» se lee «Indicación».
- Balance Hídrico sin registros es una línea: su nombre, su filtro, «Sin registros» y, al final, su interruptor y su icono de impresión. Antes medía 125 px y decía «No se presentan registros de balance hídrico para este paciente»; ahora mide 45.
- Si el Resumen no tiene la forma que la vista reconoce, la barra de enlaces se conserva.

## 0.48.206

- En el Resumen de la vista Compacta, en escritorio, la tarjeta de Signos vitales termina con sus mediciones. Hasta ahora se estiraba hasta el alto de la columna de su derecha y dejaba una franja en blanco bajo las mediciones (en la página, 259 px de tarjeta para 135 de contenido).
- Reposo y Régimen pasan a leerse bajo Signos vitales, en su misma mitad de la línea, y el grupo «Sin datos» ocupa la otra mitad desde arriba. En la ficha leída las dos columnas miden 202 y 163 px, y Fármacos empieza 57 px más arriba. Sin secciones para el grupo «Sin datos», Reposo y Régimen siguen junto a Signos.
- Vale igual para la ficha abierta desde la lista de trabajo médico y desde Gestión de cuidados.

## 0.48.205

- La ficha abierta desde Gestión de cuidados muestra su nota como la ficha médica. Su tarjeta se titula «Valoración» y trae un párrafo «Evolución:» antes del texto: por esa diferencia la vista no la reconocía, y la nota quedaba plegada en una caja de 350 px, sin sus catorce líneas ni sus herramientas con nombre. Ahora ocupa el mismo ancho y alto, se abre entera, se desplaza dentro de su cuadro y lleva «Ver evoluciones» y la herramienta que Eloísa le da. La tarjeta conserva su título, «Valoración».
- Con eso lo que sigue a la nota (Signos vitales, Reposo, Régimen, Fármacos) empieza en la misma línea en las dos fichas.
- Dispositivos invasivos se lee como Fármacos: una línea por fila y por encabezado, la fecha de instalación con su hora en una línea, el título con su firma al lado y la tabla dentro de su tarjeta. En la página la tarjeta medía 207 px con un dispositivo y ahora mide 73; la tabla se salía 105 px de su tarjeta.

## 0.48.204

- La vista ya no pierde su forma al abrir el menú lateral de Eloísa ni ninguna de sus ventanas. Mientras el menú estaba abierto, el Resumen detrás volvía al orden de Eloísa: desaparecían la ronda en columnas, la fila diaria acoplada, los editores plegados y la tarjeta de fecha de alta reaparecía. Eloísa marca toda la página como oculta para los lectores de pantalla mientras tiene algo abierto encima, y la extensión lo tomaba por contenido oculto del resumen. Ahora solo cuenta lo que está oculto dentro del resumen. Lo mismo valía para el Plan de tratamiento, el detalle de las indicaciones y la franja de signos.
- En la fila diaria acoplada, el campo de la fecha mide lo que una fecha. En la página se encogía hasta su calendario y la fecha no se leía.

## 0.48.203

- En el Resumen de la vista Compacta, «Ver evoluciones» abre las evoluciones del episodio de todas las profesiones sin salir del Resumen: médicas, de enfermería, de kinesiología y las demás, de la más reciente a la más antigua. Cada una dice su profesión, su autor, su día y su hora, y si fue enmendada, tachada o archivada. Hasta ahora el botón llevaba al Historial.
- Una línea de profesiones, con el número de notas de cada una, deja ver solo las de una profesión. Se leen los últimos 14 días; «Ver más antiguas» amplía a 60 días y después a un año.
- Las horas se muestran en hora de Rapa Nui. El historial de Eloísa las guarda en hora de Chile continental y la extensión las convierte, como exige el contrato de HHR.
- La lectura es nueva y es solo lectura: la extensión pide el historial a Eloísa con la sesión del profesional, para el episodio que su propia pestaña tiene abierto, y no guarda ni envía nada. Si la lectura falla, el lector lo dice y ofrece reintentar: nunca muestra «sin evoluciones» por un fallo.
- «Ver en Historial», dentro del lector, lleva a las notas del Historial con su filtro por profesional, como hacía el botón. En la pestaña Historial el botón sigue filtrando lo que hay en pantalla.

## 0.48.202

- La lista de trabajo médico se lee como la de Gestión de cuidados. La columna Paciente toma el ancho de un nombre completo (de 264 a 328 px, según la ventana) y el nombre va en una línea, con su RUN debajo; si no cabe, se parte entre palabras. Hasta ahora esa columna medía unos 110 px y un nombre se partía dentro de sus palabras, en hasta ocho líneas.
- «Nuevo» se muestra en la lista médica como en Gestión de cuidados: una etiqueta pequeña y verde tras el nombre, en lugar de la etiqueta naranja de Eloísa, que le quitaba sitio al nombre.
- Con eso todas las filas de la lista médica miden lo mismo. En pantallas de menos de 900 px la columna conserva el ancho de Eloísa y su desplazamiento lateral.

## 0.48.201

- En el Resumen de la vista Compacta, en escritorio, Signos vitales ocupa la primera mitad de su línea y deja la otra mitad a Reposo y Régimen y, debajo, al grupo «Sin datos»: las secciones sin registros o sin permiso, dos por fila, con las solicitudes de examen y de cirugía sin registros entre ellas. Antes Signos vitales ocupaba todo el ancho, Reposo y Régimen una línea aparte y el grupo «Sin datos» el final de la ficha.
- Con eso «sin alergias registradas» o «sin RAM» se leen en la primera parte del Resumen, sin llegar al final. Fármacos empieza donde empezaba.
- Las nueve mediciones de Signos vitales se leen en dos filas dentro de su mitad, cinco y cuatro. Sin Reposo, Régimen ni secciones sin datos, Signos vitales conserva todo el ancho.
- La fecha del resumen diario, «Imprimir» y el icono de impresión dejan de ocupar una franja propia sobre la ficha. Van al final de la línea de pestañas (Resumen, Antecedentes, Plan de tratamiento…), a la izquierda de la barra de Centro HHR, y siguen a la vista al desplazar la ficha. Hasta ahora solo subían a la línea de enlaces de sección cuando cabían, y con la barra de Centro HHR desplegada casi nunca cabían: en la ficha del responsable la franja seguía ahí. El resumen empieza 42 px más arriba.
- Si Eloísa cambiara su línea de pestañas (que deje de estar fija o que tape la fila), la fecha e «Imprimir» van al final de la línea de enlaces de sección; los enlaces que no caben se desplazan bajo ellas y el último queda siempre a la vista.
- Procedimientos se lee tan denso como Fármacos: una línea por fila (de 28 a 31 px en lugar de 51), el selector de «Estado» a la altura de la línea y al ancho de su texto, y «Ver más» al final de la línea del fundamento en lugar de debajo. Solicitud interconsulta, Órdenes de atención, Solicitud de examen y Solicitudes de intervención quirúrgica toman el mismo ritmo. A 1440 × 900 la ficha completa mide 106 px menos que en la 0.48.200, y 253 px menos con registros en todas las secciones.
- Una sección plegada tras «Ver vacías» ya no deja un hueco entre las demás.

## 0.48.200

- Al leer el censo desde Ficha Médico, la extensión informa explícitamente `documentType: 'Pasaporte'` cuando Eloísa identifica al paciente con pasaporte (en la cabecera/lista o en el rótulo «Pasaporte:» verificado de la fila o ficha abierta), sin adivinar tipos desconocidos ni confundir RUN materno/progenitor. Así HHR puede reconocer pasaportes numéricos desde la primera sincronización.
- En Centro HHR (recetas, órdenes de laboratorio e imágenes y listas de hospitalizados), un paciente con pasaporte identificado conserva su documento tal cual y se rotula como «Pasaporte», sin formatearlo nunca como RUN chileno aunque sus dígitos coincidan con un dígito verificador válido.

## 0.48.199

- En el Resumen de la vista Compacta, en escritorio, las secciones sin registros o sin permiso cierran la ficha juntas, bajo el rótulo «Sin datos»: cada una dice su nombre y «Sin registros» o «Sin permiso», tres por fila y sin tarjeta propia. Antes cada una ocupaba una tarjeta de una línea, intercalada entre las que tienen datos. Balance Hídrico conserva su tarjeta: su filtro permite buscar otro período.
- Procedimientos, Solicitud interconsulta, Solicitud de examen y Solicitudes de intervención quirúrgica con registros se leen como las demás tablas: mismo título, misma banda de encabezados, mismo tamaño de letra y filas de una a tres líneas. «Imprimir selección» se escribe como «Validar tratamiento». Su forma se leyó en capturas de pantalla y falta confirmarla con la estructura exportada de la página.
- Un Reposo o un Régimen que espera confirmación conserva el color y las herramientas que le da Eloísa, y toma el margen y la letra de las tarjetas que lo rodean: al confirmar cambia de forma, no de aspecto.
- La fila del resumen diario nombra su campo delante de él, «Resumen diario paciente», en lugar de cortarlo sobre su borde, y ya no muestra quién actualizó el resumen. En una línea sin sitio para el nombre, la fila se acopla sin él.
- «Leer nota completa» abre la evolución en una ventana más grande y más limpia: hasta 960 px de ancho y el 92 % del alto de la pantalla, una sola superficie blanca y más aire alrededor del texto.
- En una pantalla ancha el contenido se detiene en 1440 px en lugar de 1600 y queda más centrado.
- El Resumen se abre arriba. Eloísa da el foco al campo de alertas mientras carga y la página lo seguía hasta la mitad del documento; ahora vuelve a su inicio mientras nadie se haya desplazado, pulsado ni escrito.

## 0.48.198

- En el Resumen de la vista Compacta, en escritorio, cada bloque tiene su lugar: Diagnóstico abre la ficha; después Evolución, con Observaciones de entrega y Alertas a su lado; luego Signos vitales a todo el ancho; y una línea con Reposo, Régimen y las solicitudes de examen y cirugía sin registros. Hasta ahora Diagnóstico y Fármacos empezaban hasta 100 px más arriba o más abajo según el largo de la nota y el número de alertas.
- Evolución muestra siempre catorce líneas, en lugar de entre nueve y doce según el alto de la ventana. Una nota corta deja espacio y una larga se desplaza dentro de su cuadro. Observaciones de entrega y Alertas terminan en la misma línea que la nota, y la lista de alertas se desplaza dentro de su cuadro, con los interruptores a la vista.
- La vista respira más. Ningún texto toca el borde de su cuadro: el margen de lectura dentro de cada tarjeta pasa de 10 a 16 px. Entre dos bloques hay 12 px en lugar de 8 y las esquinas miden 8 px. Las tablas conservan el ancho de sus columnas de lectura: caben en una línea las mismas indicaciones que antes.
- Reposo, Régimen y las solicitudes sin registros se leen a la altura del centro de su línea, aunque uno ocupe más alto que el otro.
- Fármacos empieza más abajo: en una ventana de 800 px de alto queda bajo la primera pantalla, que ahora es la ronda completa hasta Signos vitales.

## 0.48.197

- En el Resumen de la vista Compacta, Fármacos vuelve a alinearse con las demás tarjetas, con su título, su botón «Validar tratamiento» e «Imprimir indicaciones» junto al título. Eloísa había puesto la tarjeta dentro de una segunda sección, y la vista dejó de reconocerla: quedaba 10 px más adentro y a su tamaño nativo, y el icono de impresión ocupaba una línea propia.
- La línea «Medico Validador:» de Fármacos se lee bajo el título, en gris y pegada a la tabla. Si nadie ha validado el tratamiento, dice «Tratamiento sin validar».
- El formulario de nueva alerta se pliega aunque Eloísa le dé el foco al abrir la ficha, y suelta ese foco: la siguiente tecla ya no puede escribir una alerta por descuido. «Agregar alerta» lo abre como antes.
- Las secciones vacías o sin permiso se leen todas en una línea: Diagnóstico y Órdenes de atención sin registros, Solicitudes de intervención quirúrgica (que pasa junto a Exámenes en la ronda), Eventos Adversos y Examen Gíneco Obstétrico. Diagnóstico vacío sigue a la vista: no se pliega con las demás secciones vacías.
- Balance Hídrico ocupa 115 px en lugar de 166: su título como el de las demás tarjetas y su filtro a la altura de una línea, con sus campos, sus calendarios y «Filtrar».
- Una indicación libre larga se lee entera, sin «Leer más», como la posología de un fármaco.
- Todas las tarjetas bajo la ronda se titulan igual, aunque Eloísa dibuje dentro algo que la vista no conoce.

## 0.48.196

- En la vista Compacta, la ficha deja el mismo margen a cada lado, y algo más amplio: 35 px a 1280, 42 a 1440, 56 desde 1800. En una pantalla ancha el contenido se detiene en 1600 px y queda centrado. Las tarjetas del Resumen empezaban 16 px más a la izquierda que la línea de secciones. Pestañas, línea de secciones y tarjetas comparten ahora un borde.
- Las vistas de la ficha escriben con la tipografía de Eloísa, Inter, en lugar de la del sistema: una tarjeta ya no mezcla dos letras. Usan dos pesos y cuatro tamaños, y cada tarjeta se titula a 15 px, Evolución incluida.
- El texto usa los grises neutros de Eloísa. El nombre de quien indica un fármaco ya no se confunde con un enlace.
- Entre dos bloques del Resumen hay siempre 8 px, y todas las tarjetas tienen la misma superficie. Cada tabla empieza en el borde de su título, y sus encabezados tienen un solo tamaño.
- Las secciones vacías (Producto no Farmacológico, RAM, Alergias) se leen como las solicitudes vacías: su nombre, un mensaje discreto y, si lo tienen, su filtro al final de la línea.
- En Diagnóstico, la fecha y el estado no se parten, y el título queda arriba. En Fármacos, la etiqueta SOS o Antimic. sigue al nombre en su misma línea.

## 0.48.195

- Cuando hay una versión publicada posterior a la instalada, la barra de Centro HHR muestra «Actualizar» sobre la ficha, y Ajustes dice cuál tienes, cuál está publicada y cómo cambiarla. Chrome no actualiza sola una extensión cargada desde una carpeta, y hasta ahora el aviso solo aparecía al pulsar el icono naranjo.
- Para saberlo, la extensión pregunta a GitHub cuál es la última versión publicada mientras hay una ficha abierta, como mucho una vez cada seis horas. La petición es pública y fija: no lleva credenciales ni datos de la página.

## 0.48.194

- En el Resumen de la vista Compacta, la columna «Tiempo» de Fármacos muestra los días de tratamiento con su unidad: «12 d», en lugar de un triángulo con un número.

## 0.48.193

- En el Resumen de la vista Compacta, Diagnóstico pasa a la primera pantalla: abre las tarjetas bajo la ronda, con una línea por diagnóstico, su estado y sus notas.
- «Imprimir indicaciones» deja su línea propia y va junto al título de Fármacos, con su nombre a la vista.
- Reposo sin registro se lee «Sin registro» en la línea de Régimen, en vez de ocupar una tarjeta a todo el ancho. Régimen muestra su valor y su observación en una línea.
- En Fármacos, el solicitante ocupa una línea y la posología tiene más sitio: la mayoría de las indicaciones cabe en una línea. «Validar tratamiento», los interruptores y el estado de un diagnóstico miden lo que una línea de texto.
- Las pestañas de la ficha y «Validar tratamiento» se escriben como una frase, no en mayúsculas. Las tarjetas bajo la ronda empiezan en su mismo borde.

## 0.48.192

- En la vista Compacta, el Historial se lee como una línea de tiempo: una superficie por día, una línea por evento y la hora en una columna al margen. «Hoy» y «Ayer» muestran su fecha. Las evoluciones médicas y de enfermería llevan el mismo filete lateral que Evolución en el Resumen.
- Cada evento muestra categoría, cargo y profesional en una línea. Los detalles de una administración de medicamentos siguen en la línea de su fármaco. Las iniciales que repetían el cargo dejan de mostrarse y «Nuevo» cierra la primera línea de su evento. «Ver evoluciones» reúne todas las evoluciones del episodio y cada día conserva su fecha.
- En la vista Compacta, cada tarjeta de Plan de tratamiento pone en una línea su título, su interruptor y sus herramientas, que muestran su nombre: «Planificación estandar» y «Planificación única». Cada indicación ocupa una fila tan alta como su texto y su columna conserva al menos 224 px en una ventana estrecha. Las horas y los iconos de estado no cambian.
- En el Resumen, las acciones de la nota usan los nombres de Eloísa: «Enmendar» y «Enmendados», en lugar de «Editar» y «Enmiendas». La fecha del resumen diario e «Imprimir» se reconocen con la forma que tienen en Eloísa: pasan a la línea de secciones cuando caben y su firma se omite cuando repite la de Evolución.
- Los colores, tamaños, márgenes e iconos de las vistas de la ficha se definen en un solo archivo.

## 0.48.191

- En el Resumen compacto de escritorio, la fecha del resumen diario e «Imprimir» pasan a la línea de los enlaces de sección cuando caben entre el último enlace y la barra flotante de Centro HHR. Ahí siguen a la vista al desplazar la ficha. Si no caben, conservan su fila.
- Cada dato se dice una vez. La firma de esa fila se omite cuando repite la de Evolución. Una tarjeta de Fármacos, Indicaciones libres u Órdenes de atención firmada igual que la anterior muestra «↑ misma firma» y la firma completa al pasar el cursor. Signos vitales indica una vez la antigüedad común de las mediciones junto al título; una medición anterior conserva la suya.
- En las tablas de indicaciones, una columna de acciones que solo contiene botones deja de mostrar su rótulo y cede ese ancho al texto.

## 0.48.190

- El consentimiento informado de Imágenes se imprime en una hoja A4 con texto seleccionable y líneas nítidas. La plantilla editable en Word conserva el contenido y los espacios de firma del formulario anterior.

## 0.48.189

- En el Resumen compacto de escritorio, las acciones de Evolución muestran su nombre junto a un icono de la misma familia: «Ver evoluciones», «Editar», «Enmiendas» y «Pautas». El menú de opciones cierra la fila. En una tarjeta estrecha quedan los iconos. Al pie de la nota se leen «Leer nota completa» y «Contraer», y el historial de Signos vitales se rotula «Historial».
- Reposo y Régimen comparten una línea cuando caben sus valores y firmas. Un reposo sin registro se resume como «Sin registro» y una firma común cierra la línea con «Ambas». Las solicitudes de exámenes y de cirugía vacías comparten la última línea del lateral.
- «Agregar» queda en la línea del título de Observaciones de entrega y «Agregar alerta» junto a «Gestión de Visitas». Cada alerta lleva un filete lateral y «No reanimación», una vez marcada, ocupa toda la línea. Fármacos, Indicaciones libres y Órdenes de atención alinean sus columnas con el título de la tarjeta.

## 0.48.188

- En el modo Compacto, las evoluciones largas tienen un área de lectura desplazable con teclado y ratón. «Leer nota completa» abre un lector más amplio para la misma evolución. Las notas breves ocupan solo su altura natural.
- Signos vitales comparte los bordes de Evolución. Observaciones de entrega y Alertas quedan juntas en el lateral aun cuando Eloísa agrupa las tarjetas en filas anidadas. Las solicitudes de exámenes y cirugía vacías ocupan una línea cada una. Reposo y Régimen se compactan también cuando solo uno tiene datos.
- Fármacos e Indicaciones libres muestran las instrucciones completas cuando Eloísa permite desplegarlas dentro de la tabla. SOS y Antimic se distinguen por el texto, un filete de color y la separación del nombre del fármaco.

## 0.48.187

- En el Resumen compacto de escritorio, «Agregar observación» y «Agregar alerta» abren el campo de escritura. Las alertas, los interruptores y los borradores permanecen a la vista.
- En Signos vitales, la PAM y el tiempo de cada medición ganan tamaño y contraste.
- Reposo y Régimen muestran el profesional y la hora en la misma línea que su indicación cuando hay ancho suficiente.
- Al recorrer Fármacos, Indicaciones libres u Órdenes de atención con el puntero o el teclado, una línea guía la lectura hasta la acción de la misma fila. Las instrucciones de cada orden ganan ancho. «Ver vacías» se distingue de los enlaces a las secciones.

## 0.48.186

- En «Pacientes egresados de alta», los nombres usan el ancho de la columna y saltan por palabras. El RUN sigue alineado debajo del nombre y se conservan las etiquetas de alta y fallecimiento.
- En el resumen compacto de escritorio, Evolución se abre completa y comparte los bordes de su columna con Signos vitales. Al contraerla se respeta esa elección en el episodio. Observaciones de entrega queda encima de Alertas, en la segunda columna.
- Signos vitales abrevia las etiquetas conocidas, entre ellas PA, FC, FR y HGT. El nombre completo está disponible al pasar el cursor.
- Reposo y Régimen reúnen valor, observaciones y autoría en menos espacio. Las solicitudes de examen y de intervención quirúrgica vacías se muestran en el lateral. Cuando tienen registros, se usa su sección completa.
- Las órdenes de atención tienen filas más bajas, con espacio para las indicaciones y sus controles nativos.

## 0.48.185

- En el resumen compacto de escritorio, Evolución reúne sus acciones en la cabecera. Pautas conserva su lugar al abrir o plegar la nota.
- Reposo y Régimen se leen debajo de Entrega en dos filas. Cuando ambas indicaciones tienen exactamente la misma firma y hora de origen, la referencia aparece una sola vez.
- Alertas muestra el mensaje primero. Signos vitales, Alertas y Fármacos comparten margen de lectura. El historial de signos se abre con el icono de reloj con flecha.

## 0.48.184

- El Resumen compacto distingue «Agregar a entrega» de «Agregar alerta». Los rótulos de los campos permanecen visibles al escribir. «No reanimación» tiene su propia línea y muestra el estado del interruptor de Eloísa.
- En escritorio, Evolución conserva dos tercios del ancho al abrir y plegar la nota. Entrega, Reposo y Régimen ocupan la columna derecha cuando las indicaciones son de lectura.
- Signos vitales destaca mediante tipografía las mediciones anteriores. La hora y el profesional se muestran cuando Eloísa los identifica en la propia medición.

## 0.48.183

- En escritorio, Evolución comparte el espacio superior con Entrega, Reposo y Régimen. Al expandir la nota, aumenta su ancho y las indicaciones de lectura se sitúan debajo de Entrega. El control de plegado queda junto al texto.
- Signos vitales alinea las cifras debajo de sus etiquetas y presenta cada antigüedad al pie de su celda. En una tarjeta ancha, Alertas coloca los avisos a la izquierda y los interruptores y el campo de observaciones a la derecha.
- La navegación principal subraya la pestaña activa y «Ver evoluciones» incorpora un icono de lista. Se ajusta la separación entre la fecha, la impresión y el inicio de la ronda.

## 0.48.182

- En el Resumen compacto, Evolución comparte fila con una columna estrecha para las observaciones de entrega de turno. En pantallas pequeñas la nota va primero. La fecha estimada de alta queda oculta en esta vista.
- Signos vitales reconoce las tarjetas de la ficha médica y reúne las mediciones en una franja adaptable. El botón de reloj abre el historial original y se puede activar con el teclado.
- Alertas reúne «No reanimación» y «Gestión de visitas» en una fila y compacta los avisos. «Mostrar suspendidos» usa el mismo tamaño de letra que los demás interruptores.
- Los accesos del Resumen calculan su posición con la altura actual de la barra al regresar de Historial o cambiar el ancho de la ventana.

## 0.48.181

- En el Modo 1, Evolución ocupa todo el ancho debajo de la fecha estimada de alta y las observaciones de entrega de turno. «Ver evoluciones» abre las notas del episodio en el Historial, con «Todos» y un filtro por profesional.
- Los encabezados muestran fecha, hora al minuto y nombre. Las notas expandidas usan un botón de repliegue y la barra de secciones usa títulos breves.
- Signos vitales reúne las mediciones en una franja adaptable con antigüedades como «2h». «Ver vacías» recupera los apartados sin registros que se pliegan en el Resumen.

## 0.48.180

- Centro HHR → Ajustes incorpora cuatro vistas de la ficha de hospitalizados. El perfil de Chrome recuerda la elección y la aplica a sus pestañas abiertas. Desactivado recupera el diseño nativo, Equilibrado conserva la densidad anterior y Lectura amplía los valores y el interlineado.
- Compacto es el modo predeterminado. Reduce el espacio de navegación, tarjetas y filas de fármacos. Los mensajes reconocidos de secciones vacías o sin permiso ocupan menos espacio y conservan su texto.

## 0.48.179

- Signos vitales reduce el alto de las tarjetas. El valor destaca a 15 px, la etiqueta usa 12 px y la PAM y la antigüedad usan 11 px con el tamaño de fuente habitual. En pantallas estrechas, los nombres largos permiten que el valor pase al renglón siguiente.

## 0.48.178

- El Resumen conserva el formato compacto cuando una etiqueta lleva subíndice, como O₂. Diagnóstico reúne el título y la última actualización cuando caben.
- En pantallas estrechas los signos vitales se distribuyen según el ancho y las tablas amplias de fármacos se desplazan dentro de su propio cuadro. Las tres acciones de cada fila se mantienen juntas.
- Se incorporan cuatro capturas reproducibles de una ficha ficticia y pruebas de lectura en escritorio y pantalla estrecha.

## 0.48.177

- El Resumen de enfermería reconoce «Valoración» y aplica la densidad aunque falten accesos en la barra. Diagnóstico y Fármacos reducen la altura del encabezado y de las filas.
- Los signos vitales en tarjetas aprovechan el ancho disponible y conservan los valores, los colores, la PAM, los tiempos de medición, las observaciones y el historial. Cuando se muestran en una tabla reconocida, «Ver registros» abre el detalle original.
- Una alerta breve deja el ancho de la fila a Evolución. Las notas consecutivas comparten un separador fino y las tablas de indicaciones reservan más espacio a la prescripción.

## 0.48.176

- Diagnóstico, signos vitales, reposo y régimen ocupan menos espacio. Cuando Alertas y Evolución comparten una fila, el texto de Evolución tiene más ancho.
- Las filas y los iconos de fármacos e indicaciones libres son más compactos. Se conserva el tamaño de la letra y la zona de clic de los iconos es de 24 × 24 px.
- Los apartados que Eloísa identifica como vacíos también se pliegan en la barra de navegación. «Ver vacías» permite recuperarlos.

## 0.48.175

- Resumen distribuye las tarjetas por contenido. Un dato breve comparte línea con el título, los bloques intermedios pueden ocupar media fila y Evolución y las tablas disponen de todo el ancho.
- Se simplifican los bordes entre registros. Fármacos puede reunir el número de filas visibles y la impresión en su cabecera.
- Historial reúne la hora, el tipo de evento y el profesional en una línea cuando caben y mantiene visible la fecha durante el desplazamiento.
- La navegación ocupa menos altura. Las columnas de iconos de las listas médicas y de cuidados reservan más espacio para el diagnóstico.

## 0.48.174

- En Resumen, las tarjetas crecen con el contenido y las cuadrículas se adaptan al ancho disponible. Evolución puede ocupar la fila completa.
- «Ver vacías» recupera los apartados de solicitudes y procedimientos que Eloísa indica como vacíos. Al llegar registros, el apartado vuelve a mostrarse.
- En Historial se reduce el espacio entre los eventos, sus encabezados y el texto.

## 0.48.173

- En Evolución, «Continuar pauta» recupera el borrador de la ficha abierta. Cada profesional puede fijar su pauta favorita con la estrella del selector.
- Al insertar una pauta guardada, el cursor queda al final del texto para seguir escribiendo.
- Se retiran del selector las dos pautas IAAS y el formulario de prueba «Caídas».

## 0.48.172

- En Pautas, «Guardar» guarda en HHR e inserta el texto en Evolución. «Copiar texto» guarda en HHR y copia el texto al portapapeles. En Braden, «Copiar borrador» distingue la copia previa al guardado.
- El selector de plantilla y el botón de actualización comparten una fila. Braden resume el avance con el número de dimensiones completas.

## 0.48.171

- En la tarjeta de Evolución y en el editor que abre el lápiz de Eloísa, un botón circular reúne «Pautas» y el acceso rápido a Braden. Las planillas del catálogo de HHR se pueden rellenar e insertar como texto en la evolución o copiar.
- Se corrigió el parpadeo del editor al abrirlo desde el lápiz. La extensión reconoce el título nativo aunque la cabecera contenga sus propias acciones.

## 0.48.170

- Presupuesto único de captura en Ficha Médico: el relé envía un plazo de 43 s y el lector principal crea un `AbortController` real que cancela todos los `fetch` en vuelo al vencer el plazo, devolviendo `timeoutStage: 'ficha_main_relay'` sin snapshot parcial ni bloqueo espurio de salud (`readBlocked`).
- Protección de integridad clínica ante cancelación (CEN-01): un aborto leyendo egresos (`filterType=2`) se propaga en lugar de tratarse como lista vacía, y ninguna lectura abortada se guarda en caché.

## 0.48.169

- Al abrir «Plantillas» en Evolución, los botones de pautas permanecen en el editor. Al aplicar una pauta, la cabecera conserva su posición durante la carga y Escape permite volver al borrador de Eloísa.

## 0.48.168

- Rendimiento y estabilidad del transporte de Ficha Médico: agrupa en vuelo las consultas concurrentes de sesión (`getFetchInfo`, sin caché persistente) entregando copias congeladas aisladas, manteniendo separadas las lecturas directas de pestaña emisora.
- Selección y permanencia de pestañas: relega las pestañas descartadas por Chrome (`discarded`) detrás de las pestañas activas/vivas y marca como no descartable (`autoDiscardable: false`) únicamente la pestaña activa de Ficha Médico que responde, liberando las demás.

## 0.48.167

- Rendimiento de sincronización con Eloísa: guarda el catálogo estático de códigos CIE-10 (`diagnosisClassify`) en `chrome.storage.local` durante 12 horas (sin datos de pacientes ni sesiones), evitando volver a descargarlo tras recargar pestañas, abrir nuevas pestañas, cambiar de token o reiniciar Chrome.
- Validación estricta de la caché de diagnósticos: rechaza cualquier entrada corrupta o vencida y ejecuta un único refresco de red si aparece un identificador de diagnóstico nuevo ausente en la caché persistida.

## 0.48.166

- Sincronización con Eloísa: corrige el bloqueo que impedía el reintento interno de Ficha Médico tras un corte momentáneo de red, agrega una breve pausa antes de reintentar (cancelable) y conserva el error real del endpoint si la red sigue caída.
- Diagnóstico de fallos de red en Ficha Médico: indica explícitamente `(offline)` cuando el navegador reporta pérdida de conexión local, sin incluir datos del paciente.

## 0.48.165

- Pauta Braden adulto / Braden Q pediátrico (NT 234) en Evolución: agrega acceso directo «Pauta Braden» junto a «Aplicar pauta», matriz rápida 1–4 fiel a la planilla oficial del Hospital Hanga Roa (con sugerencia automática Adulto vs. Pediátrico según edad del paciente y fecha/hora de Rapa Nui prellenadas).
- Calcula en vivo puntaje total, subpuntajes (`PS · H · A · M · N · F [· PO]`), nivel de riesgo (Bajo / Moderado / Alto), intervalo de reevaluación y cuidados planeados según NT 234.
- Permite elegir entre «Guardar e insertar» (guarda automáticamente en HHR e inserta en Evolución), «Guardar en HHR y copiar texto» (respalda en HHR y copia el texto verificado para pegar en Evolución) o «Copiar texto» directo desde la vista previa.

## 0.48.164

- Pautas clínicas en Evolución: monta el botón «Aplicar pauta» dentro de la tarjeta nativa de Evolución (evitando que quede recortado bajo «Instrumentos de evaluación»).
- Mejora la apertura e inserción en el editor real de Eloísa (botones de ícono, cajones/modales MUI, editores `contenteditable`, eventos `input`/`change` e ignorando Centro HHR) y agrega vista previa con botón «Copiar texto» como respaldo.
- Mejora la sincronización de plantillas con HHR: reinyecta automáticamente el relé en pestañas de HHR ya abiertas, prueba todas las pestañas abiertas de HHR, permite sincronizar plantillas desde el diálogo y entrega mensajes claros cuando no hay sesión iniciada en HHR.

## 0.48.163

- Ajustes permite habilitar Pautas clínicas en Evolución. La pauta se guarda en HHR, genera un código verificable y se inserta como borrador en la evolución del mismo episodio.

## 0.48.162

- Centro HHR reúne el módulo, las pestañas y sus acciones en una cabecera común. «Vista» agrupa las opciones de presentación. Minimizar y cerrar quedan a un clic.
- En Imágenes, la primera marca recoge los datos del paciente en una línea con «Editar». «Ajustar al ancho» y «Hoja completa» permiten cambiar la escala manteniendo las marcas en su sitio, también al imprimir.

## 0.48.161

- En Laboratorio puedes elegir de 1 a 99 copias junto a «Imprimir». Al guardar como PDF, todas las copias de la orden quedan en un solo archivo. El borrador recuerda la cantidad del episodio.
- En Imágenes → Informes, «Abrir MMRAD» abre el portal de radiología en otra pestaña. Puedes volver a la solicitud y seguir donde la dejaste.

## 0.48.160

- Se retiró «Abrir HHR» de la cabecera de Centro HHR en todos los módulos. Los controles de la ventana quedan alineados a la derecha.

## 0.48.159

- En Laboratorio e Imágenes, «Personalizados» se indica una sola vez en el selector de paciente. Al ingresar el primer dato, se despeja la ayuda del formulario. Las órdenes en blanco conservan el aviso «Sin identificación» junto a «Imprimir».
- Laboratorio reúne el buscador y «Mis grupos» en una fila cuando hay espacio. Al buscar, solo aparecen las categorías con coincidencias. El contador de exámenes y las acciones de grupo aparecen cuando se pueden usar.
- Ajustes reúne las preferencias en filas alineadas y deja «Descargar ZIP» en la cabecera. Abrir Ajustes ya no requiere cargar los datos del paciente.

## 0.48.158

- En Laboratorio e Imágenes, **De Eloísa** abre el selector junto a **Personalizados**. Busca por nombre, documento o cama, incluso desde la lista de hospitalizados.
- La fila **Cambiar paciente** desaparece de ambos módulos. El nombre y el documento de la orden quedan junto a **Imprimir**. Cerrar el selector conserva la orden que estabas preparando.

## 0.48.157

- En Imágenes, los formularios Solicitud, Contraste y Consentimiento comparten una barra con el médico solicitante y las herramientas de anotación. En pantallas estrechas los controles se distribuyen en dos filas para dejar espacio al documento.
- El botón de sesión abre los detalles de conexión con un clic. Se eliminó el mensaje largo que aparecía al pasar el cursor.

## 0.48.156

- Inicio abre Recetas, resultados, solicitudes de laboratorio y solicitudes de imágenes con un clic.
- En Laboratorio e Imágenes, «Imprimir» queda visible al desplazarse. Junto al botón se indica cuándo la orden sale sin identificación o con datos personalizados. Laboratorio también muestra la cantidad de exámenes.
- El catálogo dedica más espacio al nombre del examen y al tubo. Los controles de copiar el RUN y abrir la ficha tienen una zona de clic más amplia.
- Al regresar a Gestión de cuidados o Lista de trabajo médico, se recuperan la subsección, la búsqueda y la posición del episodio. Una marca breve señala la fila, incluso si el paciente cambió de cama.

## 0.48.155

- Ajustes permite activar o desactivar la entrega de turno en Gestión de cuidados para este perfil de Chrome. El cambio se aplica también a las pestañas abiertas.
- Al abrir varias entregas se comparte la verificación de sesión simultánea. Tras guardar en bloque, las filas confirmadas sin foco retoman su actualización periódica sin abrir una consulta inmediata por paciente.

## 0.48.154

- Inicio vuelve a abrir Recetas, Laboratorio e Imágenes. La cabecera omite el número de episodio y las solicitudes aprovechan mejor la altura del panel.
- Las órdenes de Laboratorio e Imágenes pueden imprimirse con datos de Eloísa, sin identificación o con datos personalizados.

## 0.48.153

- Documenta con anotaciones `clinical-clock-allow` las tres lecturas de hora ya convertidas a `Pacific/Easter` en novedades e historial (`hhr-nursing-novelty.js`, `hhr-nursing-worklist.js` y `hhr-history-date-navigation.js`) para alinearlas con el control `check:clinical-clock` de HHR sin cambios funcionales.

## 0.48.152

- Sincronización CUDYR conserva en sesión las definiciones y el catálogo de profesionales de Gestión de Camas (con refresco ante un profesional nuevo y respaldo si falla una recarga) para evitar degradaciones falsas por microcortes.
- Agrega espera con jitter antes de reintentar lecturas transitorias de CUDYR diario y extiende ese reintento único al informe XLS mensual, renueva silenciosamente la sesión ante HTTP 401 si hay pestaña activa y verifica la sesión antes de aceptar el resultado.
- Unifica el desempate determinístico por ID en categorizaciones del mismo segundo, avisa si Eloísa informa un `formId` CUDYR no reconocido y reduce peticiones redundantes (reutilización única y breve de `/beds` dentro de la misma sincronización y respaldo en Ficha Médico sólo cuando falta algún episodio).

## 0.48.151

- Entrega de turno muestra cuántas notas confirmó HHR, permite reintentar los fallos de conexión o ir a una fila por revisar y muestra en «Tiempos» la espera de apertura y guardado.

## 0.48.150

- Guardar cambios envía hasta diez entregas por bloque y conserva el comprobante individual de cada paciente.

## 0.48.149

- Entrega de turno muestra una sola fecha censal, pestañas Día y Noche y filas más compactas.
- Agrupa la carga de las notas visibles y permite guardar los cambios desde la barra superior, con confirmación por paciente y borradores recuperables.

## 0.48.148

- Entrega de turno en producción registra el equipo una vez en HHR Hospitalizados y después reutiliza ese acceso con el mismo profesional en Eloísa.
- La extensión conserva una identidad fija de Chrome para reutilizar el registro al actualizar.

## 0.48.147

- Añade un paquete de pruebas para editar entregas desde Eloísa después de registrar el equipo una sola vez en HHR.

## 0.48.146

- En Gestión de cuidados, los rótulos de Pacientes hospitalizados y Egresos muestran el total según los filtros vigentes.
- Unifica el grosor de la línea bajo los logos en todo el ancho del panel.

## 0.48.145

- Pinta el fondo y la línea de los logos directamente en el panel lateral, incluso cuando Eloísa recorta el contenedor interior.
- Muestra la barra de la extensión en la fila de controles desde su primer fotograma en las listas de pacientes.

## 0.48.144

- Extiende el encabezado de los logos al ancho del menú y elimina el separador sobre Favoritos.
- Entrega de turno comprueba una vez el acceso a HHR antes de cargar las filas y ofrece un solo botón de conexión.

## 0.48.143

- Favoritos muestra accesos fijos a SysLab, MMRAD y Gmail con los iconos de cada sitio, en el menú lateral y en Ajustes de Centro HHR.
- Alinea el icono y el texto de Gestión de Camas con los de Informes.

## 0.48.142

- Reorganiza el menú de Eloísa con Gestión de Camas debajo de Informes y el tiempo al pie. Retira el reloj y la fecha del panel.
- Favoritos se despliega dentro del menú y conserva el foco al abrir, editar y cerrar.

## 0.48.141

- Separa el refresco de listas y menú de las mutaciones ajenas a esas vistas.
- Define los mensajes del editor de entrega por acción y mantiene los detalles de excepciones fuera de las respuestas y los logs.
- Documenta los responsables, destinos y pruebas de los principales flujos.

## 0.48.140

- Gestión de cuidados conserva la vista nativa si cambian los módulos o la estructura de las listas de Rayen.

## 0.48.139

- Gestión de cuidados combina filas y abre la entrega con el mismo episodio verificado en los enlaces nativos que usa la impresión. Ante enlaces ambiguos, conserva el acceso nativo y desactiva las acciones clínicas de la extensión.

## 0.48.138

- «Un día como hoy» añade hechos históricos enlazados de Wikipedia en español y agrupa los nacimientos adicionales en una sección desplegable.
- El reloj queda bajo los logos y el pronóstico se acerca a las opciones del menú lateral.
- La barra de HHR se alinea con los filtros y deja libre el encabezado de las tablas.
- La entrega de turno muestra un solo acceso a la conexión con HHR sobre la tabla.

## 0.48.137

- Alinea pasaportes y otros números de identificación debajo del inicio del nombre en ambas listas.
- El menú lateral usa «Ejecución de cuidados» y enlaces de fuente discretos para el tiempo y el diálogo «Un día como hoy».
- Muestra hasta ocho nacimientos ordenados por visitas recientes en Wikipedia en español, con enlace a cada biografía.

## 0.48.136

- El encabezado de las tablas clínicas se alinea encima de la primera fila y se fija al desplazar su propio contenedor.
- «Un día como hoy» añade las conmemoraciones de Efemerides.cl junto a los nacimientos de Wikipedia, según la fecha de Rapa Nui.

## 0.48.135

- Gestión de cuidados y Lista de trabajo médico comparten una barra más compacta para pestañas, búsqueda, filtros e impresión. Se retira la tira de camas.
- El tooltip de novedades indica «Último cambio médico hace…».
- «Un día como hoy» muestra nacimientos de la fecha en Rapa Nui en un diálogo dentro de Eloísa.

## 0.48.134

- Entrega de turno muestra la fecha censal y el turno confirmado por HHR. Si cambia el turno durante la edición, permite consultar el vigente y conserva el texto anterior abierto para revisión.
- El editor distingue borrador, guardado en curso y guardado confirmado. Tras un conflicto, conserva la otra versión para consultarla y recuperarla durante la edición.

## 0.48.133

- Gestión de cuidados incorpora una vista breve de la publicación médica junto a la fila, con hora, profesional, extracto y acceso al Historial.
- Las listas clínicas presentan un índice plegable de camas, encabezados fijos al desplazar y más énfasis en la cama y el nombre. Las acciones secundarias ganan contraste al enfocar la fila.

## 0.48.132

- Lista de trabajo médico y Gestión de cuidados muestran el RUN con guion debajo del inicio del nombre. Se ocultan la línea de nombre social y el encabezado Acciones.

## 0.48.131

- Gestión de cuidados conserva una sola tabla de carga hasta que se resuelven las tres fuentes de hospitalizados.
- Las listas clínicas tienen controles y pestañas más definidos, más espacio bajo la barra y un selector de estaciones sin rótulo visible.
- La lista omite la línea de género y muestra el RUN con guion y un acceso para copiarlo.
- El menú lateral presenta un logo y un moái más grandes. La fuente del pronóstico queda en un icono.

## 0.48.130

- Favoritos conserva el foco al abrirse desde el menú lateral y permite agregar un enlace con Enter.
- El pronóstico de Rapa Nui queda siempre visible, con iconos animados según el tiempo y la luz del día. El menú usa un logo Eloísa más pequeño junto al moái de HHR y retira el botón de información.

## 0.48.129

- La búsqueda, el selector nativo y la impresión comparten la fila de pestañas en Gestión de cuidados y Lista de trabajo médico. En pantallas estrechas, los controles pasan a una segunda fila.
- El menú lateral muestra la hora de Rapa Nui, el pronóstico de 72 horas, Favoritos y un acceso a los nacimientos del día. La versión queda detrás del icono de información.
- Entrega de turno se abre desde un botón compacto para toda la tabla. Cada fila conserva su propio editor y guardado.

## 0.48.128

- La tablilla Rongo Rongo reemplaza la flecha que abre la ficha en Pacientes sin médico, Mis pacientes e Interconsulta. El enlace de interconsulta conserva su identificador original.

## 0.48.127

- Gestión de cuidados muestra un solo esqueleto de carga con las columnas de la tabla final.
- La ayuda de novedad aparece junto a su icono y el acceso a la ficha usa la tablilla rongorongo de HHR.

## 0.48.126

- En Gestión de cuidados, la novedad muestra una indicación en azul o una evolución en violeta cuando coincide con una publicación médica del Historial. El pulso ámbar queda para los demás casos. El icono sigue abriendo el Historial del episodio.

## 0.48.125

- El icono de novedad abre el Historial del episodio y resalta la publicación médica más reciente entre las tarjetas cargadas por Eloísa.

## 0.48.124

- En Gestión de cuidados, un icono ámbar junto al nombre identifica los pacientes con novedad y muestra el tiempo desde la última publicación médica cuando Eloísa lo informa.
- La etiqueta «Nuevo» queda más pequeña en Gestión de cuidados y en el Historial de la ficha.

## 0.48.123

- Las entregas en tabla usan filas más compactas y muestran turno, estado y Guardar en la misma línea. La barra indica cuántos borradores quedan y permite volver a la lista.
- La extensión ordena los guardados de distintas filas para evitar conflictos sobre el mismo censo.

## 0.48.122

- En Pacientes hospitalizados, «Entrega de turno» abre un editor en la fila de cada paciente y da espacio a las notas con una tabla de cinco columnas. Cada paciente guarda por separado. Al ocultar las entregas vuelven CRD, Médico tratante, Aislado y Acciones.

## 0.48.121

- Entrega de turno se conecta con el censo de HHR en Netlify. La autorización temporal atribuye la nota a la cuenta de HHR y permite cerrar esa pestaña después de conectar.
- La fila muestra un ✓ con la fecha y el turno confirmados y mantiene visible el foco para navegar con teclado.
- Puedes desconectar la cuenta de HHR y conservar el texto pendiente en el editor hasta reconectar.

## 0.48.120

- La nota aprovecha el espacio del diálogo. Los cambios en conflicto aparecen al lado cuando hay espacio y se puede guardar con Ctrl+Enter o ⌘+Enter.

## 0.48.119

- En el piloto local, «Entrega de turno» abre un diálogo dentro de Gestión de cuidados de Eloísa. Muestra la fecha censal y el turno incluso si falta el censo local, y conserva ese turno al reintentar.

## 0.48.118

- El piloto local abre y guarda la entrega con la sesión habitual de Hospitalizados de Eloísa. Registra el profesional que escribe y retira el código de vinculación.

## 0.48.117

- El paquete local de pruebas agrega «Entrega de turno» en Pacientes hospitalizados. Incluye edición vinculada a HHR, sincronización y confirmación de guardado.

## 0.48.116

- Vuelve a funcionar la sincronización del censo cuando la pestaña de Ficha Médico se abrió antes de actualizar la extensión. Desde 0.48.115 esa pestaña conservaba su lector anterior y la comprobación decía «Gestión de Camas conectada», pero la descarga de egresos la rechazaba y HHR mostraba que faltaba abrir Gestión de Camas.
- La sesión de Camas se vincula con el establecimiento, profesional y rol que confirma la propia sesión de Ficha Médico, como ya informan todas las versiones compatibles. La comprobación y la descarga deciden con la misma regla, así que ya no pueden contradecirse. Se retira el aviso «Recarga Ficha Médico…», que dejó de ser necesario.
- La sincronización confirma la identidad verificada de Ficha Médico antes de leer y de nuevo antes de entregar el resultado, con Camas abierta o cerrada. Si no logra confirmarla al inicio, tras un reintento, no lee y pide iniciar sesión en Ficha Médico. Si el profesional, el establecimiento o el rol cambian durante la lectura, descarta el resultado.

## 0.48.115

- HHR puede sincronizar con Gestión de Camas cerrada después de verificar su sesión oficial con ambos módulos abiertos. La comprobación previa valida la sesión de Camas en segundo plano y usa el informe de egresos del mismo establecimiento.
- La sesión temporal de Camas se vincula al profesional, rol y establecimiento de Ficha Médico. Un cambio de acceso o una sesión rechazada por Rayen pide reconectar.

## 0.48.114

- En Gestión de cuidados, la tabla queda cerca del buscador y el menú de impresión es más compacto.
- La actividad usa el mismo tamaño de letra para el rótulo y la duración, con abreviaturas como «1 h». En las filas se oculta el RUN materno y el número de identificación queda visible sin prefijo.
- El lápiz retoma la edición en la pestaña de Gestión de Camas, incluso cuando quedó pendiente un intento anterior. Si hace falta iniciar sesión, el editor se abre al completar el acceso oficial.

## 0.48.113

- Lista de trabajo médico y Gestión de cuidados ordenan las camas desde R1–R4 y NEO1–NEO2 hasta H1C1–H6C2, con urgencias al final. Las interconsultas mantienen sus grupos por servicio.
- El menú lateral incorpora iconos y deja Gestión de Camas al pie. La columna de asignación es más estrecha y conserva el selector nativo.
- En cuidados, Actividad muestra el tipo de evento y su antigüedad. Alta médica tiene una etiqueta compacta con borde y fondo suaves.

## 0.48.112

- «Cambiar paciente» muestra el nombre completo disponible en el censo. Las listas de trabajo y cuidados conservan el nombre registrado y muestran aparte el nombre social cuando existe.
- Solicitar laboratorio reúne los datos del paciente, procedencia, Fonasa, búsqueda y grupos en una cabecera compacta que se adapta al ancho del panel.
- Imprimir abre directamente el diálogo de Chrome para recetas, solicitudes de laboratorio e imágenes. En Recetas se conserva la elección de formato Estándar o Compacta.

## 0.48.111

- El menú del icono muestra la versión instalada y comprueba la última publicación al abrirse. Si hay una actualización, puedes descargarla desde la misma ventana. Si la consulta falla, ofrece reintentar.
- La guía de instalación y sus imágenes vienen en el ZIP y se leen dentro de la extensión, también sin conexión.

## 0.48.110

- La barra de Chrome muestra el símbolo naranjo del Hospital Hanga Roa. Su menú abre la descarga de la última versión en GitHub, la guía ilustrada de instalación y el interruptor de Chrome para deshabilitar el puente.
- La guía explica cómo extraer y cargar la carpeta, fijar el icono y actualizar una instalación existente.

## 0.48.109

- El calendario de feriados que decide a qué día censal pertenece una captura entre 08:00 y 08:59 (hora de Rapa Nui) coincide con los feriados legales de Chile de 2024 a 2028, igual que en HHR. Pasan a ser hábiles el 30 de junio y el 13 de octubre de 2025, el 2 de noviembre de 2026, el 16 de agosto y el 20 de septiembre de 2027, y el 22 de mayo, el 29 de junio, el 17 de julio, el 12 de octubre y el 31 de octubre de 2028. Pasan a ser feriado el 17 de septiembre de 2027 (Ley 20.983) y el 26 de junio, el 9 de octubre y el 27 de octubre de 2028 (traslados de las leyes 19.668 y 20.299). El Día de los Pueblos Indígenas de 2026 es el domingo 21 de junio (Ley 21.357). Las elecciones cuentan solo cuando votan en Isla de Pascua: se agregan el 24 de noviembre de 2024, el 16 de noviembre y el 14 de diciembre de 2025 y el 29 de octubre de 2028, y se quita la primaria del 9 de junio de 2024, en la que la isla no votó. Todas caen domingo, así que no cambian el turno.

## 0.48.108

- Gestión de cuidados presenta dos pestañas. «Pacientes hospitalizados» reúne ingresos y pacientes con y sin novedad en una tabla con búsqueda, filtro de estación y acciones por episodio. «Egresos» conserva su lista.
- El lápiz abre el editor en la pestaña de Gestión de Camas que ya tiene la sesión del profesional, incluso en otra ventana. Si se precisa el acceso oficial, la edición continúa tras iniciar sesión.
- Las listas de pacientes ocultan la etiqueta «Pendiente» junto al nombre. Ajustes de Centro HHR incluye una descarga directa del último ZIP publicado en GitHub.

## 0.48.107

- Las ocho listas de hospitalizados resaltan la fila con ratón o teclado. Muestran servicio y cama, destacan el nombre de uso y simplifican el selector de médico y los sufijos del diagnóstico de ingreso.
- El panel izquierdo enlaza a Gestión de Camas. En Gestión de cuidados, el lápiz junto al nombre abre el editor oficial del paciente y permite continuar tras iniciar sesión en Camas.

## 0.48.106

- En Gestión de cuidados y Lista de trabajo médico, las pestañas, el buscador y la tabla quedan más juntos. Se ocultan el rótulo «Resultados de búsqueda…» y el icono «Familiar esperando por información». Las interconsultas conservan el nombre de cada servicio.

## 0.48.105

- El buscador y la lista de pacientes quedan centrados y alineados en las ocho subsecciones de hospitalizados. Los márgenes laterales crecen con el ancho disponible y las pantallas estrechas aprovechan todo el espacio.

## 0.48.104

- Las ocho subsecciones de Gestión de cuidados y Lista de trabajo médico muestran filas compactas. Desde cada fila puedes imprimir en un clic las indicaciones vigentes o la última receta completa del episodio. Los dos iconos ocupan el lugar de GES. En «Mis pacientes de interconsulta» aparecen junto a «Paciente».

## 0.48.103

- Las tres listas de hospitalizados mantienen el formato compacto y la lista continua al abrir el panel izquierdo, los menús y el CUDYR, y cuando Eloísa vuelve a dibujar la tabla o sus pestañas.

## 0.48.102

- Al abrir y cerrar el CUDYR desde la columna CRD, las filas de «Pacientes con novedad» y «Pacientes sin novedad» mantienen su altura compacta.

## 0.48.101

- «Pacientes sin médico», «Pacientes con novedad» y «Pacientes sin novedad» muestran todos los resultados filtrados en una sola lista compacta. Se conserva el acceso a la ficha y a la asignación desde cada fila.

## 0.48.100

- «Pacientes sin médico» en Lista de trabajo médico y «Pacientes con novedad» en Gestión de cuidados usan filas compactas. Se reduce el espacio dentro de las celdas y entre las líneas para mostrar más pacientes por pantalla.
- La extensión retira el botón «Copiar para HHR» de Gestión de cuidados.

## 0.48.99

- Historial muestra el selector de fecha y sus flechas en la barra blanca de pestañas, inmediatamente a la derecha de «Historial». En ventanas angostas la fila admite desplazamiento horizontal para acceder a todas las pestañas.

## 0.48.98

- Exámenes: abre directamente «Ver resultados», «Solicitar laboratorio» y «Solicitar imágenes» desde el icono de la barra.
- Barra principal: conserva sólo HHR, Receta, Exámenes y sesión. Favoritos y las preferencias de presentación quedan dentro de Ajustes de Centro HHR.
- Solicitudes: conserva campos, exámenes y marcas al cambiar de módulo, con borradores temporales por episodio dentro del panel abierto. Verifica paciente y profesional antes de restaurar; combina los cambios nuevos con los campos anteriores que no se tocaron. Cerrar o recargar descarta los borradores.
- Reconexión: ofrece «Reconectar y continuar» en consultas y vistas previas con sesión vencida. Retoma la lectura o el informe seleccionado después de verificar el acceso, sin imprimir automáticamente ni continuar una vista abandonada.

## 0.48.97

- Barra principal: reduce su altura y ancho. Recetas usa un icono de receta y Exámenes uno de laboratorio, sin rótulos; retira el subtítulo de conexión bajo el nombre. Conserva los nombres accesibles, las ayudas y el estado de color.
- Historial: compacta la barra a selector de fecha y flechas. Retira los filtros rápidos por categoría y el contador de eventos; conserva los filtros nativos de Eloísa y el salto entre fechas cargadas.
- Centro HHR: vuelve al cuadro de diálogo centrado por defecto, también al actualizar desde el modo lateral anterior. Conserva las demás preferencias y permite elegir después el panel lateral manualmente.
- Historial: reconoce la última fecha al llegar al final de la página aunque su contenido sea breve.

## 0.48.96

- Historial: agrega filtros rápidos de Evoluciones médicas, Enfermería, Medicamentos y Procedimientos. Permite combinarlos, quitar cada selección o restablecer todas; muestra cuántos eventos cargados coinciden y ajusta las fechas disponibles.
- Ficha original: aclara la selección de las cinco pestañas nativas. Los accesos a los apartados de Resumen permanecen fijos, funcionan con teclado y resaltan el apartado visible; su ancho se adapta al espacio disponible.
- Evoluciones: el bloque de lectura de Resumen usa todo el ancho de su contenedor; en Historial el texto ocupa la fila y las etiquetas pasan debajo. Conserva los campos de edición.
- Móvil: mantiene visible la barra del historial cuando Centro HHR muestra su botón flotante en la parte inferior.

## 0.48.95

- Centro HHR: panel lateral acoplable y redimensionable que deja disponible la ficha, con ampliación, minimización sin perder el formulario y paciente/episodio visibles.
- Laboratorio: búsqueda por nombre o abreviatura, etiquetas para quitar seleccionados y grupos propios guardados en el navegador, sin guardar campos del paciente en las preferencias.
- Documentos: vista previa integrada para recetas, laboratorio e imágenes. Recetas permite alternar Estándar/Compacta; los PDF se imprimen con los mismos bytes preparados. Si el tamaño o el espacio temporal impiden la vista previa, se conserva la impresión directa.
- Conexiones: el estado explica qué herramientas están disponibles y muestra acciones para las fuentes pendientes.
- Presentación: barras adaptables, densidad normal/compacta y preferencias de ancho, posición y formato recordadas en este navegador.

## 0.48.94

- Recetas: el selector Estándar/Compacta queda en la parte superior y permanece visible al recorrer la lista, tanto para un paciente como para hospitalizados.
- Ficha Médico: retira los dos iconos de la extensión junto a «Validar tratamiento». Recetas e indicaciones siguen disponibles desde Centro HHR.
- Historial: agrega un navegador persistente con la fecha del grupo visible, selección de día y accesos al día anterior o más reciente entre las fechas cargadas. Se actualiza al filtrar; «Hoy» y «Ayer» incluyen su fecha en Rapa Nui.
- Centro HHR: separa las acciones del encabezado, paciente y solicitud. «Abrir HHR» y «Cambiar paciente» pasan a un estilo secundario; las barras se distribuyen en varias filas cuando falta espacio.

## 0.48.93

- Exalab, computadores compartidos: la reconexión automática queda ligada también a la persona que ingresó a Exalab. El puente informa una huella corta de esa persona, nunca su nombre. Si en el mismo PC otra persona ingresa a Exalab mientras sigue abierta la sesión HHR de quien autorizó, su sesión ya no se vincula sola: HHR vuelve a pedir la conexión manual y la autorización guardada no se borra.
- Si el puente no puede reconocer a la persona de Exalab, la conexión manual funciona igual, pero no se recuerda la autorización automática.

## 0.48.92

- Exalab se conecta solo después de autorizarlo una vez en cada PC. La página de conexión trae marcada la opción «Conectar automáticamente en este PC». Desde entonces:
  - HHR pregunta a la extensión si Exalab tiene una sesión abierta en Chrome y, si la hay, la vincula al puente sin abrir esa página.
  - Al ingresar a Exalab con ClaveÚnica, las pestañas de HHR abiertas reciben un aviso y se reconectan solas.
- HHR solo recibe respuestas de sí o no. Las cookies de Exalab van de la extensión directo al puente, igual que antes.
- La autorización queda ligada al sitio publicado de HHR y a la cuenta HHR que la dieron. El puente informa una huella corta de la cuenta, y la reconexión la exige para que la sesión no termine en otra cuenta. Desde un HHR local o de vista previa se conecta igual, pero no se recuerda la autorización.
- «Desconectar» en HHR borra la autorización automática.
- La prueba en Chromium real cubre también la reconexión automática.

## 0.48.91

- Sincronización con Eloísa: si Ficha Médico quedó bloqueada por un fallo de red reciente, la sincronización ya no se rechaza de inmediato. Intenta leer la ficha. Si la red volvió, la lectura levanta el bloqueo y la sincronización termina normalmente; si no volvió, falla igual que antes y nombra el bloqueo.

## 0.48.90

- Mismo comportamiento que la 0.48.89; compacta la lectura de la sesión de Exalab para respetar el límite de tamaño por archivo que HHR aplica a la extensión.

## 0.48.89

- Exalab: «Conectar mi sesión» vuelve a encontrar la sesión abierta en Chrome. Chrome no entregaba la cookie de sesión por la consulta general, y la página respondía «Primero ingresa a Exalab» aunque la persona ya hubiera ingresado. Ahora lee por nombre solo las dos cookies que necesita el puente.
- Añade una prueba en Chromium real que comprueba que la sesión llega al puente.

## 0.48.88

- Primera gestión independiente del código, pruebas y publicaciones de la extensión.
- Consolida Exalab y el acceso nativo al DAU, ya integrados en HHR; conserva las herramientas del censo, documentos, recetas, Syslab e imágenes.
- Añade una huella de contenido para distinguir paquetes aunque dos ramas usen el mismo número.
- Comprueba la base de cada cambio y bloquea la reutilización de números publicados.
- Incluye notas y metadata verificable en cada publicación.

Origen: HHR `640a035536be5fba1ff258b30e4ba529656a97c9`, que incorpora Exalab y el trabajo de DAU de la línea 0.48.86/0.48.87. La comparación inicial conservó el paquete del MacBook Air `1e5b140a99b4944d89578189d08907ae2b63d641dd9c108d7126c73d66dfc24d` como referencia de funciones, sin incluir datos clínicos.
