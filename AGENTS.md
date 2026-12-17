# Trabajo en la extensión

- Esta es la fuente del código de la extensión. HHR es un consumidor; no desarrollar dos copias en paralelo.
- Leer README.md y CHANGELOG.md antes de cambiar el código. Usar una rama desde main y PR.
- Mergear directo y sin preguntar las PRs propias en cuanto CI esté en verde y la rama esté lista para mergear con `main`, de a una.
- Incorporar la última base antes de publicar. No omitir CI ni debilitar la validación de versiones.
- Conservar las funciones existentes. Una eliminación funcional requiere indicación expresa del responsable, contrato actualizado y pruebas equivalentes.
- Cada versión debe tener notas. La identidad de un paquete incluye su huella, no solo su número.
- La publicación es automática: al aprobar la CI de `main` un commit con versión nueva, «Publish extension» la publica. No publicar por otra vía ni saltar sus comprobaciones.
- No incluir datos reales de pacientes, credenciales ni perfiles del navegador. Las pruebas son sintéticas.
- No modificar vendors sin conservar procedencia, licencia y hashes. No ampliar permisos sin motivo y revisión.
- Commits en inglés con Conventional Commits; PR, notas e informes al responsable en español.

## Códigos temáticos de las PR

- Empezar cada título con un único código estable entre corchetes, seguido de un verbo y el cambio concreto. Por ejemplo, `[LAB] Mostrar el primer y el último día del gráfico`.
- En una serie con total conocido, mantener el código y añadir la posición después. Por ejemplo, `[LAB] 03/10 · Alinear las guías del gráfico`. Si se indica la versión, va al final.
- Elegir el tema principal que verá el usuario. Una mejora visual de Laboratorio conserva `[LAB]`. Reservar los códigos transversales para cambios de varios módulos. Reutilizar los códigos existentes antes de crear uno nuevo.
- Conservar el código como ámbito de Conventional Commits al integrar en `main`, también al hacer squash. Por ejemplo, `feat(LAB): label the first and last chart days`.

| Área | Códigos |
| --- | --- |
| Ficha | `[RES]` Resumen · `[EVO]` Evolución · `[SV]` Signos vitales · `[LAB]` Laboratorio · `[IMG]` Imágenes |
| Hospitalización | `[LISTAS]` Listas de trabajo · `[CUDYR]` Categorización · `[TURNO]` Entrega de turno · `[CAMAS]` Gestión de camas |
| Transversales | `[UI]` Diseño · `[TRANS]` Transiciones · `[PERF]` Rendimiento · `[SYNC]` Sincronización · `[AUTH]` Acceso · `[REPO]` Repositorio y flujo de trabajo |

## Herramientas del día a día

- Antes de un PR: `npm run verify` corre las pruebas y todos los chequeos, y luego las capturas de lo que la rama toca (`--all` para todas, `--runtime` para sumar la prueba de runtime).
- Versión: `npm run release:prepare` prepara la siguiente a la de `main` en los cuatro archivos y abre su sección en CHANGELOG.md. Si `main` avanzó, `npm run release:sync` la incorpora: resuelve solo los choques de versión y conserva las notas de la rama.
- Decisiones del responsable: [docs/decisiones.md](docs/decisiones.md). La prueba que protege una decisión cita su ID (`DEC-nnn`); `npm run check:decisions` lo exige. Cambiar una decisión necesita su indicación expresa.
- Dónde está algo en Eloísa (la ruta de una ficha, la barra verde, una tarjeta, una columna por su nombre): `extension/contratos/eloisa-map.js` (`HhrEloisaMap`). No se copia en un módulo: `npm run check:eloisa-map` lo impide.
- Marcar la página de Eloísa: para presentar o estilizar nodos propios de Eloísa, preferir atributos mediante `HhrFichaMarks` (`extension/ficha/hhr-ficha-marks.js`) para que cada pasada limpie automáticamente lo que deja de marcar. Cuando una función necesite inyectar controles propios en la página o en un diálogo, hacerlo de forma acotada, idempotente y con retiro limpio al desmontar o apagar la vista.
- Para medir la página antes y después de un cambio, y para leer páginas guardadas sin datos del paciente: [scripts/inspect/](scripts/inspect/README.md).

## Contrato clínico que acompaña al código

Antes de modificar lecturas o escrituras clínicas, consultar el [contrato operativo de HHR](https://github.com/DanielOpazoD/HHR-entornodeprueba/blob/69473e7a31f469e70a2e3efe7ba1d1a4b0b33581/docs/DOMAIN_RULES.md).
La referencia conserva la última revisión antes de su retirada de HHR. Contrastar los cambios con la implementación vigente del sistema responsable.
La extensión mantiene las siguientes reglas.

- La identidad es la persona más su episodio; la cama es una ubicación. Madre y recién nacido son personas distintas. Un pasaporte nunca se convierte en RUT ni se compara como RUT.
- Los días, horas y turnos clínicos se interpretan en `Pacific/Easter`. No cortar un instante ISO para inferir su día ni descartar su desfase.
- Una captura parcial, una fuente fallida o un paciente ausente no demuestran un egreso ni autorizan borrar información. Conservar el último dato conocido y el fallo por su canal.
- La página HHR solo consulta Eloísa. Nunca puede iniciar ni delegar escrituras en la ficha. Solo Eloísa con su extensión inicia esos registros (DEC-170).
- Una escritura rechazada no es un guardado. Conservar los controles de autorización, identidad, episodio, confirmación y recuperación existentes. No sustituir una lectura clínica fresca por una caché aparentemente sana.
- Las sesiones de los profesionales y sus credenciales permanecen en sus límites actuales. Nunca incorporarlas a mensajes para la página, pruebas, logs, repositorio o releases.

Las pruebas sintéticas de estos módulos viven aquí; las de compatibilidad con HHR y su autoridad clínica permanecen en HHR. Un cambio de estas reglas necesita una indicación expresa del responsable.
