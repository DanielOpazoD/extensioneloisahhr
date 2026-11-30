# Decisiones del responsable

Lo que el responsable pidió o eligió y que una prueba protege. Cada decisión tiene un identificador; la prueba que la
cuida lo cita en su mensaje, así quien la rompa (una persona o una IA) sabe qué está cambiando y por qué. Cambiar una
decisión requiere la indicación expresa del responsable: se actualiza aquí, en su prueba y en el CHANGELOG.

Para añadir una: el siguiente número libre, la fecha, la decisión en una frase, el motivo y dónde se prueba.

| ID | Fecha | Decisión | Motivo | Prueba |
| --- | --- | --- | --- | --- |
| DEC-001 | 27-11-2026 | Una alerta y una entrega de turno se leen enteras; «Leer más» de Eloísa se abre una vez. | Son textos cortos que se leen de una vez. | `capture-summary` |
| DEC-002 | 28-11-2026 | Con el ⋮ de Eloísa en la tarjeta de Evolución, sus otras herramientas (Enmendar, Ver enmendados, Imprimir) viven en ese menú. | Una sola fila de herramientas. | `fichaEvolutionAuthors.test.js` |
| DEC-003 | 28-11-2026 | En Órdenes de atención, toda columna salvo el profesional y las indicaciones va centrada. | Valores cortos de un vistazo. | `capture-summary` |
| DEC-004 | 29-11-2026 | En Indicaciones libres, la indicación es la columna más ancha y se lee entera. | Es lo que se lee. | `capture-summary` |
| DEC-005 | 29-11-2026 | En Órdenes de atención, «Indicaciones» conserva al menos el 40 % del ancho; «Acciones», los 5,5 rem de toda tabla. | Indicaciones legibles; un eje para las herramientas. | `capture-desktop-round`, `capture-summary` |
| DEC-006 | 29-11-2026 | El último ícono de cada fila cae en una misma vertical en todas las tablas del Resumen. | «El mismo eje alineado, no forzado». | `capture-summary` |
| DEC-007 | 29-11-2026 | Una sola forma de decir el tiempo: «hace 2 h», «hace 3 d»; «hoy · 09:12», «ayer · 21:40», con la fecha exacta al pasar el mouse. | Un mismo lenguaje. | `fichaReadingLabels.test.js`, `capture-summary` |
| DEC-008 | 29-11-2026 | Un estado es una etiqueta igual en toda tabla; solo lo que pide atención lleva color cálido. | Un mismo lenguaje. | `fichaReadingLabels.test.js`, `capture-summary` |
| DEC-009 | 29-11-2026 | En enfermería, la tarjeta «Valoración» se titula «Evolución». | Un mismo nombre en ambas fichas. | `capture-summary` |
| DEC-010 | 29-11-2026 | «Entrega de turno» de la lista de enfermería viene apagada; se activa en Ajustes. | Pedido del responsable. | `nursingHandoffPreference.test.js` |
| DEC-011 | 29-11-2026 | «Compacto» es más denso que «Equilibrado». | Es lo que distingue los modos. | `smoke-nursing-summary-density` |
| DEC-012 | 26-11-2026 | Un marcador de carga ocupa una línea, salvo donde la ronda guarda su lugar. | Muchas secciones llegan vacías: la página no debe encogerse. | `capture-loading` |
| DEC-013 | 29-11-2026 | Lo que se recuerda por persona (visitas, borradores, recordatorios, tarjetas plegadas) es de quien tiene la sesión de Eloísa, y solo en ese equipo. | Equipos compartidos. | `fichaMemory.test.js` |
| DEC-014 | 29-11-2026 | Un recordatorio se dice dentro de Eloísa, con la cama y el texto, nunca el nombre; sin notificaciones del sistema ni permiso nuevo. | Pantallas compartidas; no ampliar permisos. | `fichaMemory.test.js` |
| DEC-015 | 29-11-2026 | El título de una tarjeta con registros la pliega; es una parada del tabulador donde se ve. | Tarjetas largas en una línea. | `fichaMemory.test.js`, `capture-summary` |
| DEC-016 | 29-11-2026 | Un ícono solo mide 16 px; junto a palabras, 14 px; cada uno dice su nombre al pasar el mouse. | Un solo juego de íconos. | `fichaReadingLabels.test.js`, `capture-summary` |
| DEC-017 | 29-11-2026 | «Cómoda» agranda un punto la letra y el aire entre filas; nunca en «Eloísa original». | Pantallas que se leen de lejos. | `fichaTextSize.test.js`, `capture-summary` |
| DEC-018 | 29-11-2026 | La entrega de turno y Alertas se leen igual: la misma fila, «hace» al final junto a archivar, una marca junto al título (azul y ámbar) y un «+ Agregar» pequeño en la esquina superior derecha. | Coherencia entre dos tarjetas vecinas. | `fichaReadingLabels.test.js`, `capture-summary`, `capture-real-structure` |
| DEC-019 | 29-11-2026 | Solicitud de examen sigue los ejes de Indicaciones libres; su primera herramienta cae en la vertical de «suspender». En Indicaciones libres, una indicación empieza con mayúscula. | Tablas ordenadas. | `capture-summary` |
| DEC-020 | 29-11-2026 | El lector de evoluciones muestra los últimos 14 días, sin «Ver más antiguas». | Pedido del responsable. | `capture-evolution-reader` |
| DEC-021 | 29-11-2026 | Todo texto de la ficha usa un tamaño de la vista (11, 12, 13, 15, 16 px) y uno de sus dos pesos (400, 600). | Un mismo lenguaje tipográfico. | `capture-summary` |
| DEC-022 | 29-11-2026 | Una ficha llega sin saltos: en su primera carga, en escritorio, la ronda se muestra entera cuando queda quieta (200 ms sin cambios, sin marcadores de Eloísa; a lo más 2,5 s), con la forma del Resumen y un brillo suave mientras tanto. | Lo que ya se leía no debe moverse. | `fichaRoundLayout.test.js`, `capture-loading` |
| DEC-023 | 30-11-2026 | La tarjeta Evolución es una pila: la nota de Eloísa, la última de la otra profesión (médica en enfermería, de enfermería en la médica) y las anteriores, hasta llenar la altura de la entrega de turno más Alertas. | Aprovechar el espacio con lo de mayor valor clínico. | `fichaEvolutionStack.test.js`, `capture-evolution-reader` |
| DEC-024 | 30-11-2026 | Las valoraciones de caídas y Braden llevan un encabezado `#Escala-…` por variante, una línea `Fecha:` y líneas propias para el puntaje y el riesgo. | Identificar cada valoración y sus campos en Scores sin adivinar la hora de las notas que solo indican el día. | `clinicalChecklistFalls.test.js` |
| DEC-025 | 30-11-2026 | El resultado y los botones de la pauta se ven durante todo el formulario. Scores muestra filas completas y usa páginas cuando hay más de las que caben. | Leer e insertar la valoración en la misma pantalla. | `smoke-clinical-checklists`, `capture-evolution-reader` |
| DEC-026 | 30-11-2026 | Insertar una valoración abre la acción nativa de nota nueva y respeta un borrador que ya está abierto. | Cada pauta de Scores es una evolución dedicada. | `clinicalChecklistExtension.test.js`, `smoke-clinical-checklists` |
| DEC-027 | 30-11-2026 | La vista de la extensión oculta «Protocolo de investigación» en el editor de evolución y valoración. | Pedido del responsable. | `fichaDialogs.test.js`, `smoke-clinical-checklists` |
| DEC-028 | 30-11-2026 | Las pautas de Caídas y Braden configuran y escriben solo la fecha de valoración. | Usar el día de valoración al copiar o insertar la evolución. | `clinicalChecklistFalls.test.js`, `smoke-clinical-checklists` |
| DEC-029 | 30-11-2026 | Scores ajusta su altura a las filas visibles y marca «Reevaluar hoy» junto a la fecha cuando corresponde al día de Rapa Nui. | Distinguir la próxima valoración que toca en el día. | `capture-evolution-reader` |
| DEC-030 | 30-11-2026 | Las evoluciones médicas y de enfermería con una escala reconocida se muestran completas únicamente desde Instrumentos de evaluación. El resumen reúne sus valoraciones en una tabla. | Leer cada instrumento en su sección, incluso cuando su evolución incluye más texto. | `capture-evolution-reader` |
| DEC-031 | 30-11-2026 | Evolución conserva el encabezado horizontal al desplazarse y muestra la nota actual y las anteriores con el mismo formato de fila. | Mantener una lectura uniforme dentro de la misma tarjeta. | `fichaEvolutionStack.test.js`, `capture-evolution-reader` |
| DEC-032 | 30-11-2026 | Instrumentos de evaluación muestra el nombre y apellido del profesional. Oculta el bloque de formularios de nutrición aunque tenga registros y usa solo el encabezado de la sección para la tabla. | Pedido del responsable. | `capture-evolution-reader` |
| DEC-033 | 30-11-2026 | Instrumentos de evaluación ofrece «Aplicar» en la última columna y abre la variante exacta de la fila para el episodio activo. La nota original se consulta desde el nombre de la escala. | Aplicar la pauta desde su fila. | `capture-evolution-reader`, `smoke-clinical-checklists` |
| DEC-034 | 30-11-2026 | Las tablas de ancho completo del Resumen compacto alinean su primera columna de lectura con el nombre de los fármacos, incluidos los encabezados y las filas de Procedimientos. | La misma vertical de lectura en todas las tablas comparables. | `capture-summary` |
| DEC-035 | 30-11-2026 | Alta compacta muestra los rótulos encima de los campos, dos columnas cuando hay espacio y toda la línea para Evolución. La ventana de indicaciones de Alta comparte el aspecto de los campos. | Facilitar la lectura y la escritura de la ficha de alta. | `capture-other-views` |
| DEC-036 | 30-11-2026 | La etiqueta «Alta médica» de Gestión de cuidados empieza en el borde del nombre del paciente, también si ocupa dos líneas. | Leer el alta como parte de la misma fila. | `smoke-native-worklists` |
| DEC-037 | 30-11-2026 | En el Resumen compacto se retira el rótulo nativo «Evolución:» de la primera nota cuando la tarjeta ya la nombra. | Leer el encabezado una sola vez. | `capture-evolution-reader` |
| DEC-038 | 30-11-2026 | En Compacto, el lápiz del Resumen muestra las acciones nativas en una lista junto al botón. Centro HHR se oculta hasta que desaparece el fondo gris de Eloísa. | Leer y pulsar las acciones en una sola superficie. | `capture-evolution-reader` |
| DEC-039 | 30-11-2026 | El aviso del Resumen compacto pregunta «¿Confirmar los cambios?» y reúne los botones nativos «Descartar» y «Terminar» en una barra pequeña. | Distinguir las dos acciones sin tapar más de la ficha. | `capture-other-views` |
| DEC-040 | 30-11-2026 | «Confirmar firma» destaca todas las secciones modificadas junto a la fecha y hora. Las secciones sin cambios se cuentan y se pueden desplegar. «Volver» y «Firmar» siguen visibles. | Revisar qué se firma con un cuadro compacto. | `capture-other-views` |
| DEC-041 | 30-11-2026 | El cuadro «Confirmar firma» conserva el diseño compacto mientras Eloísa muestra «Firmando» y durante un reintento. | Distinguir el estado de la acción durante la espera. | `capture-other-views` |
| DEC-042 | 30-11-2026 | La firma muestra el nombre y el diagnóstico disponibles en la cabecera del mismo episodio. | Confirmar el contexto de lo que se firma. | `capture-other-views` |
