# Volver a ver el sorteo del asistente (#955)

`src/ui/assist-watch.ts` no está conectado a ninguna página. No habilita `/ver` ni cambia los enlaces actuales. Queda apagado hasta que Nico autorice la integración.

## Conexión pendiente

La futura página debe tener el estadio clásico del sitio (incluidos `stadium`, `race-canvas`, `commentary` y `st-round`), sus estilos y el idioma elegido. Montar una sola partida, sin controles de organización. Pasar un contenedor aparte y llamar a la función de salida al abandonar la página:

```ts
const leave = watchDraw(container, location.pathname + location.search + location.hash, {
  language, read, check,
})
```

- #954: aceptar solo `/ver#sorteo=42` o `/ver#espectador=` seguido de una referencia opaca de 22 a 128 caracteres base64url sin relleno. No registrar ni reenviar el enlace. El número no autoriza a leer datos privados.
- #953: inyectar `read(ref, signal)` de solo lectura, con tiempo límite y cancelación. Debe comprobar el acceso de quien organiza o la vigencia del permiso de espectador. Vincular siempre la referencia al mismo sello de la red de pruebas, también al recargar. Entregar `waiting` con número, ronda y juego, `expired` si venció o `invalid` si hay discrepancias. Rechazar la promesa ante cortes de conexión.
- Solo entregar `verified` después de contrastar sello, lista, juego, ronda, firma y resultado con lo registrado. **No pasar JSON de red directamente**. El controlador comprueba la forma y la continuidad, no verifica la prueba ni aplica la regla del SDK. `names` contiene los nombres o códigos permitidos. `winners` y `alternates` son índices desde cero en esa lista, ya resueltos y en orden. No enviar todos los lugares del contrato como ganadores.
- `check(seal)` abre la comprobación de ese mismo resultado con los permisos originales. Falta definir el destino que distingue suplentes. No usar un comprobante que los anuncie como ganadores.

La espera consulta de nuevo al llegar la ronda y cada tres segundos si sigue pendiente. Si el resultado ya está disponible, se ofrece ver la partida desde el comienzo, no una sincronización en vivo. La carrera y la ruleta clásicas reciben solo los puestos ganadores. La salida cancela la espera e ignora respuestas tardías. El motor clásico ya iniciado termina por sí mismo, así que no reutilizar el estadio para otra partida mientras corre.

## Pruebas

`node_modules/.bin/vitest run src/ui/assist-watch.test.ts` prueba con datos inventados, reloj controlado y motores simulados. No son firmas reales. Comprobar tipos con `node_modules/.bin/tsc --noEmit`.

Al conectar la página, probar ambos juegos en celular y escritorio. Abrir antes de la ronda, durante la partida y al terminar. Repetir y recargar. Comparar dos ganadores y un suplente en orden con `result`, `check` y el comprobante. Probar sin conexión, con referencia vencida, ronda cambiada, movimiento reducido y sin lienzo 2D. Confirmar que la vista no pide firmas ni envía transacciones.
