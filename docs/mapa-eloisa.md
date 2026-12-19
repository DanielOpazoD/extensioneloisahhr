# Mapa de Eloísa y de lo que la extensión transforma

Revisión de los módulos de ficha y carga en la serie 0.48.543–576. Inventario original leído el 28-11-2026, con la extensión en 0.48.242; rutas y pantallas del menú puestas al día con 0.48.246. Las rutas de archivo son relativas a `extension/`. Este mapa sirve para elegir qué mejorar y para saber qué pantalla o proceso falta transformar. La forma de cada vista ya transformada está en [`estructura-eloisa.md`](estructura-eloisa.md), y las reglas de diseño están en [`estilo-ficha.md`](estilo-ficha.md).

**Cómo se obtuvo.** Las pantallas y los tipos de sección salen del código de Eloísa (`fichamedico.rayensalud.cl/_next`). Ese código se leyó desde la lista de Gestión de cuidados, que ya estaba abierta, sin abrir ninguna ficha. Las cuatro pantallas del menú que la extensión no toca se leyeron después en la página real, con el perfil médico: solo sus títulos, pestañas, filtros y botones, sin buscar pacientes ni pulsar acciones. Lo que hace la extensión se tomó del manifiesto, del código de `extension/` y de la documentación. **Límite:** de esas cuatro pantallas se conoce el marco, pero no la tabla de resultados, porque para el perfil médico salen vacías o piden un identificador.

Estados: **transformada** (la vista tiene un lector y su presentación propia), **parcial** (solo CSS común o un cambio puntual), **datos** (la extensión lee o descarga, pero no cambia la pantalla), **sin tocar**.

## 1. Pantallas del menú de Eloísa

| Pantalla | Ruta | Estado | Dónde |
| --- | --- | --- | --- |
| Lista de trabajo médico (no asignados, asignados, con alta, interconsultas) | `/dashboard/encounter-list` | Transformada: tabla compacta, columna «Imprimir», orden por cama | `listas/hhr-continuous-worklist-main.js`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-worklist-print-column.js`; [capturas](visual/listas-de-trabajo/README.md) |
| Gestión de cuidados (lista de enfermería) | `/dashboard/encounter-list-nurse` | Transformada: une tres fuentes, muestra la novedad y agrega un lápiz que abre Camas. La columna CRD conserva el formulario nativo y comprueba el antecedente por episodio | `listas/hhr-worklist-cudyr.js`, `listas/hhr-nursing-worklist.js`, `listas/hhr-nursing-novelty.js`, `gestion-camas/worklist-patient-editor.js` |
| Lista de otros profesionales | `/dashboard/encounter-list-allied` | **Sin tocar**: ningún archivo la nombra. Se leyó: ver 1.1 | — |
| Ejecución de cuidados | `/dashboard/care-plan-execute` y la pestaña de la ficha | Presentación y controles de ejecución | `ficha/hhr-care-execution.js`, `ficha/hhr-ficha-views.css` |
| Episodios cerrados | `/dashboard/past-encounter` | **Sin tocar**. Se leyó: ver 1.1 | — |
| Informes | `/dashboard/reports` | Descarga de PDF y estilos de pestañas en Compacto | `ficha/hhr-ficha-chrome.css`, `documentos/hospitalization-reports-runtime.js`, `documentos/epicrisis-*.js` |
| Solicitudes de farmacia | `/dashboard/pharmacy-request` | **Sin tocar**. Se leyó: ver 1.1 | — |
| Menú lateral | todas | Agrega Favoritos, «Un día como hoy» y el clima | `listas/hhr-worklist-drawer.js`, `listas/hhr-favorite-links.js` |

### 1.1 Las pantallas sin tocar, leídas en la página

| Pantalla | Lo que tiene | Qué falta saber |
| --- | --- | --- |
| Lista de otros profesionales | Título «Lista de trabajo». Pestañas Asignados, Ingresos, Órden de atención o procedimientos, y Sin Órdenes de atención ni procedimientos. Filtros por nombre o RUN y por Servicio (las cuatro áreas del hospital). Es el mismo armazón que las otras dos listas | Las columnas de la tabla: con el perfil médico todas las pestañas dicen «No hay pacientes que mostrar». Hay que leerla con un perfil de otro profesional |
| Episodios cerrados | Un buscador: Tipo de documento, Identificador y «Buscar episodios». Sin lista hasta buscar | La forma del resultado, que pide el identificador de un paciente |
| Solicitudes de farmacia | Título «Recetón de solicitud a farmacia» y «Días a solicitar dispensación». Pestañas Recetas de pacientes, Recetas de alta y Recetas enviadas a farmacia. Filtros Buscar paciente, Servicio, Estación de enfermería, Alta médica y Disp. Inmediata | La tabla de recetas: con el perfil médico no apareció ninguna |
| Informes | Cinco informes: Historial hospitalizaciones paciente, Informe Alta Médica, Informe Alta de Enfermería, Reporte de cuidados farmacológicos y otros, e Informe de prestaciones. Cada uno pide Tipo de documento e Identificador y «Buscar» | Nada para la pantalla: es un formulario. La extensión ya descarga esos PDF por su cuenta |

## 2. La ficha: pestañas y marco

| Parte | Estado | Dónde |
| --- | --- | --- |
| Resumen, en la ficha médica y en la de Gestión de cuidados | Transformada (la ronda) | `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-round-layout.*`, `ficha/hhr-ficha-reading-*`; [capturas](visual/resumen-escritorio/README.md) |
| Plan de tratamiento | Transformada; pide a Eloísa las horas que caben (7 a 14) o las elegidas en Ajustes | `ficha/hhr-ficha-care-plan.*`, `ficha/hhr-plan-hours.js`, `ficha/hhr-plan-page-size-main.js`; [capturas](visual/plan-tratamiento/README.md) |
| Historial | Transformada, con navegador de fechas | `ficha/hhr-history-date-navigation.js`, `ficha/hhr-ficha-history.css`; [capturas](visual/historial/README.md) |
| Alta: asistente de tres pasos | Transformada: asistente, campos, tabla de Receta de Alta y cuadros de diálogo en Compacto | `ficha/hhr-ficha-discharge.*`, `ficha/hhr-ficha-views.css` |
| Antecedentes | Transformada: tarjetas, tablas y controles en Compacto | `ficha/hhr-native-ficha-presentation.js`, `ficha/hhr-ficha-views.css` |
| Barra verde | Identificación compacta, acceso al selector de pacientes, recuento de documentos y herramientas nativas | `ficha/hhr-ficha-patient-bar.*`, `ficha/hhr-ficha-patient-switcher.*` |
| Cambio de pestaña | Coordinación de la presentación, espera de carga y vuelta al navegador | `ficha/hhr-ficha-transitions.*`, `ficha/hhr-ficha-loading-*.js` |
| Pautas (Braden, Braden Q, caídas adulto y pediátrica) | Datos: el Centro HHR las calcula, guarda su historial y programa la reevaluación; se escriben en Eloísa como texto | `clinico/clinical-score-*.js` |
| Todo, con el tema «Desactivado» | Nativo, a propósito | `ficha/hhr-ficha-themes.js` |

## 3. Secciones del Resumen

El código de Eloísa define 35 tipos de sección (`<tipo>Entry` / `<tipo>EntrySection`). Esta tabla las ordena según lo que la extensión sabe de cada una. La lista que usa el código, con el id de cada una, está en [`ficha/hhr-eloisa-sections.js`](../extension/ficha/hhr-eloisa-sections.js), y una prueba la mantiene igual a lo que el código toca.

| Qué sabe la vista | Secciones |
| --- | --- |
| **Modeladas**: lectura y lugar propios en la ronda | Diagnóstico, Evolución (`observation`), Observaciones de entrega (`shiftChange`), Alertas, Signos vitales, Reposo, Régimen (`nutritionOrder`), Fármacos y diluciones, Indicaciones libres, Solicitud de examen (`diagnosisTest`), Órdenes de procedimiento, Balance hídrico, Examen físico de enfermería |
| **Estilo común**: se reconocen por su id. Vacías, se agrupan por disponibilidad cuando la ronda lo permite; con registros toman solo la letra y el margen de la vista (Alergias y RAM proyectan además su alerta a la barra verde) | Procedimientos, Solicitud de interconsulta (`referralRequest`), Intervención quirúrgica (`operationTheaterRequest`), Dispositivos invasivos, Examen físico, No farmacológico (`noPharma`), Alergias (`allergyEntry`), RAM (`ramEntry`) |
| **Otros apartados del inventario original**: solo les llega la regla general («lo que no se reconoce no se toca») | Eventos adversos, Antecedentes familiares, Servicio médico, Formulario dinámico, Formulario de atención (`encounterForm`: los puntajes se escriben ahí, pero no se presenta), Examen gíneco-obstétrico, Informe de interconsulta (`referralReport`), Cuidados de tratamiento (`treatmenCare`), y las variantes de Fármacos de alta (`medicationDischarge`, `medicationDilutionDischarge`, `medicationFreeDischarge`, `medicationFreeIndication`, `medicationDilution`) |

Algunas de la última fila pueden aparecer solo en Alta o en Antecedentes, y no en el Resumen. Para saberlo hay que leerlas en una ficha que las tenga.

## 4. Ventanas y procesos de Eloísa

| Ventana o proceso | Estado |
| --- | --- |
| Planificación estándar o única, y su menú (Plan) | Transformada |
| Confirmaciones (preguntas Sí/No) | Parcial: un solo estilo, en CSS |
| Editores de Evolución, Alertas, Entrega y Diagnóstico | Los diálogos reconocidos se presentan con `ficha/hhr-ficha-dialogs.*`. Las pautas se insertan en Evolución como texto |
| Asistente de alta y egreso | Parcial (CSS). El menú de la fila agrega «Alta corregida» y la epicrisis de enfermería |
| «Leer más» de Alertas y Entrega | La vista lo abre una vez y no dibuja la vuelta |
| Solicitud de examen | El Resumen compacto conserva la impresión por fila y oculta «Imprimir selección» |
| Botón de formularios (SpeedDial «summary button form», acciones `#summarybuttonform-action-N` con su nombre en `-label`; en el Resumen de ambas fichas incluye «Evolución») | El lápiz y sus acciones dependen de `ficha/hhr-ficha-summary-actions.*`. «Agregar evolución» de las listas pulsa su acción «Evolución» |

## 5. Superficies propias de la extensión

Centro HHR (barra y panel), Recetas e indicaciones, Laboratorio (Syslab y solicitud), Imágenes (solicitud, contraste, consentimiento), Conexiones, Ajustes, Entrega de turno al censo HHR (escribe en HHR y en Eloísa), lector «Ver evoluciones» y el popup. Su entrada está en [`arquitectura.md`](arquitectura.md).

## 6. Otros sistemas

| Sistema | Estado |
| --- | --- |
| Gestión de Camas (`hospitalizado.rayensalud.cl`) | Datos: captura camas, CUDYR y egresos, y muestra el indicador de conexión. La pantalla no se transforma |
| Syslab | Datos (puente) |
| Urgencia (`urgencia.saludenred.cl`) | Sin content script. HHR la abre y lee el DAU |
| `exalab` | Opcional, mediante `exalab-connect.html` |

## 6.1 Lo que Eloísa pide a su servidor

Revisión de los módulos de ficha y carga en la serie 0.48.543–576. Inventario original leído el 28-11-2026 de un HAR que el responsable grabó en su equipo. Recorrió la lista de enfermería, una ficha, su
Resumen, el formulario de alergias, la pestaña Alta y Ejecución de cuidados. De ese archivo se tomaron solo las
rutas (con los números cambiados por `N`), los nombres de los campos y los tiempos. Ningún valor. El HAR no se
guarda en el repositorio. La API está en `fichamedicoback.rayensalud.cl`, que la pestaña «Velocidad de Eloísa» de Ajustes
mide.

| Pantalla o proceso | Rutas | Qué trae |
| --- | --- | --- |
| Ejecución de cuidados | `POST /api/activityProgrammed/list` y `/listSOS`. Piden `facilityId`, `nurseStationId`, `roomId`, `dateTimeStart`, `dateTimeEnd`, `status`, `entryTypeId`, `findTo`, `encounterId` | Una fila por actividad programada de la estación (252 en la lectura): paciente y cama, `name`, `dose`, `instruction`, `scheduledDateTime`, `activityPerformed`, `couldNotBePerformed`, `notPerformedMotive`, `doNotExecute`, `suspended`, `finalized`, `isSoS`, `isAntimic`, `isTaco`, `hasInsulinSchema`, `nurseObservation`, `notes` |
| Alergias, RAM, eventos adversos y GES | `GET /api/facility/N/patient/getPatientMedicalProblem?encId=` (los cuatro juntos), y `entrySummary/allergyEntry`, `ramEntry`, `adverseEventEntry` | `{rams, allergies, adverseEvents, ges}`. En la ficha leída venían vacíos: la forma de un registro sigue sin leerse |
| Formulario de alergia | `GET /api/core/allergies`, `cgal_allergies`, `sgal_allergies`, `adverseReaction`, `severity`, `adverseEvent`, `virtualMedicalProduct` | Los catálogos del formulario |
| Alta | `GET /api/encounter/N/encounterEvent/N/getFinishRegister` (bool), `GET /api/encounter/hospitalAdmissionOrder/getEstimatedDischarge/N` (la orden de ingreso con `expected_discharge_datetime`), `GET /api/encounter/discardHighPrescription/N` (bool), `DELETE /api/encounter/N/discardMedicalDischarge` (descarta un alta empezada) | Los pasos del asistente no se recorrieron hasta el final |
| Resumen | `entrySummary/<tipo>Entry/…` por sección, `encounterFormEntry/…/DOC_GENERAL`, `DOC_SEGMENTARY`, `VITAL_SIGNS`, `GET /api/hydricbalance`, `GET /api/encounter/informedConsent/N`, `GET /api/encounter/validateTreatment/N` | Una consulta por sección, todas en paralelo |
| Lista de enfermería | `incomeNurseList`, `noveltyNurseList`, `uneventfulNurseList`, `recoveredNurseList`, `bedManagement/nurseStation` | Las cuatro pestañas |

**Tiempos.** Casi todas las consultas tardaron entre 0,1 y 0,4 s. Las lentas fueron `lastEncounterEvent` (mediana
0,15 s, pero una de 13 s), `incomeNurseList` (3,7 s), `evolutionaryfileblob/getTotalUsed` (2,7 s) y
`activityProgrammed/list` (2,6 s). Cada consulta va precedida de un `OPTIONS` (CORS) de 0,06 a 0,13 s. En la peor,
ese `OPTIONS` llegó a 13 s.

## 6.2 Lo que se ve en pantalla (páginas guardadas)

Revisión de los módulos de ficha y carga en la serie 0.48.543–576. Inventario original leído el 28-11-2026 de cinco páginas que el responsable guardó desde Chrome: el Resumen con el formulario de
alergias abierto, dos pasos del Alta y Ejecución de cuidados. Se leyó solo la estructura (etiquetas, ids, clases y
rótulos de la interfaz), con un lector que enmascara todo otro texto. Ninguna página entra al repositorio.

- **Ids de las secciones.** Cada sección del Resumen es un `section#<tipo>EntrySection`, y dentro tiene un
  `div#<tipo>Entry`. Signos vitales y Examen físico repiten su id afuera (`section`) y adentro (`div`).
  «Instrumentos de evaluación» es solo un `div#encounterFormEntry`, sin `section`. Todas las `section` de la ficha
  leída están en el catálogo (`ficha/hhr-eloisa-sections.js`), así que el aviso de secciones nuevas no daría falsas
  alarmas.
- **Alergias, RAM y Eventos adversos**, vacías, se ven como las demás tarjetas sin datos. Se editan en un solo
  diálogo, «Alergias, RAM y Eventos adversos», con tres pestañas. El de RAM tiene «Fármaco externo al hospital»,
  Medicamento, Lote, Fecha inicio RAM, Fecha inicio tratamiento farmacológico, Tratamiento RAM, Resultado RAM,
  Observación, «Activa» y «Agregar». Falta ver una ficha con registros.
- **Alta.** Es un asistente de tres pasos: Destino, Tratamiento y Próximo control.
  - Destino: Motivo de alta, Destino, «Traslado en ambulancia» y «Continuar».
  - Tratamiento: Diagnóstico de ingreso (solo lectura), Diagnóstico de alta, «Descartar» y «Receta de Alta» con
    «Generar receta de alta». Debajo repite las secciones del Resumen con los mismos ids: `#medicationEntrySection`
    (con `#dilutionEntrySection`) y `#noPharmaEntrySection`. Lo que la extensión hace con esos ids en el Resumen
    puede alcanzar al Alta; `data-hhr-ficha-view="discharge"` en `main` permite separarlos.
- **Ejecución de cuidados** (`/dashboard/care-plan-execute`). A la izquierda, «Filtros»: «Ejecución SOS», Fecha
  de envío, Fecha de término, Estación de enfermería, Departamento, «Buscar» y «Reiniciar». A la derecha, una
  columna de bloques, uno por día y hora (18 en la lectura). Cada bloque tiene una tarjeta con la hora, un botón y
  una tabla: casilla, «Ubicación» (sala y cama) y «Paciente». Fueron unas 230 filas en total, sin agrupar. Abajo a
  la derecha hay un botón flotante con acciones.
- **Un error de la extensión.** La página de Ejecución de cuidados guardada tenía `main[data-hhr-ficha-view="discharge"]`,
  la marca del Alta, aunque no es una ficha. En una prueba con Chromium, cuando la extensión reinyecta sus scripts
  en una pestaña abierta, quedan dos copias de la barra, y la vieja no borra sus marcas. Hay una tarea aparte para
  corregirlo.

## 7. Lo que queda por transformar

El orden sugerido pone primero lo que se usa a diario y lo que es barato porque se parece a lo ya hecho:

1. **Lista de otros profesionales**: tiene el mismo armazón que las otras dos listas (pestañas, filtro por nombre o RUN y por servicio). Falta leer sus columnas con un perfil que tenga pacientes asignados, y luego aplicarle la presentación de listas.
2. **Ejecución de cuidados**: enfermería la usa a diario y hoy solo recibe CSS. Puede seguir el lenguaje del Plan (grilla de horas). Su consulta ya se conoce (6.1); falta leer su forma en pantalla.
3. **Alta**: es un proceso de tres pasos y hoy solo recibe CSS. Primero hay que leer el asistente completo en la página.
4. **Secciones con registros sin modelar** (Procedimientos, Interconsulta, Quirúrgica, Examen físico, Dispositivos, Balance): hay que leer su forma con registros y darles un lugar en la ronda.
5. **Editores nativos** (Evolución, Alertas, Entrega, Diagnóstico): campos y botones con el lenguaje de la ventana de planificación.
6. **Antecedentes**: falta leerla en una ficha que tenga contenido.
7. **Solicitudes de farmacia**: tres pestañas y cinco filtros; su tabla falta leerla con recetas pendientes. **Episodios cerrados** e **Informes** son buscadores por identificador y ganan poco con una presentación propia. **Gestión de Camas** sigue sin presentación.

**Para completar el mapa** falta lo que solo está dentro de una ficha o con otro perfil: Antecedentes con contenido, los tres pasos del Alta, las secciones de la última fila de la tabla 3 con registros, la tabla de la lista de otros profesionales y la de Solicitudes de farmacia. Se leen así: el responsable abre una ficha que los tenga, y la estructura se lee enmascarada, sin datos del paciente.
