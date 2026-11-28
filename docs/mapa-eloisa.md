# Mapa de Eloísa y de lo que la extensión transforma

Leído el 28-11-2026, con la extensión en 0.48.242; rutas y pantallas del menú puestas al día con 0.48.246. Las rutas de archivo son relativas a `extension/`. Este mapa sirve para elegir qué mejorar y para saber qué pantalla o proceso falta transformar. La forma de cada vista ya transformada está en [`estructura-eloisa.md`](estructura-eloisa.md), y las reglas de diseño están en [`estilo-ficha.md`](estilo-ficha.md).

**Cómo se obtuvo.** Las pantallas y los tipos de sección salen del código de Eloísa (`fichamedico.rayensalud.cl/_next`). Ese código se leyó desde la lista de Gestión de cuidados, que ya estaba abierta, sin abrir ninguna ficha. Las cuatro pantallas del menú que la extensión no toca se leyeron después en la página real, con el perfil médico: solo sus títulos, pestañas, filtros y botones, sin buscar pacientes ni pulsar acciones. Lo que hace la extensión se tomó del manifiesto, del código de `extension/` y de la documentación. **Límite:** de esas cuatro pantallas se conoce el marco, pero no la tabla de resultados, porque para el perfil médico salen vacías o piden un identificador.

Estados: **transformada** (la vista tiene un lector y su presentación propia), **parcial** (solo CSS común o un cambio puntual), **datos** (la extensión lee o descarga, pero no cambia la pantalla), **sin tocar**.

## 1. Pantallas del menú de Eloísa

| Pantalla | Ruta | Estado | Dónde |
| --- | --- | --- | --- |
| Lista de trabajo médico (no asignados, asignados, con alta, interconsultas) | `/dashboard/encounter-list` | Transformada: tabla compacta, columna «Imprimir», orden por cama | `listas/hhr-continuous-worklist-main.js`, `listas/hhr-native-worklist-presentation.js`, `listas/hhr-worklist-print-column.js`; [capturas](visual/listas-de-trabajo/README.md) |
| Gestión de cuidados (lista de enfermería) | `/dashboard/encounter-list-nurse` | Transformada: une tres fuentes, muestra la novedad y agrega un lápiz que abre Camas | `listas/hhr-nursing-worklist.js`, `listas/hhr-nursing-novelty.js`, `gestion-camas/worklist-patient-editor.js` |
| Lista de otros profesionales | `/dashboard/encounter-list-allied` | **Sin tocar**: ningún archivo la nombra. Se leyó: ver 1.1 | — |
| Ejecución de cuidados | `/dashboard/care-plan-execute` y la pestaña de la ficha de cuidados | **Parcial**: solo CSS (`data-hhr-ficha-view="care-execution"`) | `ficha/hhr-ficha-views.css` |
| Episodios cerrados | `/dashboard/past-encounter` | **Sin tocar**. Se leyó: ver 1.1 | — |
| Informes | `/dashboard/reports` | Datos: descarga los PDF; la pantalla no cambia. Se leyó: ver 1.1 | `documentos/hospitalization-reports-runtime.js`, `documentos/epicrisis-*.js` |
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
| Alta: asistente de tres pasos | **Parcial**: solo CSS | `ficha/hhr-ficha-views.css` |
| Antecedentes | **Sin tocar**: en la ficha leída no tenía contenido (CHANGELOG) | — |
| Barra verde | Parcial: el nombre abre la lista de pacientes y oculta el diagnóstico. Aislamiento y gestor documental sin cambio | `ficha/hhr-ficha-patient-switcher.*` |
| Cambio de pestaña | Transformada (transición) | `ficha/hhr-ficha-transitions.*` |
| Pautas (Braden, Braden Q, caídas adulto y pediátrica) | Datos: el Centro HHR las calcula, guarda su historial y programa la reevaluación; se escriben en Eloísa como texto | `clinico/clinical-score-*.js` |
| Todo, con el tema «Desactivado» | Nativo, a propósito | `ficha/hhr-ficha-themes.js` |

## 3. Secciones del Resumen

El código de Eloísa define 35 tipos de sección (`<tipo>Entry` / `<tipo>EntrySection`). Esta tabla las ordena según lo que la extensión sabe de cada una. La lista que usa el código, con el id de cada una, está en [`ficha/hhr-eloisa-sections.js`](../extension/ficha/hhr-eloisa-sections.js), y una prueba la mantiene igual a lo que el código toca.

| Qué sabe la vista | Secciones |
| --- | --- |
| **Modeladas**: lectura y lugar propios en la ronda | Diagnóstico, Evolución (`observation`), Observaciones de entrega (`shiftChange`), Alertas, Signos vitales, Reposo, Régimen (`nutritionOrder`), Fármacos y diluciones, Indicaciones libres, Solicitud de examen (`diagnosisTest`), Órdenes de procedimiento |
| **Estilo común**: se reconocen por su id. Vacías, van en una línea bajo «Sin datos»; con registros toman solo la letra y el margen de la vista | Procedimientos, Solicitud de interconsulta (`referralRequest`), Intervención quirúrgica (`operationTheaterRequest`), Balance hídrico, Dispositivos invasivos, Examen físico, No farmacológico (`noPharma`) |
| **Sin referencia en la extensión**: solo les llega la regla general («lo que no se reconoce no se toca») | Eventos adversos, Alergias, RAM, Antecedentes familiares, Servicio médico, Formulario dinámico, Formulario de atención (`encounterForm`: los puntajes se escriben ahí, pero no se presenta), Examen gíneco-obstétrico, Examen físico segmentario, Informe de interconsulta (`referralReport`), Cuidados de tratamiento (`treatmenCare`), y las variantes de Fármacos de alta (`medicationDischarge`, `medicationDilutionDischarge`, `medicationFreeDischarge`, `medicationFreeIndication`, `medicationDilution`) |

Algunas de la última fila pueden aparecer solo en Alta o en Antecedentes, y no en el Resumen. Para saberlo hay que leerlas en una ficha que las tenga.

## 4. Ventanas y procesos de Eloísa

| Ventana o proceso | Estado |
| --- | --- |
| Planificación estándar o única, y su menú (Plan) | Transformada |
| Confirmaciones (preguntas Sí/No) | Parcial: un solo estilo, en CSS |
| Editores de Evolución, Alertas, Entrega y Diagnóstico | Sin cambio visual. Evolución recibe las pautas (Braden, Caídas) como texto insertado |
| Asistente de alta y egreso | Parcial (CSS). El menú de la fila agrega «Alta corregida» y la epicrisis de enfermería |
| «Leer más» de Alertas y Entrega | La vista lo abre una vez y no dibuja la vuelta |
| Solicitud de examen | Se agrega «Imprimir selección» |

## 5. Superficies propias de la extensión

Centro HHR (barra y panel), Recetas e indicaciones, Laboratorio (Syslab y solicitud), Imágenes (solicitud, contraste, consentimiento), Conexiones, Ajustes, Entrega de turno al censo HHR (escribe en HHR y en Eloísa), lector «Ver evoluciones» y el popup. Su entrada está en [`arquitectura.md`](arquitectura.md).

## 6. Otros sistemas

| Sistema | Estado |
| --- | --- |
| Gestión de Camas (`hospitalizado.rayensalud.cl`) | Datos: captura camas, CUDYR y egresos, y muestra el indicador de conexión. La pantalla no se transforma |
| Syslab | Datos (puente) |
| Urgencia (`urgencia.saludenred.cl`) | Sin content script. HHR la abre y lee el DAU |
| `exalab` | Opcional, mediante `exalab-connect.html` |

## 7. Lo que queda por transformar

El orden sugerido pone primero lo que se usa a diario y lo que es barato porque se parece a lo ya hecho:

1. **Lista de otros profesionales**: tiene el mismo armazón que las otras dos listas (pestañas, filtro por nombre o RUN y por servicio). Falta leer sus columnas con un perfil que tenga pacientes asignados, y luego aplicarle la presentación de listas.
2. **Ejecución de cuidados**: enfermería la usa a diario y hoy solo recibe CSS. Puede seguir el lenguaje del Plan (grilla de horas).
3. **Alta**: es un proceso de tres pasos y hoy solo recibe CSS. Primero hay que leer el asistente completo en la página.
4. **Secciones con registros sin modelar** (Procedimientos, Interconsulta, Quirúrgica, Examen físico, Dispositivos, Balance): hay que leer su forma con registros y darles un lugar en la ronda.
5. **Editores nativos** (Evolución, Alertas, Entrega, Diagnóstico): campos y botones con el lenguaje de la ventana de planificación.
6. **Antecedentes**: falta leerla en una ficha que tenga contenido.
7. **Solicitudes de farmacia**: tres pestañas y cinco filtros; su tabla falta leerla con recetas pendientes. **Episodios cerrados** e **Informes** son buscadores por identificador y ganan poco con una presentación propia. **Gestión de Camas** sigue sin presentación.

**Para completar el mapa** falta lo que solo está dentro de una ficha o con otro perfil: Antecedentes con contenido, los tres pasos del Alta, las secciones de la última fila de la tabla 3 con registros, la tabla de la lista de otros profesionales y la de Solicitudes de farmacia. Se leen así: el responsable abre una ficha que los tenga, y la estructura se lee enmascarada, sin datos del paciente.
