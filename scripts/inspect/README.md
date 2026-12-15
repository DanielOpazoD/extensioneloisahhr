# Herramientas de inspección

Responden «¿cómo se ve la página ahora?» antes y después de un cambio, para una persona o una IA, sin datos reales.
Las cuatro primeras abren el Resumen sintético (`scripts/summary-visual-fixture.mjs`) con la vista de este árbol de
trabajo; necesitan Playwright, como las capturas.

| Herramienta | Qué responde | Ejemplo |
| --- | --- | --- |
| `axes.mjs` | Dónde empieza y termina cada columna de cada tabla y dónde cae su último ícono. `--eloisa-widths` da a las tablas los anchos que Eloísa les pone, que la página sintética no trae. | `node scripts/inspect/axes.mjs --width=1280 --eloisa-widths` |
| `icons.mjs` | Cada botón con ícono: dónde está, su nombre al pasar el mouse, su caja, el tamaño y el color de su dibujo. | `node scripts/inspect/icons.mjs` |
| `rules.mjs` | Qué reglas CSS dan a un elemento sus propiedades, en el orden en que el navegador las aplica, con `!important` a la vista. | `node scripts/inspect/rules.mjs '#procedureOrderEntry > .MuiCardHeader-root' padding-block` |
| `saved.mjs` | Lo que Eloísa dibuja en las páginas que el responsable guardó: secciones, columnas y anchos, íconos y sus nombres, estados, formas de las fechas, la barra verde. | `node scripts/inspect/saved.mjs columns ~/Downloads/*.html` |

`saved.mjs` nunca muestra lo que una página dice de un paciente: solo estructura y las palabras del vocabulario de
Eloísa (títulos de sección, nombres de columna, estados). Cualquier otro texto se enmascara: las letras se leen W y
las cifras 9. Las páginas guardadas quedan fuera del repositorio y no se copian a él.

## Coste de estilos del Resumen

`node scripts/inspect/summary-css.mjs` vuelve a montar una copia del Resumen sintético ya presentado en Chromium y agrupa los intentos, coincidencias y microsegundos de evaluación por archivo CSS identificado. Con `--section="#vitalSignsEntry"` se reemplaza solo esa sección. Con `--file=ficha/hhr-ficha-themes.css` se detallan los selectores más costosos de esa hoja. Para comparar revisiones se pueden usar `--revision=origin/main` y `--json`.

La captura monta también los estilos de las pestañas secundarias y excluye las etiquetas de estilo anónimas del recuento. La traza altera la duración. Repetir en iguales condiciones y comprobar la latencia aparte con la extensión completa. Una regla sin coincidencias puede ser necesaria en otros estados.


### Presupuesto del Resumen

Ejecutar `node scripts/inspect/summary-css.mjs --check` para repetir el control de CI. Mide las comprobaciones de selectores de las hojas de la extensión al reemplazar un Resumen ficticio ya organizado a 1488 × 833. Incluye todas las herramientas de la maqueta. El Resumen optimizado ronda 224.000 comprobaciones y su límite es de 250.000. La hoja de vistas secundarias ronda 2.650 y tiene un límite propio de 3.600 para detectar regresiones aunque mejoren otras hojas. Al actualizar Chromium o cambiar la maqueta, medir ambas revisiones con el mismo navegador antes de decidir si se modifica el límite.

Si falla, ejecutar sin opciones y después usar `--file=ficha/hhr-ficha-round-layout.css` con la hoja afectada. La traza añade trabajo al navegador. Para comparar tiempos de apertura o cambio de paciente, medir por separado con la extensión instalada y sin instrumentar selectores.

Para comparar los 20 selectores con más comprobaciones entre todas las hojas, ejecutar `node scripts/inspect/summary-css.mjs --top --json`. Usar `--top=time` para explorar el tiempo acumulado. Repetir en el mismo navegador y con la misma maqueta antes de interpretar el tiempo, que puede variar entre trazas.

### Memoria durante una ronda larga

Ejecutar `node scripts/bench-ficha.mjs WORKTREE 500 --replace` en Chromium. Reemplaza el contenedor cada cinco cambios y revisa eventos, nodos y suscripciones cada 50 tras recolección de basura. La memoria JS se informa como serie, ya que el motor también conserva código compilado. Conservar el mismo navegador y modo al comparar versiones. Es una prueba de presentación sintética sin red clínica.

Los percentiles distinguen el refresco de la presentación del tiempo hasta el siguiente cuadro. CI resume ambos en milisegundos y separa los reemplazos de las actualizaciones. Para exigir límites de p95 globales en una máquina de referencia, fijar `HHR_FICHA_P95_MS` y `HHR_FICHA_FRAME_P95_MS` en el entorno. Estos tiempos excluyen el servidor, la creación del DOM nativo y la espera hasta que la ficha completa sea visible.

Para contrastar la maqueta completa con las hojas activas, usar `node scripts/inspect/summary-css.mjs --installed=/ruta/al/paquete --json` con una copia descomprimida de confianza. Chromium abre un perfil temporal y sirve un Resumen sintético. Se cuentan comprobaciones de las hojas identificadas durante el reemplazo del contenido. Esta medición incluye la reacción del paquete instalado y se compara solo con otra ejecución del mismo modo. El presupuesto de CI mantiene la maqueta completa.

Chromium oculta el código fuente de las hojas inyectadas. Para atribuirlas se cuentan selectores distintos exclusivos por archivo. Si hay más de un candidato se exige que el primero tenga al menos cuatro veces la evidencia del segundo. Los casos ambiguos se incluyen en el total como hojas sin identificar. Los nombres son estimaciones.

En los PR, el trabajo de Chromium ejecuta el mismo ensayo sobre la base y la revisión propuesta. Para reproducir la comparación desde la raíz del repositorio con Bash se puede ejecutar lo siguiente.

```bash
dir=$(mktemp -d)
GITHUB_STEP_SUMMARY='' node scripts/bench-ficha.mjs origin/main 50 --replace > "$dir/base.json"
GITHUB_STEP_SUMMARY="$dir/informe.md" HHR_FICHA_BASELINE="$dir/base.json" node scripts/bench-ficha.mjs WORKTREE 50 --replace
cat "$dir/informe.md"
```

El tiempo depende de la carga del equipo. Repetir invirtiendo el orden antes de interpretar diferencias pequeñas.

Con `node scripts/bench-ficha.mjs WORKTREE 30 --replace --writes` se obtienen los totales de mutaciones síncronas por atributo en cada escenario de la maqueta. El observador se desconecta antes del siguiente fotograma. Para medir tiempos, repetir sin `--writes`.

Para incluir la organización inicial de la grilla, ejecutar `node scripts/inspect/summary-css.mjs --rebuild --json`. Este modo sustituye solo el marco por uno sin marcas y ejecuta los lectores de la maqueta. Comparar con el mismo modo y la misma versión de Chromium. El modo normal conserva las marcas al clonar y sigue siendo la referencia del control de CI.
