# Seguir un sorteo por cuenta en la red de prueba (#953)

**Es una propuesta y está apagada.** No se registra nada al importar `src/follow.ts`, y no cambia el servidor local ni su `check`. Las pruebas reemplazan el almacenamiento y la red. No hay migraciones ni un servicio instalado.

## Qué se guarda

De cada sorteo, su huella (`listHash`), cuántas participaciones tiene (`count`), el número, el juego, la ronda y cómo va. **Nunca la lista, ni el comprobante, que la lleva.** `followSeal` arma el registro campo por campo, así que lo que llegue de más no se guarda.

- Se guarda 30 días (`KEEP_MS`). Vencido no se muestra, y `reconcile` lo borra con `removeExpired`.
- Quien organiza lo borra antes con `forget_draw({ id })`. El sorteo sigue en la red y su comprobante vale igual.
- Para terminar un sorteo no hacen falta los nombres: alcanza con su número y la ronda pública.
- El comprobante queda del lado de quien organiza. Con él, o con la lista sellada con códigos, se sabe quién es cada lugar que salió.

## Del sello al resultado

- `followSeal` se llama solo con el sello confirmado en `testnet`. La cuenta sale de la sesión autorizada, nunca de argumentos del asistente. Si se corta entre confirmar y guardar, se repite el registro y nunca el sello.
- **Repository**: `insert` es atómico e idempotente por cuenta, red y número, y rechaza otro sello con ese número. `get`, `recent` y `remove` filtran por cuenta en origen. `due` entrega lotes acotados de pendientes y va rotando, para que uno que falla no ocupe siempre el lote. `replace` cambia la fila solo si coinciden la clave y la versión anterior, y devuelve falso si perdió la carrera.
- **El servicio programado**, no el chat ni el navegador, llama a `reconcile` con la hora en milisegundos. La próxima consulta se sugiere cinco segundos después (`retryAt`). Un sorteo que falla al leerse, guardarse o enviarse se reintenta en otro turno y no frena a los demás.
- **`observe`** contrasta el sello con la red por número, huella y cantidad. Devuelve `waiting-round` si falta la ronda pública, `confirming` si el envío sigue en duda, `confirmed` solo con el resultado grabado y `failed` solo por un fallo definitivo. Ante una caída lanza un error. Devuelve `ready` únicamente con la ronda disponible y la certeza de que no hay resultado ni envío pendiente.
- **`complete`** termina ese sello, nunca crea otro. Tiene que reconocer un envío repetido y excluir los superpuestos. Que el envío salga bien no prueba nada: se vuelve a observar.

## Lecturas

`registerFollow` va solo en el servidor por cuenta. Todas las lecturas resuelven la cuenta con la autorización vigente.

- `draw_status({ id })` y `list_draws({})`, hasta diez, dicen cómo va y hasta cuándo se guarda.
- `result({ id })` entrega los lugares de la lista que salieron, desde el 1, leídos de la red. Pide que la persona quiera el resultado. No hay nombres: si el adaptador devolviera algo que no es un lugar de esa lista, la herramienta no contesta.
- `check({ id })` devuelve lo mismo que el `check` del servidor local por número: si cierra, el resumen, cuántas veces se selló la misma lista y lo que no prueba. El asistente tiene que contar las cuatro cosas.

## Lo que falta para prenderlo

La autorización de cuenta de [remote.md](remote.md), el almacenamiento compartido con su borrado comprobado, el servicio programado y la aprobación de dirección.
