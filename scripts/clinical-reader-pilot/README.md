# Piloto local del lector HHR–Eloísa

Ejecutar `node scripts/build-clinical-reader-pilot.mjs` desde la raíz del repositorio verificado. El resultado es `dist/eloisa-hhr-piloto-api.zip`, con nombre y huella propios. Mantiene la identidad de Chrome y los permisos de la extensión habitual. Usar exclusivamente en un perfil de prueba. Afecta a todas las sesiones que usen esa instalación. La publicación oficial no contiene este módulo.

- Alertas y dispositivos usan la fuente verificada. La fecha de instalación se valida con su zona horaria. La caducidad administrativa no acredita retiro.
- Historial y formularios conservan el resultado habitual y comparan en memoria la misma respuesta. Una discrepancia explícita de episodio bloquea la sección. Las solicitudes fuera del paquete mantienen su ruta anterior salvo que compartan el lector de dispositivos o de historial.
- En el menú, abrir **Piloto API**. Los recuentos agregados duran una sesión de Chrome. El identificador recuperado indica que solo se añadió la clave de evento. Una lectura parcial no acredita cobertura completa. El recuento de formularios compara selección y orden. Los totales no miden solicitudes fallidas antes de recibir datos ni validan la unión posterior en HHR.

Si se observan controles incorrectos, datos ausentes o errores de acceso, detener la prueba y volver al ZIP oficial verificado. Con las ediciones y sincronizaciones terminadas, sustituir la carpeta del piloto por el contenido del ZIP oficial en la misma ruta y recargar la extensión y las pestañas. Confirmar la desaparición del distintivo. No instalar dos copias simultáneamente.

Antes de ampliar el piloto, comprobar controles publicados tarde, eventos simultáneos, insulina sin formulario y pacientes con cambio de día. Comparar siempre en el mismo episodio. Una diferencia sin explicación requiere revisión antes de activar otra sección.
