# Páginas de prueba con estructura real

`eloisa/resumen-medico.html` es el árbol de un Resumen médico real con texto sintético: sus etiquetas, clases, ids,
roles, anchos de columna y nombres de íconos son los de Eloísa; sus palabras no son las de ningún paciente. Lo usa
`scripts/capture-real-structure.mjs`, que monta la vista sobre él y comprueba lo que depende de la estructura.

Se genera con `from-saved.mjs` a partir de una página que el responsable guardó (Cmd+S), de preferencia sin la
extensión activa:

```bash
node scripts/fixtures/from-saved.mjs <página-guardada.html> scripts/fixtures/eloisa/resumen-medico.html
```

- Conserva el vocabulario de Eloísa (títulos de sección, nombres de columna, botones, pestañas, rótulos de la barra
  verde, estados y los nombres de sus controles) y convierte todo otro texto en letras y cifras sintéticas de la
  misma forma. Las fechas se leen 15-04-2026 y las horas 09:12.
- Los atributos se conservan solo de una lista corta; los enlaces no llevan a ningún lado; se quita lo que la
  extensión agregó si la página se guardó con ella activa.
- Antes de escribir, comprueba que ninguna palabra ni cifra de la página original, fuera de ese vocabulario, aparezca
  en el resultado. Si aparece, no escribe nada; `--why` dice dónde está, sin mostrarla.
- La página guardada nunca se copia al repositorio, ni su nombre.

Las páginas guardadas no conservan los estilos de MUI (Eloísa los inyecta en memoria): la captura usa la hoja que
imita MUI de la página sintética del Resumen y unas pocas reglas propias de MUI. Por eso comprueba estructura y
tablas, no la disposición fina de cada tarjeta.
