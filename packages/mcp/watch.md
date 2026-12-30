# Ver el sorteo desde el chat (#954)

**Es una propuesta y está apagada.** No se registra en el servidor local ni crea una página. El enlace abre la página de comprobar, que hoy abre un comprobante y todavía no un sorteo por su número ni por una referencia. Eso falta antes de prenderlo.

## Uso en la red de prueba

- Después de sellar, `formatSealWatch(access, id)` entrega el enlace sin esperar el resultado. Para volver a pedirlo está `get_watch_link` con `{"id":"42"}`.
- Entregá **Ver sorteo** con `watchUrl`, sin contar quién salió. El enlace personal pide entrar con la cuenta de quien organiza y no da acceso por sí solo.
- Solo si quien organiza pide compartir, sumá `audience: "guest"` y `expiresAt`, en milisegundos desde la época Unix. **Dura 24 horas como mucho.** Antes de crearlo se le pregunta a la persona, y la fecha se dice en su hora y con el nombre de su zona.
- Quien organiza lo quita antes con `remove_watch_link({ id })`. Para cambiar la clave, se quita y se pide otro: el de antes no vuelve a abrir.
- Con `retry`, repetí la consulta con el mismo número y nunca selles de nuevo. Con `expired` o `revoked`, explicá que terminó y no lo renueves por tu cuenta.

Quien mira ve el juego, el premio y los lugares que salieron, sin nombres, porque el servicio no los guarda ([follow.md](follow.md)). Para compartir con nombres está el comprobante, que lleva la lista y manda quien organiza.

## Contrato de `WatchAccess`

- `authorize` consulta la identidad vigente y sus permisos: `read` para leer y `share` para compartir o quitar. `lookup` busca el sorteo por cuenta y número en la red de prueba. `isCatalogGame` acepta solo juegos del catálogo.
- `timeZone` es la zona horaria de la persona, con su nombre de la base IANA, y `now()` el reloj del servidor en milisegundos.
- `confirm` muestra la pregunta entera a quien organiza, fuera del asistente. Solo un sí para esa cuenta, ese sorteo y esa fecha permite seguir.
- `resolve` comprueba el permiso y la vigencia en origen, y entrega la misma referencia en un reintento. Informa `revoked` o `expired` si terminó y lanza un error ante un corte. No devuelve nombres.
- `revoke` corta todos los enlaces para mirar de ese sorteo antes de contestar. Lo que se pida después lleva otra referencia. Si no se sabe si se cortó, lanza un error.
- La referencia es de solo lectura, de 22 a 128 caracteres base64url sin relleno. Nunca pasar una clave de escritura, el enlace largo de espectador ni el comprobante.
- La página vuelve a comprobar la vigencia cada vez que se abre.

## Lo que falta en la página

Comprobar no lee `#sorteo=` ni `#espectador=`: eso entra junto con el servicio que los contesta (#953 y #954). Ahí hace falta:

- Preguntar el permiso en cada consulta, y otra vez antes de mostrar el juego y antes de decir quién salió. Un número o una referencia solos no autorizan nada.
- Comparar con el sello de la red el número, la ronda, la cantidad y la huella que dio el servicio. Si algo no coincide, no se muestra ningún resultado.
- Decir en palabras qué pasó: el enlace venció, no hay conexión o los datos no coinciden.

Lo demás ya está para el comprobante y se usa igual: esperar el número, mostrar el juego y separar a los suplentes (`src/mirar-sorteo.ts`, [docs/ux.md](../../docs/ux.md)). Los lugares que salieron, sin nombres, se comprueban en `src/redes.ts`.
