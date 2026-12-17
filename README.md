# Extensión Eloísa → HHR

Este repositorio es la fuente del código, las pruebas y las publicaciones de la extensión.
El MacBook Air y el Mac mini deben trabajar en ramas de este mismo repositorio. HHR consume
una revisión comprobada; su copia de la extensión es una dependencia, no otra línea de desarrollo.

[Mapa de arquitectura y contratos clínicos](docs/arquitectura.md) · [Mapa de Eloísa: qué está transformado y qué falta](docs/mapa-eloisa.md)

[Descargar la extensión (.zip)](https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/eloisa-hhr.zip) · [Guía ilustrada para instalar y actualizar en Chrome](docs/instalacion/README.md)

## Lectura de la ficha

**Escalas HHR** permite elegir directamente las escalas de lesiones por presión y de caídas para adultos o pediatría en el panel lateral de Evolución. Cada formulario conserva su propio borrador y verifica la edad en la fecha de valoración.
Los formularios vienen en la extensión. Volver conserva las respuestas durante la consulta del mismo episodio.
Puedes copiar el resultado o insertarlo en una evolución nueva y vacía. Revisa y guarda en Eloísa.

Al escribir una evolución, **Evoluciones** abre a la derecha las notas de los últimos 14 días del episodio.
Elige una profesión y una nota. Puedes copiar el texto completo o seleccionar un fragmento antes de copiar.
La copia incluye la fecha, la hora, la profesión y el autor disponibles. Pega y revisa el texto en el borrador.
Al leer una nota, ← va a la más reciente y → a la más antigua dentro del grupo, de una en una.
En el editor las flechas siguen moviendo el cursor.
«Lista» conserva tu lugar y «Resumen» devuelve los controles de laboratorio, signos vitales y TAC.

En Evolución abre «Mis plantillas» sobre el editor o escribe `/`. El selector ofrece solo tus textos, sin ejemplos preestablecidos. Haz clic en una plantilla para insertarla en el cursor o usa «Nueva plantilla». «Administrar» abre el texto seleccionado. Guarda los cambios con el botón o con ⌘S / Ctrl+S. El selector muestra el estado de sincronización. Desde allí vincula tu cuenta individual con «Vincular HHR» para guardarlos en Firebase. Sin vinculación se conservan únicamente en este equipo. Usa textos reutilizables sin información identificable.
La barra de plantillas de Eloísa queda oculta en el editor compacto cuando se reconoce. Las acciones de escalas y el guardado de Eloísa siguen disponibles.

En Laboratorio, «Seleccionar» permite marcar varios resultados del resumen. Revisa las fechas y los valores
antes de pulsar «Insertar». Puedes deshacer la inserción mientras el texto permanezca intacto.
El botón junto a «Mis plantillas» oculta o muestra el panel de consulta sin cerrar el borrador.
En Signos vitales, «Balance · 24 h» muestra los movimientos registrados en las 24 horas anteriores a la consulta.
Si faltan ingresos o egresos, el saldo queda sin calcular. «Dispositivos» muestra la fecha de instalación
de los dispositivos sin retiro registrado. Ambas consultas se hacen al abrirlas.
Cuando Eloísa ofrece las acciones, «Agregar dispositivo» abre su formulario y «Editar o retirar» muestra la tabla nativa para elegir la fila. Se minimiza la evolución. Confirma cada cambio en Eloísa y restaura la evolución para continuar. Al volver a abrir Dispositivos se consulta de nuevo el episodio.

La extensión intenta conservar el borrador local de la evolución durante 24 horas para el mismo profesional
y episodio. Si al volver abres el editor vacío, elige «Recuperar borrador» y revisa el texto antes de guardar.
Un cierre brusco puede impedir que se respalden los últimos cambios.


En **Centro HHR → Ajustes → Velocidad de Eloísa**, «Experiencia de esta pestaña» muestra una foto al abrir el panel.
La navegación mide hasta liberar la transición y las firmas hasta la respuesta. Ninguna mide la carga de todas las secciones.
Cada acción conserva en memoria hasta 100 muestras cerradas y muestra la espera activa por separado.
Solo las completas entran en la mediana y el percentil 95 (P95, desde 20 completas).
Una completa es inusual si dura al menos un segundo y supera el P95 previo de su grupo por más de 500 ms o la mitad del P95, lo que sea mayor.
Un retorno tardío indica que al menos una lectura agotó la espera sin red antes de reconectar.
Los avisos despejados cuentan secciones que ya no muestran la espera y no confirman un guardado.
Los contadores se reinician al recargar y no se incluyen en los informes para copiar. No hay recargas ni intentos extra por estas señales.


La vista Compacto usa un fondo gris verdoso y bordes finos en el Resumen. Las tablas de tratamiento comparten una banda de encabezados y separadores. Los formularios de Evolución y Alta siguen los márgenes y el pie de acciones de «Confirmar firma».

En escritorio, la ronda de Evolución clínica, Signos vitales, Entrega de turno y Alertas comparte un marco cuando hay espacio. Las notas largas se leen en una columna acotada y los encabezados de Fármacos y Procedimientos acompañan el desplazamiento bajo las pestañas. Una sombra indica contenido pendiente en Evolución, Alertas y el detalle de «Confirmar firma». «Tratamiento sin validar» se sitúa junto a su botón cuando hay espacio.

En el Resumen compacto de escritorio las pestañas de profesión comparten una fila con los botones de ampliar y de menú. El botón del lápiz del Resumen compacto reúne las acciones de Eloísa en una lista de filas pulsables. Centro HHR vuelve a la vista al terminar de cerrarse el fondo gris del menú.

En Compacto, «Cambios pendientes» reúne «Descartar cambios» y «Revisar firma» al pie del Resumen. «Confirmar firma» mantiene a la vista el paciente, el diagnóstico y las secciones revisadas mientras Eloísa firma. Las secciones sin cambios se muestran al desplegar su contador. «Volver» devuelve el foco a «Revisar firma». Si Eloísa rechaza la firma, el texto escrito sigue disponible desde «Recuperar borrador» en Evolución o Valoración.

En Alta compacta, el paso activo queda marcado y las etiquetas se leen encima de sus campos. Tratamiento aprovecha dos columnas cuando hay espacio y deja todo el ancho a Evolución. La receta de alta y su ventana de indicaciones usan los mismos tamaños y espaciados del resto de la ficha. En Gestión de cuidados, el borde de «Alta médica» empieza donde comienza el nombre del paciente.

En el Resumen compacto de escritorio, «Evolución clínica» ocupa un panel alto debajo de Diagnóstico. Con 1152 px o más de ancho, los signos vitales se sitúan en el centro y las observaciones de entrega y alertas a la derecha. En ventanas más estrechas, los signos vuelven debajo de la evolución. El examen físico de enfermería, si existe, sigue a los signos. Al abrir la ficha, los exámenes físicos y la solicitud de examen empiezan plegados. Pulsa el título con el ratón, Intro o Espacio para ver o recoger cada tabla. Las secciones sin registros o sin permiso permanecen agrupadas en «Sin datos».

En Laboratorio, bajo Signos vitales, la consulta por episodio considera desde el comienzo del séptimo día previo al ingreso, en horario de Rapa Nui. Sin fecha de ingreso verificable se avisa antes de consultar. El icono de actualización sincroniza con Syslab hasta 48 informes validados por episodio. El de ajustes permite seleccionar hasta diez exámenes para el equipo. La selección inicial incluye HCO₃ y Cl cuando están informados. Se mantienen las selecciones guardadas por episodio. El resumen omite Uremia y solo presenta BUN si está informado. Al pulsar cada valor se ven la unidad, la fecha y la hora de la última medición. Los corchetes indican el mínimo y el máximo de la serie numérica. El gráfico muestra los valores junto a los puntos. Si dos etiquetas se solapan, conserva la más reciente. Con el puntero, el dedo o las flechas se consultan todas las mediciones. «Historial» muestra todas las filas, incluidos los límites y los resultados sin valor numérico.

Al escribir una Evolución o Valoración en el Resumen compacto, el formulario de Eloísa ocupa la columna de Evolución y crece hasta el pie de la ventana. Laboratorio, Signos vitales e Imágenes comparten un panel de la misma altura a la derecha. En pantallas estrechas se sitúa debajo. «Copiar» en Laboratorio permite elegir variables o días. «Informes PDF», «Configurar» y «Sincronizar» mantienen sus funciones. Signos vitales muestra el control más reciente. Haz clic en la fecha para elegir otro control del episodio. La consulta inicial cubre 14 días y se puede ampliar a 60 y 365 desde el mismo menú. «Último valor de cada signo» reúne las mediciones visibles del resumen, aunque provengan de distintos controles. Selecciona mediciones y pulsa «Copiar» junto a Signos vitales. «Vista previa» muestra el texto agrupado por fecha y hora de Rapa Nui, por ejemplo «SV (15-04-2026, 08:15): PA 118/72 · FC 78». Si el resumen no trae una fecha individual, se contrasta el valor con el último del mismo signo en el historial del episodio. La hora de la cabecera solo sirve para el grupo más reciente. Si falta respaldo, la fecha figura sin confirmar también en la copia. El contador y la ayuda de longitud mínima se ocultan en el editor, que conserva las validaciones de Eloísa. Si los valores cambian antes de copiar, revisa la nueva vista previa. Tras copiar, el cursor vuelve a la nota. Usa ⌘V o Ctrl+V para pegar. Escape cierra primero la consulta abierta. Al minimizar, Laboratorio vuelve a Signos vitales. Si falla la consulta, «Reintentar» vuelve a leer los resultados guardados sin sincronizar con Syslab. Eloísa conserva el control de la edición y el guardado.

En «Imágenes · TAC» se carga la lista de estudios de MMRAD al abrir el editor, desde siete días antes del ingreso. Desplaza la lista y elige un estudio para leer su informe junto al borrador. El selector permite cambiar de estudio. Pulsa Escape para volver a la lista. Solo se pide el contenido del estudio elegido. Se requiere equipo vinculado, permiso de Radiología y RUN verificable. Se puede copiar el informe o sus conclusiones y abrir el PDF original para imprimirlo en la misma pestaña. Si solo hay PDF, «Leer texto del PDF» recupera el texto seleccionable para revisarlo antes de copiar. No se realiza OCR ni se guarda el informe en la extensión.

En «Signos vitales → Promedios» se consulta a demanda el historial del episodio de los últimos 14 días. Se seleccionan inicialmente los últimos siete días de calendario hasta la hora de consulta en Rapa Nui. Ajusta Desde y Hasta para cambiar el intervalo. El promedio aritmético, el rango y N se calculan por variable. El detalle diario muestra promedio y cantidad. La PAM registrada tiene prioridad. Cuando falta, solo se estima a partir de una presión completa del mismo control y se indica cuántas estimaciones se usaron. Se redondea al presentar el resultado.

El desglose de HGT solo incluye controles de Signos vitales identificados como HGT, hemoglucotest o glicemia capilar. Puedes cambiar las horas de inicio de mañana, tarde y noche (06:00, 12:00 y 20:00). El inicio se incluye y el final pertenece a la franja siguiente. «Copiar» copia el resumen con los límites del intervalo. Las mediciones sin hora verificable, con signos de desigualdad o con unidades incompatibles quedan fuera del cálculo.

Con Evolución abierta, pulsa «Copiar» en Laboratorio. En «Por variable», marca los exámenes en el orden deseado. Cada línea muestra los valores del más antiguo al más reciente, separados por ` > `. En «Por día» se preselecciona el último día disponible. Marca uno o varios días para obtener un párrafo por informe, con fecha y hora si está informada. PCR y troponina conservan su unidad. PMN se muestra con % cuando existe un porcentaje informado de PMN o neutrófilos. Los segmentados aislados no se convierten a PMN. PCR y bicarbonato se redondean en la presentación, conservando la precisión de origen para calcular la tendencia. Las plaquetas informadas en miles por microlitro se muestran como recuento por microlitro. Las determinaciones equivalentes de Creat de Bioquímica y del panel MDRD se agrupan por unidad y se deduplican dentro de cada informe. Los PDF originales se conservan. Revisa la vista previa y pulsa «Copiar». El texto no incluye identificadores. Se usan los resultados ya sincronizados del episodio, incluso si no están entre los diez visibles. La elección de copia se descarta al cerrar y no modifica la selección del equipo.

En cada sincronización del Resumen se comprueba la sesión y la red de Syslab sin consultar pacientes. Si no se confirma el acceso local en 4,5 segundos, el equipo vinculado usa el puente de laboratorio de HHR y la cola del Mac mini. Se conserva el acceso individual del profesional de Eloísa. La clave del puente y los enlaces cifrados permanecen en el servidor. Si cambia la ficha o el profesional, se descarta la respuesta. Si la cola sigue ocupada tras tres minutos, vuelve a pulsar sincronizar. Una consulta local sin resultados o con identidad dudosa se detiene. Al recuperar la conexión local, esta vuelve a tener prioridad en la siguiente sincronización.

«Exámenes realizados» y los PDF usan la misma comprobación al abrir la lista y al elegir cada documento. Si falta el acceso local se usa el puente del Mac mini con la vinculación vigente del profesional. Al cambiar de red, la extensión exige que coincidan paciente, episodio, número, fecha y hora de la orden. Las búsquedas vencen a los 15 minutos. Vuelve a abrir la lista si la orden cambió o la búsqueda caducó.

En Centro HHR → Laboratorio → Resultados, «Syslab · Puente HHR» indica que puedes filtrar los informes y abrir sus PDF por el puente. Para usar «Analizar» sobre una selección, pulsa «Actualizar» al recuperar el acceso local.

El icono de portapapeles abre «Exámenes realizados» y consulta los informes de Syslab desde siete días antes del ingreso. El visor de Syslab devuelve hasta 100 informes, incluidos los que no aportan valores al resumen. Se puede filtrar por fecha, nombre o abreviatura. El listado no muestra el número de episodio. «PDF» verifica el informe, lo presenta sobre la ficha y abre la impresión de Chrome en la misma pestaña. Al cerrar el visor se conserva la búsqueda. Se necesita el visor de PDF de Chrome habilitado. Las abreviaturas solo se aplican a las etiquetas del listado.

En «Exámenes visibles» se puede buscar por grupo, nombre o abreviatura. El panel y su selector omiten baciliformes, basófilos, blastos, CO₂ total, CHCM, HCM, juveniles, mielocitos, monocitos, promielocitos, RDW, recuento de hematíes, sO2c y VCM. El visor completo y los datos del episodio conservan los resultados originales.

Al disponer de evoluciones recientes, el encabezado queda fijo al recorrer las notas. «Recientes» reúne una selección de los distintos equipos. «Enfermería», «Medicina» y «Otros» filtran las evoluciones disponibles de los últimos 14 días sin otra consulta. Las flechas del teclado cambian de pestaña. Cada día de Rapa Nui agrupa las notas con su profesión, hora y autor. El icono de expansión abre «Ver evoluciones» para consultar más fechas. El «+» abre una evolución nueva.

«Mostrar suspendidos» usa un ojo abierto cuando se muestran y tachado cuando están ocultos, y las herramientas de cada fila se aclaran hasta que la fila se apunta. Los botones del Resumen («Imprimir», «Validar tratamiento», «Filtrar», «Agregar») comparten un solo aspecto: una línea alrededor de sus palabras, sin relleno. El estado de un diagnóstico, de un procedimiento o de una orden de examen se lee como texto; su caja y su flecha aparecen al apuntar la fila. Mientras la ficha carga, la ronda ya está armada con un marcador por apartado, cada uno en el lugar y con el espacio de lo que lo reemplaza, y lo que Eloísa dibuja toma la forma de la vista en el mismo cuadro en que se pinta. Las indicaciones largas se despliegan dentro de su celda. En las tablas de ancho completo, los encabezados y el texto de la primera columna de lectura empiezan en la misma vertical que el nombre de los fármacos. La línea de enlaces de sección de Eloísa no se muestra con la ronda. El botón de tres puntos «Informes del día» queda después de la última pestaña. «Resumen diario del paciente» abre el selector de fecha y su botón de impresión. «Imprimir indicaciones del día» abre la impresión de las indicaciones vigentes. Cada profesional se lee con su primer nombre y su primer apellido, y la firma de Diagnóstico no lleva hora. Balance Hídrico sin registros es una línea, con su filtro tras un icono. La impresión de Evolución está en su tarjeta y «Imprimir recetón» está en Fármacos. Los signos vitales se leen sobre la tarjeta, sin cajas. Todos los iconos comparten un mismo trazo de contorno, y la barra de Centro HHR va en la línea de pestañas sin sombra. Alta y Ejecución de cuidados usan el mismo estilo que el Resumen. El nombre del paciente en la barra verde abre la lista de hospitalizados para cambiar de paciente. La flecha junto al nombre abre los datos generales, de contacto y de hospitalización, con las etiquetas y sus valores alineados. La barra no repite el diagnóstico, la PAM se lee entera, las alertas firman con nombre y apellido sin cargo y Alertas muestra «Gestión de visitas». Las confirmaciones de Eloísa y de la extensión se leen con un solo estilo, simple y sin mayúsculas. Reposo sin indicación se lee bajo «Sin datos» y la impresión de la evolución va en su tarjeta. Las listas de trabajo y Centro HHR usan las mismas tintas, tamaños y botones que la ficha. Plan de tratamiento se ve igual en ambas fichas, también con la columna de selección de la ficha de Gestión de cuidados. Plan de tratamiento e Historial usan los mismos iconos, botón, tintas y tamaños que el Resumen, y un signo vital fuera de rango se lee en un rojo de alarma legible. Una firma que repite la de Evolución o la de la tarjeta anterior se dice una sola vez, igual que la antigüedad común de los signos vitales. [Ver las capturas de escritorio](docs/visual/resumen-escritorio/README.md) · [Guía visual](docs/guia-visual.html)

En la columna derecha, «Agregar», junto al título de Observaciones de entrega, y «Agregar alerta» abren el campo de Eloísa. Si ya hay texto, el campo queda visible. En las tablas de tratamiento, una línea acompaña la fila que se recorre con el teclado o el puntero.

El emblema blanco de Hanga Roa abre el menú lateral de Rayen. El botón de cuatro cuadrados de la derecha abre el Centro HHR.

La barra verde muestra la edad abreviada junto al nombre y el código bajo «Cama». El detalle del paciente empieza con su identidad, el diagnóstico y la ubicación. Los teléfonos figuran en Contacto. En **Centro HHR → Ajustes → Velocidad de Eloísa** se puede ver la medición de la pestaña y copiar el resumen de la última hora.

En **Centro HHR → Ajustes → Vista de la ficha clínica** se elige entre Eloísa original (Desactivado), Compacto (Modo 1, predeterminado), Equilibrado (Modo 2, presentación de la 0.48.179) y Lectura (Modo 3, valores mayores y más interlineado). Chrome recuerda la elección en ese perfil y la aplica a sus pestañas de Eloísa. La densidad del cuadro Centro HHR se ajusta por separado. [Comparar los cuatro modos en la misma ficha de prueba](docs/visual/temas/README.md)

En **Compacto**, el Historial se lee como una línea de tiempo: una superficie por día, la hora de cada evento en una columna al margen y un filete lateral en las evoluciones. [Ver el Historial compacto](docs/visual/historial/README.md)

En **Compacto**, cada tarjeta de Plan de tratamiento reúne en una línea su título, su interruptor y sus herramientas con nombre, y cada indicación ocupa una fila tan alta como su texto. Las horas y los iconos de estado conservan el ancho, el dibujo y el color de Eloísa. [Ver el Plan de tratamiento compacto](docs/visual/plan-tratamiento/README.md) · [Guía de estilo y de trabajo de las vistas de la ficha](docs/estilo-ficha.md) · [Estructura observada en Eloísa](docs/estructura-eloisa.md)

En **Compacto**, cambiar de pestaña en la ficha se lee como una sola página: la vista anterior queda hasta que la nueva está lista y la nueva entra con un fundido breve; la barra verde, las pestañas y Centro HHR no se mueven. En **Compacto**, la nota aparece primero en una pantalla angosta. Entre 600 y 1099 px (un notebook chico o una tablet) el Resumen es una sola columna con el orden de escritorio: Diagnóstico, Evolución, Observaciones de entrega, Alertas, Signos vitales, Reposo y Régimen, y al final lo que no tiene datos. La fecha estimada de alta se oculta en esta vista. «Ver evoluciones» abre, sobre el Resumen, las evoluciones del episodio de todas las profesiones: médicas, de enfermería, de kinesiología y las demás, de la más reciente a la más antigua, con su autor, su día y su hora de Rapa Nui. Una línea de profesiones deja ver solo las de una. Se leen los últimos 14 días y «Ver más antiguas» amplía a 60 días y a un año. La extensión las lee del historial de Eloísa con la sesión del profesional, solo para mostrarlas: no guarda ni envía nada. «Ver en Historial» lleva a las notas del Historial, donde se puede elegir «Todos» o un profesional, como antes. La última actualización muestra fecha, hora al minuto y nombre. «Agregar a entrega» y «Agregar alerta» identifican el destino al escribir. Junto a «No reanimación», activar «Gestión de visitas» abre y enfoca «Observación de visita». El reloj de Signos vitales, rotulado «Historial» en escritorio, abre el historial de mediciones.

En Resumen, las tarjetas se ajustan a su contenido y Evolución aprovecha el ancho de la fila cuando los apartados comparten una cuadrícula. Si hay espacio junto a Reposo y Régimen, el Resumen compacto cuenta por separado las secciones sin registros y sin permiso. Pulsa los recuentos para ver los nombres y acceder a los filtros. Cuando comparten fila con Signos vitales, los nombres se muestran directamente bajo «Sin datos». Balance Hídrico conserva su tarjeta, porque su filtro permite buscar otro período. Procedimientos, Solicitud interconsulta, Solicitud de examen y Solicitudes de intervención quirúrgica con registros se leen como las demás tablas. Una evolución larga se desplaza dentro de su tarjeta, también con el teclado. Diagnóstico, signos vitales, reposo y régimen usan menos relleno. Fármacos e indicaciones libres conservan el tamaño del texto y compactan las filas. Cuando Alertas y Evolución comparten una fila, Evolución recibe más ancho. Los apartados con un único dato breve comparten línea con su título. Las tablas usan todo el ancho y las cabeceras de fármacos pueden mostrar el número de filas visibles y la acción de impresión. En Historial, una fecha acompaña el recorrido y los eventos con hora, categoría y profesional reconocibles reúnen esos datos en una cabecera que se adapta a la pantalla.

El modo compacto se activa en los resúmenes médico y de enfermería, incluso si la barra solo ofrece «Valoración». Las tarjetas nativas de signos vitales se distribuyen según el ancho disponible y conservan colores, datos secundarios, tiempos, observaciones y acceso al historial. Una alerta breve puede compartir línea con su título encima de Evolución. Las notas consecutivas se distinguen por su autor, rol, hora y un separador fino. En las tablas de indicaciones, la hora y las acciones dejan más ancho a la prescripción. En Signos vitales, la franja muestra las mediciones reconocidas con las unidades y horas de origen: cada una con su nombre, debajo su valor al comienzo y bajo el valor lo que lo detalla (la PAM, entera, o la hora). Los números de la vista usan cifras de ancho fijo, así que se leen en columna. «Ver registros» abre la tabla completa. Si la fuente no permite asignar inequívocamente los valores a sus horas, queda visible la tabla original.

En el modo compacto, cada medición muestra la etiqueta encima del valor. Se usan PA, FC, FR, SatO₂, T° ax. y HGT. Al pasar el cursor se ve el nombre completo. La PAM y la antigüedad tienen menor tamaño. [Ver los signos vitales en escritorio](docs/visual/resumen-escritorio/0.48.186/despues/1280-expandida.png)

[Comparación visual del Resumen de enfermería en escritorio y pantalla estrecha](docs/visual/compactacion/README.md)

## Pautas en Evolución

En «Acciones de evolución», «Continuar pauta» recupera las respuestas al cerrar y abrir el formulario en la misma ficha y pestaña. La estrella junto al selector fija o quita la pauta favorita del profesional en ese perfil de Chrome. «Guardar» inserta la pauta confirmada por HHR y deja el cursor al final de la evolución para continuar escribiendo. La firma se realiza en Eloísa.

«Acciones de evolución → Braden» abre la pauta incluida en la extensión. En la fecha de valoración, desde los 30 días y hasta antes de los 15 años corresponde Braden Q, y desde los 15 años corresponde Braden adulto. La extensión comprueba la ficha y prepara una evolución dedicada que empieza con `Escala riesgo de lesiones por presión en Pediatría (Braden Q)` o `Escala riesgo de lesiones por presión en Adultos (Braden)`. «Insertar en evolución» abre la acción nativa para una nota nueva o usa el editor vacío que ya esté abierto. Si ya se está escribiendo otro borrador, la pauta espera en su formulario. Revisa y guarda el texto con los controles de Eloísa.

«Acciones de evolución» incluye «Caídas en adultos» y «Caídas pediátricas». Las pautas de HHR suman los factores de los formularios institucionales y clasifican el puntaje en riesgo bajo (0–3), medio (4–7) o alto (8 o más). La pauta adulta aplica desde los 15 años y calcula el factor de edad con los datos de la ficha. La pauta pediátrica aplica desde el nacimiento hasta antes de los 15 años y permite marcar los antecedentes que correspondan. La nota empieza con `Escala riesgo de caídas en Adultos (Downton)` o `Escala riesgo de caídas en Pediatría` y se guarda con los controles de Eloísa.

La primera línea identifica la escala. Se mantienen los encabezados antiguos con `#` en el lector de la ficha y en la lista de cuidados. La referencia de prevención pediátrica se puede consultar al completar la escala. Las medidas solo se transcriben si el profesional las escribe.

Las notas nuevas llevan la fecha de valoración de Rapa Nui en una línea `Fecha: DD-MM-AAAA`. Tras el detalle de las respuestas, `Puntaje:` muestra el total y el máximo. El riesgo aparece en su propia línea, por ejemplo `Riesgo de caídas según escala: Alto`. Scores sigue leyendo las notas guardadas con hora.

En «Instrumentos de evaluación» aparecen las valoraciones válidas de Braden y Caídas encontradas en las evoluciones médicas y de enfermería del episodio de los últimos 14 días. La tabla ordena las filas por fecha de valoración y muestra el nombre y apellido del profesional. Los formularios de nutrición quedan ocultos en esta sección. Una evolución que contiene una escala reconocida se omite por completo de «Evoluciones», incluso si incluye texto clínico. La última columna tiene un botón «Aplicar» que abre la pauta de esa fila para el episodio activo. El nombre de la escala abre la nota original con sus observaciones. Desde ese detalle, «Volver a Scores» abre la lista paginada de valoraciones. Para calcular la próxima valoración se suman los días que corresponden al riesgo a la fecha de Rapa Nui registrada en la nota. «Reevaluar hoy» identifica las valoraciones programadas para el día de Rapa Nui. Para Caídas se aplica la frecuencia del protocolo HHR GCL 2.2, página 5 (cada día, cada 3 días o cada 7 días).

## Escalas en Gestión de cuidados

En «Pacientes hospitalizados», pulsa «Escalas» para mostrar la columna «Reevaluación» en las filas visibles. Caídas y LPP (Braden) muestran la próxima fecha según la pauta vigente. «Hoy» y «Venció» destacan lo pendiente. «Verificar» indica una lectura incompleta. Cada episodio cuenta una vez por escala. «Registradas hoy» indica cuántas tienen una valoración válida de hoy en Rapa Nui. «Al día» incluye las que siguen vigentes desde días anteriores. Es una revisión del listado visible. Medicina y Enfermería requieren el permiso de Eloísa para ver instrumentos de evaluación. «Sin registro» indica que la lectura de los últimos 14 días se completó sin encontrar la escala. «Sin permiso», «Revisar sesión» y «Error de conexión» identifican problemas de acceso. Si tenías Escalas abierto, al volver de la ficha en la misma pestaña se vuelven a consultar las fechas de las filas visibles, empezando por el episodio visitado. Si aparece «Verificar», abre la ficha o pulsa «Actualizar». La revisión se borra al ocultar la pestaña o cinco minutos después de completarla.

Pulsa el estado para ir a «Escalas» en la ficha de enfermería. Elige «Braden» o «Caídas» incluso si es la primera aplicación. Si se solicita, activa las pautas clínicas. Completa la pauta, insértala en la evolución y revisa y guarda en Eloísa. Despliega el resultado para ver la evolución del puntaje por instrumento y pulsa una barra para abrir la nota original. «Dispositivos» lleva a la sección de la ficha cuando está disponible.

## Preparar un cambio

Usa Node 22.22 y `npm ci`. Crea una rama desde `main`, realiza el cambio y guarda un commit.
Después ejecuta `npm run prepare:publication`: incorpora la base actual y prepara el siguiente
número en el manifiesto y los dos lectores. No guarda ni descarta ediciones pendientes.
El número, los lectores y el lockfile se actualizan juntos. Completa la entrada correspondiente
de `CHANGELOG.md`, guarda el cambio, abre una PR y espera las comprobaciones.

La versión numérica es provisional mientras vive en una rama. Cada paquete añade una huella
SHA-256 de su contenido; dos paquetes distintos no se consideran iguales por compartir número.
Al publicar, la versión debe superar la base y conservar su historia. Un conflicto necesita
resolución y nuevas pruebas; no se mezclan ZIP a ciegas.

## Comprobar y empaquetar

- `npm test`: pruebas aisladas de los módulos de la extensión, sin pacientes reales.
- `npm run check:release`: dependencias, permisos, sintaxis y funciones obligatorias.
- `npm run test:runtime`: ZIP real en Chromium con fuentes sintéticas.
- `npm run test:dau`: acceso nativo al DAU con un portal simulado.
- `npm run build`: ZIP y `release.json`, con huella, checksum, notas y commit de origen.

Las pruebas de integración con la aplicación HHR permanecen en su propio repositorio.
`contracts/` conserva la versión del protocolo y la CSP de HHR usada para probar el acceso
nativo de DAU; HHR verifica además su configuración actual.
La huella identifica una compilación; tras editar una carpeta descomprimida hay que volver
a empaquetar y recargar Chrome. Una carpeta fuente sin empaquetar no afirma una identidad.

### Pruebas de GitHub Actions en OrbStack

Con OrbStack abierto, ejecuta `bash scripts/test-orbstack.sh` desde el repositorio.
El comando prueba el commit local `HEAD` con Ubuntu 24.04 (x86-64), el Node de
`.nvmrc` y el Chromium de Playwright fijado por `package-lock.json`. Usa
`origin/main` local para comprobar la versión. La imagen reutiliza el Chromium
instalado mientras se mantenga la versión de Playwright. Cada ejecución usa un
contenedor sin acceso a la red, con datos sintéticos.

El comando ejecuta en paralelo las comprobaciones unitarias, las pruebas de la
extensión empaquetada en Chromium y las capturas de la CI. El ZIP, las capturas y
los registros de las pruebas quedan bajo `dist/orbstack/`.
Para ejecutar una parte, pasa el comando al final, por ejemplo
`bash scripts/test-orbstack.sh npm run test:runtime`.

La medición de Scores usa 20, 200 y 1.000 notas ficticias y guarda las muestras,
la mediana y el percentil 95. Cada volumen tiene 3 aperturas de calentamiento y
30 mediciones. El historial se entrega desde memoria y se mide su preparación
por separado de los clics en Evoluciones y Scores.

```bash
bash scripts/test-orbstack.sh bash -c 'node scripts/bench-scores.mjs WORKTREE "$RUNNER_TEMP/scores-benchmark.json"'
```

### Entrega de turno con equipo registrado

El ZIP publicado abre HHR Hospitalizados para registrar el equipo una sola vez.
Confirma con tu cuenta individual habilitada de enfermería o con tu cuenta
administradora institucional. Después usa Eloísa en el mismo perfil de Chrome.
La entrega solo confirma el guardado al recibir respuesta de HHR. «Desconectar»
revoca la llave del equipo.

Guarda y verifica las entregas abiertas antes de reemplazar o recargar la
extensión. Esta versión usa una identidad fija en Chrome. Si vienes del ZIP
estándar anterior, guarda una copia de esa carpeta hasta verificar el acceso
con la versión nueva y desactiva la copia anterior en `chrome://extensions`.

`node scripts/build-handoff-device-pilot.mjs` genera un ZIP aislado con
`HHR_HANDOFF_TEST_ORIGIN`, `HHR_HANDOFF_TEST_ENDPOINT` y
`HHR_HANDOFF_TEST_PUBLIC_KEY` propios del entorno de pruebas. Usa un backend
con datos sintéticos y una identidad de Chrome distinta de la publicada.

## Controles de la interfaz

Gestión de cuidados reúne ingresos, pacientes con novedad y pacientes sin novedad en «Pacientes hospitalizados», y mantiene «Egresos» aparte. La tabla de carga sigue visible hasta que responden las tres fuentes. Si un episodio aparece en varias listas se presenta una vez, con preferencia por la fila con novedad. Ambas vistas y las cuatro subsecciones de Lista de trabajo médico muestran los resultados filtrados en tablas compactas. En cada fila, «Imprimir» reúne dos iconos para el informe vigente de indicaciones y la receta completa del episodio. Sustituye GES y, en interconsultas, queda junto a «Paciente». El buscador, el filtro nativo y la impresión comparten la barra compacta de pestañas. Las listas alinean el RUN, el pasaporte y el número de identificación con el inicio del nombre. El RUN usa guion y se copia con un clic. Se omiten las líneas de género y nombre social y el encabezado Acciones. Se ocultan los rótulos de resultados y el icono «Familiar esperando por información». En interconsultas sigue visible el servicio de cada grupo. La tabla mantiene la densidad al abrir el panel lateral de Rayen, desplegar un menú o completar el CUDYR.

El encabezado de la tabla queda visible durante el desplazamiento. En Gestión de cuidados, el icono de novedad abre una vista breve cuando la publicación se puede identificar en Eloísa. El enlace abre el Historial y resalta la tarjeta cuando coincide una sola publicación médica de esa fecha y hora.

Al volver de una ficha a su lista, se recuperan la subsección y la búsqueda de esa pestaña.
Si el episodio sigue en los resultados, su fila recupera el foco y queda marcada unos segundos,
incluso después de un traslado de cama.

En el menú lateral y en Ajustes de Centro HHR, «Favoritos» reúne los accesos fijos a SysLab, MMRAD y Gmail. Los iconos se incluyen en el paquete a partir de los favicons de los tres sitios y los enlaces se abren en otra pestaña.

En el menú lateral, «Un día como hoy» reúne las conmemoraciones de Efemerides.cl, hasta tres hechos históricos destacados por Wikipedia en español y hasta ocho nacimientos ordenados por visitas recientes. Cada hecho y nacimiento enlaza a su artículo. La lista de nacimientos muestra tres al abrirse y permite desplegar el resto.

La lista de trabajo médico y la de Gestión de cuidados se leen igual: el nombre del paciente en una línea, su RUN debajo y «Nuevo» como una etiqueta pequeña tras el nombre. En la lista médica la columna Paciente toma el ancho de un nombre completo en lugar del que le deja Eloísa. [Ver las capturas](docs/visual/listas-de-trabajo/README.md)

La ubicación muestra servicio y cama. Las filas se ordenan por cama desde R1–R4 y NEO1–NEO2 hasta H1C1–H6C2. Las ubicaciones adicionales siguen a las camas de sala y las de urgencias cierran la lista. En interconsultas se aplica el orden dentro de cada servicio. La fila se resalta al pasar el cursor o enfocar sus controles. En Gestión de cuidados, el lápiz junto al nombre abre «Modificación del paciente» en Gestión de Camas. El lápiz reutiliza la pestaña de Camas del profesional, incluso en otra ventana. Si hace falta iniciar sesión, se usa el acceso oficial de Camas. El editor comprueba profesional, establecimiento, episodio, paciente y disponibilidad de la acción nativa. El profesional revisa los datos y decide si guardar.

Las recetas y las indicaciones se abren desde Centro HHR; la extensión no agrega iconos
junto a «Validar tratamiento». El selector Estándar/Compacta está sobre el contenido
desplazable, tanto para un paciente como para el censo.

En Ajustes de Centro HHR, «Descargar ZIP» descarga la última versión publicada.

Chrome no actualiza sola una extensión cargada desde una carpeta. Cuando hay una versión publicada posterior a la instalada, la barra de Centro HHR muestra un icono de descarga («Actualizar extensión») y Ajustes dice cuál tienes, cuál está publicada y cómo cambiarla. Con la barra contraída, el aviso es un punto ámbar sobre el logo. Para saberlo, mientras hay una ficha abierta la extensión pregunta a GitHub cuál es la última versión publicada, como mucho una vez por hora, así que una versión nueva se avisa a más tardar unas dos horas después de publicada. Es una petición pública y fija, sin credenciales ni datos de la página o de la sesión; GitHub recibe, como en cualquier visita, la dirección de red del hospital y el identificador de la extensión. Si GitHub no responde se conserva la última respuesta y se vuelve a preguntar pasada una hora; sin ninguna respuesta previa no se muestra aviso. La barra y Ajustes comparan números de versión; el menú del icono naranjo comprueba además el paquete.

En el Mac con la extensión ya cargada desde `~/Documents/Extensión HHR Hospitalizados`,
ejecuta `npm run sync:installed` con Node 22 y GitHub CLI autenticado. Descarga el ZIP de la
última publicación estable, comprueba su procedencia y conserva una copia de la versión anterior
junto a la carpeta. Si detecta ediciones locales, se detiene. Cuando termine, usa **Actualizar**
en `chrome://extensions` y recarga las pestañas de Rayen tras guardar el trabajo pendiente.


Centro HHR se abre por defecto como un cuadro de diálogo centrado. Al actualizar esta
versión se restablece esa apertura; después puedes elegir y guardar el panel lateral.
En pantallas amplias, el botón de acoplar deja espacio para la ficha al lado derecho.
El borde permite ajustar su ancho con el mouse o las flechas del teclado. La cabecera
reúne el módulo activo, sus pestañas y sus acciones. «Vista» permite ajustar la densidad,
acoplar o desacoplar el panel y ampliar el cuadro. Minimizar conserva el formulario;
cerrar libera el espacio de la página. En Inicio, «Abrir recetas»,
«Ver resultados», «Solicitar laboratorio» y «Solicitar imágenes» llevan a su pantalla con un clic.

La solicitud de laboratorio permite buscar nombres y abreviaturas, quitar seleccionados
desde sus etiquetas y guardar hasta 20 grupos propios. Añadir un grupo conserva los exámenes
ya seleccionados. Chrome guarda sólo preferencias de presentación y nombres/claves de esos
grupos; los campos del paciente y la solicitud no forman parte de esas preferencias.

Recetas, laboratorio e imágenes abren directamente el diálogo de impresión de Chrome.
En Laboratorio e Imágenes, «De Eloísa» abre el censo para buscar por nombre, documento o cama.
La orden conserva su origen hasta que se elige un paciente. Junto a «Imprimir» se ve el nombre
y el documento si se eligió alguien del censo, o «Sin identificación» si la orden está en blanco.
Para una orden personalizada, los datos se ven en el propio formulario. En Laboratorio, el contador
y la opción de guardar un grupo aparecen al seleccionar exámenes.
En Laboratorio, «Copias» junto a «Imprimir» permite elegir de 1 a 99 ejemplares de la misma
orden. «Guardar como PDF» los reúne en un archivo, con una copia por página.
En Imágenes, al marcar la primera cruz o confirmar un texto, los datos del paciente
se recogen en una línea. «Editar» vuelve a abrirlos. «Ajustar al ancho» y «Hoja completa»
cambian la escala en pantalla y conservan la posición de las marcas en el documento.
En Imágenes, la pestaña «Informes» ofrece «Abrir MMRAD». El portal se abre en otra pestaña
para consultar los estudios con la sesión del profesional.
En Recetas se elige Estándar o Compacta antes de imprimir. En el diálogo de Chrome se puede
seleccionar una impresora o guardar el documento como PDF.

La barra principal usa iconos para recetas y exámenes, sin subtítulo de conexión.
Exámenes abre directamente «Ver resultados», «Solicitar laboratorio» o «Solicitar imágenes».
La barra conserva HHR, Receta, Exámenes y sesión. Las preferencias de presentación
están dentro de Ajustes de Centro HHR.
El botón de sesión muestra el estado y abre el panel de conexiones con un clic.
Allí se detallan las dependencias de cada herramienta y sus acciones de reconexión. Syslab se
comprueba al abrir resultados de laboratorio; no se deduce su estado de las otras sesiones.

Al cambiar entre módulos, las solicitudes de laboratorio e imágenes conservan su selección,
campos y marcas mientras Centro HHR siga abierto. Cada episodio tiene su propio borrador;
antes de restaurarlo se verifica nuevamente el paciente y el profesional de la sesión.
Las solicitudes de paciente nuevo también se conservan dentro de ese panel. Estos borradores
viven sólo en memoria: cerrar el panel o recargar la página los descarta. No guardan documentos,
credenciales ni respuestas clínicas en las preferencias del navegador.

Si una consulta o impresión falla por la sesión, «Reconectar y continuar» mantiene el trabajo
y retoma la lectura tras verificar la conexión. Cuando hace falta ingresar en la página oficial,
se vuelve al panel y se pulsa «Continuar». Syslab conserva su formulario de acceso y retoma la
consulta, el informe o el análisis seleccionado. La recuperación no imprime ni envía solicitudes automáticamente.

El navegador de fechas aparece en la fila de pestañas de Eloísa, junto a «Historial».
Mantiene visible la fecha y permite saltar entre los grupos
que Eloísa ya cargó. Al cambiar los filtros se actualizan las fechas disponibles. No consulta
otros días ni cambia el rango del filtro nativo; «Hoy» y «Ayer» muestran además su fecha
en `Pacific/Easter`. La prueba del ZIP cubre scroll de página y de un contenedor, filtros,
salida del historial y distribución de la fila a 1280, 840, 707 y 390 píxeles.

La barra del historial es compacta y conserva sólo el selector de fecha y sus dos flechas.
Los filtros por categoría y el contador de eventos de la extensión se retiran. Los filtros
nativos de Eloísa siguen determinando los eventos y fechas disponibles.

La navegación principal conserva las pestañas nativas con una selección más clara. Los
accesos a los apartados de Resumen permanecen visibles, permiten navegar con teclado y
resaltan el apartado que se está leyendo. Las evoluciones de lectura aprovechan el ancho
de su contenedor; sus etiquetas quedan disponibles junto al texto ampliado.

## Publicar

**Publish extension** corre solo cuando la CI de `main` aprueba un commit cuya versión aún no
está publicada; un commit sin versión nueva (documentación, CI) no publica nada. También puede
lanzarse a mano desde `main`. En ambos casos publica solo si el autor del cambio es el
propietario y la CI aprobó ese commit exacto. El trabajo de publicación se serializa y comprueba la última release antes de crear
otra: exige una versión superior y una base que la contenga. No sobrescribe releases ni assets.
Cada release incluye ZIP, `release.json` y notas. Nadie necesita introducir manualmente la huella
de la base: se obtiene de la publicación anterior.

El futuro catálogo de HHR puede mostrar estas publicaciones, separar pruebas de la versión
activa y limitar su aprobación a administradores. Una subida de ZIP será un candidato hasta
verificar su identidad, procedencia, base y pruebas. La mera presencia de archivos no demuestra
que todas las funciones se conserven.

No incluir pacientes, cookies, contraseñas, perfiles de Chrome ni archivos `.env` en código,
pruebas, notas o publicaciones. Se conservan las licencias y la trazabilidad de los vendors
en `extension/vendor-lock.json` y en sus archivos originales.

## Entrega de turno

En Gestión de cuidados, «Entrega de turno» abre los editores en la tabla. La fecha censal y
las pestañas Día y Noche aparecen una vez arriba. Se puede editar el turno vigente y consultar
el otro turno de la misma fecha. HHR proporciona las notas visibles en una lectura agrupada.
La extensión comprueba el acceso antes de cargar las filas y muestra un solo aviso de conexión.

«Guardar cambios» envía las entregas modificadas en bloques de hasta diez y muestra un ✓ por cada paciente que HHR
confirme. Los borradores que requieren revisión se conservan durante la misma vista de Eloísa,
incluso al filtrar. Si cambia el turno, se puede abrir el vigente y consultar el borrador anterior
mientras su editor siga abierto. En caso de conflicto, el editor permite comparar y recuperar
el texto conservado.

## Piloto local de entrega de turno

Ejecuta `functions/scripts/runNursingHandoffPilot.cjs` desde el repositorio de HHR con
`HHR_HANDOFF_EXTENSION_CHECKOUT` apuntando a este checkout. Una ejecución prepara el
emulador local y la extensión y verifica la entrega en Chromium. El modo `--interactive`
prepara una carpeta para Chrome y un caso ficticio. En la lista de Hospitalizados de
Eloísa, añade `hhrHandoffTest=1` a los parámetros y abre «Abrir entrega del paciente ficticio».
La extensión comprueba la sesión y envía el identificador del profesional a HHR local.
