# Ver el sorteo desde el chat (#954)

Apagado por defecto. No se registra en el servidor actual ni crea una ruta web. Antes de activarlo, confirmar con dirección que la página de #955 y los controles de cuenta y espectadores estén disponibles.

## Uso en la red de prueba

- Tras guardar el sello (#952), devolver `await formatSealWatch(access, id)` sin mezclar el comprobante ni esperar el resultado. Para recuperar el enlace (#953), registrar `registerWatchLink(server, access)` una vez por sesión y llamar a `get_watch_link` con `{"id":"42"}`. El número es una cadena decimal positiva de hasta 20 cifras, sin ceros iniciales.
- Entregar **Ver sorteo** con `watchUrl`, sin contar quién salió. `https://tinkazo.app/ver#sorteo=42` requiere iniciar sesión como titular. No es una credencial. `verification` identifica por separado la herramienta `check` y sus argumentos, no un enlace con la lista. No llamarla si solo se pidió ver el juego.
- Solo a pedido de quien organiza, indicar también `audience: "guest"` y `expiresAt` (fecha límite en milisegundos Unix). Cualquiera que reciba el enlace puede ver nombres, premio, juego y resultado. Informar el vencimiento al entregarlo y no publicarlo ni registrarlo en trazas.
- Con `retry`, repetir la consulta con el mismo número y opciones, nunca sellar de nuevo. Con `expired` o `revoked`, explicar el fin del acceso sin renovarlo automáticamente. El enlace personal y el comprobante siguen en la cuenta.

## Contrato para conectar `WatchAccess`

La sesión debe ser exclusiva de una cuenta. `authorize` consulta la identidad vigente (#949) y traduce sus permisos a lectura (`read`) y autorización para compartir (`share`). `lookup` busca el sello por cuenta y número en la red de prueba. `isCatalogGame` acepta solo identificadores del catálogo. Usar el reloj del servidor en milisegundos.

`confirm` muestra la pregunta íntegra a quien organiza en un canal de confianza, fuera del modelo. Solo una aceptación expresa para esa cuenta, sorteo y fecha permite consultar `resolve`. Este adaptador debe reutilizar el mecanismo de espectadores, comprobar permisos y vigencia en origen y recuperar la misma referencia en un reintento. Debe informar `revoked` o `expired` si terminó y lanzar un error ante un corte temporal.

Solo se admite una referencia opaca de lectura (`active`, `permission: "read"`, 22 a 128 caracteres base64url sin relleno) en `https://tinkazo.app/ver#espectador=…`. El formato no prueba los permisos. Nunca pasar claves de escritura, el enlace largo de `src/ui/espectador-enlace.ts` ni el comprobante como referencia. Si no hay un adaptador que garantice esto, dejar la herramienta apagada.

La página de #955 debe volver a verificar la cuenta o la vigencia del acceso cada vez que se abre, mostrar la espera y reproducir el juego sellado. Este módulo no implementa esa página ni cambia los enlaces anteriores, los enlaces públicos de #746 o las tarjetas de #535.
