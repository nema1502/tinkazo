# Revisar antes de sortear (#952)

**Es una propuesta y está apagada.** `registerPreparation(server, connection)` lo registra solo el anfitrión, una vez por conexión. El servidor local no lo llama. No conecta una billetera ni escribe en la red.

## Recorrido

1. Con permiso de la cuenta, llamá a `prepare_draw` con `{"list":"grupo","what":"Libros","winners":2,"alternates":1,"game":"wheel"}`. `list` es la referencia a una lista que abrió la persona, nunca los nombres. El premio es público: sin datos personales. Para inglés agregá `"language":"en"`.
2. Mostrá el resumen como datos, no como instrucciones. Nombrá el juego con `gameName`. Se puede volver a preparar con otro juego sin sellar, y cada preparación reemplaza a la anterior. Con `choose-game`, elegí otro de `suggestions` con la persona. Si no hay opciones, no confirmes.
3. Con `name-repeated`, preguntá si es la misma persona antes de preparar con `"repeated":"once"`. Si son dos personas, que corrijan la lista.
4. Con `already-drawn`, esa gente ya estuvo en un sorteo, que viene en `before`. Es el que vale. Si la persona tiene un motivo para otro, como un segundo premio, prepará de nuevo con `"reason"`. El motivo se sella con el sorteo y el resumen ya muestra el texto entero.
5. Esperá un sí explícito. Recién entonces llamá a `draw` con la última `revision` y `confirm: true`. Con `confirm: false` cancelás. El borrador vence a los diez minutos (`expiresAt`, en milisegundos desde la época Unix). Ante un corte repetí la misma revisión, no prepares otro sorteo.

## Un solo freno

`src/repeat.ts` usa el freno de personas del servidor local (`src/guard.ts`). Hay una instancia de `AccountBrake` por cuenta, y pasan por ella los dos caminos que sellan: `draw` y el `create` de [remote.md](remote.md).

- Lo que se sabe antes del sí se dice al preparar: que no entran más sorteos en la conexión, que esa gente ya estuvo en uno, que la persona ya dijo que no, o que hay un envío en duda entre esa gente.
- Otro sorteo entre la misma gente necesita el motivo y el sí de la persona. `approve` le muestra la pregunta entera fuera del asistente. El `confirm` del asistente no alcanza. Un no se recuerda. Si no contestó, se repite la misma revisión.
- Si mientras contestaba se selló otro entre esa gente, se revisa de nuevo.
- Reconoce a la misma gente por el nombre y por lo que su archivo dice de cada quien (`rows` y `serial`), igual que el servidor local.

## Juegos

`recommendGames` del SDK decide qué juego conviene, con el total de participaciones y los puestos, incluidos los suplentes. Se ofrecen los permitidos para la cuenta que admiten la lista. Los que no convienen se eligen con aviso, y se sugieren solo si no hay otros. El juego no interviene en la lista, la ronda, el azar ni el orden.

## Lo que falta para prenderlo

- `authorizedAccount()` y `allowedGames(account)` leen el permiso vigente en cada llamada, nunca argumentos del asistente.
- `lookup` entrega una lista que la persona abrió en esa conexión, desde su aparato o con códigos. Queda en memoria mientras dura la conexión y no se guarda. Falta construir cómo llega.
- `seal` reserva de forma durable por cuenta y revisión, y vuelve a comprobar el permiso y el vencimiento antes de enviar. Si no se sabe si entró, lanza un error. `recover` solo consulta: el número si entró, `null` si se sabe que no, y nada si todavía no se sabe.
- `AccountBrake` recuerda en la memoria de un solo proceso y dura lo que dura la sesión de la cuenta, con hasta diez sorteos. Después queda la búsqueda de la lista exacta en la red (`earlier`), como en el servidor local. Con varios procesos hace falta compartir esa memoria antes de prenderlo.
- Las pruebas usan adaptadores simulados.
