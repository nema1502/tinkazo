# Operación del portero de mainnet en un evento

El portero de mainnet (`https://pm.tinkazo.app`) paga las comisiones de sellar y sortear solo a las cuentas de su libro: las que canjearon un cupón del evento y las que se admitieron a mano. Esta hoja es para quien opera el día del evento: qué preparar, qué mirar cada hora, con qué número se frena y cómo cortar.

Hay dos claves, distintas entre sí, y ninguna va en el repositorio, en un chat, en un comando ni en una captura:

- **La clave de operar** (`ADMIN_TOKEN`): mirar el estado, pausar y reanudar las altas, apagar y encender, cambiar el tope, exportar y anular una compra con QR que no se pagó. En los ejemplos es `$T`.
- **La clave de cupones** (`CUPONES_TOKEN`): crear y anular cupones y admitir cuentas. `scripts/cupones.mjs` la toma de `TINKAZO_CUPONES_TOKEN`.

```bash
export P=https://pm.tinkazo.app
curl -fsS -H "Authorization: Bearer $T" $P/v1/patrocinio/estado
```

## Antes del evento

1. **El portero comprobado, un día antes como mínimo.** `estado` dice `modo: "portero"` y `alerta: false`; `POST /v1/alta/estado` sin sesión da `401` con `motivo: "sesion"`; `/v1/patrocinio/cupo?cuenta=G...` dice `prendido: true`.
2. **Los créditos de Pollar.** Desde el 28 de noviembre de 2026 `CREDITOS_POR_SORTEO` y `CREDITOS_POR_ALTA` están en `"0"`: el piso queda en la base de 300 y no aparta nada por los sorteos dados ni por las altas sin activar. Lo prometido se paga con lo que haya cuando se usa, así que la carga tiene que cubrir lo que de verdad se gasta: cada tarjeta canjeada, en el peor caso, unos 165 créditos (15 del ingreso, 120 de sus 3 sorteos y 30 del alta). Cuánto cargar: **300 + 165 × tarjetas + 15 × curiosos + 20 × reintentos + 40 × sorteos admitidos a mano**. Con 40 tarjetas, cien curiosos y unos 15 reintentos: **8.700**, más 40 por cada sorteo admitido a mano (con 5, 8.900). Con 30 tarjetas: unos 7.100 más lo admitido a mano. Con 7.000 entran unas 29 tarjetas. La carga la hace quien mantiene el proyecto, en el panel de Pollar, a más tardar el mediodía del día anterior. Cada ganador con cuenta nueva no sube el piso y le cuesta a Tinkazo unos 40 créditos al activarse y abrir la línea.
3. **La alerta de créditos bajos de Pollar** en piso + 165 × tarjetas por repartir, no en un número fijo.
4. **La cuenta que paga con 25 XLM o más.** Por debajo de 20 el portero da `alerta: true`. Se carga desde la cuenta fría, en tramos chicos: la cuenta que paga guarda solo lo del día.
5. **El tope general a 45 XLM** por 24 horas:
   `curl -fsS -X PUT -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d '{"clave":"tope_general_stroops","valor":450000000}' $P/v1/patrocinio/ajustes`
6. **La cuenta de quien organiza, admitida con 3 a 5 sorteos.** Lo admitido no sube el piso, pero cada sorteo que se usa gasta unos 40 créditos (va en la cuenta de arriba). El resto se suma después del evento.
   `node scripts/cupones.mjs admitir --cuenta G... --sorteos 5 --dias 60 --ref organiza-pruebas`
7. **Dos lotes de cupones**, el del evento y uno de reserva, con los códigos y las tarjetas fuera del repositorio:
   `node scripts/cupones.mjs crear --lote <evento> --cantidad 30 --sorteos 3 --dias 60 --vence AAAA-MM-DD --salida <carpeta privada>`
   y lo mismo con `--lote <evento>-reserva --cantidad 10`. Imprimir al 100 %, a doble faz; las tarjetas van en sobre o boca abajo (una foto del QR lo canjea) y la reserva aparte.
8. **La regla de límite de Cloudflare**, una sola porque el plan gratis de la zona deja una: 60 pedidos en 10 segundos por dirección, con bloqueo de 10 segundos, para `POST /v1/patrocinio` en `p.tinkazo.app` y en `pm.tinkazo.app`, y para `POST /v1/alta/estado` y `POST /v1/alta/cupon` en `pm.tinkazo.app`. Todo el stand sale por la misma wifi: el bloqueo tiene que ser corto. `GET /v1/patrocinio/cupo` no pasa por esta regla: lo limita el propio portero, a 20.000 consultas por dirección y por hora (en la memoria de cada nodo), el mismo número que las altas. `POST /v1/patrocinio/pago` y `POST /v1/alta/premio` no pasan por esta regla: los limitan sus contadores propios por dirección y los topes del portero. **Antes de un evento con toda una sala por la misma wifi**, quien mantiene el proyecto sube la regla en el panel de Cloudflare a 1.000 pedidos en 10 segundos, o la apaga mientras dure, y anota el valor de antes: con el regalo cada persona pregunta `POST /v1/alta/estado` varias veces en el mismo minuto, y un bloqueo de la regla no lleva CORS, así que el sitio lo ve como un fallo de red y nadie de la sala puede activar ni sellar. Se comprueba con una ráfaga de 150 pedidos desde una sola conexión, que vuelven todos con `403` (el portero contesta `origen` sin contar ni escribir nada) y ninguno con `429`:
   `seq 150 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST $P/v1/alta/estado | sort | uniq -c`
9. **La vigilancia: el vigilante cada diez minutos y, de respaldo, la de GitHub por hora.** La alarma es el Worker `tinkazo-vigilante` (la sección El vigilante, más abajo), que avisa por correo y manda un resumen cada mañana. El de GitHub queda de respaldo porque dispara solo cerca del 10 % de las corridas programadas. El workflow `vigilar-portero.yml` mira `estado` cada hora y manda un correo cuando aparece un problema nuevo o uno que empeora (y una vez por día mientras siga el mismo). Su registro es público y no lleva cifras: dice qué problemas hay, y las cifras se miran en `estado`. Una corrida a mano o repetida falla siempre que haya un problema, aunque ya se haya avisado: sirve para comprobar que se arregló. Es el respaldo de la mirada a mano de abajo, no la alarma. Necesita el Environment `vigilancia` de GitHub, con las ramas elegidas y solo `main`, y la clave de operar cargada ahí como `PORTERO_MAINNET_ADMIN_TOKEN`, sin copia entre los secretos del repositorio. Los pasos están en [workers/patrocinio/README.md](../workers/patrocinio/README.md), en «La vigilancia del portero de mainnet».
10. **A la mañana, antes de abrir el stand**: `estado` y la cuenta de abajo con todas las tarjetas por repartir.

## Durante el evento, cada hora

Mirar `estado` y anotar la hora, `creditos`, `piso`, `margen`, `altasPausadas`, `alerta`, el saldo de la cuenta que paga (`balanceStroops`), `gasto24h` contra `topeGeneralStroops`, `altas24h` y `cuponesHoy`.

Con alguna forma de pago prendida, o con alguna pausa puesta, `estado` trae además el bloque `pagos` (la sección Los pagos de premios, los retiros y el alta de quien ganó, más abajo). Anotar `pagos.gasto24h` contra `pagos.topeStroops`, `pagos.premio.fallo24h` y `pagos.retiro.fallo24h` contra `pagos.rechazosPorDia`, `pagos.altaPremio.hoy` contra `pagos.altasPremioDia`, `firmasPagos` y `costosRetiro24h`.

**La cuenta: `margen` tiene que ser al menos 165 × tarjetas sin canjear + 15 × curiosos esperados + 20 × reintentos esperados, más lo que todavía pueden gastar las tarjetas ya canjeadas, que con el piso en 300 no se cuenta en él.**

| Qué se ve | Qué quiere decir | Qué se hace |
|---|---|---|
| `margen` por debajo de la cuenta | No alcanza para todas las tarjetas que faltan | Cargar créditos, o dejar de repartir tarjetas |
| `altasPausadas: true` o `margen` cerca de 0 | Los canjes nuevos se pausan (el cupón no se gasta, pero esa persona no sortea hoy) | Cargar créditos; si fue a mano, `reanudar` |
| `alerta: true` | La cuenta que paga tiene menos de 20 XLM, o no se pudo leer | Cargar XLM desde la cuenta fría, un tramo de 20 a 40 |
| `gasto24h` pasa el 80 % de `topeGeneralStroops` | El portero va a dejar de pagar al llegar al tope | Subir el tope (hasta 100 XLM) o frenar |
| `creditos: null` | Pollar no contesta. Diez minutos se usa el último saldo; después, los canjes nuevos se pausan solos | Esperar y avisar. Quien ya canjeó sigue sellando |
| `cuponesHoy` sube sin tarjetas repartidas | Alguien está usando códigos que no se dieron (una foto de la pila) | `pausar` y anular el lote |
| `error-config` o `error-interno` en el registro del Worker | Algo de configuración o del objeto | `pausar` y revisar, sin desplegar |
| `pagos.gasto24h` pasa el 80 % de `pagos.topeStroops` | El portero va a dejar de pagar premios y retiros al llegar al tope de sus comisiones (el de los sellos es otro) | Subir el tope en caliente (hasta 10 XLM) o pausar la forma que más gasta |
| `pagos.premio.fallo24h` o `pagos.retiro.fallo24h` cerca de `pagos.rechazosPorDia` | Los pagos que la red rechazó al aplicarse se acercan al tope de esa forma: pasado, da `503 fondo` hasta que el día corra | Mirar el registro del Worker, pausar esa forma y ver por qué la red los rechaza (una línea sacada, un saldo gastado) |
| `faltaAltas` con `pagos-premio`, `retiros`, `costo-retiro`, `alta-premio`, `tablas-pagos` o `tablas-alta-premio` | Esa forma quedó apagada: variable mal escrita, sin su configuración o sin su tabla | Sin desplegar: lo demás, los sellos y los sorteos siguen. Avisar a quien mantiene el proyecto |

```bash
curl -fsS -X POST -H "Authorization: Bearer $T" $P/v1/admin/altas/pausar      # {"pausadas":true}
curl -fsS -X POST -H "Authorization: Bearer $T" $P/v1/admin/altas/reanudar    # {"pausadas":false}
node scripts/cupones.mjs estado --lote <evento>
```

**Si a alguien le sale que su acceso está en otra cuenta** («No pudimos unir esta cuenta con tu acceso al modo Oficial»). Solo pasa si Pollar le cambia la billetera a una persona después de que canjeó: su acceso quedó atado a la cuenta de antes. En el registro del Worker se ve como `{"evento":"error-alta","motivo":"cuenta-de-otro"}`, sin la cuenta ni la persona. Para mirarlo en vivo, desde `workers/patrocinio`: `npx wrangler@4.160.0 tail --config wrangler.toml --env mainnet` (sin `--env mainnet` se mira el servicio de la red de pruebas), o en el panel de Cloudflare, los registros de `tinkazo-patrocinio-mainnet`. Si no aparece, lo notó el propio sitio y se sigue igual. Qué hacer, en este orden:

1. **Que la persona pruebe sellar** con la cuenta con la que entró.
2. **Si se abre «Dejá tu cuenta lista» pidiendo activar o proteger la cuenta, no se admite a mano.** No lo destraba: el paso sigue viendo el acceso atado a la cuenta de antes y no se puede completar, y la cuenta admitida queda con sorteos que no puede usar. Esa persona sigue en el modo Prueba, que es gratis.
3. **Solo si el sello sale porque a esa cuenta no le quedan sorteos o todavía no tiene acceso** («Se te acabaron…» o «Tu cuenta todavía no tiene acceso al modo Oficial…»), se admite a mano la cuenta que muestra su sitio (el panel de la cuenta la deja copiar), con los sorteos del cupón, los días del lote del evento y una referencia del stand que no se repita: `node scripts/cupones.mjs admitir --cuenta G... --sorteos 3 --dias 60 --ref <evento>-stand-1`. Después se prueba sellar de nuevo: el sello mira el cupo de esa cuenta, no el aviso del paso «Dejá tu cuenta lista», así que alcanza aunque el aviso siga a la vista (se vuelve a la página y se toca «Sellar la lista»).

Durante el evento no se toca Pollar ni ninguna bandera del sitio o del portero, salvo el plan B del ingreso (más abajo).

## Después del evento

1. **Anular la reserva que no se usó**: `node scripts/cupones.mjs anular --lote <evento>-reserva`. Lo ya canjeado sigue valiendo.
2. **El estado de cada lote**, para el informe: `node scripts/cupones.mjs estado --lote <evento> --json`.
3. **Exportar todo**, fuera del repositorio:
   `curl -fsS -H "Authorization: Bearer $T" $P/v1/patrocinio/exportar -o exporte-AAAA-MM-DD.json`
4. **Bajar el tope general** a 15 XLM y sumar a mano los sorteos que falten a la cuenta de quien organiza.
5. Anotar créditos y XLM gastados contra lo cargado.
6. **Volver la regla de límite de Cloudflare a 60 pedidos en 10 segundos**, con el valor anotado antes, si se subió o se apagó para el evento. La misma ráfaga de Antes del evento tiene que mostrar algún `429`.

## Cómo cortar, de menos a más

1. **Pausar una forma de pago o el alta de quien ganó**: solo frena lo nuevo de esa forma, sin desplegar. Los sellos, los sorteos, los cupones y el reenvío de un pago ya reservado siguen. `forma` es `premio`, `retiro`, `alta-premio` o `todas`.
   `curl -fsS -X POST -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d '{"forma":"retiro"}' $P/v1/admin/pagos/pausar`
2. **Pausar las altas**: nadie canjea un cupón nuevo; quien ya canjeó sigue sellando y sorteando. También frena el alta de quien ganó.
   `curl -fsS -X POST -H "Authorization: Bearer $T" $P/v1/admin/altas/pausar`
3. **Apagar el portero**: no paga nada; el sitio deja de ofrecer el patrocinio. Se vuelve con `/v1/patrocinio/encender`. Corta también los premios y los retiros: nunca vuelven a Pollar.
   `curl -fsS -X POST -H "Authorization: Bearer $T" $P/v1/patrocinio/apagar`
4. **El corte**: `ALTAS = "0"` en `[env.mainnet.vars]` de `workers/patrocinio/wrangler.toml` (y nada más cambiado) y desplegar desde `workers/patrocinio` con `npx wrangler@4.160.0 deploy --config wrangler.toml --env mainnet`. El portero de mainnet no le paga a nadie: ni sellos, ni sorteos, ni premios, ni retiros, ni da altas de quien ganó. No hace falta un commit nuevo ni esperar la CI. Pide desplegar y reinicia el objeto: durante el evento, solo si 1, 2 y 3 no alcanzan. Para volver: el `wrangler.toml` como estaba y desplegar de nuevo, igual.
5. **Si el Worker no contesta**: en el panel de Cloudflare, Workers, `tinkazo-patrocinio-mainnet`, quitar el dominio `pm.tinkazo.app`.

Lo sellado no se pierde: el resultado depende solo de la ronda y de la lista, así que se sortea cuando el portero vuelve.

## Los planes B, de mejor a peor

- **B1, el portero listo y la pantalla del cupón no.** El portero con el libro y la administración, y un build del sitio con `VITE_ALTA_LIBRE=1` y `VITE_ALTA` apagada (el build no sale con las dos; la publicación de producción lo deja pasar, y las páginas de lectura siguen diciendo que con un cupón el modo Oficial es gratis). Los equipos que pasan por la mesa le dictan su dirección a quien opera, que los admite con `cupones.mjs admitir`. Cualquiera que entre a Oficial y toque «Activar» cuesta 20 créditos; sellar sigue cerrado para quien no está en el libro.
- **B2, sin portero de mainnet.** Oficial solo con billetera propia; los equipos sortean gratis en Prueba. Las tarjetas se guardan para el próximo evento: se anula el lote y se crea otro con la fecha nueva.
- **B3, último recurso y solo con la palabra de quien mantiene el proyecto.** La regla de contrato de Pollar para `seal` y `draw` del contrato de mainnet, con solo los créditos del día cargados, porque no tiene tope por cuenta. Se borra al terminar.

## El sorteo por el servicio, en el sitio

Con `VITE_SORTEO_SERVIDOR=1` (y `VITE_ALTA=1`) el sitio le pide al servicio que mande el sorteo de una cuenta de Google o de correo en la red principal, y confirma el resultado leyendo el contrato (D-31). Se apaga quitando la variable del sitio o con `SORTEO_SERVIDOR` en `"0"`: el sitio cae solo al camino de siempre y deja de preguntar diez minutos en esa pestaña.

**El orden para prenderlo, por la vigilancia de firmas.** Con `SORTEO_SERVIDOR` en `"1"` el portero deja de contar como explicados los sorteos que firma una persona, porque supone que los manda el servicio. Desde ese momento, cada sorteo que una cuenta de Google firma por el camino de siempre queda entre las firmas sin explicar: una vuelta al camino de siempre (el servicio ocupado con otro sorteo, lento, caído o en pausa, un tope, un sorteo marcado) y, sobre todo, cada pestaña que todavía tenga el sitio viejo abierto. El portero que se prende es el desplegado con los cambios del sorteo de a uno, que se suman a su commit y tocan solo `workers/patrocinio/`. Su tope de 10 firmas sin explicar en 24 horas es una constante, no una variable: pasado el tope escribe `error-firmas`, y la vigilancia diaria avisa que alguien firma por fuera del sitio, con el correo de 10, 50 y 200. Por eso el orden es otro:

1. Antes de desplegar el servicio, las pruebas del sorteo (`workers/patrocinio/src/sorteadora.test.ts`) tienen que pasar sobre el commit desplegado con estos cambios sumados, no solo sobre la rama. La revisión automática corre sobre la rama y no reemplaza esta prueba.
2. Desplegar el servicio con los cambios del sorteo de a uno y `SORTEO_SERVIDOR` todavía en `"0"`, sin sorteos a la vista (desplegar reinicia el objeto). Repetir la prueba de humo de abajo.
3. El sitio, con `VITE_SORTEO_SERVIDOR=1` y el portero todavía en `"0"`. Cada pestaña pregunta una vez, el servicio contesta que está apagado y esa pestaña sigue por el camino de siempre y deja de preguntar diez minutos. Las firmas siguen explicadas.
4. Esperar a que no queden pestañas con el sitio viejo. No hay forma de medirlo: un día entero es el margen, y mejor un momento sin sorteos en curso.
5. Quien mantiene el proyecto acepta la regla para leer la vigilancia con el servicio prendido (más abajo). Sin eso no se prende.
6. Recién ahí prender `SORTEO_SERVIDOR`, al empezar el día y sin sorteos a la vista, y mirar `estado` al empezar y al terminar.
7. Al final los créditos por sorteo.

Dos comprobaciones más antes del paso 6.

- **El objeto caliente.** Después de desplegar, el objeto arranca frío y dos pedidos que llegan juntos pueden armar dos porteros, cada uno con su sorteadora: ahí dos sorteos distintos se admiten a la vez y la red rechaza el segundo (`502 red ocupada`, con el sitio siguiendo por el camino de siempre). Una sola llamada al servicio, sin otra a la vez (la prueba de humo del paso 2 lo es), deja el objeto armado. No prender con el objeto frío.
- **Lo que tarda un pedido hasta admitirse.** El 9 segundos de `EDAD_MAXIMA_DEL_PEDIDO_MS` sale de una cuenta de topes de red (dos llamadas de lectura y la simulación del `draw`, con hasta 8 segundos cada una si el primer RPC está colgado) y no de una medición. Antes de prender hay que medir en la red principal, solo con lecturas (`get_raffle` y la simulación del `draw` no mandan nada), cuánto tardan juntas en 20 o más pedidos. Si el percentil 99 pasa de unos 5 segundos, el 9 deja poco margen: un pedido lento recibiría tarde sin que nada esté mal, y el sitio dejaría de lado al servicio diez minutos. El servicio solo anota `sorteo-tarde` cuando falla, no la edad de los que pasan.

`SORTEO_SERVIDOR` se prende solo con el servicio nuevo desplegado, el que contesta ocupado y tarde. El de antes hace cola y no contesta ni una ni otra: con él el sitio sigue siendo seguro, porque nada de lo que lo hace seguro depende de esas respuestas, pero con varios sorteos a la vez manda por los dos caminos y deja de lado al servicio sin culpa suya.

**La prueba de humo del 25 de noviembre de 2026.** Contra el servicio de la red principal, con el interruptor apagado, `POST /v1/sorteo` contesta `503 {"motivo":"apagado"}` con `Access-Control-Allow-Origin` igual al origen del sitio, probado con el dominio principal y con el alterno, y el pedido previo `OPTIONS` contesta `204`. Con eso el paso 3 está comprobado del lado del servicio. Se repite igual después de desplegar el servicio nuevo.

**Lo que queda.** El servicio atiende un sorteo a la vez con su única cuenta sorteadora. Con varios sorteos en la misma ventana, uno sale por el servicio y los demás reciben ocupado y siguen al instante por el camino de siempre, con su cofirma, sin doble envío y sin dejar de lado al servicio. Cada uno queda en el registro como `sorteo-ocupado`: si se ven seguido, hace falta otra cuenta sorteadora. Con la red del servicio lenta (por ejemplo el primer RPC de su lista colgado, que suma 8 segundos a cada llamada), el servicio no empieza a mandar un pedido que ya lleva 9 segundos: contesta tarde (`sorteo-tarde`), el sitio sigue por el camino de siempre y lo deja de lado diez minutos. Con el servicio caído o colgado (no contesta, o contesta un error sin cuerpo), el primer sorteo de cada pestaña tarda hasta unos 28 segundos más en empezar el camino de siempre: dos pedidos de 10 segundos y el respiro de 8 de la duda, con la pantalla en Guardando. Pasa una sola vez por pestaña, porque después el servicio queda de lado diez minutos. Esa espera no suma al total: se le descuenta al presupuesto del camino de siempre, con un mínimo de 20 segundos, y entre los dos no pasan de los 90 segundos de hoy. Un repetido que el sitio no vio pendiente en esa pestaña se espera 15 segundos, aunque el servicio lo diga `enviado`: ese estado quiere decir que la red tomó el envío, no que siga vivo (uno que nunca entró queda así unos 14 minutos). Si el objeto se reinicia con un envío todavía sin cerrar por congestión, pasados esos 15 segundos el sitio sigue por el camino de siempre y el sorteo puede salir por los dos. En casos raros el sorteo todavía sale por los dos caminos: un envío del servicio que se cuelga en sus dos RPC, un repetido de un envío cortado que en verdad llegó tarde, y un envío que la red tarda más de un minuto en cerrar, que pasa al camino de siempre con su propia comisión. El contrato acepta uno solo, el otro falla con `AlreadyDrawn` y cuesta una comisión y una cofirma, y el resultado es el mismo.

**El sorteo 100 del mes con un envío que no llegó.** En la red principal cada cuenta tiene 100 sorteos por mes (`MAX_SELLOS_MES`, y el número sigue a esa variable). El servicio cuenta su envío al reservarlo. Si el envío se cortó y nunca llegó a la red, o la red lo tomó y lo descartó, esa reserva sigue contando hasta que la alarma la devuelve: la vida de la transacción (240 segundos) más el margen (600), unos 14 minutos. Para una cuenta que ya usó 99, en ese rato pasa esto. Si se vuelve a guardar ese mismo sorteo, en la misma pestaña, al recargar o desde Mis sorteos, el sitio no da el tope por definitivo: mira la red con sus esperas de siempre y, si el sorteo no aparece, dice que no se pudo cubrir el costo de sortear y que el sorteo queda en Mis sorteos, sin la fecha del mes que viene. Si en cambio se sortea otro sorteo de esa cuenta, se ve el tope con la fecha del mes que viene, y esa fecha es falsa hasta que la reserva vuelve. Pasados esos 14 minutos, los dos andan. Aparte, el tope cuenta cada `draw` que entró a la red aunque haya fallado: un sorteo que salió por los dos caminos cuenta dos veces en ese mes, así que el tope puede llegar con algún sorteo menos hecho. Hace falta todo a la vez: una cuenta en su sorteo 100 del mes y un envío del servicio que no llegó en los 14 minutos anteriores (quedan en el registro como `error-envio` y como `devuelto` por `vencida-sin-aparecer`). No hay datos de cuántas cuentas llegan a 100 en un mes. El arreglo de fondo, no contar dos veces el `draw` de un mismo sello y devolver la reserva cuando se sabe que el envío no llegó, es un cambio del libro (`Cupos.reservar`) y queda para después.

**La vigilancia de firmas con el servicio prendido.** Con `SORTEO_SERVIDOR` en `"1"` cada sorteo de una cuenta de Google que sale por el camino de siempre es una firma sin explicar. Además de las vueltas de siempre hay dos causas esperables: `sorteo-ocupado` (la sorteadora estaba con otro sorteo) y `sorteo-tarde` (la red del servicio anduvo lenta). Con varias mesas sorteando en la misma ventana de unos 6 segundos, cada mesa de más es un ocupado: cuatro mesas con cinco premios cada una suman unas 15 y pasan el tope de 10 en 24 horas sin ningún ataque. La regla para leer la alarma: restar de `firmasSinExplicar` los `sorteo-ocupado` y `sorteo-tarde` del día en el registro. Si lo que sobra pasa de unas pocas, es para mirar como siempre, y si no, no se pausan las altas. La vigilancia diaria falla igual con el aviso de siempre y nadie la silencia por código. Si sube sin explicación, se apaga el servicio con `SORTEO_SERVIDOR` en `"0"` y se mira de nuevo. Que el portero separe solo esas firmas (contar como explicado el `draw` de una cuenta del libro que no mandó la sorteadora) es el cambio que sigue: hace falta antes de que los ocupados pasen a ser de todos los días.

## La venta de paquetes y la carga con QR: variables y rutas

Las dos nacen apagadas en `[env.mainnet.vars]` de `workers/patrocinio/wrangler.toml`. Se prenden cambiando variables y desplegando, con la palabra de quien mantiene el proyecto y nunca el día de un evento. La columna Hoy es lo que dice ese archivo.

| Variable | Hoy | Qué hace |
|---|---|---|
| `ALTAS_PAGO` | `"0"` | Con `"1"`, las órdenes nuevas. Pide `CUENTA_COBROS`. Con `"0"` las órdenes que ya existen se siguen leyendo y pagando. Mientras `ORDEN_USDC_PILOTO` no esté puesta y haya una lista del piloto puesta, la orden nueva pide la cuenta en la lista (`503 fuera-del-piloto`): la lista está puesta con cuentas en `COMPRAS_QR_PILOTO` y también, con la variable vacía, con una sola cuenta sumada con `cupones.mjs piloto`. Sin ninguna lista (la variable vacía y nadie sumado a mano), cualquier sesión puede pedir una orden: `"1"` no va sin la lista. Una orden nueva no nace por debajo del piso, de lo reservado por las compras cargadas y de `RESERVA_CARGA_CREDITOS` |
| `CUENTA_COBROS` | `"GDMIGGM2J7GL24JL3UB5DLSTMMWFP5XTE3SDTTDZSPUFH7VMKFINKAO6"` | La cuenta nueva que recibe los pagos. Si repite `CUENTA_PATROCINADORA` o `CUENTA_SORTEADORA`, el pago queda apagado, nadie lee sus pagos y el registro dice `error-config` con `faltaAltas: ["cuenta-cobros-repetida"]` |
| `PRECIOS` | `"alta:4:3:90,p10:10:10:365"` | El primer paquete, 3 sorteos por 4 USDC para 90 días, y 10 sorteos por 10 USDC para un año. Sin el de 50. Vacía, valen estos mismos |
| `SORTEO_SERVIDOR` | `"0"` | Sigue apagado: la persona firma su sorteo. El sitio lo usa solo con `VITE_SORTEO_SERVIDOR=1` en su build. Con el servicio apagado, el sitio sigue por el camino de siempre sin que nadie lo note |
| `CARGAS` | `"0"` | Con `"1"`, la carga con QR, mientras las altas no estén pausadas y los créditos pasen el piso más la reserva |
| `RESERVA_CARGA_CREDITOS` | `"8400"` | Los créditos libres por encima del piso que tiene que haber para que la carga siga abierta, para que empiece una compra y para que nazca una orden nueva. La semana del evento va en 8400, lo que piden las tarjetas sin canjear: ninguna compra ni orden se come eso, y el canje de una tarjeta sí puede usarlo. El lunes vuelve a `"400"`. **Solo dígitos**, sin punto ni espacio: `"8400"`. Mal escrita (`"8.400"`, `"8 400"`, `"8,400"`) cierra la venta entera (ni orden nueva, ni carga, ni compra) y el estado dice `faltaAltas: ["reserva-carga-creditos"]`, también con la venta cerrada |
| `COMPRAS_QR` | `"0"` | Con `"1"`, la compra de un paquete pagando con QR. Pide además `ALTAS_PAGO` y `CARGAS` en `"1"`, `POLLAR_FONDEO` en `"inmediato"` y `RECARGO_QR` bien escrito. Con `"0"` no empieza ni carga ninguna compra nueva, y lo que ya está en camino se termina igual |
| `COMPRAS_QR_DIA` | `"0"` | Cuántas compras con QR se pueden empezar por día (UTC) entre todas las personas. Cuenta cada compra que se da, también un cambio de producto. Renovar la misma no cuenta. Además, cada persona empieza como mucho 3 por día. Con `"0"`, ninguna. **Solo dígitos**: mal escrita (`"6.0"`, `"seis"`) cierra la venta entera y el estado dice `faltaAltas: ["compras-qr-dia"]` |
| `COMPRAS_QR_PILOTO` | `""` | Las cuentas G del piloto, separadas por coma, además de las que se suman con `cupones.mjs piloto`. Vacía, nadie más que las sumadas a mano. Una mal escrita o mal copiada, o cualquier otra palabra, cierra la compra con QR entera (`503 compras-cerradas`, también para las sumadas a mano) y el estado dice `faltaAltas: ["compras-qr-piloto"]`. `"todos"` también la cierra, salvo que se pida además con `COMPRAS_QR_TODOS = "1"`: no va antes del evento. Mientras `ORDEN_USDC_PILOTO` no esté puesta, la lista vale también para la orden en dólares digitales: con cuentas en la variable, o con la variable vacía y una sola cuenta sumada a mano, una orden nueva pide la cuenta en la lista (la de la variable o una sumada a mano) y, si la variable está mal escrita, no nace para nadie (`503 fuera-del-piloto`). Con la variable vacía y nadie sumado a mano, la orden no mira la lista. Quien ya tiene una compra cargada saca su orden igual |
| `COMPRAS_QR_TODOS` | no está | Solo `"1"` deja que `"todos"` en `COMPRAS_QR_PILOTO` abra la compra con QR a cualquier cuenta. Es la confirmación explícita de abrir a todos |
| `ORDEN_USDC_PILOTO` | `""` | Las cuentas G del piloto de la orden en dólares digitales, separadas por coma. Vacía, la orden mira el piloto de la compra con QR. Una mal escrita o mal copiada, o cualquier otra palabra, cierra la orden nueva entera (`503 fuera-del-piloto`) y el estado dice `faltaAltas: ["orden-usdc-piloto"]`. `"todos"` también la cierra, salvo que se pida además con `ORDEN_USDC_TODOS = "1"`. Con una lista puesta, solo esas cuentas crean órdenes nuevas. Quien ya tiene una compra cargada saca su orden igual |
| `ORDEN_USDC_TODOS` | no está | Solo `"1"` deja que `"todos"` en `ORDEN_USDC_PILOTO` abra la orden a cualquier cuenta. Es la confirmación explícita de abrir la orden a todos |
| `CARGA_MINIMO_BS` | `"0"` | Lo mínimo en bolivianos de una carga, para que el sitio no cotice menos. `"0"` mientras no se sepa |
| `RECARGO_QR` | `"4:0.50"` | Lo que suma pagar con QR, en USDC: la primera vez de cada persona (su verificación y su primera carga) y las siguientes. Mal escrito, la compra con QR no se abre y el registro dice `faltaAltas: ["recargo-qr"]` |
| `PATROCINIO_PERMITIDO` | `"sponsor_transfer_cosigned,sponsor_trustlines"` | Las banderas del patrocinio de Pollar que la vigilancia acepta prendidas: las dos que pide la compra con QR, las líneas y los envíos de cuentas co-firmadas. Solo cambia lo que espera la vigilancia, no lo que paga el portero. Lo demás prendido sigue dando aviso. Vacía, se espera todo apagado. Vale solo con `CARGAS` o `COMPRAS_QR` en `"1"`: con la venta cerrada se espera todo apagado aunque la lista esté puesta, así que las banderas se prenden en Pollar después del despliegue que abre la venta y se apagan antes del que la cierra |

Antes de desplegar con `CUENTA_COBROS` cargada, mirar en la red principal que esa cuenta exista, tenga la línea del USDC de Circle (emisor `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`) autorizada y no sea ninguna de las cuentas del portero. Sin la línea, la app de quien paga rechaza el envío.

### Los dos despliegues: primero cerrado, después el piloto

| Variable | 1. Cerrado (el código nuevo) | 2. El piloto (dos cuentas) |
|---|---|---|
| `ALTAS_PAGO` | `"0"` | `"1"` |
| `CARGAS` | `"0"` | `"1"` |
| `COMPRAS_QR` | `"0"` | `"1"` |
| `COMPRAS_QR_DIA` | `"0"` | `"6"` (dos personas por 3 compras cada una) |
| `COMPRAS_QR_PILOTO` | `""` | las dos cuentas G, separadas por coma, copiadas de la app y sin espacios de más |
| `COMPRAS_QR_TODOS` | no va | no va |
| `ORDEN_USDC_TODOS` | no va | no va |
| `ORDEN_USDC_PILOTO` | no va | no va: sin ella, la orden mira el piloto de la compra con QR |
| `CUENTA_COBROS` | la cuenta de cobros | la misma |
| `RESERVA_CARGA_CREDITOS` | `"8400"` | `"8400"` |
| `RECARGO_QR` | `"4:0.50"` | `"4:0.50"` |
| `PATROCINIO_PERMITIDO` | la de la tabla (no vale con la venta cerrada) | la misma (vale) |

Todo lo demás queda como en la tabla de arriba. Después de cada despliegue, pasados 5 minutos, mirar `estado`: sin `faltaAltas`, y en el piloto con `reservasCompras` en 0 y `margenLibre` igual a `margen`. Si aparece `faltaAltas`, lo que nombra quedó cerrado: corregir la variable y desplegar otra vez. Con el piloto, el primer paquete por QR sale 8 dólares (4 del paquete y 4 de recargo) y el de diez, después, 10,50. La orden queda pagada desde el 95 % del precio del paquete más el recargo entero: 7,80 el primer paquete por QR y 10 el de diez con el recargo de 0,50. Una orden sin recargo, desde el 95 % de siempre.

**Las banderas del patrocinio de Pollar en el piloto.** Las dos de `PATROCINIO_PERMITIDO` (`sponsor_trustlines` y `sponsor_transfer_cosigned`) valen en Pollar para toda la app, no solo para las dos cuentas: el portero no puede limitarlas, y mientras estén prendidas cualquiera con la llave publicable puede gastar créditos por fuera del sitio. Por eso:

1. **Se prenden solo mientras una de las dos personas del piloto está comprando**, con el despliegue del piloto arriba: justo antes de que empiece su compra, en el panel de Pollar.
2. **Se apagan enseguida** que la compra terminó (el paquete se dio) o se cortó, aunque la otra persona vaya a comprar más tarde: para ella se prenden de nuevo.
3. **Nunca el día de un evento**, ni la víspera a la noche: ese día la venta no se abre.
4. Mientras están prendidas, mirar `estado` al empezar y al terminar: `firmasSinExplicar` tiene que seguir en 0 o cerca. Cada persona con una compra cargada explica hasta 9 firmas por día durante 7 días aunque no haga nada, así que el aviso de cobros sin explicar puede llegar tarde.
5. Con la venta cerrada la vigilancia espera todo apagado: si el aviso Patrocinio de la app prendido en Pollar llega con la venta cerrada, apagarlas ya.

**Créditos de más por cada compra cargada.** Una compra cargada reserva lo que se fijó al darla (530 el primer paquete) hasta que se paga o pasan 7 días, aunque la carga ya haya gastado parte. Con los créditos cargados justo para las tarjetas (la cuenta de Antes del evento), cada compra cargada sin pagar deja sin margen a unas 2 tarjetas. Durante el piloto, cargar en Pollar 400 créditos de más por cada compra cargada sin pagar (`recargosPendientes` en `estado`), o anularla con `compra anular` si nunca tuvo QR.

- **Pausar la venta sin desplegar**: `POST /v1/admin/ventas/pausar` con la clave de operar (y `reanudar` para volver). No empieza ninguna compra ni nace ninguna orden nueva, y lo que ya está en camino se termina. Cerrarla del todo es desplegar otra vez con las variables del despliegue 1.
- **Soltar las reservas**: `node scripts/cupones.mjs compra soltar --ref pausa-0001` (la ruta `POST /v1/admin/compras/soltar` `{ref}`, con la clave de operar) cierra de una vez todas las compras sin cargar (motivo `soltada`) y dice cuántas y cuántos créditos volvieron. Las cargadas no se tocan: tienen su dinero en camino. Una cargada se suelta de a una con `compra anular`, que suelta también su recargo. Una compra sin cargar suelta su reserva sola a la hora.
- **Volver a la versión anterior** desde el despliegue 1 se puede sin más pasos (el párrafo de abajo). Desde el piloto, la versión anterior no entiende lo que el piloto dejó escrito: toma como abiertas las órdenes cerradas, no conoce el recargo, sus rutas de la compra no existen y su exportación no trae las tablas de la compra. Los pasos, en este orden y sin saltear ninguno:
  1. **Exportar con la versión nueva**, fuera del repositorio: `curl -fsS -H "Authorization: Bearer $T" $P/v1/patrocinio/exportar -o antes-de-volver-AAAA-MM-DD.json`. Es la única que trae `compras_qr`, `compras_qr_ordenes`, `compras_piloto`, `compras_anulaciones` y `compras_avisos`.
  2. **Pausar la venta**: `POST /v1/admin/ventas/pausar` con la clave de operar. No empieza ninguna compra ni nace ninguna orden nueva.
  3. **Apagar las dos banderas del patrocinio en Pollar**, si estaban prendidas.
  4. **Soltar las compras sin cargar**: `node scripts/cupones.mjs compra soltar --ref volver-0001`.
  5. **Cada compra cargada, cobrada o anulada.** Si la persona ya pagó, esperar a que su orden quede pagada (`/v1/alta/pago` o `cupones.mjs pagada` si pagó por fuera). Si no, `node scripts/cupones.mjs compra anular --compra <número> --ref volver-0002`. Al final, `estado` tiene que decir `recargosPendientes: 0`.
  6. **Ninguna orden cerrada ni pago suelto sin resolver.** Exportar otra vez y mirar que ninguna orden tenga `metodo` en `devuelta` o `reemplazada` con `pagada` vacía (la versión anterior las completaría con un pago, una reemplazada sin el recargo), y que `cupones.mjs sueltos` no muestre ningún `repetido` ni `cerrada` sin devolver (la versión anterior no los asigna, solo se devuelven a mano). Si queda alguna orden así, **no se vuelve atrás**: se arregla con la versión nueva, que es la que la entiende.
  7. **Recién entonces, desplegar la versión anterior** con su `wrangler.toml`, y mirar `estado` a los 5 minutos. Las reservas de las compras dejan de contar para el piso. Si con la versión anterior llega un segundo pago a una orden ya pagada, da otro paquete: anotarlo y revisarlo en el próximo `sueltos`.

**Primero el código, con la venta cerrada.** El código de la venta se despliega con las variables del despliegue 1: no se vende, no se carga y ninguna compra con QR empieza, así que sellar, sortear y canjear cupones siguen como antes. Las rutas de la compra y del cupo de la carga contestan cerradas sin entrar al objeto. En ese mismo despliegue va `CUENTA_COBROS` con la cuenta nueva, comprobada como dice el párrafo de arriba. Al arrancar, el portero suma cinco tablas (`compras_qr`, que ya nace con su columna `avisada`, `compras_qr_ordenes`, `compras_piloto`, `compras_anulaciones` y `compras_avisos`) y una columna que acepta vacío en una tabla que ya existe (`ordenes.reemplazada`), que la versión anterior no lee. Lo prueba `arranque-datos-viejos.test.ts` con una exportación de ejemplo del esquema anterior. Si sumar esa columna fallara (la base llena, un error raro), el objeto no se cae: sellar, sortear y canjear siguen como antes, la venta queda cerrada aunque las variables la abran, el registro dice `error-config` con `faltaAltas: ["columnas-nuevas"]` y la columna, y el estado dice `faltaAltas: ["columnas-nuevas"]`. Lo prueba `columnas-fallidas.test.ts`. En ese caso no se abre la venta: se exporta, se mira el error del registro y se decide con quien mantiene el proyecto. **Volver a la versión anterior se puede mientras no haya órdenes cerradas.** Esa versión no conoce las órdenes que este código cierra sin pagar (`metodo` en `devuelta` o `reemplazada`) y las toma como abiertas: un pago que llegue con su nota la completaría. Con la venta cerrada no nace ninguna orden, así que alcanza con no usar `cerrar` ni `compra anular` hasta abrirla. Más adelante, antes de volver atrás, mirar en la exportación que ninguna orden tenga `metodo` en `devuelta` o `reemplazada`. La primera vez que el portero lea la cuenta de cobros, un pago que no sea USDC que ya tenga (por ejemplo, unos centavos de XLM de un desconocido) queda en los sueltos como `otro-activo`: no da nada, no toca ninguna orden y la vigilancia no mira los sueltos. Abrir la venta es el despliegue 2, con la lista de dos cuentas y nunca con `"todos"` antes del evento.

Las rutas nuevas:

- `GET /v1/carga/cupo` contesta `{"abierta": true}` o `{"abierta": false}`. Es abierta a cualquier origen y sin sesión, como el cupo, y ante cualquier duda contesta cerrada. Tampoco pasa por la regla de límite de Cloudflare: la limita el propio portero con su propio contador, al mismo número de consultas por dirección y por hora que el cupo.
- `POST /v1/admin/ordenes/cerrar` `{orden, ref}`, con la clave de cupones (`node scripts/cupones.mjs cerrar --orden ABCD2345 --ref devolucion-0002`), cierra una orden pagada a medias y dice cuánto devolver y a quién. **Primero se cierra y después se devuelve**: así un pago que llega en el medio no completa la orden con plata ya devuelta. Lee antes los pagos nuevos. Si la orden ya se completó contesta `409 orden-pagada` y no hay nada que devolver. Con Horizon caído contesta `502 red` y no cierra.
- Los pagos sueltos suman dos motivos: `repetido`, un pago a una orden ya pagada (no da otro paquete), y `cerrada`, un pago a una orden cerrada. Se devuelven a mano y se marcan con `devuelto`, o se asignan a otra orden abierta de la persona con `asignar`. A una orden pagada o cerrada no se asigna nada (`409 orden-pagada` u `orden-cerrada`).
- `POST /v1/alta/pago` de una orden cerrada contesta `410 orden-cerrada` después de leer los pagos nuevos, y `ordenes/pagada` no la marca (`409 orden-cerrada`).

### La compra con QR

- **El permiso de empezar**, `POST /v1/compra/empezar` `{producto}` con la sesión de la persona. Lo da con la compra con QR abierta, la persona en la lista del piloto, lugar en las compras del día (`COMPRAS_QR_DIA` entre todos y 3 por persona, contando cada cambio de producto) y créditos por encima del piso, de lo reservado por las compras en curso, de `RESERVA_CARGA_CREDITOS` y de lo que reserva esta compra (380 la primera vez de la persona o 150 las siguientes, más lo que promete el paquete). Una compra sin cargar reserva una hora: pasada la hora, avisar la carga contesta `409 permiso-vencido` y empezar la renueva. Cargada, reserva hasta 7 días desde el permiso o desde el aviso de carga, lo que sea más nuevo, o hasta pagarse o anularse. Lo reservado por las compras cargadas va encima del piso para todo lo nuevo: con los créditos justos, los canjes y las órdenes nuevas se pausan antes de comerse lo que necesita alguien con su dinero en camino. Lo de una compra sin cargar solo frena otras compras, nunca un canje.
- **El aviso de carga**, `POST /v1/compra/cargar` `{producto}`. El sitio lo manda antes de crear la orden de carga y no la crea sin un `200`. Desde ahí el recargo queda atado a la persona: toda orden suya lo lleva hasta que se pague, y sus órdenes sin pagar de antes se cierran (lo que llegue con su nota va a los sueltos como `cerrada`, para devolverlo o asignarlo a la orden con el recargo). Si una de esas órdenes sigue sin vencer, el aviso pregunta antes con `409 orden-abierta` (la persona pudo haberla pagado desde otra app) y la cierra solo si el sitio vuelve a avisar con `reemplazar: true`. Un pago que ya estaba en camino no se pierde: si entró a la red hasta 2 minutos después del cierre y llega al 95 %, la orden queda pagada igual y la bitácora dice `orden-honrada`. Lo mismo vale para las órdenes que cierra una anulación. Un aviso por vez: a menos de 3 minutos del último que dio el sí, otro aviso de la misma compra contesta `409 cargando`, así dos equipos de la misma persona no crean dos QR. Y como mucho 3 avisos que dan el sí por compra en 7 días: cada sí deja crear otra orden de carga y la reserva cuenta una sola. El cuarto contesta `409 tope-de-avisos`. La persona puede pagar su orden con el recargo por otro medio. Si nunca tuvo QR, la compra se anula con `compra anular`.
- **La persona anula su compra**, `POST /v1/compra/anular` `{producto}` con su sesión. El sitio lo pide cuando la orden de carga falló después del aviso y no hubo QR. Vale solo hasta 30 minutos después del último aviso que dio el sí, si ninguna orden suya recibió algo y como mucho dos veces por persona en 7 días (después, `409 tope-de-anulaciones`). Suelta la reserva y NO el recargo: la compra sigue y su recargo va en toda orden de la persona, así una carga terminada y después anulada no sale gratis. Para reintentar, empezar renueva esa misma compra. El recargo lo suelta solo quien opera, con `compra anular`. Pasados los 30 minutos contesta `409 plazo-vencido`. Después de anular, el sitio sigue viendo la compra abierta con su recargo (`compraQr.abierta` con `cargada: true` y `compraQr.recargoPendiente`): quien no llegó a cargar nada y después paga con dólares digitales de otra app paga también el recargo. Durante el piloto, mirar `recargosPendientes` en `estado` cada día y anular con `compra anular` la compra de quien nunca tuvo QR.
- **El permiso de terminar** vale mientras la compra cargada reserva: la orden de su producto sale aunque la venta esté pausada y sin mirar el piso. Pasado eso, la orden pasa por la pausa y el piso como cualquier otra. `ALTAS_PAGO = "0"` la frena igual: es el interruptor de emergencia, y entonces el dinero queda en la cuenta de la persona.
- **La lista del piloto**, con la clave de cupones: `node scripts/cupones.mjs piloto sumar --cuenta G...`, `piloto sacar --cuenta G...` y `piloto listar`. Sacar a alguien frena lo nuevo y no lo que ya tiene en camino. Por administración entran hasta 50 cuentas. Con `COMPRAS_QR_PILOTO` vacía, una sola cuenta sumada a mano ya pone la lista: desde ahí la orden en dólares digitales también pide estar en ella (`503 fuera-del-piloto`), y vuelve a no mirarla recién cuando se saca la última. Con `COMPRAS_QR_PILOTO = "todos"` y `COMPRAS_QR_TODOS = "1"` la lista no frena a nadie: `piloto listar` lo dice primero, y a una persona se la frena cambiando la variable.
- **Anular una compra que no se pagó**, `POST /v1/admin/compras/cerrar` `{compra, ref}` o `{usuario, ref}`, con la clave de operar: `node scripts/cupones.mjs compra anular --compra 12 --ref soporte-0001` (o `--usuario` con el id de la persona en Pollar). El número de la compra y el id salen de la exportación, tabla `compras_qr`. La herramienta toma la clave de `TINKAZO_OPERAR_TOKEN` o, si no está, de `ADMIN_TOKEN`. La compra queda cerrada con el motivo `anulada`: su recargo deja de ir en las órdenes de la persona, su reserva se suelta y sus órdenes sin pagar se cierran (lo que llegue con su nota va a los sueltos). Es la salida cuando la orden de carga falló después del aviso y nunca hubo QR, y la forma de soltar la reserva de una compra que quedó a medias. Si la compra tiene órdenes sin pagar, lee antes los pagos nuevos (con Horizon caído, `502 red` y no anula). Si una orden suya recibió algo, `409 orden-con-pago`: primero se resuelve ese pago con `sueltos`, `asignar` o `cerrar`. Ya pagada, `409 compra-pagada`. Otra vez es lo mismo (`repetido`).
- **Qué mirar en `estado`**: `reservasCompras` (lo reservado por las compras en curso) y `margenLibre` (el margen menos esas reservas: lo que de verdad queda para los canjes, y el número que va en la cuenta de Antes del evento mientras la venta esté abierta). Si aparece `faltaAltas`, una variable está mal escrita y lo suyo quedó cerrado. Si los créditos no cubren el piso más esas reservas, el vigilante avisa con su propio problema (Créditos de Pollar bajo las compras en curso), y el flujo de GitHub de respaldo también.

## Si el proveedor de cuentas corta el ingreso: el plan B del ingreso

- **Qué es.** `VITE_INGRESO_PLAN_B` es una bandera del build, apagada por defecto y prendida hoy en el build de producción (ver la tabla de banderas más abajo). Solo se aplica en el modo Prueba, así que en Oficial no se ve. Con `1` y solo en el modo Prueba, cuando entrar con Google o con un correo falla por algo que no es de la persona (Pollar contesta con error, tarda de más o no deja crear la cuenta), el aviso suma el botón Sortear sin cuenta. Lleva al modo libre: la lista se cierra en el navegador, no queda sello en Stellar, el sorteo no aparece en Mis sorteos y el comprobante dice que falta un testigo. En Oficial nunca aparece, y siempre lo elige la persona.
- **Cuándo se prende.** Solo si durante un evento el ingreso falla para varias personas a la vez (por ejemplo, al llegar al tope de cuentas del plan de Pollar) y reintentar no lo arregla. En Vercel, la variable `VITE_INGRESO_PLAN_B=1` en Production y una publicación nueva: se lee al construir, así que el cambio llega con la publicación y no al instante.
- **Cómo se apaga.** Vaciar la variable (o poner `0`) y publicar de nuevo. Con la bandera apagada la elección ya hecha deja de valer y el botón de sellar vuelve a pedir la cuenta.

## Qué no hacer

- **No desplegar durante el evento.** Un despliegue reinicia el objeto: la memoria de sesiones y los contadores de intentos vuelven a cero y todos pasan a ser «nuevos».
- **No rotar `CUPON_SECRETO` con cupones vivos.** Cambiarlo anula todos los cupones que no se canjearon.
- **No dejar iguales la clave de operar y la de cupones.** Si son iguales, lo de cupones no se atiende (`503 claves-iguales`).
- **No pegar una clave en un comando, un chat o una captura.** Van en variables de entorno.
- **No desplegar sin `--env mainnet` ni sin `--config wrangler.toml`.** Sin `--env` se despliega el portero de Prueba en `p.tinkazo.app`; sin `--config`, wrangler puede tomar otro `wrangler.json` que encuentre hacia arriba. Y siempre con la versión probada de wrangler (4.160.0), no la última del día.
- **No cargar toda la plata en la cuenta que paga.** La llave del Worker solo puede gastar comisiones, pero hasta lo cargado.
- **No dejar las tarjetas boca arriba ni sacarles foto.**
- **No prender los pagos de premios, los retiros ni el alta de quien ganó el día de un evento.** Prenderlos pide desplegar, y un despliegue reinicia el objeto.
- **No volver a una versión anterior del portero con pagos en el aire.** La versión de antes no ve las tablas nuevas, y un costo de retiro que no se leyó todavía se podría atar a una orden abierta. El orden para volver está en la sección de los pagos.
- **No vaciar `VITE_ALTA` en Vercel antes de revertir los textos.** Las páginas de lectura dicen que con un cupón de evento el modo Oficial es gratis, y la publicación de producción (`VERCEL_ENV=production`) no sale sin `VITE_ALTA=1` (`src/stellar/alta-build.ts`): con la variable vacía el build falla y queda la publicación anterior. Para quitar el acceso por cupón, primero se revierte el commit que puso esos textos y después se vacía la variable.
- **No publicar los textos del regalo antes de que el portero lo dé.** Las páginas que prometen los primeros 3 sorteos oficiales gratis se leen aunque el sitio abra en Prueba, y la publicación de producción no sale con esas frases sin `VITE_REGALO=1` (`src/alta-textos-con-cobro.ts`): el build falla y queda la publicación anterior. El orden: desplegar el portero con el regalo, probarlo con una cuenta nueva del equipo, poner `VITE_REGALO=1` en Production y después unir los textos.

## Los pagos de premios, los retiros y el alta de quien ganó

Además de los sellos y los sorteos, el portero de mainnet puede pagar la comisión de la red de dos pagos de dólares digitales y dar de alta a quien ganó un premio. Son tres cosas aparte, cada una con su variable en `[env.mainnet.vars]` de `workers/patrocinio/wrangler.toml`. Nacen apagadas en el código y solo valen en la red principal y con `ALTAS = "1"`. En el repositorio las tres están en `"1"` en `[env.mainnet.vars]` desde el cambio `c2aec150`. Con las tres apagadas el portero hace lo de siempre: las rutas nuevas dan `404 no-existe` y `estado` y `cupo` no traen nada nuevo.

- **El pago de un premio** (`POST /v1/patrocinio/pago` con `{"forma":"premio","xdr":...}`). Quien organizó un sorteo le paga a quien ganó, desde su propia cuenta, con la nota `tk:premio:<sorteo>:<puesto>`. No lleva sesión: la firma de la cuenta que paga prueba quién es. El portero lo paga solo si esa cuenta está en su libro, el sorteo es suyo, ya se sorteó, el puesto existe, el sello lo pagó el portero, el `draw` de ese mismo sorteo también lo pagó el portero con ese sello (un sello respalda un solo sorteo: otro igual sellado por fuera no tiene premios por acá) y ese puesto no se pagó antes por esta ruta.
- **El retiro con su costo** (`forma: "retiro"`). Una persona saca dólares digitales de su cuenta a otra, y en la misma transacción paga el costo de `COSTO_RETIRO` a `CUENTA_COBROS`. Vale desde cualquier cuenta. El portero reconoce ese costo por la transacción que él mismo pagó: no cae a los pagos sueltos ni se confunde con una orden, y la nota de un retiro nunca se lee como la de una orden.
- **El alta de quien ganó** (`POST /v1/alta/premio`, con la sesión de Google de quien organiza y `{"sorteo","puesto","cuenta"}`). La cuenta de quien ganó entra al libro sin cupón y sin sorteos, solo para activarse y recibir su premio: no puede sellar ni sortear. El portero no puede saber quién ganó (el contrato guarda la huella de la lista, no las cuentas): lo nombra quien organiza, y lo único que se comprueba es que el sorteo sea suyo, esté sorteado, tenga ese puesto y que el portero haya pagado su sello y su `draw`, como en el pago de un premio. Una vez por sorteo y puesto. Mientras no se active, cuenta en el piso como cualquier alta (`CREDITOS_POR_ALTA`, hoy en `"0"`), y si la cuenta ya existe en la red no hace falta nada (`no-hace-falta`).

La comisión de la red la paga la cuenta que paga los sellos, con un presupuesto de 24 horas aparte del de ellos: un abuso de pagos no deja sin sellos al evento, ni al revés. **Los pagos nunca vuelven a Pollar**: con el portero apagado o devuelto a Pollar, un premio o un retiro no sale (`503 apagado`) y el sitio lo dice. El alta de quien ganó no mira ese modo, como los cupones. El contrato de las dos rutas está en [workers/patrocinio/README.md](../workers/patrocinio/README.md).

| Variable | Hoy | Qué hace |
|---|---|---|
| `PAGOS_PREMIO` | `"1"` | Con `"1"`, el pago de un premio. Pide `ALTAS = "1"` y el contrato oficial. Sin `ALTAS`, `faltaAltas` dice `pagos-premio` y queda apagada |
| `RETIROS` | `"1"` | Con `"1"`, el retiro con su costo. Pide `ALTAS = "1"`, `CUENTA_COBROS` propia y `COSTO_RETIRO` bien escrito. Si falta algo, `faltaAltas` dice `retiros` o `costo-retiro` |
| `ALTAS_PREMIO` | `"1"` | Con `"1"`, el alta de quien ganó. Pide `ALTAS = "1"` y el contrato oficial. Sin `ALTAS`, `faltaAltas` dice `alta-premio` |
| `COSTO_RETIRO` | `"0.50"` | El costo exacto del retiro, en USDC con punto, de 0,01 a 5. Manda sobre el del sitio: si no son iguales, el portero rechaza todo retiro y nunca cobra de más. Vacío, en 0, en 6, con coma o con letras, el retiro no se prende y `faltaAltas` dice `costo-retiro` |
| `TOPE_PAGOS_STROOPS` | `"20000000"` | El presupuesto de las comisiones de los pagos en 24 horas: 2 XLM, aparte del de los sellos. **Solo dígitos** y hasta `"100000000"` (10 XLM): mal escrita apaga los pagos y `faltaAltas` dice `tope-pagos`, también con las formas apagadas |
| `PAGOS_RECHAZADOS_DIA` | `"20"` | Cuántos pagos de cada forma que la red rechazó al aplicarse (y que pagaron comisión) se aceptan en 24 horas entre todas las cuentas. Lo que está en el aire tiene su propio tope, en el código. **Solo dígitos** y hasta `"100"`: mal escrita apaga los pagos y `faltaAltas` dice `pagos-rechazos` |
| `ALTAS_PREMIO_DIA` | `"100"` | Cuántas altas de quien ganó se dan en 24 horas entre todos. **Solo dígitos** y hasta `"300"`: mal escrita apaga el alta y `faltaAltas` dice `altas-premio-dia` |

Los topes que se cambian pidiendo un despliegue (están en el código) y los que se mueven en caliente:

| Tope | Cuánto | Cómo se cambia |
|---|---|---|
| Comisiones de los pagos, en 24 horas | 2 XLM | `TOPE_PAGOS_STROOPS`, o en caliente hasta 10 XLM |
| Pagos rechazados por la red, por forma y entre todos, en 24 horas | 20 | `PAGOS_RECHAZADOS_DIA`, o en caliente hasta 100 |
| Altas de quien ganó entre todos, en 24 horas | 100 | `ALTAS_PREMIO_DIA`, o en caliente hasta 300 |
| Retiros por cuenta, en 24 horas | 10, y 2 los que la red rechazó | el código |
| Premios por quien organiza, en 24 horas | 60, y 5 los que la red rechazó | el código |
| Premios por sorteo | el menor entre los ganadores y 50 | el código |
| Premios que la red rechazó hacia una misma cuenta, en 24 horas | 2 | el código |
| Intentos que la red no tomó, por cuenta, en 24 horas | 10 | el código |
| Pagos de una cuenta que la red tomó y nunca entraron, en la última hora | 2 | el código |
| Lo que Horizon dice que fallaría, por cuenta y por hora | 20 | el código |
| Pagos en el aire por cuenta | 1 | el código |
| Pagos en el aire a la vez, por forma y entre todos (sin contar los que ya vencieron) | 60 | el código |
| Altas de quien ganó por sorteo, en 24 horas | el menor entre los ganadores y 50 (y 50 por sello del portero) | el código |
| Altas de quien ganó por quien organiza, en 24 horas | el menor entre 30 y una quinta parte del tope del día (20 con 100), y 3 cuando las del día pasaron las cuatro quintas partes | el código, y se mueve con el tope del día |
| Pedidos de pagos por dirección y por hora | 3.000 (una sala entera por la misma wifi activa, sella y sortea), con su propio contador | `POR_IP_POR_HORA` |

**Qué mirar en `estado`.** El bloque `pagos`, que aparece con alguna forma prendida, con algún pago o alta en el día o con alguna pausa: `premio`, `retiro` y `altaPremio`, cada uno con si está prendido y pausado y, además, `enElAire`, `ok24h` y `fallo24h` en los dos pagos y `hoy` y `cercaDelTope` en el alta (`true` cuando las altas del día llegaron al 80 por ciento de `altasPremioDia`: se sube el tope en caliente o se mira quién las pide, y la bitácora lo anota una vez con `alerta-altas-premio`), y también `gasto24h` contra `topeStroops`, `rechazosPorDia`, `altasPremioDia`, y `costosRetiro24h` y `cobradoRetiros24h`, que cuentan los costos de retiro que reconoció la cuenta de cobros. Aparte de `firmas` va `firmasPagos`: las firmas de Pollar que explican los premios y los retiros pagados a cuentas del libro, así `firmasSinExplicar` sigue midiendo solo lo que alguien firma por fuera. Si aparece `faltaAltas`, lo que nombra quedó apagado.

**Pausar y reanudar.** Cada forma se frena sin desplegar, con la clave de operar. `forma` es `premio`, `retiro`, `alta-premio` o `todas`, y la respuesta dice cuáles quedan pausadas. La pausa es un ajuste, no una variable: anda también con las variables apagadas y sobrevive a un despliegue. Frena lo nuevo (`503 apagado` con `detalle: "pausado"`) y deja pasar el reenvío de un pago ya reservado.

```bash
curl -fsS -X POST -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d '{"forma":"retiro"}' $P/v1/admin/pagos/pausar
curl -fsS -X POST -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d '{"forma":"retiro"}' $P/v1/admin/pagos/reanudar
```

**Subir un tope en caliente.** Con uno o más de `presupuestoXlm` (hasta 10), `rechazosPorDia` (hasta 100) y `altasPremioDia` (hasta 300). Más que su techo da `400 techo` y no escribe nada, tampoco de los otros campos. Contesta los topes que quedan y rige en el pedido siguiente. Queda en los ajustes: sobrevive a un despliegue.

```bash
curl -fsS -X POST -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d '{"presupuestoXlm":4}' $P/v1/admin/pagos/tope
```

**Cómo se prenden.** Cambiando las variables y desplegando, con la palabra de quien mantiene el proyecto y nunca el día de un evento. Dos despliegues, los dos antes: primero el código con las tres en `"0"`, y al terminar todo pausado (`forma` en `todas`), y después las tres en `"1"`, todavía pausado hasta el ensayo. La pausa del primero sobrevive al segundo. Después del primero, ya pausado, `estado` trae el bloque `pagos` con las tres formas en `prendido: false` y `pausado: true`, sin `faltaAltas`, y `POST /v1/patrocinio/pago` y `POST /v1/alta/premio` dan `404 no-existe`. Después del segundo, las tres formas dicen `prendido: true` y `pausado: true`, `pagos.retiro.costo.usdc` dice `"0.50"`, `/cupo` trae el bloque `pagos` con `costoRetiro.monto` en 5000000 y las dos rutas contestan `503 apagado` con `detalle: "pausado"`. Antes de cada uno, el exporte de `/v1/patrocinio/exportar` fuera del repositorio. Los créditos: lo de Antes del evento más unos 40 por cada ganador que se espera con cuenta nueva.

**Si quien organiza no tiene la cuenta de Google.** Con una billetera propia no hay sesión y `POST /v1/alta/premio` no sirve. El respaldo es el de siempre, a mano por cada cuenta nueva que ganó, con un sorteo (con `CREDITOS_POR_SORTEO` en `"0"` no sube el piso):
`node scripts/cupones.mjs admitir --cuenta G... --sorteos 1 --dias 30 --ref premio-<sorteo>-<puesto>`

**Volver atrás.** Durante el evento, solo pausar: no se despliega. Para volver a una versión anterior, primero pausar las tres formas y esperar a que `pagos.premio.enElAire` y `pagos.retiro.enElAire` lleguen a 0 (hasta unos 15 minutos), correr `node scripts/cupones.mjs sueltos` para que ningún costo de retiro quede sin leer, guardar el exporte y recién entonces volver. La versión de antes no ve las tablas nuevas: un costo que leyera con la nota numérica de una orden abierta se ataría a esa orden, y eso no se reclasifica. Las altas de quien ganó siguen en el libro y la versión de antes las lee igual.

### El ensayo con plata de verdad

Solo se puede en la red principal. Hace falta una vista previa del sitio que pague premios y retiros con la cuenta de Google y deje activar a quien ganó, y tres cuentas: quien organiza (en el libro, con su línea de dólares digitales y 3 de ellos), **una cuenta de Google nueva que nunca entró al modo Oficial y sin cupón**, y una cuenta propia de destino para los retiros. Se empieza reanudando las tres formas (`forma` en `todas`).

1. **El alta de quien gana.** Quien organiza sella una lista de 2 entradas (la cuenta nueva y otra propia) con 2 ganadores, así la cuenta nueva sale seguro en un puesto, y sortea con el portero (un sorteo pagado por fuera no tiene altas ni premios por acá). Su panel llama a `POST /v1/alta/premio` con el puesto de la cuenta nueva: `200` con `admitida`. La cuenta nueva entra con `/?red=oficial&premio=1`: el paso ofrece Activar sin pedir cupón, activa, llega solo el pedido de la línea y Recibir un premio lo vota. En `estado`: `altas24h` sube uno, `pagos.altaPremio.hoy` queda en 1 y, ya activada, `firmas.activaciones` sube uno. La misma llamada otra vez da `repetido`. Con otra cuenta para el mismo puesto, `409 puesto-usado`.
2. **Premio de 3.** Quien organiza paga el puesto de la cuenta nueva. `200` con `PENDING` y después `ok`. En Horizon, `fee_account` es la cuenta que paga, `inner_transaction.hash` es el hash, la nota es la del premio y `fee_charged` ronda los 200. El comprobante dice Pagado. En `estado`: `pagos.premio.ok24h` en 1 y `firmasPagos.premios` en 1.
3. **El mismo sobre otra vez**: `200` con `DUPLICATE` y `ok`. Otro sobre para el mismo puesto: `409 puesto-usado` con el hash del primero.
4. **Retiro con la nota fija.** Quien ganó retira: llega 1 a la cuenta propia de destino y 0,50 va a cobros, con la nota `tkz-retiro`. En Horizon, los dos pagos van en una transacción que pagó la cuenta del portero. `node scripts/cupones.mjs sueltos` no muestra nada nuevo y `pagosSueltos` queda igual. En el exporte hay una fila en `pagos_sueltos` con `costo-retiro` y `cobrado`, y la de `retiros_cobrados`. **Lo más importante del ensayo**: anotar cuál de los dos hashes trae Horizon en el `transaction_hash` del pago a cobros y si trae `transaction.inner_transaction.hash`.
5. **Otro retiro de 1, con una nota numérica** (12345), a otra cuenta propia: también `costo-retiro`, y ninguna orden tocada.
6. **Un sobre armado a mano** (con un guion local, no con el sitio) con el costo en 0,49: `400 no-permitida` con `costo-monto` y nada en la red.
7. **Pausar el retiro** con la clave de operar: `503 apagado` con `detalle: "pausado"`. Reanudar.
8. **`estado` y el vigilante**: `firmasSinExplicar` no sube por estos pagos ni por la activación.

Mueve 3 dólares digitales entre cuentas propias (1 queda en cobros), unos cientos de stroops de XLM, una activación y unas siete firmas (unos 180 créditos). Si sale bien, se deja reanudado o pausado según decida quien mantiene el proyecto. Si la vista previa del sitio no está a tiempo, el paso 1 se hace con `curl` y el token de la sesión de quien organiza, copiado de la vista previa y sin escribirlo en ningún archivo, y la cuenta nueva se activa con la vista previa del paso.

## Las banderas del sitio y su estado en producción

Las funciones del sitio se prenden con variables `VITE_` que se leen al construir y quedan escritas en su código. Esta tabla dice cuáles trae hoy el sitio publicado. **Leído del sitio publicado el 28 de noviembre de 2026**, del código que sirve tinkazo.app, y vigilado cada día por `pnpm check:banderas`, que baja el sitio, saca el valor de cada variable y falla si una fila ya no coincide o si el sitio trae una variable que la tabla no nombra.

**Quien prende o apaga una bandera en producción actualiza esta tabla en el mismo cambio. Si no, la vigilancia del día siguiente falla.**

- **Sin la variable.** Lo que pasa cuando no está definida. Una variable ausente no es una bandera apagada: `VITE_EQUIPOS`, `VITE_MODOS`, `VITE_FOTO_JUEGO` y las pistas de música nacen prendidas (`VITE_EQUIPOS` y `VITE_MODOS` desde el cambio `7e414660`), y solo un valor de apagado las frena. Las demás nacen apagadas.
- **En producción.** El valor escrito, `sin definir` si el sitio no la trae, o `definida` si la trae y su valor es un monto, una dirección o una llave pública: de esas la tabla no escribe el valor y la comprobación solo mira que exista.
- **Desde cuándo.** Las variables viven en Vercel y ningún archivo del repositorio registra el día en que se pusieron. La única fuente de una fecha es la lista de variables de Vercel, leída el 25 de noviembre de 2026, que dice cuándo figura creada cada una. Muestra la antigüedad en días enteros, así que cada fecha puede correrse un día. Es la fecha de la variable en Vercel y no la de la publicación que empezó a usarla. `VITE_PAGOS`, `VITE_PAGAR_CON_GOOGLE`, `VITE_VOTO_POR_CONTENIDO`, `VITE_RAMPA` y `VITE_CAMPANAS` figuran creadas alrededor del 18 de noviembre de 2026, `VITE_STELLAR_NETWORK` y `VITE_REGALO` alrededor del 20, `VITE_EQUIPOS`, `VITE_MODOS` y `VITE_INGRESO_PLAN_B` alrededor del 12 y `VITE_ALTA` alrededor del 11. De las demás no hay fecha. Una fecha de otro documento sobre una de estas banderas tiene que citar su fuente: el cambio de git que la movió, o esta lectura.
- **Qué no entra.** Las variables `VITE_VERCEL_` las pone el sistema de publicación y no son banderas.
- **Cómo se cambia una fila.** Se cambia la variable en Vercel, se publica de nuevo y en el mismo pedido se corrige la tabla. Si no, la vigilancia diaria falla.

| Variable | Sin la variable | En producción | Qué cambia |
|---|---|---|---|
| `VITE_STELLAR_NETWORK` | abre en Prueba | `mainnet` | La red con que abre el sitio: con `mainnet` abre en Oficial |
| `VITE_ALTA` | apagada, solo con `1` | `1` | El acceso por cupón o por pago en la red principal. Exige `VITE_PATROCINIO_URL_MAINNET` |
| `VITE_ALTA_LIBRE` | apagada, solo con `1` | `sin definir` | Salida de emergencia: activar una cuenta sin acceso confirmado. No vale junto con `VITE_ALTA` |
| `VITE_ALTA_PAGO` | apagada, solo con `1` | `sin definir` | La compra de sorteos |
| `VITE_PAGO_CON_SALDO` | apagada, solo con `1` | `sin definir` | Pagar un paquete con el saldo de la cuenta |
| `VITE_COMPRA_QR` | apagada, solo con `1` | `sin definir` | Comprar un paquete con el QR del banco |
| `VITE_VENTA_ABIERTA` | apagada, solo con `1` | `sin definir` | La venta a la vista de todos. Sin ella, las tres anteriores valen solo en el piloto |
| `VITE_SORTEO_SERVIDOR` | apagada, solo con `1` | `sin definir` | El sorteo lo manda el servidor |
| `VITE_REGALO` | apagada, solo con `1` | `1` | Los primeros 3 sorteos oficiales gratis |
| `VITE_CUENTA_AL_SORTEO` | apagada, solo con `1` | `sin definir` | El paso de la cuenta se abre antes del primer sello oficial y no al entrar |
| `VITE_CAMPANAS` | apagada, con `1` o `true` | `1` | La campaña de una empresa: panel, página del celular y entrada de quien ganó |
| `VITE_CAMPANAS_CON_GOOGLE` | apagada, solo con `1` | `sin definir` | El armador arma de personas y con premio en dólares toda campaña nueva. Pide `VITE_ANOTARSE_SIN_BILLETERA` en `1` |
| `VITE_ANOTARSE_SIN_BILLETERA` | apagada, solo con `1` | `1` | Las campañas de personas: la página del celular las abre y el armador las ofrece con `?identidad=persona` |
| `VITE_GOOGLE_CLIENT_ID` | sin identificador | `definida` | El identificador de cliente de Google con que se abre el botón de las campañas de personas. Es público |
| `VITE_GUARDAR_PERFIL` | apagada, solo con `1` | `1` | La página del celular de una campaña de personas dice que se guardan el correo, el nombre y la foto de quien se anota con Google, y manda el permiso en el alta. Exige `VITE_ANOTARSE_SIN_BILLETERA` |
| `VITE_EQUIPOS` | prendida, se apaga con `0` o `false` | `1` | Los equipos con cupón |
| `VITE_MODOS` | prendida, se apaga con `0` o `false` | `1` | El selector de modos del sorteo |
| `VITE_FOTO_JUEGO` | prendida, se apaga con `0` o `false` | `sin definir` | La foto con el dibujo del juego al compartir |
| `VITE_MUSICA` | pistas prendidas, solo `sintetizada` las apaga | `sin definir` | La música de los juegos: pistas o sintetizada |
| `VITE_VIDEO_DESCARGA` | apagada, solo con `1` | `sin definir` | La descarga del video del sorteo |
| `VITE_INGRESO_PLAN_B` | apagada, solo con `1` | `1` | El plan B del ingreso. Solo se aplica en el modo Prueba: en Oficial no se ve |
| `VITE_PAGOS` | apagada, solo con `1` | `1` | Pagar premio y el panel de ganadores |
| `VITE_PAGOS_ACTIVO` | el USDC de prueba de Circle | `sin definir` | El activo de los premios en testnet |
| `VITE_PAGOS_CUENTAS` | ninguna cuenta | `sin definir` | Cuentas que pagan premios sin ser la que selló |
| `VITE_PAGAR_CON_GOOGLE` | apagada, solo con `1` | `1` | Cargar y pagar el premio desde la cuenta de Google |
| `VITE_VOTO_POR_CONTENIDO` | apagada, solo con `1` | `1` | La cuenta de Google vota solo la transacción que armó la página |
| `VITE_RAMPA` | apagada | `premios` | Tus dólares digitales: ver el saldo y recibir un premio |
| `VITE_RAMPA_CUENTAS` | sin lista de cuentas | `sin definir` | El piloto de la carga con bolivianos |
| `VITE_RAMPA_MINIMO` | sin mínimo, solo en localhost | `sin definir` | Un mínimo de prueba, solo en localhost |
| `VITE_RAMPA_DEMO` | apagada, solo en localhost | `sin definir` | Una demostración de la carga, solo en localhost |
| `VITE_RAMPA_REGISTRO` | apagada, solo con `1` | `sin definir` | El registro de la carga en la consola |
| `VITE_RAMPA_PRACTICA` | apagada, solo en localhost | `sin definir` | La práctica de la carga, solo en localhost |
| `VITE_MONEDAS` | apagada | `sin definir` | Monedas, tiendita y Canjear para quien organiza |
| `VITE_CUENTA_URL` | sin dirección | `sin definir` | Dónde está el servicio de cuenta |
| `VITE_CUENTA_PLANES` | sin cuenta | `sin definir` | La cuenta que cobra el plan del equipo |
| `VITE_PLAN_EQUIPO` | apagada | `sin definir` | La compra del plan del equipo |
| `VITE_ENLACES` | el servicio de enlaces de siempre | `sin definir` | Otro servicio de enlaces cortos |
| `VITE_PATROCINIO_URL` | sin dirección | `sin definir` | La dirección vieja del portero, que vale solo en Prueba |
| `VITE_PATROCINIO_URL_TESTNET` | sin dirección | `sin definir` | El portero de la red de prueba |
| `VITE_PATROCINIO_URL_MAINNET` | sin dirección | `definida` | El portero de la red principal |
| `VITE_POLLAR_PUBLISHABLE_KEY` | sin entrada con Google | `definida` | La llave publicable del proveedor de cuentas |
| `VITE_POLLAR_PUBLISHABLE_KEY_MAINNET` | cae a la de siempre | `definida` | La misma llave, para la red principal |
| `VITE_POLLAR_PUBLISHABLE_KEY_TESTNET` | cae a la de siempre | `sin definir` | La misma llave, para la red de prueba |
| `VITE_RETIRO_COSTO` | no se cobra el retiro | `definida` | El costo del retiro |
| `VITE_RETIRO_CUENTA` | no se cobra el retiro | `definida` | La cuenta que recibe el costo del retiro |
| `VITE_COMISION_PB` | no se cobra a las campañas | `definida` | Los puntos básicos que se cobran a una campaña |
| `VITE_COMISION_MINIMO` | no se cobra a las campañas | `definida` | Lo menos que se cobra a una campaña |
| `VITE_COMISION_CUENTA` | no se cobra a las campañas | `definida` | La cuenta que recibe el cobro a las campañas |
| `VITE_EVENTO_AL_PAGAR` | apagada, solo con `1` | `sin definir` | El armador cobra y activa la campaña de personas con premio en mano, con su tamaño, y el panel cobra ese borrador |
| `VITE_EVENTO_CON_DOLARES` | apagada, solo con `1` | `sin definir` | El armador y el panel suman el evento a la campaña de personas con dólares |
| `VITE_EVENTO_PRECIO_CHICO` | no se cobra el evento | `sin definir` | El precio del evento de hasta 150 personas |
| `VITE_EVENTO_PRECIO_GRANDE` | no se cobra el evento | `sin definir` | El precio del evento de hasta 300 personas |

## La campaña de una empresa

Es el sorteo de una empresa por QR: la empresa pone el premio, la gente se anota desde el celular con su cuenta de Google y quien organiza lo maneja desde un panel de la herramienta, que se abre con `?campana`. Junta cuatro piezas: el portero (comisiones, altas y pagos), el servicio de conteo, la sala de campaña (`workers/sala`, en `s.tinkazo.app`) y el sitio. Esta sección dice cómo se prepara, qué se despliega y en qué orden, qué se prueba antes, qué se hace el día y qué queda para después. Lo del portero (el pago de un premio, el retiro con su costo y el alta de quien ganó) no se repite: está en la sección anterior, Los pagos de premios, los retiros y el alta de quien ganó, y acá se enlaza. El contrato de la sala, ruta por ruta, está en [workers/sala/README.md](../workers/sala/README.md), en Las salas de campaña firmadas.

### El archivo de la campaña y su firma

La campaña es un archivo JSON que firma Tinkazo. La sala no crea nada que no venga firmado, y el sitio solo muestra lo que la sala le entrega tal como lo firmó.

- **Qué lleva.** Lo que leen `leerCampana` (`src/campana/modelo.ts`) y la sala (`leerTextoDeCampana`, `workers/sala/src/campana.ts`): `v` en 1, `evento` (de 3 a 40 letras minúsculas, números y guiones), `red` (`mainnet` o `testnet`), `estado`, `empresa` (nombre de hasta 40 letras, logo o `null`, color o `null`), `lugar` y `bases` en español y en inglés, `zona` horaria, `premios` (de 1 a 10 montos enteros escritos como texto, en unidades de siete decimales: `"10000000"` es un dólar digital y el mínimo es un centavo, salvo en una campaña de personas con premio en dólares, donde es 1 dólar digital, como se dice al final de este punto), las horas `abre_ms`, `cierra_ms`, `sorteo_ms` y `recibir_hasta_ms` (en ese orden, con `cierra_ms` igual o menor que `sorteo_ms`), `entrada` (`google` o `google-correo`), hasta 8 `pasos` (los pedidos de la empresa: una red social, un enlace o un texto), `anotadas` (un entero, en 0 al firmar) y `contrato`, `promo` y `comprobante` en `null`. Puede traer `organizadora`, una cuenta G: con ella, solo esa cuenta puede sellar la lista. El archivo se arma a mano, fuera del repositorio. En una campaña de personas con premio en dólares cada premio es un envío desde la cuenta de quien organiza, y ninguno puede ser menor a 1 dólar digital, lo menos que llega con un envío. Al activarla al pagar lo frenan el panel y la sala (ver La campaña de personas con premio en dólares, más abajo). Estos dos lectores no lo miran, así que una que firme Tinkazo a mano con el firmador se arma con cada premio de 1 dólar digital para arriba.
- **El tamaño.** Una campaña de personas puede traer `aforo`, un entero de 2 a 300: hasta cuántas personas se anotan. La sala lo guarda al crear su sala y no anota a nadie más allá. Sin el campo se anotan hasta 300, como siempre. Lo arma el armador cuando la campaña paga el evento (El cobro del evento, más abajo), y lo revisa el lector de la sala: con otra cosa, o en una campaña sin la identidad de persona, no se firma.
- **El plazo para recibir.** `recibir_hasta_ms` es un dato del archivo y nada lo hace cumplir: ni el sitio ni la sala cierran la entrada de quien ganó cuando pasa. Quien organiza decide qué hacer con un premio que no se recibió (ver Después del evento, más abajo).
- **Cómo se firma.** Con `scripts/campana-firmar.mjs`, desde la raíz del repositorio y con sus tres opciones:

```bash
# Una sola vez: guarda la llave privada en ese archivo y muestra solo la pública. No pisa un archivo que ya existe.
node scripts/campana-firmar.mjs --nueva-llave <archivo fuera del repositorio>
# Firma una campaña: escribe <campaña>.firmada.json al lado del archivo original.
node scripts/campana-firmar.mjs --llave <archivo de la llave> --campana <campaña.json>
# Un par de llaves descartable para probar la sala en local. No escribe ningún archivo.
node scripts/campana-firmar.mjs --nueva-llave-prueba
```

- **Dónde va cada llave.** La pública se escribe en `workers/sala/src/firma.ts` (`LLAVE_CAMPANAS_HEX`), y sin ella la sala contesta `503 sin-llave` y no crea ninguna campaña. La privada no se versiona, no se manda a ningún Worker y no se pega en un chat. El firmador se niega a escribirla dentro del repositorio, también por un enlace simbólico o desde una copia de trabajo, y se niega a dejar el archivo firmado ahí: quien tiene primero ese archivo crea la sala del evento y se queda con su token.
- **Lo que revisa antes de firmar.** Corre los dos lectores que después leen el archivo, el de la sala y el del sitio, y no firma nada que alguno rechace: dice cuál lo rechazaría y por qué campo. También exige que `cierra_ms` sea una hora futura.
- **Un evento, una sala viva.** Cada `evento` puede tener una sola sala a la vez, y el token de quien organiza vive en el navegador que la creó. Por eso se firman dos archivos con eventos distintos por cada evento real: si se pierde el token de uno, el otro sirve. La sala vive 24 horas desde que se crea, y se crean como mucho 20 por día.
- **Quién sella se decide antes de firmar.** Con `organizadora`, el panel no deja sellar con otra cuenta: pide entrar con la que termina en esas letras. Si igual llegara un sello de otra cuenta, la sala lo rechaza con `organizador-distinto`, y para entonces ese sello ya quedó en la red y gastó un sorteo. Un archivo sin `organizadora` deja sellar a cualquier cuenta.

### Qué se despliega, en qué orden y por qué

Para una campaña nueva, el código del sitio sube antes, con las banderas de esa campaña apagadas: así ya está publicado cuando la sala nueva exista, y con las banderas apagadas la campaña no se ve. Hoy `VITE_CAMPANAS` y las de pagos ya están prendidas, como dice la tabla de banderas. Después va este orden, y cada paso se comprueba antes de seguir. Con gente adentro no se despliega el portero ni el sitio. La sala solo se despliega para los cortes 3 a 5 de Cómo cortar una campaña: la lista, las fases y la alarma están guardadas en el almacenamiento de la sala y sobreviven, y los celulares siguen preguntando solos y se ponen al día en menos de un minuto.

1. **El portero**, con los tres pagos desplegados apagados y pausados, y después prendidos y pausados. Es lo primero porque el sello y el sorteo de la campaña, el alta de quien ganó y los pagos pasan por él, y porque cada despliegue suyo reinicia su memoria. Se hace como dice Cómo se prenden, en la sección de los pagos: dos despliegues y un exporte antes de cada uno.
2. **El servicio de conteo** (`workers/enlaces`, en `c.tinkazo.app`). Va antes que las banderas del voto porque la lista cerrada de lo que cuenta incluye el error `cofirmaDistinta`, el que sale cuando el voto por contenido frena una firma. Un conteo anterior rechaza ese aviso entero y justo la falla que más importa no se vería.
3. **La sala** (`workers/sala`), con su secreto cargado y probada contra producción (más abajo). Va antes de las banderas del sitio porque con `VITE_CAMPANAS` la página del celular y el panel empiezan a hablar con ella. Si la campaña avisa por correo, en el ensayo se prueba con una cuenta propia y después se despliega la sala con `CORREO_GANADORAS = "1"`, antes de abrir la inscripción. Se comprueba que el estado público diga `"correo": true`. Si queda en `"0"`, el celular no promete el aviso y quien organiza avisa por sus canales.
4. **El sitio, con las banderas** de la campaña y de los pagos, y una publicación nueva: se leen al construir.

La sala y el conteo se despliegan cada uno desde su carpeta, con la sesión de `wrangler login` de la cuenta de Tinkazo y con la versión probada de wrangler que ya usa el portero: `npx wrangler@4.160.0 deploy`. Un despliegue reemplaza todas las variables por las del `wrangler.toml`: antes, anotar las que están arriba (`npx wrangler@4.160.0 deployments list` dice la versión y `versions view` sus variables) y compararlas con las del archivo, y no seguir si alguna se va o cambia sin que se espere.

**La regla de límite de Cloudflare.** La sala no tiene hoy una regla delante: la cubren sus propios topes (300 personas por sala, 300 altas por minuto y 300 rechazos por conexión). Sumarla pide ampliar la única regla de la zona con `s.tinkazo.app`, y lo decide quien mantiene el proyecto.

**Las variables de la sala**, en `[vars]` de `workers/sala/wrangler.toml`, y el secreto:

| Variable | Hoy | Qué hace |
|---|---|---|
| `POLLAR_SECRETO` | secreto | La misma llave secreta del portero de la red principal. Se carga con la sala ya desplegada, desde `workers/sala`, con `npx wrangler@4.160.0 secret put POLLAR_SECRETO`, por la entrada estándar y nunca escrita en un comando ni en pantalla. Sin ella, nadie se anota: la sala contesta `503 sin-pollar`. |
| `POLLAR_APP_ID` | el valor público de la app | El id de la app del proveedor de cuentas en la red principal, el mismo del portero. Una sesión de otra app da `403 otra-app`. |
| `RPC_MAINNET` | dos direcciones, separadas por coma | Donde la sala lee el sello y el resultado en la red principal. Los prueba en ese orden, con un tope de diez segundos cada uno. Si ninguno contesta, el sello o el resultado dan `502 red` y la sala conserva su fase. |
| `PASE` | `"1"` | Exige el pase del QR. Solo `"0"` lo apaga, y es una salida de emergencia (Cómo cortar, más abajo). |
| `SOLO_GOOGLE` | `"estricto"` | Deja entrar solo a quien el proveedor dice que es de Google. Cualquier otro valor, o ninguno, también es estricto. `"suave"` es una salida de emergencia que además deja entrar, y cuenta aparte, a quien el proveedor no dice por dónde entró. `"suave"` solo abre el alta de las personas: quien organiza, para activar o recuperar una campaña, sigue necesitando entrar con Google. Una vía que no es Google no entra en ningún modo. |
| `CORREO_GANADORAS` | `"1"` | El aviso por correo a quien gana nace apagado en el código y hoy está prendido. Solo `"1"` lo prende, y hace falta además `CORREO` (el enlace `[[send_email]]` del archivo), `CORREO_DE` (una dirección del dominio ya habilitado para el envío) y `POLLAR_SECRETO`. Si falta algo, la sala no reserva ni manda nada y su estado público dice `"correo": false`, y el celular no promete el aviso. |
| `PERFILES` | `"1"` | El perfil de quien se anota con Google en una campaña de personas nace apagado en el código y en la red principal está prendido desde el 28 de noviembre de 2026. Solo `"1"` lo prende, y hacen falta además `DIFERIDA = "1"` y el `GOOGLE_CLIENT_ID` de las campañas de personas. Prendido, y solo si el pedido del celular trae el permiso, la sala guarda el correo, el nombre y la dirección de la foto en la tabla `perfiles` del objeto de cupos, que no se borra con la sala. Con `"0"` no se guarda nada del token. Prendida, el estado público de una campaña de personas trae `"perfil": true`, y así la pantalla dice que se guarda solo cuando es verdad. Qué se guarda y en qué orden se prende está en El perfil de quien se anota, más abajo. |
| `EVENTO_AL_PAGAR` | `"0"` | El cobro del evento de la campaña de personas con premio en mano. Solo `"1"` lo prende, y con él esa campaña se activa sola al pagar el evento de su tamaño. Nace apagado. Ver El cobro del evento, más abajo. |
| `EVENTO_CON_DOLARES` | `"0"` | El cobro del evento de la campaña de personas con premios en dólares: solo `"1"` lo prende, y con él esa campaña suma el evento al costo del servicio. Nace apagado. |
| `EVENTO_PRECIO_CHICO` | `""` | Lo que cuesta el evento de hasta 150 personas, en dólares digitales con punto y hasta dos decimales. Vacío, no se cobra el evento. |
| `EVENTO_PRECIO_GRANDE` | `""` | Lo mismo, hasta 300 personas. Vacío, no se cobra el evento. |
| `VIDA_PRUEBA_MS` y `LLAVE_CAMPANAS_PRUEBA` | no están | Solo para probar en local. En una campaña solo valen para pedidos que llegan a `localhost`: en un Worker desplegado se ignoran, para que un valor olvidado no le corte la vida a la sala de un evento. |

**Las variables del sitio**, en Vercel, que se leen al construir. Se escriben sin salto de línea (con `printf`): varias solo prenden con un `1` exacto y se apagan sin aviso con cualquier otra cosa.

| Variable | Qué hace |
|---|---|
| `VITE_CAMPANAS` | Prende la campaña: el panel de quien organiza (`?campana`), la página del celular (`participar.html`), la entrada de quien ganó (`?premio=1`) y el aviso del sello a la sala. Vale `1` o `true`. Apagada, `participar.html` dice que las campañas no están abiertas. No tiene freno de valor: con otro valor queda apagada sin que el build avise. `?demo=campana` abre aunque esté apagada, así que no sirve para comprobarla. |
| `VITE_CAMPANAS_CON_GOOGLE` | `1`: el armador arma de personas, y con premio en dólares, toda campaña nueva. La gente se anota con Google sin recibir una cuenta y quien organiza le manda el premio a cada persona que gana. Solo el `1` exacto la prende, y solo junto con `VITE_ANOTARSE_SIN_BILLETERA=1`: sola no hace nada. Cambia el armador y nada más: ni la sala ni la página del celular la miran. Con ella prendida, `?identidad=cuenta` en la dirección arma una campaña de cuentas y `?identidad=persona` una de premio en mano. No se prende antes del ensayo con plata: el orden está en La campaña de personas con premio en dólares, más abajo. |
| `VITE_ANOTARSE_SIN_BILLETERA` | `1`: la página del celular abre las campañas de personas (su texto firmado trae `"identidad": "persona"`) con el botón de Google para sitios web, y el armador de campañas las ofrece con `?identidad=persona` en la dirección. Solo el `1` exacto la prende. Apagada, una campaña de personas dice que todavía no se puede abrir desde ese sitio y las demás campañas no cambian en nada. Va junto con `VITE_GOOGLE_CLIENT_ID` y con la sala prendida (`DIFERIDA` y `GOOGLE_CLIENT_ID`, en `workers/sala/README.md`). |
| `VITE_GOOGLE_CLIENT_ID` | El identificador de cliente de Google de Tinkazo, el mismo que la sala tiene en `GOOGLE_CLIENT_ID`. Es público. Sin él, o con el interruptor apagado, ninguna campaña de personas abre. El guion de Google (`accounts.google.com/gsi/client`) se baja solo en la previa de esas campañas. La única política de contenido que manda el sitio es `frame-ancestors 'self'` en `/participar.html` y en `/crear-campana.html` (`vercel.json`), que son las páginas donde se carga el guion, y no frena ni el guion ni el botón. Si se agrega `script-src`, `frame-src` o `connect-src`, tiene que dejar `https://accounts.google.com` y `https://accounts.google.com/gsi/`, y la cabecera existente se amplía: no se reemplaza. |
| `VITE_RAMPA` | `premios`: Tus dólares digitales deja ver el saldo y recibir un premio, y nada más. La entrada de quien ganó no abre con la rampa apagada. No va junto con `VITE_PAGO_CON_SALDO=1` ni `VITE_COMPRA_QR=1`: el build no sale. En este modo (y en `recibir` y con la rampa apagada), una cuenta de Google que puede guardar dinero no sella ni sortea mientras el voto por contenido no esté prendido: la puerta del premio, en el apartado de abajo. |
| `VITE_VOTO_POR_CONTENIDO` | `1`: en la red principal, el navegador de una cuenta de Google vota solo la transacción que armó la página. Es lo que levanta la puerta del premio. No va junto con `VITE_PAGO_CON_SALDO=1`, `VITE_COMPRA_QR=1`, `VITE_RAMPA=pollar` ni `VITE_RAMPA=recibir`, y un valor que no es `1` ni `0` frena el build. El build no lo ata al modo premios: sin el voto, en ese modo una cuenta de Google con la línea del dólar digital no sella ni sortea (la puerta del premio). |
| `VITE_PAGOS` | `1`: Pagar premio y el estado de cada pago. Solo `1` exacto. |
| `VITE_PAGAR_CON_GOOGLE` | `1`: quien organiza carga dólares digitales y paga el premio desde su cuenta de Google. Pide `VITE_RAMPA=premios`, `VITE_VOTO_POR_CONTENIDO=1`, `VITE_PAGOS=1` y `VITE_PATROCINIO_URL_MAINNET` con la dirección del portero oficial. |
| `VITE_PATROCINIO_URL_MAINNET` | La dirección del portero de la red principal: https, sin ruta ni consulta, y la oficial: con pagar con Google, el build no deja que mande lo firmado a otra. |
| `VITE_RETIRO_COSTO` y `VITE_RETIRO_CUENTA` | El costo del retiro y la cuenta que lo recibe. Van juntas. El build exige que la cuenta sea la `CUENTA_COBROS` del portero, letra por letra, y con el costo prendido exige también el voto y la dirección del portero. No compara el costo con `COSTO_RETIRO` del portero: se miran a ojo, y si no son iguales el portero rechaza todo retiro. En la publicación de producción, además, la respuesta de la portada sobre cuánto cuesta tiene que decir ya el costo, en el mismo commit que lo prende. |
| `VITE_PAGOS_CUENTAS` | Direcciones G, separadas por coma, de cuentas que pagan premios sin ser la que selló. Un pago mandado desde una de ellas con la nota `tk:premio:<sorteo>:<puesto>` figura como pagado en el comprobante. |
| `VITE_EVENTO_AL_PAGAR` | `1`: el armador cobra y activa la campaña de personas con premio en mano, que elige su tamaño con botones, y el panel cobra ese borrador. Solo el `1` exacto la prende. Pide las tres `VITE_COMISION_*` y los dos precios, y la sala con los mismos valores. Ver El cobro del evento, más abajo. |
| `VITE_EVENTO_CON_DOLARES` | `1`: el armador y el panel suman el evento a la campaña de personas con premios en dólares. Solo el `1` exacto la prende. |
| `VITE_EVENTO_PRECIO_CHICO` y `VITE_EVENTO_PRECIO_GRANDE` | Lo que cuesta el evento de hasta 150 y de hasta 300 personas, con la misma forma que `VITE_COMISION_MINIMO`. Son montos: la tabla de banderas no escribe su valor. Vacías, o con una mal escrita, no se cobra el evento. |

**Para una campaña con pagos**, las banderas del sitio van en dos lotes. Primero `VITE_CAMPANAS=1`, `VITE_PAGOS=1` y `VITE_RAMPA=premios`, sin `VITE_PAGO_CON_SALDO` ni `VITE_COMPRA_QR`: el build no sale con ellas junto al modo premios. Después `VITE_VOTO_POR_CONTENIDO=1`, `VITE_PAGAR_CON_GOOGLE=1`, `VITE_RETIRO_COSTO`, `VITE_RETIRO_CUENTA` (la cuenta de cobros) y `VITE_PAGOS_CUENTAS` (la billetera de respaldo). El segundo lote va en el mismo commit que cambia la respuesta `faq3a` de `index.html` por el texto de `src/costo-del-retiro-portada.ts`: la publicación de producción con el costo del retiro prendido no sale mientras la portada diga otra cosa, y tampoco sale con la venta abierta a todos (`VITE_VENTA_ABIERTA` junto con `VITE_ALTA_PAGO`), porque ese texto no se puede publicar así. Conviene hacer antes un build en seco con `VERCEL_ENV=production` y esas variables.

El detalle de qué combinaciones frena el build está en `src/stellar/premios-build.ts`. Si el build de una publicación falla por una de ellas, las banderas quedan puestas y frenan también la publicación siguiente, aunque sea un arreglo: se quitan las del lote enseguida, y recién después se lee el motivo. Y quitar `VITE_VOTO_POR_CONTENIDO` cuando ya hay cuentas que votaron la línea del dólar digital las deja sin poder sellar ni sortear: antes de sacarlo, pausar los pagos y avisar.

### Que el sello y el sorteo pasen por el portero

Para que haya premios y altas, el sello y el sorteo de la campaña tienen que pagarlos el portero. El pago de un premio y el alta de quien ganó solo valen si el portero pagó el sello de ese sorteo y el `draw` de ese mismo sorteo con ese sello: un sello respalda un solo sorteo, y uno igual sellado por fuera no tiene premios ni altas por acá (`403 no-es-nuestro`). Por eso la cuenta que sella tiene que estar en el libro del portero, con sorteos de sobra para el ensayo, para un sello que haya que repetir y para el evento (Antes del evento, punto 6). La campaña no sigue sin sello: si el sellado queda en el modo libre, el panel lo dice y pide sellar de nuevo.

### La prueba con dos cuentas y el ensayo con poca plata

Se hacen antes del evento, con una empresa inventada y otro evento firmado, en dos pasos.

**La prueba parcial.** Un archivo de ensayo con un premio de un dólar digital y el cierre a un par de horas. Con la cuenta que organiza conectada (la que dice el archivo, si trae `organizadora`):

1. Abrir `/?campana&red=oficial`, elegir el archivo, abrir la inscripción y mostrarla en grande. Recargar la pestaña con la inscripción abierta: tiene que volver a Abierta, con el mismo contador y sin pedir el archivo. Dejarla abierta unos 16 minutos: el QR se renueva solo. La compu tiene que estar enchufada y sin suspensión, porque sin un pase nuevo en 12 minutos el QR se retira.
2. Un celular con datos móviles, no con la wifi del lugar: escanear con la cámara, entrar con Google y anotarse. Es también la prueba del secreto de la sala, que no se puede probar con una sesión inventada: con una llave equivocada el proveedor contesta como con una sesión mala, y la sala dice `sesion` en los dos casos. Si ese celular dice que no pudo, mirar el secreto antes que nada.
3. Un segundo celular con otra cuenta de Google: el contador del panel sube a 2 en pocos segundos. Repetir la primera cuenta en el segundo celular: dice que ya estaba.
4. Una página del QR abierta más de 16 minutos antes de tocar Acepto: pide escanear de nuevo.
5. Abrir el enlace desde dentro de Instagram o de una app parecida: la página avisa que hay que abrirlo en el navegador.
6. **Confirmar que Google entra como Google.** El campo que dice por dónde entró la sesión (`authProvider`) y el valor que dice Google (`google`) están en una sola constante, `VIA_DE_LA_SESION` en `workers/patrocinio/src/pollar.ts`. Se compara sin importar mayúsculas ni espacios alrededor, así que `google`, `GOOGLE` y `Google` valen, pero lo que escribe el verify con una cuenta de Google todavía no se midió con una respuesta real: esta prueba es esa confirmación. Si un celular con Google dice Para este sorteo hay que entrar con Google, la constante es otra: se cambia, se sube y se vuelve a desplegar la sala. `suave` no lo arregla, solo cubre el campo que falta.

   **Para que valga hay que desplegar solo la sala.** El reconocimiento de la vía vive en el módulo del proveedor de cuentas (`workers/patrocinio/src/pollar.ts`) y la sala empaqueta su propia copia: el cambio vale en cuanto se despliega la sala, desde `workers/sala`, con `npx wrangler@4.160.0 deploy`. El portero de la red principal no hace falta tocarlo, porque no lee la vía: recibe el campo nuevo en su próximo despliegue normal, y esta hoja pide no desplegarlo durante un evento.

   **Cómo mirar qué mandó el proveedor durante un evento.** Cada vez que la sala rechaza un alta o una activación por la vía deja una línea en su registro, y solo esa vez: `{"evento":"via-rechazada","datos":{"valor":"...","modo":"estricto"}}`. Se mira desde `workers/sala` con `npx wrangler@4.160.0 tail --config wrangler.toml --search via-rechazada`. El valor es lo que mandó el proveedor, sin espacios al principio ni al final, en minúsculas y solo con letras, números y `.` `-` `_` `:`, cortado a 32 caracteres. Si al limpiarlo se perdió algo (un espacio de en medio, un carácter invisible, un signo o lo que pasaba del tope), termina con `~`: `google~` es algo que se parece a Google pero la sala rechaza, y `google` a secas es lo que la sala acepta. Si el campo falta, no es texto o viene vacío, el valor es una marca fija: `sin-campo`, `no-es-texto` o `vacio`. No lleva cuenta, correo, sesión ni dirección de red.

   **Si aparece un valor que no es `google`** (por ejemplo `google.com` o `google-oauth2`), no se cambia nada en vivo sin la palabra de quien mantiene el proyecto. El arreglo es el valor de la constante `VIA_DE_LA_SESION`, un cambio chico que se sube y se despliega solo en la sala. Un valor con `~` al final trae algo raro adentro del texto: se mira qué mandó el proveedor antes de tocar la constante.

También se prueba la sala contra producción con `node probar.mjs https://s.tinkazo.app`, desde `workers/sala`: crea dos salas comunes que se cierran o vencen solas, y el bloque de campañas se saltea solo contra producción.

**El ensayo completo, con poca plata.** Otro archivo, con dos premios de dos dólares digitales cada uno y `organizadora` con la cuenta que va a sellar. Se empieza reanudando las tres formas (`forma` en `todas`, `/v1/admin/pagos/reanudar`) y mirando en `estado` que `pagos.premio`, `pagos.retiro` y `pagos.altaPremio` digan `prendido: true` y `pausado: false`: después del segundo despliegue el portero queda prendido y pausado, y pausado ni el panel da de alta a nadie ni Pagar premio ni el retiro andan (contestan `503 apagado`). La cuenta que paga necesita 4 dólares digitales para los dos premios. Hacen falta cuatro cuentas de Google a mano (la que organiza, una cuenta nueva que nunca entró al modo Oficial, otra y una para quitar) y dos cuentas propias, sin custodia y con la línea del dólar digital, para los retiros: nunca un exchange.

1. Abrir la inscripción y anotar las cuentas. Quitar a la que sobra con su motivo, ver que no pueda volver, y cerrar la lista. Con dos premios y dos personas, ganan las dos, y la cuenta nueva gana seguro.
2. Pasar la lista al sorteo y sellar. La campaña sella con la ronda a 90 segundos, para que quede margen para avisar a los celulares. Esperar, sortear y mirar que los celulares digan que ganaron.
3. El panel da de alta a cada ganadora en el portero. Para la cuenta nueva sale `admitida`, para una que ya existe en la red sale `no-hace-falta`, y para una que ya está en el libro, `ya-tiene-acceso`. Las tres están bien. Si falla, está el camino a mano de Si quien organiza no tiene la cuenta de Google.
4. En el celular de cada ganadora, para que las dos puedan retirar en el paso 7, entrar con `/?red=oficial&premio=1` (o con Recibir mi premio) y dejar la cuenta lista: la nueva se activa sin cupón y recibir un premio vota el pedido de la línea.
5. Cargar a quien organiza con el panel de pago: Cargar muestra la dirección y su QR, y Ya lo mandé actualiza el saldo. Pagar el premio de la cuenta nueva cuando su celular terminó de dejar la cuenta lista. Antes de firmar, mirar el monto.
6. Recargar la pestaña a propósito antes de pagar el otro premio y anotar qué queda en el panel. Pagar premio no vuelve, porque la pantalla del resultado no se retoma al recargar. Ese premio se paga desde la billetera de respaldo de `VITE_PAGOS_CUENTAS`, con la nota `tk:premio:<sorteo>:<puesto>`, y se mira que el comprobante diga Pagado.
7. El retiro: lo que se escribe es lo que sale de la cuenta, y lo que llega es eso menos el costo, y tiene que llegar al menos un dólar digital. Con el costo de 0,50, cada ganadora retira 1,50: llega 1 a una cuenta propia y 0,50 va a la de cobros. Una retira con la nota fija y la otra con una nota numérica. Antes, con la pausa del retiro puesta, probar uno: tiene que decir que no se puede y no mover nada. Después se reanuda el retiro.
8. Cortar la wifi de la compu y seguir con el punto de acceso de un celular: el panel se pone al día.

En cada paso, mirar `estado` del portero (la sección de los pagos explica sus renglones) y, al final, que el gasto de pagos esté muy por debajo del tope, que no haya fallos ni pagos en el aire y que `firmasSinExplicar` no haya subido por estos pagos ni por la activación.

### El día de la campaña

**Una hora antes.** La compu de quien organiza enchufada, sin suspensión ni protector de pantalla, con su propio perfil del navegador y con una segunda salida a internet probada (el punto de acceso de un celular), porque sellar y pagar tienen que poder hacerse por ella. Recargar el panel después de la última publicación del sitio y mirar que la sesión de Google siga viva. Mirar `estado` del portero (créditos, piso y margen: lo de Durante el evento), y que `curl -s -o /dev/null -w "%{http_code}\n" https://s.tinkazo.app/v1/sala/aaaaaaaa/campana` dé 404, no 500. A la cuenta que sella le tienen que quedar al menos dos sorteos (`/v1/patrocinio/cupo?cuenta=G...`), y la cuenta que paga el premio tiene que tener su línea del dólar digital y saldo para todos los premios, o cargarse desde el panel. Mirar también en `estado` que `pagos.premio`, `pagos.retiro` y `pagos.altaPremio` digan `prendido: true` y `pausado: false`. Si quien mantiene el proyecto decidió dejarlas pausadas después del ensayo, se reanudan (`/v1/admin/pagos/reanudar`, con `forma` en `todas`) antes de abrir la inscripción.

**El recorrido de quien organiza**, con una sola persona de apoyo para la gente y otra para el panel. La compu nunca queda sola.

1. Abrir `/?campana&red=oficial` con la cuenta que sella (si el archivo trae `organizadora`, el panel pide entrar con la cuenta que termina en las últimas letras de esa dirección), elegir el archivo firmado, mirar la vista previa y abrir la inscripción. Esa acción crea la sala.
2. Mostrar en grande. La pantalla grande no muestra ningún nombre: solo el QR, cuántas personas se anotaron y cuánto falta para que cierre. Se dice en voz alta: escaneá con la cámara, no desde Instagram. Si hace falta más tiempo, 15 minutos más.
3. Durante la inscripción, mirar el contador y la lista del panel. Quitar a quien no cumple, con su motivo: repetida, no está en el evento, lo pidió u otro. Salir es para siempre en esa sala. El botón Quitar está mientras la lista esté abierta o cerrada y todavía no se haya trabado para el sorteo: desde que se empieza a sellar, ya no aparece.
4. Cerrar la lista, con señal estable. El panel dice con cuántas personas cierra y pide confirmar, y los celulares pasan a La lista ya cerró. Desde ahí, Volver a abrir la lista la deshace, pero solo mientras la lista no esté trabada para el sorteo (en cuanto se empieza a sellar, el botón desaparece). Elegir otro archivo deja la sala y pregunta antes. Con la lista cerrada, al confirmar se abre el selector de archivo de la campaña siguiente. Desde la lista sellada o sorteada, al confirmar se vuelve a la pantalla de elegir el archivo, sin abrir el selector. Cuando pregunta por los avisos a los celulares, la pregunta lleva una sola línea bajo el título: Si la dejás ahora, los celulares que todavía no recibieron su aviso se quedan sin verlo. Es la misma en los tres estados y no dice qué aviso falta, porque el panel no siempre lo sabe (después de recargar, sin conexión o mientras lee). No sale si la sala ya se borró, y la pregunta de la inscripción abierta o de la vista previa tampoco la lleva.
5. Con la lista cerrada, el panel la lee entera y la pasa solo al sorteo. El botón Pasar la lista al sorteo aparece cuando hay que retomarla (por ejemplo después de recargar). También aparece cuando la sala no aceptó el sello y la línea del panel lo dice con una de estas cuatro frases: No llegamos a tiempo. Sellá de nuevo. La lista cambió. Volvé a pasarla. El sorteo tiene que tener N ganadoras, como dice la campaña. Se selló otra lista. Pasala de nuevo. Si lo que la sala no aceptó fue la cuenta que sella, el botón es Cambiar de cuenta. Si la lectura de la lista falló o se cortó la conexión, el botón dice Probar de nuevo y la vuelve a leer. Antes de que la pase, mirar que la sesión de Google siga viva: si pide entrar, se entra ahora, y nunca entre sortear y pagar, porque la vuelta de la ventana de Google recarga la página y se pierde el panel de pago de la pantalla.
6. Sellar la lista, con tiempo: la campaña sella con la ronda a 90 segundos. La sala comprueba el sello en la red y avisa a los celulares. Si la sala dice que no llegó a tiempo (`ronda-pasada`), se sella de nuevo, y eso gasta otro sorteo. Desde sellada, la sala no vuelve atrás.
7. Sortear y dejar la pestaña quieta. La sala guarda el resultado que lee de la red, no el que le diga el panel. Si el aviso falla, el panel ofrece Avisar el resultado a los celulares. Con el sorteo hecho, Elegir otro archivo vuelve a la pantalla de elegir sin preguntar solo si el resultado ya llegó a la sala y todas las ganadoras fueron avisadas, o si la sala ya se borró.
8. El panel pide el alta de cada ganadora al portero, y cada fila dice Puede recibir o No se pudo preparar, con Probar de nuevo cuando reintentar puede cambiar algo. Con un no final (`no-es-nuestro`, `sorteo-ajeno`, `puesto-usado` y los demás) no hay reintento y la línea pide avisar a Tinkazo. Si el alta de quien ganó estaba pausada, recargar el panel vuelve a preguntar. A cada una la acompaña una persona de apoyo a Recibir mi premio, en el mismo navegador, y si pide entrar, con Google y la misma cuenta, nunca con el correo, que da otra cuenta. Avisar a cada persona desde el panel, con el botón Avisar a y el nombre de cada una.
9. Pagar. En la pantalla del resultado, Pagar premio, mirando el monto antes de firmar. Si la cuenta de quien ganó todavía no activó, el panel lo dice y ofrece avisarle. No cerrar ni recargar la pestaña hasta que todas las filas digan Pagado.

**Qué mirar durante el evento**, cada media hora:

- `estado` del portero, como en Durante el evento, y el bloque `pagos`. El margen, contando cada persona que todavía puede anotarse como un curioso (15) y cada ganadora con cuenta nueva como 40. Si el margen baja de eso, se carga otro tramo o se cierra la lista antes.
- **Los créditos del proveedor de cuentas y el tope de usuarios de su plan**, en el panel del proveedor. Cada cuenta nueva que entra con Google gasta créditos y ocupa un lugar del plan, se anote o no. Una sala admite 300 personas y el plan puede tener un tope más bajo: si quedan pocos lugares, se cierra la lista con quienes ya están antes de que alguien se quede afuera sin saber por qué.
- El panel: el contador, de dónde entraron (`vias`, que solo ve quien organiza) y, en el estado público de la sala, `"correo"`.

### Cómo cortar una campaña

De menos a más, y siempre sin desplegar el portero durante el evento:

1. **Cerrar la lista antes de hora**, con quienes ya están: Cerrar la lista en el panel. Es lo primero si algo falta, como créditos o lugares de usuarios.
2. **Pausar los pagos**, o solo la forma que falla, con `/v1/admin/pagos/pausar` (Cómo cortar, de menos a más, más arriba). Frena lo nuevo y deja pasar el reenvío de un pago ya reservado.
3. **El pase.** Si el pase deja afuera a gente, `PASE = "0"` en `[vars]` de `workers/sala/wrangler.toml` y desplegar solo la sala. El celular entra sin pase y el estado dice que vale siempre. Se vuelve a `"1"` después. Hay que dejar anotado de qué commit salió el último despliegue de la sala, para poder desplegar desde esa copia.
4. **`SOLO_GOOGLE = "suave"`**, solo si las sesiones de Google no dicen por dónde entraron y nadie puede anotarse (la línea `via-rechazada` del registro dice qué llegó, ver la confirmación de Google más arriba). Abre solo el alta de las personas: quien organiza sigue necesitando Google para activar o recuperar una campaña.
5. **El correo**: `CORREO_GANADORAS = "0"` y desplegar la sala. Las marcas ya escritas no se tocan.

Las banderas del sitio se leen al construir: apagarlas pide una publicación nueva, así que no son un corte de emergencia.

**Una campaña de personas en curso no se corta apagando sus interruptores.** `DIFERIDA = "0"` en la sala (o `GOOGLE_CLIENT_ID` vacío) frena crear campañas de personas y anotar a gente nueva, y nada más: quitar, cerrar la lista, sellar, sortear, avisar, dar los códigos de entrega y la consulta propia de cada celular siguen andando, y la campaña se termina desde el panel. El panel, el show, el comprobante y la pantalla grande no miran ningún interruptor. Hay una excepción, la de `VITE_ANOTARSE_SIN_BILLETERA` en el sitio: la página del celular de una campaña de personas la mira cada vez que se abre, y construida sin ella dice que esa campaña todavía no se puede abrir desde ese sitio, también a quien ya se anotó y recarga para ver si ganó. Por eso no se apaga con una campaña en curso, ni se publica un sitio construido sin ella hasta que la última sala de personas haya vencido.

### Qué no hacer

- **No desplegar el portero, ni volver a una versión anterior, durante el evento.** Un despliegue reinicia el objeto.
- **No recargar la pestaña de quien organiza en medio de un pago**, ni cerrarla, hasta que la fila diga Pagado. Un pago puede estar en el aire sin que la pestaña lo sepa, y mientras pueda entrar no se arma otro: queda en duda hasta que la red diga que no está. Una recarga además pierde la pantalla de pagar, que no se retoma: lo que falte se paga desde la billetera de respaldo.
- **No publicar el enlace del QR** en redes ni en un grupo. Deja de servir a los pocos minutos, a propósito: el pase cambia cada dos minutos y vale unos 14 a 16, y participa quien escanea el QR de la pantalla.
- **No cambiar el proveedor de cuentas en la semana del evento.** Ni el modo en que nace la billetera al entrar ni el fondeo, ni el campo con el que dice por dónde entró una sesión. La sala necesita que la cuenta ya exista cuando verifica la sesión (si no, `409 sin-billetera` y nadie se anota) y que el proveedor diga que es de Google.
- **No tocar una lista sellada.** Desde sellada no se quita a nadie, y la sala compara la huella de las cuentas con la del sello: otra lista da `lista-distinta`.
- **No elegir el archivo firmado en otra compu, en otro navegador ni en una ventana privada**, ni crear otra sala del mismo evento. El token vive en el navegador que creó la sala, y sin él el evento queda ocupado.
- **No mandar un pago de prueba con la nota de un premio de verdad.** La nota `tk:premio:<sorteo>:<puesto>` marca ese puesto como pagado.
- **No pagar por el portero desde otra cuenta que no sea la que organizó el sorteo.** El portero solo paga la comisión de un premio de un sorteo de la cuenta que lo organizó (`403 sorteo-ajeno`). La billetera de respaldo de `VITE_PAGOS_CUENTAS` paga por fuera del portero y se usa solo si se perdió la pestaña de pago.
- **No proyectar el panel de quien organiza**, que muestra los nombres de la lista. Lo que se proyecta es Mostrar en grande.

### Después de la campaña

La sala vive 24 horas desde que se crea, no desde el sorteo, y su alarma borra todo al vencer. Por eso conviene crearla el mismo día del evento, y el panel dice cuándo se borra la lista.

- **Lo que se pierde al borrarse la sala**: el panel de la campaña (la lista, el estado de cada alta, Avisar y Probar de nuevo) y la respuesta de la sala a los celulares. Un celular que ya supo que ganó lo sigue viendo durante 7 días, en ese mismo navegador, con Recibir mi premio. En otro equipo entra por `/?red=oficial&premio=1`, la entrada de quien ganó, que no depende de la sala. El sorteo, su comprobante y los pagos están en la red y no dependen de ella.
- **Lo que se hace a mano**:
  - Anotar las cuentas ganadoras y el enlace del comprobante mientras la sala vive: están en el panel y en el comprobante.
  - **El correo que no salió.** La sala no sabe a quién no le llegó (su registro guarda solo códigos, sin cuentas), y un envío que falla no se reintenta. Quien organiza escribe a cada ganadora por sus propios canales con `https://tinkazo.app/?red=oficial&premio=1`.
  - **El alta a mano.** Con la sala borrada, nadie puede pedir el alta de quien ganó desde el sitio, porque solo la pide el panel de la campaña. Si una quedó en No se pudo preparar, se da como en el respaldo de la sección de los pagos: `node scripts/cupones.mjs admitir --cuenta G... --sorteos 1 --dias 30 --ref premio-<sorteo>-<puesto>`. Es un alta común con un sorteo, no la del premio, y cuenta en el piso como cualquier alta con un sorteo (hoy, con las dos variables en `"0"`, no lo sube).
  - **Pagar lo que falte.** Lo que falte se paga desde la billetera de respaldo de `VITE_PAGOS_CUENTAS`, con la nota del premio. La pantalla del resultado ya no está. El comprobante dice Pagado, Pendiente o, pasados 7 días del sorteo, Vencido por cada premio. Vencido es solo una etiqueta: no frena el pago y no tiene que ver con `recibir_hasta_ms`, que nada hace cumplir.
- **Si un premio no se recibe en el plazo.** Nada vence solo, y la etiqueta Vencido del comprobante no cambia eso: quien organiza decide. Si resuelve sortearlo de nuevo, hace otro sorteo con una lista nueva por el camino de siempre, y a la nueva ganadora hay que darle el alta a mano, avisarle y pagarle, porque ya no hay panel de campaña ni correo.
- **Bajar los topes** y sumar a mano los sorteos que falten a la cuenta que organiza, como en Después del evento.

### La campaña de personas, con el premio en mano

Es la campaña para un evento grande donde nadie necesita una cuenta de Tinkazo. Quien se anota entra con Google y en la lista queda una línea de persona (empieza con `p1:`) que no deja saber quién es, nunca una cuenta. El premio no es dinero: se entrega en mano, en el evento, y lo escribe quien organiza. Nace apagada y la firma solo Tinkazo. El contrato de la sala está en [workers/sala/README.md](../workers/sala/README.md), en la parte de las campañas de personas, y el marco del premio en [premios.md](premios.md).

**Qué tiene que estar prendido, en los dos lados.** Si falta uno, la campaña no abre.

- **El sitio**, en Vercel: `VITE_ANOTARSE_SIN_BILLETERA=1` y `VITE_GOOGLE_CLIENT_ID` con el identificador de cliente de Google de Tinkazo, y una publicación nueva. Desde el 28 de noviembre de 2026 el sitio publicado trae las dos (ver la tabla de banderas).
- **La sala**, en `[vars]` de `workers/sala/wrangler.toml`: `DIFERIDA = "1"` y el mismo identificador en `GOOGLE_CLIENT_ID`, y desplegar la sala.
- **Que el identificador sea el mismo.** `GET https://s.tinkazo.app/v1/personas/estado` dice `{"prendido","cliente"}`. El `cliente` tiene que ser igual a `VITE_GOOGLE_CLIENT_ID`: si no, nadie puede entrar.
- **El panel lo mira antes de abrir.** Con una campaña de personas en la vista previa, al elegir el archivo o al retomar una sala que quedó sin abrir, el panel pregunta primero si el sitio trae la entrada de personas y si la sala la tiene prendida con el mismo identificador. Mientras pregunta dice Revisando que todo esté listo y no ofrece abrir. Si falta algo, el título es Todavía no se puede abrir y la línea es Este modo todavía no está prendido. Avisale a Tinkazo. El botón es Probar de nuevo, que vuelve a preguntar, y el panel no crea ninguna sala ni muestra un QR. Dice lo mismo si la sala rechaza la campaña al crearla porque tiene el modo apagado. Si la sala no contesta en 8 segundos, el panel ofrece abrir como siempre y la sala rechaza sola lo que no puede. Cuando lo que falta es la bandera del sitio, Probar de nuevo no cambia nada hasta recargar la página con la publicación nueva. Una campaña de cuentas no hace esta pregunta.

Prender pide publicar el sitio y desplegar la sala, así que se hace con la palabra de quien mantiene el proyecto y nunca el día de un evento. Desde el 28 de noviembre de 2026 `DIFERIDA` está en `"1"` en la red principal.

**Quién no entra con Google: las cuentas de servicio.** La sala rechaza siempre, con los interruptores como estén, el token cuyo correo es de una cuenta de servicio de Google: lo que sigue a la última arroba, sin espacios alrededor y en minúsculas, es `gserviceaccount.com` o termina en `.gserviceaccount.com`. Google firma esos tokens con las mismas llaves y el mismo emisor que los de las personas, con la audiencia que pida quien los genera y con el correo verificado. Sin este rechazo, quien tiene un proyecto en la nube de Google se anotaría una vez por cada cuenta de servicio que cree, y el sorteo dejaría de ser una vez por persona. Ninguna persona tiene un correo así, de modo que el rechazo no deja afuera a nadie. Contesta como cualquier token que no sirve, `401 sesion`, que el celular lee como entrar de nuevo, y deja en el registro `google-rechazado` con el motivo `correo-sin-verificar`.

El campo `azp` del token no rechaza a nadie: solo se mide. Cada pedido con el token verificado que termina con la persona anotada deja en el registro una línea `google-azp`, que sale así: `{"evento":"google-azp","datos":{"azp":"igual"}}`. El valor es uno de tres textos fijos: `igual` si el campo es el identificador de cliente, `distinto` si trae cualquier otra cosa y `sin` si no vino. No lleva el valor que traía el campo ni ningún dato de la persona. Volver con la ficha reciente no verifica el token y no suma una línea. Se mira desde `workers/sala` con `npx wrangler@4.160.0 tail --config wrangler.toml --search google-azp`, y dice cuántas personas de verdad traen el campo de cada forma.

**El perfil de quien se anota.** Al anotarse con Google, la sala puede guardar el perfil de esa persona: un registro con sus datos, que no es una cuenta, porque por ahora no hay dónde entrar con él. Nace apagado, con un interruptor en la sala y otro en el sitio, y en la red principal los dos están prendidos desde el 28 de noviembre de 2026.

- **Apagado**, que es como nace, no se guarda nada del token de Google: ni el correo, ni el nombre, ni la foto, ni el identificador de la cuenta. En la sala quedan la línea de la persona, las huellas con sal que sirven para no anotarla dos veces y el nombre que escribió, cifrado, hasta que la sala se borra.
- **Prendido**, y solo si el pedido del celular trae el permiso, la sala guarda además el correo, el nombre y la dirección de la foto de perfil de Google, con el identificador de la cuenta de Google, la primera vez que la persona se anotó, la última vez que entró con Google a una campaña y en cuántas campañas se anotó. Cada campaña cuenta una vez: el alta nueva suma, y el reintento del celular o la vuelta a la misma campaña desde otro celular ponen al día el correo, el nombre, la foto y la última vez, sin sumar. Quien organiza no recibe el correo ni la foto, y el nombre sí puede verse en la pantalla del evento: viaja aparte, cifrado con la clave del enlace. De la tabla de perfiles no sale nada en ninguna respuesta, pantalla ni registro.
- **Dónde.** En la tabla `perfiles` del objeto de cupos de la sala (`workers/sala`), en Cloudflare. Ese objeto es uno solo y no se borra con las salas: el perfil sigue ahí cuando la sala del evento vence a las 24 horas. Nada lo borra solo.
- **Los dos interruptores.** En la sala, `PERFILES = "1"` en `[vars]` de `workers/sala/wrangler.toml`, que además pide las campañas de personas prendidas. En el sitio, `VITE_GUARDAR_PERFIL=1` en Vercel, que además pide `VITE_ANOTARSE_SIN_BILLETERA=1`. Solo el `1` exacto prende cada uno.
- **El permiso viaja con el pedido.** El celular manda el permiso en el alta solo si su página se construyó con `VITE_GUARDAR_PERFIL` en `1`, que es cuando mostró los textos que dicen que se guarda. La sala guarda solo con ese permiso y con `PERFILES` prendida. Una página vieja en la memoria de un celular, que mostró el texto de antes, no hace guardar nada.
- **El permiso es el de la nota que la persona tenía a la vista al tocar.** El botón de Google avisa cuando se lo toca, y en ese instante el celular fija lo que decía la nota pintada junto a ese botón. Si la sala cambia lo que dice mientras la ventana de Google está abierta, vale lo que la persona vio al tocar. Si el botón no avisa del toque, vale la nota de cuando llega el token, y solo si nunca cambió con esa página abierta: ante la duda no hay permiso. Después de entrar, los textos de la pantalla siguen a ese permiso, y el alta lo manda solo si la sala sigue diciendo que guarda.
- **La pantalla dice que se guarda solo si la sala lo confirma.** El estado público de una campaña de personas (`GET /v1/sala/<id>/campana/estado`) trae `"perfil": true` únicamente con `PERFILES` prendida y las campañas de personas prendidas. El celular cambia los dos textos y manda el permiso solo si su página se construyó con `VITE_GUARDAR_PERFIL` y la sala lo confirmó en su última consulta, que se repite cada 30 segundos más o menos. Si la sala empieza o deja de guardar con la pantalla de entrar a la vista, esa pantalla se pinta de nuevo en la consulta siguiente, con el texto que corresponde. Con el sitio prendido y la sala apagada, o desplegada hacia atrás, el campo no existe y la pantalla dice lo de siempre. Apagada, la sala contesta el estado igual que antes de este cambio, letra por letra.
- **Las bases firmadas mandan.** Una campaña de personas cuyas bases firmadas dicen, en español o en inglés, que no se guarda el correo (las armadas antes de este cambio dicen que Tinkazo no guarda el correo) no guarda perfiles y su estado público no trae `"perfil"`, con los interruptores como estén: la pantalla dice lo de siempre y la sala se porta como con el perfil apagado. La sala no busca una lista de las formas de negarlo: una frase de las bases que habla de lo que se guarda (nombra el correo, trae un verbo de guardar o de juntar datos, o nombra los datos de la persona, en español, inglés, portugués o francés) frena el guardado, salvo que esté hecha entera con las palabras de una lista cerrada con la que solo se puede decir que Tinkazo guarda (Tinkazo guarda tu correo para tu cuenta, your email is stored for your account, lo que guarda Tinkazo está en sus Términos). Si nombra el correo, además tiene que traer un verbo de guardar. Cualquier otra palabra en esa frase la frena, también en unas bases escritas a mano (tampoco guardamos tu correo, Tinkazo evita guardar tu correo, tus datos se borran al terminar, Tinkazo não guarda nada, your email is never recorded, nothing is stored). Las bases se leen enteras, con todos sus idiomas juntos: si una frase dice con sus palabras que Tinkazo guarda (Tinkazo guarda tu correo), todas las demás frases tienen que estar hechas con esa misma lista cerrada, así que una frase de otra cosa que le pone un límite sin nombrar el correo también frena (Tinkazo guarda tu correo. Solo un día.). La única frase sobre lo que se guarda que convive con frases de cualquier otra cosa es la que se escribe sola y remite a los Términos. Además frena, en cualquier parte de las bases, una palabra de borrar o de plazo (se borra, elimina, olvida, hasta, durante, deleted, erased, until, during y otras en portugués y francés). Esa es una lista y no una lista cerrada: junto a la frase que remite a los Términos, una promesa de borrar o de un plazo escrita sin ninguna de esas palabras no se detecta. Quien cambia las bases a mano responde por lo que escribe, y si promete borrar el correo, la campaña se arma otra vez sin esa promesa. También frena una frase suelta que solo niega, como el No de Tinkazo guarda tu correo? No. Ante la duda no se guarda, así que también frena una frase que nombra el correo para otra cosa (tu correo se usa solo para avisarte, el correo se guarda pero no se comparte) y una que nombra una tienda o unos datos por otro motivo (el premio es un vale de Nora Store). Unas bases que no hablan de lo que se guarda, o que lo dicen como las que se escriben solas en una campaña de personas, no lo frenan.
- **Las campañas de cuentas** no cambian con ninguna combinación de interruptores y nunca guardan un perfil.

**Para prender**, en este orden: primero la sala (`PERFILES = "1"` y desplegarla), después el sitio (`VITE_GUARDAR_PERFIL=1`, una publicación nueva y, en el mismo cambio, su fila de la tabla de banderas en `1`), y las campañas se arman después. Con la sala prendida y el sitio todavía apagado no se guarda nada, porque ningún celular manda el permiso. Con el sitio prendido y la sala todavía apagada tampoco, y la pantalla no promete nada: el orden ya no puede hacer que diga algo falso. Las campañas se arman después porque sus bases quedan firmadas adentro cuando se arman: una campaña de personas armada antes de este cambio dice en sus bases que Tinkazo no guarda el correo, y la sala no le guarda perfiles aunque todo esté prendido. Se puede usar igual y dice lo de siempre. Para que guarde, se arma y se firma otra.

**Cómo se comprueba que quedó prendido.** La variable del sitio se escribe sin salto de línea, como las demás: con cualquier cosa que no sea el `1` exacto queda apagada sin aviso. Se abre una campaña de personas en un celular y la pantalla de entrar tiene que decir que se guardan el correo, el nombre y la foto. Si no lo dice con el sitio ya publicado, el estado público de esa campaña (`curl -s https://s.tinkazo.app/v1/sala/<id>/campana/estado`) tiene que traer `"perfil":true`: si no lo trae, la sala desplegada no tiene `PERFILES` en `"1"`, la campaña no es de personas, o sus bases firmadas son las de antes y dicen que no se guarda el correo. Después, con la primera persona que se anota, el registro de la sala tiene que traer una línea `perfil-guardado`. Si en su lugar aparece `perfil-error`, su código dice por qué no se guardó.

**Para apagar**, primero el sitio: se quita `VITE_GUARDAR_PERFIL`, se publica, y la pantalla deja de decir que se guarda y de mandar el permiso. Después la sala, con `PERFILES = "0"` y un despliegue: desde ese momento el estado público deja de traer `"perfil"` y cada celular que tenga abierta la pantalla de entrar, o la de Hola, vuelve a los textos de siempre en su consulta siguiente, unos 30 segundos, y deja de mandar el permiso. Apagar no borra los perfiles que ya están guardados.

**Leer, contar y borrar un perfil.** El código no tiene ninguna ruta ni función que lo haga, y ninguna respuesta de la sala devuelve un perfil. Lo hace quien tiene acceso de edición al Worker en la cuenta de Cloudflare, desde el panel: Durable Objects, el espacio de la clase `Cupos` de `tinkazo-sala`, Data Studio, y como identificador del objeto el nombre `cupos`. Cada consulta que se corre ahí queda en el registro de auditoría de la cuenta. Las consultas, para copiar tal cual:

```sql
SELECT count(*) FROM perfiles;
SELECT correo, nombre, foto, primera_ms, ultima_ms, veces FROM perfiles ORDER BY primera_ms DESC LIMIT 200;
```

La primera cuenta cuántas personas hay y la segunda lista las 200 últimas, con las horas en milisegundos. Para borrar a quien lo pide, se le escribe a `hola@tinkazo.app` desde el correo de su cuenta de Google, como dicen los Términos: se borra solo a quien pide desde su propio correo. Se cuenta antes, se borra y se cuenta después, y las dos cuentas tienen que dar 1 y 0 (cambiá `ana@example.org` por el correo de quien lo pidió, sin tocar nada más):

```sql
SELECT count(*) FROM perfiles WHERE lower(correo) = lower('ana@example.org');
DELETE FROM perfiles WHERE lower(correo) = lower('ana@example.org');
SELECT count(*) FROM perfiles WHERE lower(correo) = lower('ana@example.org');
```

Si la primera cuenta da 0, esa persona no tiene perfil guardado: se le contesta eso. Borrar el perfil no toca la línea de la persona en las salas vivas, que se van solas a las 24 horas. Si la persona se anota otra vez con los interruptores prendidos, su perfil se guarda de nuevo desde cero. El correo del pedido no se copia en ningún chat ni en ningún documento. Lo que se ve de los perfiles sin entrar al panel es el registro de la sala (`perfil-guardado` y `perfil-error`), que no lleva ningún dato de la persona: `perfil-guardado` dice si la persona es nueva y si quedó con nombre y con foto, y `perfil-error` trae un código fijo (`forma`, `guardar` o `inesperado`). Se mira desde `workers/sala` con `npx wrangler@4.160.0 tail --config wrangler.toml --search perfil-`.

**La línea y el perfil.** La línea de una persona sale del identificador de su cuenta de Google con la sal de la sala. Con el perfil guardado ese identificador queda en la tabla, así que mientras la sala viva quien tuviera a la vez la tabla de perfiles y la sal de esa sala podría recalcular la línea de cada perfil. Ningún código lo hace y ninguna respuesta lo deja ver. Cuando la sala se borra, la sal se va con ella y ya no se puede.

**Cómo se arma.** Quien arma abre `crear-campana.html?identidad=persona`. El armador no muestra ningún control del modo: lo deciden la dirección y la bandera, y sin la bandera la dirección no cambia nada. Con el modo puesto:

1. En el paso del premio, la marca Premio en mano y un campo de texto, de hasta 60 caracteres, donde se escribe qué se lleva cada persona que gana. No hay botones de monto ni total, y sin el texto no se sigue.
2. En las bases, los renglones propios del premio en mano: dicen que el premio se entrega en mano en el evento y que, si quien ganó no está, decide quien organiza.
3. Con el cobro del evento apagado, que es como nace, en el último paso no hay costos, ni comisión, ni Activar. El único botón es Descargar mi campaña y el título es Mandala a Tinkazo. Quien arma manda ese archivo a quien firma. Con el cobro prendido, el paso 3 pide el tamaño y el último paso dice el servicio del evento y ofrece Activar (El cobro del evento, más abajo).

El archivo trae `identidad` en `persona`, el `premio_en_mano` en español y en inglés (el inglés repite el español) y los `premios` en `"0"`, uno por persona que gana.

**Cómo se firma.** Con `scripts/campana-firmar.mjs`, como dice El archivo de la campaña y su firma, más arriba. El firmador firma las dos formas de una campaña de personas, la de premio en mano y la de premios en dólares (La campaña de personas con premio en dólares, más abajo): valida lo mismo que la sala y el sitio. La activación al pagar firma sola la de dólares. Con `EVENTO_AL_PAGAR` apagada, que es como nace, nunca firma la de premio en mano: `POST /v1/activar` con `premio_en_mano` da `400 forma`. Con ella prendida la firma sola al ver el pago del evento de su tamaño (El cobro del evento, más abajo). Cada evento sigue pidiendo dos archivos con eventos distintos.

**Sin comisión.** Con el cobro del evento apagado, que es como nace, no se cobra nada a quien organiza ni a quien se anota, y el panel no ofrece cobrarlo ni pagarlo. Con él prendido, un borrador con premio en mano paga el evento y nada más, y un archivo firmado a mano sigue abriendo sin ningún cobro. Con el premio en mano, el control de la comisión queda apagado aunque el build la traiga prendida: no hay pantallas de Cargá ni de Pagá a Tinkazo, y Abrir la inscripción está disponible desde el primer momento. Tampoco aparece Pagar premio (el panel de pagos no se monta con ganadoras que son líneas de persona, aunque `VITE_PAGOS` esté en `1`), ni se pide el alta de nadie al portero: no hay 40 créditos por ganadora que sumar al margen. El sello y el sorteo pasan por el portero como en cualquier campaña, así que la cuenta que sella sigue necesitando sus sorteos (Antes del evento, punto 6).

**El día.** El recorrido es el de El día de la campaña, con estas diferencias:

- Cada persona de la lista sale con su número de llegada y el nombre que escribió. Sin nombre dice Persona n. El motivo de quitar que en una campaña de cuentas dice Cuenta repetida dice acá Persona repetida.
- El show y las tarjetas del resultado dicen el nombre o, si esta pestaña no lo tiene, Lugar n (o Sin nombre, si la lista del cuadro no trae esa línea). Mis sorteos, el evento y el celular de quien mira dicen el nombre si esa pestaña lo tiene, y Lugar n de la lista si no. Ese nombre queda guardado en Mis sorteos, en el navegador de quien sorteó, y viaja en el enlace del evento. El comprobante dice siempre Lugar n de la lista. El panel dice Ganadora n cuando no tiene el nombre. Ninguna pantalla muestra una línea `p1:`. La lista sellada del comprobante también dice Lugar n en cada fila, no se puede bajar y no ofrece buscar por nombre. La huella la recalcula la página del comprobante con la lista sellada que trae el enlace, y sus pasos para rehacer el sorteo con otras herramientas dicen que esa lista no se baja desde ahí. En la página del evento lo comprobado es ese lugar, y el nombre que trae el enlace va al lado, entre paréntesis, porque nada sellado lo respalda.
- La pantalla del resultado trae una sola línea: Entregá cada premio en mano. Cuando llegan los códigos pasa a ser Entregá cada premio a quien te muestre su código, y cada fila lleva el suyo al lado (Código 0421). Las filas se pintan primero y los códigos llegan unos segundos después: el panel los pide hasta tres veces, con dos segundos entre una y otra, y si no llegaron queda el enlace Ver los códigos para pedirlos de nuevo. Mientras falte alguno la línea sigue diciendo que se entrega en mano.
- Avisar a es solo una marca para quien organiza: no manda nada. Después la fila dice Marcada como avisada. Quien ganó se entera al abrir su página, que se actualiza sola, y ve Ganaste, el premio escrito y su código (Mostrale este código a quien organiza).
- No aparece nunca Puede recibir, No se pudo preparar, Recibir mi premio ni Pagar premio. No se manda ningún correo (el estado público de la sala dice `"correo": false`, sin importar `CORREO_GANADORAS`), tampoco con los perfiles prendidos: ningún código lleva de una línea ganadora a una persona.
- Si la sala devolviera una lista que no se puede sortear (mezclada, solo con una sala rota), el panel dice que se avise a Tinkazo y no ofrece ninguna acción.
- El resultado del sorteo no ofrece Avisarle por WhatsApp ni Avisarle por correo: de quien ganó no se tiene el teléfono ni el correo. Copiar el mensaje y Mostrar en grande siguen.
- Dejar la campaña ya sorteada con Elegir otro archivo pregunta siempre antes, también con todas marcadas, y dice Si la dejás, ya no vas a poder ver los códigos de entrega desde esta compu.
- Quien ya se anotó y abre su página después del cierre se reconoce por lo que guarda su celular. Si esa consulta a la sala queda sin respuesta, la página sigue en Un momento y la repite hasta cuatro veces, al ritmo de las consultas de siempre, antes de mostrar una pantalla final. Con el Wi-Fi del lugar cargado puede ser hasta un minuto y medio. Si sigue sin respuesta, muestra La inscripción ya cerró o Este sorteo ya se hizo con el botón Probar de nuevo, que vuelve a consultar. Volver a la pestaña también consulta una vez.

**En el stand: el código antes de entregar.** Quien organiza entrega cada premio a quien le muestre su código, y solo a esa persona. Se compara con el de la fila de esa ganadora en el panel. El código son cuatro cifras, salen de la línea de la persona y no se repiten entre las ganadoras de la campaña. Una persona que dice haber ganado y no tiene el código no recibe el premio.

**Si alguien no puede mostrar su código.** Pasa si se quedó sin batería, sin datos o cerró la página.

1. **Que vuelva a abrir la página de la campaña en el mismo celular.** El código no se perdió: la sala lo calcula de nuevo en cada consulta y la página se lo vuelve a mostrar, mientras la sala viva (24 horas desde que se creó) y el navegador conserve lo suyo.
2. **Desde otro celular o desde otro navegador no sirve.** La lista ya cerró y la sala no vuelve a anotar a nadie, así que entrar con su cuenta de Google en otro aparato no le muestra el código. Pasa también con el navegador que abre una aplicación de mensajes, que guarda sus cosas aparte: quien abre el enlace ahí después del sorteo ve que el sorteo ya se hizo y que pregunte en el stand. Es un límite aceptado, y decide quien organiza.
3. **Si no hay forma, decide quien organiza.** Entrega o no el premio según lo que vea en el evento, y deja anotado a quién se lo dio y por qué. Tinkazo no tiene ninguna herramienta para comprobar quién es una persona a partir de su línea, tampoco con los perfiles prendidos.

La misma regla vale si quien ganó no está en el evento: las bases dicen que decide quien organiza qué hacer con el premio.

**Cuándo se pierde el rastro.** La sala se borra a las 24 horas de crearse, no desde el sorteo, y con ella la sal de la que sale cada línea. Pasado ese plazo ni el panel ni el celular pueden decir quién ganó ni dar los códigos. El celular que tenía Ganaste a la vista cuando la sala se borró conserva el código que ya mostraba hasta que recargue o cierre la página, y debajo le dice que el sorteo terminó y que hable con quien organiza para recibir su premio. El celular con la página abierta se entera en su consulta siguiente y deja de preguntar. Quien recarga, o vuelve al día siguiente, ve Ganaste, el premio y que hable con quien organiza, porque su celular recuerda el resultado y el premio hasta un día después de la última vez que la página habló con la sala. El código ya no se puede mostrar: no queda en ningún lado. El sorteo, el show y el comprobante siguen. Por eso se crea la sala el mismo día del evento y quien organiza anota el nombre de quien ganó y a quién entregó cada premio mientras la sala vive. El perfil de quien se anotó, si se guardó, no se borra con la sala, pero no dice en qué campaña estuvo ni si ganó.

**Cómo cortarla.** Apagar los interruptores no corta una campaña en curso y tiene una excepción que hay que conocer: está en Cómo cortar una campaña, más arriba.

### La campaña de personas con premio en dólares

Es la campaña de personas que reparte dólares digitales, y la arma y la activa quien organiza, sin que nadie de Tinkazo firme. La gente se anota con Google y no recibe ninguna cuenta: en la lista va una línea de persona, como en la de premio en mano. Después del sorteo quien organiza le manda el premio a cada persona que gana, desde su cuenta, a la dirección que esa persona le pasa. Comparada con una campaña de cuentas, cambia dónde está el gasto: no se crea una cuenta por cada persona que se anota, y solo abre una quien gana y no tiene dónde recibir. El contrato de la sala está en [workers/sala/README.md](../workers/sala/README.md), en Campañas de personas y en Activar una campaña al pagar, y el marco del premio en [premios.md](premios.md).

**El orden para prender.** Con la palabra de quien mantiene el proyecto, y cada paso se comprueba antes de seguir.

1. **La sala**, con `DIFERIDA = "1"` y `GOOGLE_CLIENT_ID` escritos en `[vars]` de `workers/sala/wrangler.toml`, en un commit propio y no puestos a mano, y desplegada. Es lo mismo que pide la campaña de premio en mano. Se comprueba con `GET https://s.tinkazo.app/v1/personas/estado`: tiene que decir `"prendido": true` y, en `cliente`, el identificador de Google del sitio.
2. **El sitio**, con `VITE_ANOTARSE_SIN_BILLETERA=1` y `VITE_GOOGLE_CLIENT_ID`, y una publicación nueva. Todavía sin `VITE_CAMPANAS_CON_GOOGLE`.
3. **El ensayo con plata**, una vez y en la red principal. Está al final de este apartado. Si algo del ensayo no sale, la bandera nueva no se prende y las campañas son de cuentas o de premio en mano.
4. **`VITE_CAMPANAS_CON_GOOGLE=1`**, una publicación nueva y, en el mismo cambio, su fila de la tabla de banderas.

**La bandera nueva solo cambia el armador.** No es un candado de la sala. Con las personas prendidas, la sala activa cualquier borrador de personas con premios en dólares que se pague, venga del armador o de un archivo armado a mano, si cumple sus reglas. Una de ellas, desde el 28 de noviembre de 2026, es que ningún premio puede ser menor a 1 dólar digital, lo menos que llega con un envío: el panel no cobra un borrador con un premio así (dice Revisá el campo premios) y la sala no lo activa (`400 forma` con el campo `premios`). Es un piso propio de estas campañas, que no baja si algún día baja el de todas las campañas. Para que el armador deje de armarlas se saca `VITE_CAMPANAS_CON_GOOGLE` y se publica. Para que la sala deje de activarlas todas se apaga `DIFERIDA`, que también corta crear las campañas de premio en mano y anotar gente nueva en las que están en curso. Con campañas ya pagadas eso las deja sin poder abrir: ver Lo que no se hace con campañas activadas, más abajo.

**Cómo se arma.** Con la bandera prendida, `crear-campana.html` arma de personas toda campaña nueva con premio en dólares, con los pasos de siempre y sin ninguna pregunta de más: los montos, cuántas personas ganan (de 1 a 8), las horas, las redes, las bases y Activar mi campaña. `?identidad=cuenta` en la dirección arma una campaña de cuentas, para cuando Tinkazo la necesite, y `?identidad=persona` sigue armando una de premio en mano. Un archivo abierto manda sobre la dirección: uno de cuentas sigue de cuentas, uno con su premio escrito sigue en mano y uno de personas con montos queda de personas con dólares. La demostración (`?demo=1`) es siempre de cuentas.

**Qué pone quien organiza.** Los premios, el servicio de Tinkazo y el costo de mandar cada premio. Con tres premios de 40, el servicio en 2 % (mínimo 1,50) y el costo del retiro en 0,50:

| Qué | Cuánto |
|---|---|
| Premios | 120,00 |
| Servicio de Tinkazo | 2,40 |
| Envío de los premios, 0,50 por cada uno | 1,50 |
| Total a poner | 123,90 |
| Queda después de pagar el servicio, que es lo que la sala exige para activar | 121,50 |
| Cada envío | sale 40,50, el costo es 0,50 y llega 40,00 |

El armador lo dice en el último paso (Envío de los premios y Total a poner), el panel pide cargar ese total y la sala lo exige con `COSTO_RETIRO`, que tiene que ser el mismo número que `VITE_RETIRO_COSTO`. El premio le llega entero a quien gana.

**Hasta 8 ganadoras.** El servicio de comisiones acepta 10 envíos por cuenta cada 24 horas, y el pago del servicio de la campaña gasta uno: con 8 premios queda uno de margen para un intento que falle. El armador no deja elegir más, el panel no cobra un borrador con más y la sala no lo activa (`400 forma` con el campo `premios`). Con dos campañas el mismo día desde la misma cuenta se llega al tope igual: el envío que pase de diez no sale hasta que se cumpla un día del primero.

**El pase del QR se sigue exigiendo** (`PASE = "1"`). Los eventos son presenciales y se anota quien escanea el QR de la pantalla.

**El día.** Hasta el sorteo, el recorrido es el de El día de la campaña, con la lista como en la campaña de premio en mano. Después del sorteo:

- La pantalla del resultado trae a cada ganadora con su nombre, su código, el monto de su premio y el botón Mandar con ese monto. Mientras falte algún código, la línea pide esperar a verlos, y el botón sale solo en la fila que ya tiene el suyo.
- Quien ganó ve en su celular Ganaste, el monto y su código. **El código se mira en el celular de quien ganó** y se compara con el de su fila: acá decide a quién se le manda plata.
- Se toca Mandar en esa fila. La ventana abre con el premio puesto y dice de quién es. No hay monto que elegir. Se pega la dirección que pasa quien ganó y, antes de tocar Mandar, se confirma mirando los tres números: Sale de tu cuenta, Costo del retiro y Llega. Llega tiene que ser el premio entero. Si el saldo no alcanza, la ventana no baja el monto: dice cuánto falta y no manda nada.
- El botón Mandar está solo con la cuenta de Google de quien organiza, en el modo Oficial. Con otra cuenta no sale: el nombre, el código y el monto se ven igual, y el premio se manda por fuera.
- Si la app donde recibe quien ganó le pide una nota o memo, se pega con Pegar nota antes de mandar.
- **El resultado con los códigos no se deja en la pantalla del salón.** Lo que se proyecta es Mostrar en grande y el show, nunca el panel.
- **No hay estado de pagado.** Después de Listo la fila queda igual: el panel no sabe ni guarda si un premio se mandó. Quien organiza anota a quién le mandó, para no mandar dos veces ni saltear a nadie.

**Si un envío queda en duda.** La ventana dice Se está mandando. No lo mandes de nuevo. Y no se manda de nuevo. Mientras ese envío puede entrar, hasta unos 6 minutos, el panel no abre otro y la ventana no manda: dice que hay otro envío en camino. Antes de repetirlo se mira el saldo en Tus dólares digitales: si bajó, ya salió.

**Si Mandar falla.** El nombre, el código y el monto de cada ganadora siguen a la vista en el panel hasta la hora que dice el pie de la lista (la sala vive 24 horas desde que se crea). Se anotan y se paga por otro medio. Es el plan B y no depende de Mandar.

**Si quien ganó no tiene dónde recibir.** Su celular le ofrece No tengo dónde recibirlos, con tres pasos y el enlace Abrir Tinkazo, que abre el modo Oficial en otra pestaña:

1. Entrar a Tinkazo con Google y dejar la cuenta lista.
2. Tocar la cuenta, abrir Tus dólares digitales y tocar Preparar mi cuenta.
3. En la cuenta, tocar Copiar y pasarle esa dirección a quien organiza.

Ese enlace no es la entrada de quien ganó (`?premio=1`), que en una campaña de personas no sirve: espera un acceso que solo se da a las cuentas ganadoras, y acá no hay cuentas.

**Lo que cuesta.** Nadie recibe una cuenta al anotarse. Quedan dos gastos de créditos del proveedor de cuentas: una firma de la cuenta de quien organiza por cada envío, y una cuenta nueva, con su activación y el voto de su línea, por cada persona que gana y sigue los tres pasos. La medida está en El ensayo con plata de verdad, en la sección de los pagos: una activación y unas siete firmas son unos 180 créditos.

**Lo que no se hace con campañas activadas.** Entre la primera activación y el fin del último evento no se apaga `DIFERIDA`, no se despliega la sala con las personas apagadas y no se publica el sitio sin `VITE_ANOTARSE_SIN_BILLETERA` y `VITE_GOOGLE_CLIENT_ID`. Una campaña ya pagada no podría abrir su inscripción, porque la sala no crearía su sala. Un despliegue reemplaza las variables por las del archivo: por eso los valores van escritos en `wrangler.toml`.

**Las bases quedan escritas en el texto firmado.** Dicen que se entra con la cuenta de Google, el premio en dólares, que quien gana muestra su código y recibe el premio en la dirección que indique, y que lo que guarda Tinkazo está en sus Términos, con el mismo renglón que la campaña de premio en mano. Así siguen siendo ciertas con el perfil de quien se anota prendido o apagado: qué se guarda, cómo se prende y qué pasa con las bases de antes está en El perfil de quien se anota, más arriba.

**Lo que nunca corrió con plata de verdad.** Mandar mis dólares digitales y el retiro con su costo nunca corrieron de punta a punta con plata de verdad en producción, y el pago del servicio de una campaña viaja por ese mismo camino. Tampoco se probó con una cuenta de verdad que una cuenta nueva se active con el acceso de bienvenida, prepare su cuenta y copie su dirección. Por eso el ensayo va antes de la bandera:

1. **El borrador.** Sin la bandera el armador todavía no arma este modo. Se arma una campaña de cuentas con un premio de 5 dólares digitales, que es lo menos que arma el armador, se baja con Descargar mi campaña y se le agrega `"identidad": "persona"` a mano. Sus bases son las de una campaña de cuentas: sirve solo para el ensayo.
2. **Activarla.** En `/?campana&red=oficial`, con la cuenta de Google que organiza, se elige ese archivo, se cargan 7 dólares digitales (5 de premio, 1,50 de servicio y 0,50 de envío), se paga el servicio y se abre la inscripción.
3. **Anotarse y ganar.** Dos cuentas de Google propias, distintas de la que organiza, se anotan cada una desde su celular, escaneando el QR: la lista no cierra con menos de dos personas. Se cierra la lista, se sella y se sortea. Gana una de las dos, y su celular muestra Ganaste, el monto y el código.
4. **Tener dónde recibir.** Desde ese celular, con una cuenta de Google que nunca entró al modo Oficial, se hacen los tres pasos de arriba y se pasa la dirección.
5. **Mandar.** En el panel se mira el código, se toca Mandar 5,00, se pega esa dirección y se confirman los tres números. Llegan 5 a esa cuenta, que es propia.

Si algo de esto no sale, `VITE_CAMPANAS_CON_GOOGLE` no se prende.

### El cobro del evento

Una campaña de personas puede pagar el evento según su tamaño: hasta 150 o hasta 300 personas. Con premio en mano es el único costo, y quien organiza la arma, la paga y la abre sola, sin que nadie de Tinkazo la firme. Con premios en dólares se suma al costo del servicio de siempre. El tamaño va en el texto firmado, en el campo `aforo`, y la sala no anota a nadie más allá: quien llega con la lista completa lee La lista está completa. Nunca lo paga quien participa. El contrato de la sala está en [workers/sala/README.md](../workers/sala/README.md), en El costo del evento.

**Las variables.** Cuatro en la sala y sus cuatro pares en el sitio, con los mismos nombres y `VITE_` delante. Nacen apagadas y vacías: así cada campaña se cobra como siempre.

| Sala | Sitio | Qué es |
|---|---|---|
| `EVENTO_AL_PAGAR` | `VITE_EVENTO_AL_PAGAR` | Solo con `1`: la campaña de personas con premio en mano paga el evento y se activa sola |
| `EVENTO_CON_DOLARES` | `VITE_EVENTO_CON_DOLARES` | Solo con `1`: la campaña de personas con premios en dólares paga también el evento |
| `EVENTO_PRECIO_CHICO` | `VITE_EVENTO_PRECIO_CHICO` | Lo que cuesta el evento de hasta 150 personas, en dólares digitales con punto y hasta dos decimales |
| `EVENTO_PRECIO_GRANDE` | `VITE_EVENTO_PRECIO_GRANDE` | Lo mismo, hasta 300 personas |

Cada precio tiene que ser al menos el costo del retiro más 1, y el grande no menor que el chico. Con uno vacío o mal escrito no se cobra el evento, y todo queda como si no existiera. En el sitio pide además la comisión configurada (`VITE_COMISION_*`), porque el pago viaja a su cuenta y con su costo, y en la sala la activación al pagar. Cada cobro depende de lo que ya está prendido: `ACTIVAR_AL_PAGAR`, `DIFERIDA` y `GOOGLE_CLIENT_ID` en la sala, y `VITE_ANOTARSE_SIN_BILLETERA`, `VITE_GOOGLE_CLIENT_ID` y las de la comisión en el sitio.

**La cuenta.** Un solo pago por campaña, por el camino del retiro de siempre, con la nota del evento y a `COMISION_CUENTA`. Con premio en mano el servicio es el precio del evento, sin la comisión mínima. Con dólares es la comisión más el evento. La sala exige ver llegar el servicio menos el costo del retiro. Con los precios en 7 y 12, que son números de ejemplo y no un precio, y el costo del retiro en 0,50:

| Campaña | Servicio | Envíos | Premios | Total a poner | La sala exige ver llegar |
|---|---|---|---|---|---|
| Premio en mano, hasta 150 | 7,00 | | | 7,00 | 6,50 |
| Premio en mano, hasta 300 | 12,00 | | | 12,00 | 11,50 |
| 3 premios de 40, hasta 150, con el segundo cobro | 9,40 | 1,50 | 120,00 | 130,90 | 8,90 |

La cuenta la hace el mismo archivo en el armador, el panel y la sala (`src/campana/cobro-evento.ts`). Lo único que puede diferir es la configuración.

**La pregunta del panel a la sala.** Antes de ofrecer el pago de un borrador de personas, el panel le pide a la sala `GET /v1/personas/estado`, como siempre. Con algún cobro prendido en la sala, la respuesta trae `"evento"` con lo que cobra. El panel compara lo que cobran la sala y el sitio por esa campaña, y si no dicen lo mismo, o no hay respuesta, dice Todavía no se puede activar, con Probar de nuevo, y no ofrece pagar. Mientras el sitio y la sala tengan números distintos, nadie puede activar una campaña que paga el evento, y no se cobra nada.

**El orden para prender el primero**, con la palabra de quien mantiene el proyecto, fuera de evento, y cada paso comprobado antes de seguir:

1. La página de precios y los Términos dicen el precio del evento, listos para salir en el mismo cambio que la bandera del sitio.
2. La sala: un commit que escribe `EVENTO_AL_PAGAR = "1"` y los dos precios en `workers/sala/wrangler.toml`, y el despliegue. Se comprueba con `curl -s https://s.tinkazo.app/v1/personas/estado`, que tiene que traer `evento` con `en_mano` en verdadero y los dos precios.
3. El sitio: `VITE_EVENTO_AL_PAGAR=1` y los dos precios en Vercel, escritos sin salto de línea, una publicación nueva y, en el mismo cambio, sus filas de la tabla de banderas. Se comprueba abriendo el armador en el modo en mano: el paso 3 tiene que mostrar los botones del tamaño con sus precios.
4. El ensayo con plata, una vez: un evento de hasta 150 personas, pagado, abierto, con dos personas anotadas, sorteado y entregado con el código.

Con la sala prendida y el sitio todavía apagado, el primero no cambia nada para nadie: el panel sigue sin tomar borradores con premio en mano, y las campañas con dólares se cobran como siempre.

**El orden para prender el segundo** no es el mismo. Entre el paso de la sala y el del sitio, en el orden que sea, el panel no ofrece pagar ninguna campaña de personas con dólares nueva: la sala y el sitio cobran distinto por el evento, y el panel no cobra sin que digan lo mismo. Por eso los dos pasos van en la misma ventana corta, fuera de evento y sin ninguna campaña de personas con dólares pagada o activada sin abrir, y primero el sitio:

1. El sitio: `VITE_EVENTO_CON_DOLARES=1` en Vercel, con los dos precios iguales a los de la sala, escrita sin salto de línea, una publicación nueva y, en el mismo cambio, su fila de la tabla de banderas. Se comprueba abriendo el armador de una campaña de personas con dólares: el paso 3 tiene que mostrar los botones del tamaño con sus precios. Desde ahí, hasta el paso siguiente, un borrador de personas con dólares dice Todavía no se puede activar.
2. La sala, apenas la publicación del sitio está en línea: un commit que escribe `EVENTO_CON_DOLARES = "1"` en `workers/sala/wrangler.toml`, con los dos precios si todavía no están, y el despliegue. Se comprueba con el mismo `curl`, que tiene que traer `evento` con `con_dolares` en verdadero y los mismos precios. Desde ahí, Probar de nuevo en el panel sigue al cobro, con el evento sumado.

Va primero el sitio porque así los borradores que se arman en la ventana ya traen su tamaño y quedan andando apenas se prende la sala. Con la sala primero, los que se arman en la ventana salen sin tamaño y, con los dos prendidos, dicen Revisá el campo aforo y hay que armarlos de nuevo. Con el segundo prendido, una campaña de personas con dólares sin tamaño no se activa sola: la sala contesta `400 forma` con el campo `aforo` y el panel lo dice antes de cobrar.

**Si un paso sale mal.** Ningún error de orden cobra de más ni de menos, porque el panel compara con la sala antes de ofrecer el pago. Lo que pasa es que una campaña deja de ofrecerse pagar hasta que se corrige.

- **El sitio antes que la sala, con el primero.** El borrador con premio en mano dice Todavía no se puede activar, con Probar de nuevo, hasta que la sala se prende. Las campañas con dólares siguen como siempre. Se corrige con el paso de la sala, comprobado con el `curl`.
- **La sala sola, con el segundo.** Ninguna campaña de personas con dólares nueva llega a pagarse: dice Todavía no se puede activar. Se corrige con el paso del sitio, o apagando otra vez la sala.
- **Un precio distinto en el sitio y en la sala.** Las campañas de ese tamaño dicen Todavía no se puede activar, y las del otro tamaño se cobran. El `curl` trae los precios en stroops, con siete ceros más que el dólar: 7 es `"70000000"`. Tienen que dar lo mismo que los precios que muestra el paso 3 del armador. Se corrige el lado que está mal, con su publicación o su despliegue.
- **Una variable con un salto de línea o un espacio.** Un interruptor se prende solo con el `1` exacto: con cualquier otra cosa queda apagado, en el sitio y en la sala, y se ve como el paso que no se hizo (el armador sin los botones del tamaño, o el `curl` sin el interruptor en verdadero). Un precio se lee sin los espacios de sus costados, así que un salto de línea al final no lo cambia. Se corrige escribiéndola de nuevo y publicando o desplegando otra vez.

**Para apagar**, primero el sitio y la sala recién cuando no queda ninguna campaña pagada sin activar. Con el segundo, mientras el sitio está apagado y la sala no, ninguna campaña de personas con dólares nueva llega a pagarse, como al prenderlo: la sala va en la misma ventana corta. Nunca con una campaña en curso, ni en las tres horas antes de un evento.

**Si el pago entra y la activación falla, la campaña se activa después.** No hay devolución automática. El pago queda atado al evento por su nota y la sala lo cuenta 30 días hacia atrás, desde la cuenta de quien organiza. Activar de nuevo no cobra: la sala suma lo que ya llegó, y la firma de un mismo texto es siempre la misma. El panel nunca ofrece pagar de nuevo: dice qué pasó, que el pago está a salvo, y vuelve a pedir la activación. Si la sala firmó y crear la sala falla, el panel queda con la campaña firmada y Abrir la inscripción, sin cobrar de nuevo. Si lo que llegó no alcanza (se agrandó el tamaño después de pagar), la sala dice cuánto falta y el panel pide la diferencia más el costo de un pago más.

Lo que el código no resuelve y resuelve la operación:

1. **Apagar un cobro con campañas pagadas sin activar.** Con `EVENTO_AL_PAGAR` de vuelta en `"0"` la sala rechaza el premio en mano como antes, y con la bandera del sitio apagada el panel deja de tomar ese borrador. Por eso se apaga primero el sitio, y la sala recién cuando no queda ninguna campaña pagada sin activar. La que ya se activó sigue abriendo desde Tus campañas, con su archivo firmado. En una emergencia se apaga igual, y a quien pagó sin llegar a activar se le firma a mano la misma campaña, sin cobrarle nada más.
2. **Cambiar un precio, o prender el segundo cobro, con campañas pagadas o activadas sin abrir.** La sala pasa a pedir más. Se hace sin ninguna en ese estado. La tabla `campanas_de_cuenta` del objeto de cupos trae las activadas con su hora de sorteo, y `activar_nota` las notas ya usadas. Una campaña ya activada tiene además su salida sin pagar de nuevo: Tus campañas entrega el archivo que la sala firmó ese día (`POST /v1/campana/recuperar`), y un archivo firmado se cobra como siempre.
3. **Cambiar el día o la hora de abrir después de pagar.** Es otro evento y otra nota: el pago no pasa solo. Tinkazo devuelve el total a mano, a la cuenta que pagó.
4. **Achicar el tamaño después de pagar.** Activa con el tamaño menor, y lo pagado de más no vuelve solo.

**La firma a mano sigue valiendo** para cualquier campaña, con el firmador de siempre: es la salida que evita que alguien haya pagado algo que no puede usar.

**Los topes de cada día.** La sala crea como mucho 20 salas de campaña por día, y el portero tiene su propio tope de cuentas que organizan por día (`ORGANIZADORAS_DIA`): la campaña que pasa de un tope ya está pagada y abre cuando se libera un lugar, sin pagar de nuevo. Antes de un día con muchos eventos se mira cuántas hay.

## El cobro a las campañas de empresa

Una empresa que sortea premios en dólares digitales paga a Tinkazo un porcentaje del total de los premios, con un mínimo, **antes de abrir la inscripción**. Se suma a lo que la empresa carga (para repartir 120, carga 122,40) y nunca sale del premio. Participar sigue siendo gratis. Viaja por el camino del retiro: una transacción con dos pagos, el cobro menos el costo del retiro a la cuenta que cobra y el costo exacto a `CUENTA_COBROS`. Con el costo de 0,50 el **mínimo real es 1,50**, no 1: el retiro pide que lleguen al menos 1 dólar digital a su destino. Un premio de 1 paga 1,50 y se cargan 2,50.

**Las tres variables del build** (`.env.example`), que van juntas y nacen vacías. Sin las tres, el panel de quien organiza es el de siempre y no cambia ninguna pantalla:

| Variable | Forma | Qué es |
|---|---|---|
| `VITE_COMISION_PB` | entero de 1 a 1000 | Los puntos básicos del total de los premios. 200 es el 2 % |
| `VITE_COMISION_MINIMO` | dólares con punto y hasta 2 decimales | Lo menos que se cobra. No baja del costo del retiro más 1 |
| `VITE_COMISION_CUENTA` | dirección G | La cuenta de Tinkazo que recibe el cobro: común, solo para comisiones, con la línea del USDC de Circle autorizada. Nunca la de cobros ni otra del portero |

El build no sale con una sola o con dos de las tres, con la cuenta repetida, sin pagar con Google, sin el costo del retiro, con otro costo del retiro que el `COSTO_RETIRO` del portero, o con `RETIROS` apagado en `workers/patrocinio/wrangler.toml`. Con la comisión prendida deja `comision.json` en la carpeta publicada, con los datos públicos que usa el guion.

**Qué hace falta antes (no es código):**

1. El portero de la red principal con `RETIROS = "1"` y `PAGOS_PREMIO = "1"`: es un cambio en `workers/patrocinio/wrangler.toml` y un despliegue del portero, que pide la palabra de quien mantiene el proyecto. **En el repositorio `RETIROS` está en `"1"` desde el cambio `c2aec150`. Con `"0"`, el panel muestra el pago desde otra billetera como único camino.**
2. La cuenta que cobra, creada en la red principal con su línea del USDC de Circle. Sin la línea, el retiro da `no-recibe`.
3. Créditos de Pollar para la firma del retiro.

**Cómo sabe el panel que ya se pagó:** mira en Horizon los pagos del USDC de Circle de la cuenta de quien organiza a la cuenta que cobra, con la nota del evento (un número que sale del nombre del evento). Quien los pagó no importa: también cuenta un pago desde otra billetera, con la nota como número o como texto. Antes de mandar, una sola respuesta de la red tiene que mostrar la cuenta justo en la secuencia del pago y sin un pago con esa nota: así un nodo atrasado no deja salir un segundo pago. Con un pago que quizás salió, el panel dice que no sabe y no ofrece pagar hasta que la marca vence (360 s) y la mirada sea consistente.

**Reglas para el día:**

- **El evento de la campaña es único.** El pago se reconoce por el nombre del evento: el ensayo y la campaña del día llevan eventos distintos, y `campana-firmar.mjs` lo recuerda. Un evento repetido hereda los pagos de los últimos 30 días.
- **Recomendá pagar al cargar el archivo, antes del evento**, y no con la gente esperando. El panel crea la sala antes de cobrar (un archivo sin firma, un evento tomado o el cupo del día lleno no cobran nada) y la sala queda en esa compu: la inscripción se abre desde la compu que pagó.
- **El ensayo** es una campaña firmada en Oficial con un premio de 1, fuera del modo ensayo y del stand: paga 1,50, carga 2,50, llegan 1,00 a la cuenta que cobra y 0,50 a la de cobros.
- Antes de abrir: `node scripts/campana-comision.mjs <archivo> --portero <url> --sitio <url>` dice el monto, la nota, si ya está pagada, cada pago que cuenta (para devolver lo de más), si la cuenta que cobra existe con su línea, si el portero atiende retiros con ese costo y si la cuenta de quien organiza tiene los premios más el cobro. Sale con 0 pagada, 3 sin pagar, 2 sin poder mirar, 1 uso o desacuerdo con el sitio y 4 solo cálculo.
- **El plan B de los planes B:** vaciar las tres variables y volver a publicar deja el panel como hoy, y el guion confirma a mano si se pagó. Quien activa la campaña también puede pagar el cobro desde su propia billetera con el enlace y el código que imprime el guion: quién paga no importa y eso destraba el panel.
- Si se paga y la inscripción no llega a abrirse, Tinkazo devuelve el total a mano, a la cuenta que pagó.

## La venta de paquetes, día a día

Con el pago prendido (`ALTAS_PAGO = "1"` y `CUENTA_COBROS` cargada), quien entra con Google o con su correo en el modo Oficial puede comprar un paquete de sorteos oficiales. El portero no mueve plata: crea la orden, lee en Horizon lo que llega a `CUENTA_COBROS` y da los sorteos cuando el pago alcanza. Devolver lo hace a mano quien tiene la llave de `CUENTA_COBROS`. Las órdenes, los pagos sueltos y las devoluciones se atienden con la clave de cupones (`scripts/cupones.mjs`). Pausar la venta, con la clave de operar.

### Una orden

Nace cuando la persona toca el paquete en el sitio (`POST /v1/alta/orden`). Hay una abierta por persona y por producto: pedirla otra vez devuelve la misma.

| Campo | Qué es |
|---|---|
| `id` | 8 letras y números del alfabeto de los cupones, al azar (`ABCD2345`) |
| `nota` | `tk:o:` y el id. Es lo que la persona pone como nota de texto del pago. Se lee como un cupón: sin espacios ni guiones, en mayúsculas, la O por 0 y la I o la L por 1 |
| `memoId` | El mismo id como número. El sitio lo muestra plegado en Más detalles del panel de pago, con su Copiar, para quien paga desde un exchange que solo acepta notas numéricas |
| `producto`, `usdc`, `sorteos`, `dias` | Lo que se vende y su precio, fijos desde que nace la orden (los de `PRECIOS` ese día) |
| `destino` | `CUENTA_COBROS` |
| `vence` | 72 horas después de nacer. Si ya llegó una parte, se renueva con la misma nota hasta 30 días. Un pago que llega tarde igual vale |

La orden queda pagada cuando llega al menos el 95 % del monto (lo que `sueltos` llama `minimo`), en uno o en varios pagos con su nota, y en esa misma lectura da los sorteos: vencen a los `dias` de la orden, contados desde ese momento. No importa desde qué cuenta se paga.

En el exporte (`GET /v1/patrocinio/exportar`), la tabla `ordenes` suma `usuario` (el identificador de Pollar), `creada`, `pagada` (cuándo), `metodo` (`usdc` si se reconoció sola, `devuelta` si se cerró para devolver, `reemplazada` si la cerró el aviso de una compra con QR o una anulación) y `ref`. Cada pago atado a una orden está en `pagos`, con la cuenta que lo mandó (`de`) y su transacción (`tx`). Los montos de esas tablas van en diezmillonésimas: 4 USDC es `40000000`.

### La venta por unidad

Se prende con el producto por unidad solo, `PRECIOS = "sorteo:1:1:365"`, y con `ALTAS_PAGO = "1"`: 1 USDC por sorteo, de 5 a 50 por pago y de a 5, que valen un año. Sin `alta` ni `p10`, porque las páginas públicas dicen que cada sorteo se paga y vale un año, y con paquetes mezclados eso sería falso. Lo que eso apaga es a propósito: el primer paquete pago deja de ofrecerse (ya no hace falta, porque los primeros 3 sorteos se regalan al activar la cuenta) y la compra con QR queda sin producto hasta que se rehaga para vender por unidad. Mientras `PRECIOS` no traiga `sorteo`, todo sigue como arriba. La persona elige la cantidad en el sitio y el servidor arma el total. Lo que cambia para operar:

- **Lo que llega de menos se cuenta por dólar.** Una orden de 10 que recibe 9 da 9 sorteos en esa misma lectura y queda abierta con la misma nota: el dólar que falta la completa a 10. Desde el 95 % (9,50 de 10) da los 10. Por eso una orden por unidad pagada a medias casi nunca hay que devolverla: ya dio lo suyo. `cerrar` no la cierra si ya dio sorteos (`409 con-sorteos`). Si la persona pide la devolución de lo que no le dio sorteos, se resuelve a mano, con quien dirige el proyecto.
- **Lo que llega de más o dos veces se convierte en sorteos**, a 1 dólar cada uno y como mucho 50 por pago: 12,40 sobre una orden de 10 dan 12 sorteos y 0,40 quedan en sueltos como `sobrante`. Un segundo pago de 10 a la misma orden da 10 sorteos más. Un pago a una orden que la persona reemplazó al cambiar la cantidad también da sus sorteos. No se convierte (y va a sueltos como siempre) si la venta está pausada, si la persona no está en el piloto, si los créditos no pasan el piso o si Pollar no contestó en los últimos 10 minutos. Una orden cerrada para devolver nunca convierte. Si alguien prefiere la devolución de lo convertido y no lo usó, se le devuelve a mano y se anota.
- **En el exporte**, cada parte que dio una orden por unidad es un derecho con `ref` `orden:<id>:<operación>`, y cada conversión uno con `ref` `conv:<operación>`. En el registro de sucesos salen `orden-parte` y `orden-convertida`.
- **Nadie tiene que tocar Ya pagué.** Mientras haya órdenes vivas, la alarma del portero lee los pagos sola: cada 20 segundos en la primera media hora de la orden más nueva y después cada 5 minutos, hasta que vence. El pago se acredita aunque la persona haya cerrado la pantalla, y cuando vuelve ya tiene sus sorteos. En `estado`, el bloque `cobros` dice cuántas órdenes vivas hay (`ordenesVivas`), cuántos sorteos prometen las de la última media hora (`sorteosEnOrdenes`, que reservan `CREDITOS_POR_SORTEO` cada uno encima del piso: si `margen` no los cubre, una orden nueva de otra persona espera. Con la variable en `"0"`, como hoy, no reservan nada y el número solo informa), los pagos chicos del día (`pagosChicosHoy`), si la lectura va atrasada (`atrasado`, con muchas páginas por leer o Horizon caído), cuántas páginas leyó en el último minuto y cuándo terminó la última lectura. Si `atrasado` sigue en `true` más de unos minutos, mirar en el registro de sucesos `error-horizon` y `alarma-cobros`.

### Qué mirar cada día

1. `node scripts/cupones.mjs sueltos`. Lee antes los pagos nuevos y lista los pagos sueltos sin resolver y las órdenes pagadas a medias. Si dice que Horizon no contestó, lo que muestra es lo que ya se sabía.
2. `estado` (arriba): `pagosSueltos` (los que faltan resolver), `ventaPausada`, `creditos`, `piso` y `margen`. Un paquete pagado sube el piso `CREDITOS_POR_SORTEO` créditos por cada sorteo, y `CREDITOS_POR_ALTA` más mientras la cuenta no se active. Desde el 28 de noviembre de 2026 los dos están en `"0"` y el piso queda en la base de 300. Si `margen` no alcanza para un paquete, la orden nueva da `503 altas-pausadas` y el sitio dice que ese paquete no se vende ahora. Las órdenes que ya existen se siguen pagando.
3. La cuenta de cobros en un explorador (por ejemplo stellar.expert): su saldo de USDC tiene que ser lo cobrado menos lo devuelto.

### Los pagos sueltos

Un pago que llegó a `CUENTA_COBROS` y no se pudo atar a una orden, o la parte que sobró de uno. Nunca se pierde y nunca sirve dos veces. `sueltos` muestra de cada uno la operación, la cantidad y la moneda, el motivo, la nota, la orden si la tiene, la fecha, la cuenta que lo mandó y la transacción.

| Motivo | Qué pasó | Qué se hace |
|---|---|---|
| `sin-nota` | Llegó USDC sin nota | Si la persona escribe y se comprueba que es suyo (se le pide la cuenta desde la que pagó o el enlace de la transacción, y tiene que coincidir con lo que muestra `sueltos`), se asigna a su orden abierta. Si no, se devuelve |
| `nota-desconocida` | La nota no es de ninguna orden: mal escrita, o de otra cosa | Lo mismo que `sin-nota` |
| `repetido` | Llegó a una orden que ya estaba pagada, por ejemplo porque la app guardó la nota de la vez anterior | No da otro paquete. Si la persona lo pide, se asigna a otra orden abierta suya (la de un paquete para sumar, que ella pide en el sitio). Si no, se devuelve |
| `cerrada` | Llegó a una orden que se cerró para devolver | Se devuelve, o se asigna a la orden nueva de esa persona |
| `sobrante` | Lo que pasó del monto de una orden | Solo se devuelve |
| `otro-activo` | Llegó XLM, un USDC que no es el de Circle u otra moneda | Solo se devuelve, en la misma moneda |
| `costo-retiro` | El costo de un retiro que pagó el portero, reconocido por su transacción | Nada: es un cobro, no un suelto. Queda en `cobrado` y no se lista |

Un suelto de exactamente el costo de un retiro, que viene de una cuenta que hizo otro pago en la misma transacción, es el costo de un retiro y no se devuelve ni se asigna. Con el reconocimiento por la transacción no debería aparecer: si aparece, falló ese reconocimiento y se avisa.

Asignar: `node scripts/cupones.mjs asignar --operacion <operación> --orden <id>`. Ata el pago a una orden abierta. Si con eso llega al 95 %, la orden queda pagada y da sus sorteos, y lo que sobre vuelve a los sueltos como `sobrante`. A una orden pagada o cerrada no se asigna nada: contesta `409 orden-pagada` u `orden-cerrada` y el suelto queda como estaba.

**La regla para asignar a mano.** Un suelto se asigna solo con una de estas dos pruebas, nunca por lo que la persona cuente:

1. La constancia de retiro del exchange o de la app, con el hash de la transacción, y ese hash coincide con el `tx` que muestra `sueltos`.
2. Si no tiene el hash: el monto exacto, la hora al minuto y la cuenta de cobros a la que mandó, y las tres coinciden con el suelto.

Y solo a una orden de esa misma persona creada **antes** de la hora del pago. Con la venta por unidad prendida, el portero lo exige solo: una orden creada después del pago contesta `409 orden-posterior` y el suelto queda como estaba. Sin la venta por unidad se mira a mano, comparando la fecha del suelto con la `creada` de la orden en el exporte. **Ante la duda, se devuelve**: un pago devuelto a su cuenta nunca es una pérdida, uno asignado a quien no era sí.

Con la venta por unidad, además, un pago sin orden de menos de 0,50 USDC (o de menos de 1 unidad de otra moneda) no aparece en `sueltos`: es basura de quien manda centavos a cualquier cuenta. Solo se cuenta, en `estado`, como `cobros.pagosChicosHoy`. Si alguien dice que mandó menos de 0,50 por error, se mira la cuenta de cobros en un explorador y se decide a mano.

### Cómo se devuelve

Siempre en este orden, para que nada se devuelva dos veces ni una orden se complete con plata ya devuelta:

1. **Qué se devuelve.** Un pago suelto: la operación, la cantidad, la moneda y la cuenta `de`, de `sueltos`. Un pago a medias que la persona no va a completar: primero se cierra la orden con `node scripts/cupones.mjs cerrar --orden <id> --ref devolucion-0001`, que lee antes los pagos nuevos y dice cuánto devolver y a qué cuenta, pago por pago. Si contesta `409 orden-pagada`, se completó en el medio y no hay nada que devolver. Con `502 red`, Horizon no contestó y no se cerró: se prueba más tarde. Lo que llegue después con esa nota queda en sueltos como `cerrada`.
2. **A dónde.** A la cuenta `de`, salvo que sea la de un exchange (una cuenta que recibe de mucha gente y pide una nota de depósito). En ese caso se le pide por correo a la persona su dirección y su nota de depósito antes de mandar: sin esa nota el exchange no sabe de quién es y la devolución se pierde.
3. **Mandar.** Desde `CUENTA_COBROS`, la misma cantidad y la misma moneda, con la app donde está su llave y, si hace falta, la nota del exchange. La comisión sale de los XLM de esa cuenta: que no baje de 2 XLM.
4. **Marcar.** Un suelto: `node scripts/cupones.mjs devuelto --operacion <operación> --ref devolucion-0001`. Una orden cerrada no se marca: cerrarla ya la deja devuelta.
5. **Avisar.** Se le contesta a la persona con el enlace de la transacción.

La referencia (`--ref`) es lo que después explica el movimiento en el exporte: letras, números, puntos, guiones o guiones bajos, hasta 64, empezando por una letra o un número, y una distinta por devolución. Lo comprado y concedido no se devuelve, salvo que algo falle de nuestro lado (así lo dicen los términos).

### Pausar la venta

```bash
curl -fsS -X POST -H "Authorization: Bearer $T" $P/v1/admin/ventas/pausar      # {"ventaPausada":true}
curl -fsS -X POST -H "Authorization: Bearer $T" $P/v1/admin/ventas/reanudar    # {"ventaPausada":false}
```

Frena las órdenes nuevas (`503 venta-pausada`), sin desplegar. Las órdenes abiertas se siguen pagando y los pagos se siguen reconociendo. Se pausa si algo no cierra en los números, si `margen` se acerca a cero y, la primera semana, al llegar a 30 paquetes vendidos, para mirar los números reales (firmas por sorteo y créditos gastados contra lo cobrado) antes de reanudar.

### La prueba con plata de verdad

El código del pago no se puede probar en la red de prueba: Horizon, el USDC de Circle y las rutas del pago son solo de la red principal. Antes de abrir la venta al público, alguien del proyecto compra el primer paquete con plata de verdad, con los dos despliegues ya hechos: el primero con `CUENTA_COBROS` cargada y `ALTAS_PAGO = "0"`, que tiene que dejar `sueltos` vacío y `pagosSueltos: 0` (si no, la cuenta tenía historia), y el segundo con `ALTAS_PAGO = "1"`.

Hace falta una vista previa del sitio con `VITE_ALTA=1`, `VITE_ALTA_PAGO=1` y `VITE_PATROCINIO_URL_MAINNET=https://pm.tinkazo.app`, un correo que nunca entró al modo Oficial (una cuenta no se activa dos veces) y unos 8 USDC en una app que deje escribir una nota de texto. En los pasos, M es el precio del primer paquete en `PRECIOS` y el mínimo es su 95 %: con 4 USDC, 3,80.

1. **Lo de antes.** Anotar de `estado` `creditos`, `piso`, `margen`, `pagosSueltos` (0) y `ventaPausada` (`false`), y el saldo de USDC de `CUENTA_COBROS` en un explorador.
2. **Los precios.** `curl -fsS $P/v1/alta/precios` dice `"pago": true`, con `alta` (monto, sorteos y días de `PRECIOS`) y los paquetes. `precios.html` de la vista previa muestra la misma lista.
3. **La orden.** Entrar con el correo nuevo en el modo Oficial. En Dejá tu cuenta lista, el botón del primer paquete dice el precio de `/precios`. Al tocarlo, el panel muestra la cuenta, el monto y la nota. Anotar el id (la nota sin `tk:o:`). La cuenta tiene que ser `CUENTA_COBROS`, el monto M, y la nota tiene que vencer a las 72 horas (en Más detalles).
4. **La misma orden.** Cerrar la pestaña y volver a entrar: sale la misma orden, con la misma nota.
5. **Un pago a medias.** Mandar 1 USDC con la nota escrita en minúsculas. Ya pagué dice que llegó 1 de M, y `sueltos` muestra la orden entre las pagadas a medias, con su mínimo.
6. **El resto.** Mandar lo que falta hasta el mínimo (con 4 USDC, 2,80) con la misma nota. La pantalla pasa sola a Recibimos tu pago, y Activar mi cuenta sigue como con un cupón. `/v1/patrocinio/cupo?cuenta=G…` dice `oficial.acceso: true` con los sorteos del paquete. En `estado` el `piso` sube solo si `CREDITOS_POR_SORTEO` o `CREDITOS_POR_ALTA` no están en `"0"`: con los dos en `"0"`, como hoy, se queda en 300.
7. **Sin nota.** Mandar 0,10 USDC sin nota. `sueltos` lo muestra con motivo `sin-nota`. Devolverlo y marcarlo con `devuelto`. `pagosSueltos` vuelve a 0.
8. **Repetido.** Mandar 1 USDC con la nota de la orden ya pagada. `sueltos` lo muestra como `repetido`, con la orden, y el cupo no cambia. Devolverlo y marcarlo.
9. **Cerrar.** En el sitio, Sumar sorteos y el paquete para sumar: sale otra orden, con otra nota. Mandar 1 USDC con esa nota y cerrarla con `cerrar`, que dice que hay que devolver 1 USDC a la cuenta que pagó. Devolverlo. `POST /v1/alta/pago` de esa orden contesta `410 orden-cerrada`.
10. **Un sorteo.** Sellar una lista de 3 nombres y sortear con esa cuenta: el cupo baja uno.
11. **El registro.** Desde `workers/patrocinio`, `npx wrangler@4.160.0 tail --config wrangler.toml --env mainnet` durante la prueba: `alta-orden` (dos), `alta-pago` con `producto: "alta"`, `pago-suelto` con `sin-nota` y con `repetido`, `admin-suelto` (dos) y `admin-cerrada`. Ningún `error-config` ni `error-horizon`.
12. **La plata.** En el explorador, a `CUENTA_COBROS` entraron 5,90 USDC (con 4 de precio) y salieron 2,10. Quedan 3,80, lo cobrado por el paquete.
13. **El exporte.** `GET /v1/patrocinio/exportar`, guardado fuera del repositorio: la orden pagada con `metodo` `usdc`, la cerrada con `devuelta` y los dos sueltos con `estado` `devuelto`.

Se da por buena si cada paso dio lo dicho y el saldo de la cuenta de cobros coincide con lo cobrado. Si algo falla, se pausa la venta y se mira. Para apagarlo del todo, `ALTAS_PAGO = "0"` y desplegar: las órdenes que ya existen se siguen leyendo y pagando.

**Pagar con el saldo**, solo con `VITE_PAGO_CON_SALDO=1` en la vista previa. Con una cuenta de Google ya activada que tenga dólares digitales, Sumar sorteos dice cuánto hay en la cuenta y ofrece Pagar con mi saldo, y la confirmación dice el precio de la orden y a quién se paga. Después de pagar, en la consola del navegador no tiene que aparecer `[tinkazo] pago con saldo no aprobado` ni `no enviado`. En el explorador, la transacción va envuelta y la paga la cuenta del proveedor de la billetera, con una sola operación de pago desde la cuenta de la persona a `CUENTA_COBROS`, por el monto y con la nota de la orden. La pantalla pasa sola a Recibimos tu pago. Anotar cuántos créditos bajaron por ese pago. Si algo de esto falla, se vacía `VITE_PAGO_CON_SALDO` y se sube el sitio: el pago desde otra app sigue igual.

**El modo premios (`VITE_RAMPA=premios`).** Es del build. La ventana de los dólares digitales deja ver el saldo y recibir un premio, Mandar se niega en el código y una cuenta de Google o de correo en la red principal que ya puede guardar un premio (la línea del dólar digital de Circle, con cualquier saldo, o cualquier otra línea con saldo) no sella ni sortea: ofrece otra cuenta o una billetera propia. El XLM de una cuenta de Google sigue bajo el riesgo aceptado del 11 de noviembre y no entra en la puerta: cualquiera puede mandarle XLM a una cuenta sin su permiso (la dirección de quien organiza es pública desde que sella), y frenar por eso lo dejaría sin poder sellar ni sortear ese día. No va junto con la venta: el build no sale con `VITE_PAGO_CON_SALDO=1` ni con `VITE_COMPRA_QR=1`, y dice cuál de las dos sobra. Como la venta se abrió el 13 de noviembre de 2026, antes de agregar `VITE_RAMPA=premios` en Vercel hay que apagar esas dos banderas en la misma publicación, o el despliegue falla antes de armar nada (no rompe lo que ya está publicado). La regla de la línea suelta que avisa de un acceso extra se midió el 18 de noviembre de 2026 en una cuenta de Google real de la red principal: trae su sola llave (peso 1), umbrales en 0 y ningún otro firmante, así que el aviso no sale en una cuenta que nació con la activación. Es una sola cuenta: si algún día el aviso saliera en todas, leer otra en Horizon antes de seguir.

**La venta en piloto, en el sitio.** Las tres banderas de la venta (`VITE_ALTA_PAGO`, `VITE_PAGO_CON_SALDO` y `VITE_COMPRA_QR`) son del build y valen para todos los que abren ese build. Por eso, aunque estén prendidas, la venta está en piloto: se ve solo en un navegador que abrió el sitio con `?piloto=compra` en la dirección (queda guardado en ese navegador por seis horas y después vence solo, `?piloto=no` lo saca antes, y en los dos casos el parámetro sale de la dirección para que no pase a quien la copie). Un aparato que se usó para probar la compra no se usa para atender a otros mientras tenga la marca: antes, `?piloto=no`. Sin esa marca el sitio es el de las banderas apagadas: ni un botón, ni un texto, ni un pedido nuevo al portero, y `precios.html` y `terminos.html` quedan como hoy. Con la marca, Sumar sorteos aparece junto a la línea del cupo con cualquier cantidad de sorteos oficiales, no solo con 2 o menos. Quién compra de verdad lo sigue decidiendo el portero con su lista del piloto (`COMPRAS_QR_PILOTO` o `cupones.mjs piloto`): la marca del navegador no da permiso de nada. `VITE_VENTA_ABIERTA=1` saca el piloto y deja la venta a la vista para todos. No va antes de abrir la venta en el portero, y con ella la publicación de producción vuelve a pedir que las páginas digan la compra (`src/alta-textos-con-cobro.ts`). Todo esto vive en `src/stellar/venta-piloto.ts`, la única puerta por la que se leen las tres banderas.

## El vigilante

El vigilante (`workers/vigilante`, en `vigilante.tinkazo.app`) es un Worker propio y aparte del portero: un error ahí no lo tumba. Cada diez minutos le pide `estado` al portero de mainnet y, si hay algo, avisa por correo, con las cifras (los créditos, el piso, el margen, el saldo de la cuenta que paga) y qué hacer. Usa la misma revisión que el flujo de GitHub (`scripts/lib/revision-portero.mjs`), que queda de respaldo. Todo el detalle de cómo funciona está en [workers/vigilante/README.md](../workers/vigilante/README.md).

### Cómo se despliega

Hace falta la palabra de quien mantiene el proyecto. Desplegar el vigilante no toca ni reinicia el portero, así que se puede hacer el día de un evento. Los comandos salen desde `workers/vigilante`, con la versión probada de wrangler.

1. **Una dirección que reciba los avisos, verificada en la cuenta de Cloudflare.** En el panel: Email, Email Routing, Destination addresses. Se agrega la dirección y se toca el enlace del correo de verificación que llega. Cloudflare solo deja mandar a direcciones ya verificadas de la cuenta. El ruteo de correo de `tinkazo.app` ya está prendido (hoy hay direcciones que reenvían): solo comprobar que sigue prendido (Email Routing, Overview), porque de ese dominio sale el remitente. **No se toca ningún registro del dominio**, ni los de correo ni ningún otro: el vigilante no necesita ninguno nuevo.
2. **El espacio de KV, ya hecho.** Está creado y su id (que no es un secreto) ya está en `wrangler.toml`: no hay que crear nada ni pegar ningún marcador. Solo si se arma el vigilante de nuevo en otra cuenta se repite el comando, y se pega el id nuevo en `wrangler.toml`:
   `npx wrangler@4.160.0 kv namespace create MEMORIA`
3. **Desplegar**: `npx wrangler@4.160.0 deploy --config wrangler.toml`. Crea el dominio `vigilante.tinkazo.app` y el reloj de diez minutos. Hasta que estén los secretos (el paso siguiente) el vigilante corre sin hacer nada y deja `error-config` en su registro: es lo esperado. No se pierde ningún aviso, porque sin a quién avisar no se da nada por avisado.
4. **Los secretos, uno por uno.** Cada comando pide el valor en la terminal: no se escribe en el comando.

   | Secreto | De dónde sale |
   |---|---|
   | `PORTERO_TOKEN_LECTURA` | Opcional, y solo después de que el portero ya la tenga: mirar «La clave de solo lectura del portero: en qué orden se carga», más abajo. Es la clave de solo lectura del portero (issue #219): abre apenas `GET /v1/patrocinio/estado`. El vigilante y el flujo de GitHub la usan si está cargada. Sin ella usan la de operar como siempre. `npx wrangler@4.160.0 secret put PORTERO_TOKEN_LECTURA` |
   | `PORTERO_ADMIN_TOKEN` | La clave de operar del portero de mainnet: el mismo valor que su `ADMIN_TOKEN` (el que el flujo de GitHub guarda como `PORTERO_MAINNET_ADMIN_TOKEN`). `npx wrangler@4.160.0 secret put PORTERO_ADMIN_TOKEN` |
   | `AVISAR_A` | La dirección verificada del paso 1. Si son varias, separadas por comas. `npx wrangler@4.160.0 secret put AVISAR_A` |
   | `TELEGRAM_BOT_TOKEN` | Opcional. El bot que se crea hablando con BotFather en Telegram. `npx wrangler@4.160.0 secret put TELEGRAM_BOT_TOKEN` |
   | `TELEGRAM_CHAT_ID` | Opcional. El número del chat al que escribe el bot (se le manda un mensaje al bot y se mira en `getUpdates`). `npx wrangler@4.160.0 secret put TELEGRAM_CHAT_ID` |

   Telegram queda apagado si falta cualquiera de los dos. La dirección de aviso no se escribe en el repositorio. Cada `secret put` publica una versión nueva del Worker en el momento.

### La clave de solo lectura del portero: en qué orden se carga

La clave de solo lectura (issue #219) deja que el vigilante y el flujo de GitHub miren `estado` sin tener la clave que puede apagar el portero. Son tres lugares y **el orden importa**: si el vigilante o GitHub tienen la clave antes de que el portero la conozca, el portero contesta `401` a cada vuelta y la vigilancia avisa de una caída que no existe: en el vigilante llega «Al vigilante le falta la clave del portero» y en GitHub el flujo dice que el portero no contestó bien. Hace falta la palabra de quien mantiene el proyecto, y no se hace antes de los eventos ni durante uno: cargar un secreto del portero publica una versión nueva del Worker en el momento.

1. **En el portero.** Desde `workers/patrocinio`, una clave nueva de 32 caracteres o más y **distinta** de la de operar (por ejemplo `openssl rand -hex 32`): `npx wrangler@4.160.0 secret put TOKEN_LECTURA --env mainnet`. Antes de seguir, comprobar con la clave nueva: `GET /v1/patrocinio/estado` tiene que dar `200`, y `POST /v1/patrocinio/apagar` tiene que dar `401` sin apagar nada. Si el `estado` da `401`, no seguir. En el registro del portero no tiene que aparecer `claves-iguales`.
2. **En el vigilante.** Desde `workers/vigilante`: `npx wrangler@4.160.0 secret put PORTERO_TOKEN_LECTURA`, con el mismo valor. Esperar la vuelta siguiente (diez minutos): la ruta pública tiene que seguir mostrando `salioBien: true`.
3. **En GitHub, al final.** El secreto `PORTERO_MAINNET_TOKEN_LECTURA`, en el Environment `vigilancia` (el mismo lugar donde está `PORTERO_MAINNET_ADMIN_TOKEN`). Después, lanzar una vez a mano `vigilar-portero.yml` desde `main` y mirar que lea `estado`.

Para volver atrás, en cualquier momento y sin tocar el portero: borrar `PORTERO_TOKEN_LECTURA` del vigilante (`npx wrangler@4.160.0 secret delete PORTERO_TOKEN_LECTURA`) y el secreto de GitHub. Los dos vuelven a usar la clave de operar, que sigue abriendo todo. Si el vigilante ya avisó que le falta la clave, a la vuelta siguiente llega el «Arreglado». Para sacar la clave de lectura del portero, primero se borra de los otros dos y al final del portero, en el orden contrario.

El mismo orden vale para el aviso de la red (issue #220): el portero va antes que el vigilante, porque el vigilante lee del portero la línea base en `GET /v1/patrocinio/linea-base`. Sin ella el paso de la red no mira nada y lo deja en el registro como `protocolo-sin-base`.

### Cómo se prueba que anda

1. **Mirar la ruta pública**: `curl -fsS https://vigilante.tinkazo.app/` devuelve `{"servicio":"tinkazo-vigilante","ultimaVuelta":"...","salioBien":true}`. La hora tiene que tener menos de 15 minutos (la ruta guarda lo que lee por 60 segundos, así que una vuelta nueva puede tardar hasta un minuto en verse). `salioBien: false` quiere decir que la última vuelta no pudo mirar al portero, que falta una configuración o que quedó un aviso sin mandar: mirar el registro con `npx wrangler@4.160.0 tail --config wrangler.toml` (los eventos `error-config`, `error-envio` y `portero-sin-respuesta`, sin secretos). La ruta no muestra ninguna cifra ni problema.
2. **Forzar un aviso**. La ruta no recibe la clave de operar: recibe la clave de prueba, un derivado que no deja ver la clave (el HMAC-SHA-256 del texto fijo `tinkazo-vigilante/prueba/v1` con la clave de operar como llave, en hexadecimal). Se calcula en la terminal sin imprimirla y se manda:
   `TP=$(T="$T" node -e 'process.stdout.write(require("node:crypto").createHmac("sha256", process.env.T.trim()).update("tinkazo-vigilante/prueba/v1").digest("hex"))')`
   `curl -fsS -X POST -H "Authorization: Bearer $TP" https://vigilante.tinkazo.app/prueba`
   Con la clave de operar cruda contesta `403`. Llega un correo "Prueba del vigilante: el aviso llega", con las cifras de ahora, y la respuesta dice `{"correo":"enviado",...}`. Si dice `error`, trae el `codigo` de Cloudflare: `E_RECIPIENT_NOT_ALLOWED` (la dirección no está verificada en la cuenta), `E_SENDER_NOT_VERIFIED` o `E_SENDER_DOMAIN_NOT_AVAILABLE` (el dominio del remitente), `E_DAILY_LIMIT_EXCEEDED` (se pasó el tope diario), `CORREO_TIEMPO` (el correo tardó más de 15 segundos). No cambia lo que el vigilante tiene recordado. Entre una prueba y la siguiente tienen que pasar 60 segundos: si no, contesta `429` con cuánto esperar.
   Ese tope es por instancia del Worker y vuelve a cero con cada despliegue: es un resguardo contra un descuido, y lo que cuida la ruta es la clave.
3. **Los registros de invocación, en los dos Workers**: mirar en el panel (Workers, Observability) si los registros de invocación guardan en claro la cabecera `Authorization` o si dicen `REDACTED`. En `tinkazo-patrocinio-mainnet`, en un pedido de `GET /v1/patrocinio/estado`: lleva la clave de operar cada diez minutos (el vigilante), cada hora (el flujo de GitHub) y en cada herramienta de operar. En `tinkazo-vigilante`, en el `POST /prueba` del primer despliegue, que todavía llevó la clave de operar cruda (los registros duran 7 días). Si dice `REDACTED`, anotarlo acá y no hay nada más que hacer. Si sale en claro, después del evento y no antes: apagar esos registros con `invocation_logs = false` en `[observability.logs]` de los dos (en el portero, dentro de `[env.mainnet]`), y rotar la clave de operar en los cuatro lugares (el portero, el Environment `vigilancia` de GitHub, el secreto del vigilante y el archivo de secretos de quien opera). Cambiar el código no borra lo que ya quedó registrado. El vigilante sigue escribiendo su propio registro, sin secretos.
4. **El resumen de la primera vuelta**: apenas desplegado, la primera vuelta manda un resumen. Es una segunda prueba.
5. **Cada mañana a las 8 (hora de Bolivia, las 12:00 UTC) llega un resumen**: todo bien o no, con las cifras. Es la señal de vida. **Si un día no llega, el vigilante se cayó**: mirar la ruta pública y el registro.
6. **El día de un evento**, pedir el resumen más seguido: `RESUMEN_CADA_HORAS = "3"` en `[vars]` de `workers/vigilante/wrangler.toml` y desplegar solo el vigilante. Después del evento vuelve a `"24"`.
7. **Para frenar los avisos** sin borrar nada: `crons = []` en `[triggers]` y desplegar. Para volver, `crons = ["*/10 * * * *"]`.

### Qué hacer con cada aviso

El asunto es lo que se ve en la pantalla bloqueada del celular. Cada correo trae además el "Qué hacer" de su problema y las cifras de ahora. Un problema se avisa una vez, de nuevo si empeora, y como recordatorio ("Sigue: ...") si pasan 23 horas sin arreglarse. Cuando se arregla llega un correo corto que empieza con "Arreglado".

| Asunto | Qué quiere decir | Qué se hace |
|---|---|---|
| **El portero está apagado: nadie puede sellar** | Alguien lo apagó (`/v1/patrocinio/apagar` o `APAGADO = "1"`) y no paga ningún sello ni sorteo | Si fue a propósito, nada. Si no, encenderlo con `/v1/patrocinio/encender` (más arriba, "Cómo cortar") |
| **El portero no paga: lo pasaron a Pollar** | Alguien le devolvió las comisiones a Pollar (`/v1/patrocinio/pollar`): el portero no paga nada | Si no fue a propósito, `encender`. Si es el plan B3, que la regla del contrato esté prendida en Pollar: sin ella nadie sella |
| **No se puede leer si el portero paga** | `estado` no trae `modo`, o trae algo que no es `portero`, `apagado` ni `pollar` | Mirar `estado`: `modo` tiene que decir `portero` |
| **El portero no tiene la llave: nadie puede sellar** | `estado` dice `llave: null`: falta el secreto `CLAVE_PATROCINADOR` del portero o no se pudo leer, y no paga nada | Cargarlo de nuevo, con la palabra de quien mantiene el proyecto: desde `workers/patrocinio`, `npx wrangler@4.160.0 secret put CLAVE_PATROCINADOR --env mainnet --config wrangler.toml` |
| **Créditos de Pollar bajo el piso: cargá ya** | Los canjes de cupones nuevos ya se frenaron | Cargar créditos en el panel de Pollar, según la cuenta de "Antes del evento" |
| **Créditos de Pollar bajo las compras en curso: cargá ya** | Los créditos no cubren el piso más lo que reservan las compras con QR en curso (`reservasCompras` en `estado`): los canjes de cupones y las compras nuevas ya se frenaron, y a quien tiene su dinero en camino le puede faltar un paso | Cargar créditos en el panel de Pollar ya. Una compra que quedó a medias se anula con `cupones.mjs compra anular` (más arriba, La compra con QR) y suelta su reserva |
| **Créditos de Pollar bajos: cargá hoy** | Sobran menos de 1.000 créditos encima del piso y de lo reservado por las compras con QR en curso | Cargar créditos antes de que bajen del piso |
| **No se pueden leer los créditos de Pollar** | Pollar no contesta. Diez minutos se usa el último saldo y después los canjes nuevos se pausan solos | Esperar unos minutos, mirar `estado` y, si sigue, avisar a Pollar |
| **A la cuenta que paga casi no le queda saldo** | Queda menos de la mitad del nivel de alerta: sin saldo no se puede sellar ni sortear | Cargar XLM ya desde la cuenta fría, un tramo de 20 a 40 |
| **La cuenta que paga tiene poco saldo** | Está por debajo del nivel de alerta | Cargar XLM desde la cuenta fría, un tramo de 20 a 40 |
| **No se puede leer el saldo de la cuenta que paga** | No se pudo leer la cuenta | Mirar `estado`. Si el saldo está bien, esperar a la próxima vuelta |
| **Las altas están pausadas** | Alguien las pausó a mano y nadie puede canjear un cupón nuevo | Si fue a propósito, nada. Si no, `reanudar` (más arriba) |
| **Cobros de Pollar sin explicar** | Pollar cobró firmas de cuentas de Google que el portero no puede explicar: alguien firma por fuera del sitio | Con `SORTEO_SERVIDOR` en `"1"`, primero restar los `sorteo-ocupado` y `sorteo-tarde` del día (El sorteo por el servicio, en el sitio). Si lo que queda pasa de unas pocas, pausar las altas y mirar `estado` (más arriba, "Cómo cortar") |
| **No se pueden comparar los cobros de Pollar** | Pollar no contestó la lista de cobros | Mirar `estado` y esperar |
| **Patrocinio de la app prendido en Pollar** | Algo del patrocinio de la app en Pollar que no está en `PATROCINIO_PERMITIDO` del portero está prendido y gasta créditos sin que el portero lo cuente. Lo permitido prendido no avisa | Apagarlo en el panel de Pollar |
| **No se puede leer el patrocinio de Pollar** | Pollar no contestó | Mirar `estado` y el panel de Pollar |
| **Una variable del portero está mal escrita** | `estado` trae `faltaAltas` con el nombre de una variable mal escrita o de un secreto que falta (por ejemplo `recargo-qr`, `compras-qr-piloto`, `reserva-carga-creditos` o `compras-qr-dia`). Lo que depende de esa variable quedó cerrado, aunque se haya querido abrir: con `reserva-carga-creditos` o `compras-qr-dia`, la venta entera. Con `columnas-nuevas` no es una variable: al arrancar no se pudo sumar una columna nueva y la venta quedó cerrada. El portero sigue pagando sellos y sorteos | Corregir la variable en `wrangler.toml` (o cargar el secreto) y desplegar de nuevo. La tabla de variables está más arriba, en La compra con QR. Con `columnas-nuevas`, no desplegar de nuevo a ciegas: exportar, mirar el `error-config` del registro y decidir con quien mantiene el proyecto |
| **El portero no contesta** | Dos vueltas seguidas (unos 20 minutos) sin respuesta de `pm.tinkazo.app` | Panel de Cloudflare, Workers, `tinkazo-patrocinio-mainnet`, y su registro. Si Cloudflare tiene una falla, esperar. Lo sellado no se pierde |
| **El portero contesta algo que no se entiende** | La respuesta de `estado` no tiene la forma de siempre | Mirar `estado` y el registro del Worker del portero |
| **El vigilante mira el portero equivocado** | El que contesta no dice ser el de mainnet | Revisar `PORTERO_URL` en `workers/vigilante/wrangler.toml` |
| **Muchas cuentas nuevas en una hora** | Pollar abrió más cuentas en los últimos 60 minutos que el umbral (`CUENTAS_UMBRAL`, 200, o el cupo del evento). Avisa una vez por oleada y no repite durante 60 minutos. Alguien podría estar creando cuentas con un guion | Pausar las altas del portero no frena esto: frena el canje de cupones y el alta de quien ganó, pero las cuentas las crea Pollar cuando alguien entra con Google. Mirar en el panel de Pollar quién entró en esa hora y cuántos créditos bajaron (cada cuenta nueva gasta unos 15 créditos, y 100 créditos son 1 dólar). Si no es una ola de gente de un evento, avisar a quien mantiene el proyecto: lo único que corta la creación está en el panel de Pollar (la aplicación de mainnet deja de crear la billetera al entrar, o se le sacan los dominios permitidos) y frena también a quien entra de verdad, así que lo decide quien mantiene el proyecto y se anota el valor de antes. Quien ya tiene cuenta sigue sellando y sorteando |
| **Muchas activaciones en una hora** | Hoy no sale: el aviso por activaciones está apagado hasta confirmar el nombre de ese cobro contra una lectura real de Pollar. Si se prendiera, vale lo mismo que el de cuentas nuevas | Pausar las altas del portero no frena esto: frena el canje de cupones y el alta de quien ganó, pero las cuentas las crea Pollar cuando alguien entra con Google. Mirar en el panel de Pollar quién entró en esa hora y cuántos créditos bajaron (cada cuenta nueva gasta unos 15 créditos, y 100 créditos son 1 dólar). Si no es una ola de gente de un evento, avisar a quien mantiene el proyecto: lo único que corta la creación está en el panel de Pollar (la aplicación de mainnet deja de crear la billetera al entrar, o se le sacan los dominios permitidos) y frena también a quien entra de verdad, así que lo decide quien mantiene el proyecto y se anota el valor de antes. Quien ya tiene cuenta sigue sellando y sorteando |
| **Muchas cuentas nuevas y activaciones en una hora** | Los dos motivos a la vez. Hoy no sale, por lo mismo | Pausar las altas del portero no frena esto: frena el canje de cupones y el alta de quien ganó, pero las cuentas las crea Pollar cuando alguien entra con Google. Mirar en el panel de Pollar quién entró en esa hora y cuántos créditos bajaron (cada cuenta nueva gasta unos 15 créditos, y 100 créditos son 1 dólar). Si no es una ola de gente de un evento, avisar a quien mantiene el proyecto: lo único que corta la creación está en el panel de Pollar (la aplicación de mainnet deja de crear la billetera al entrar, o se le sacan los dominios permitidos) y frena también a quien entra de verdad, así que lo decide quien mantiene el proyecto y se anota el valor de antes. Quien ya tiene cuenta sigue sellando y sorteando |
| **No se están contando las cuentas nuevas** | El portero contesta, pero dos vueltas seguidas (unos 20 minutos) no pudo contar las cuentas nuevas con la consulta de uso de Pollar (tardó de más, falló o contestó algo que no se entiende). Mientras tanto una ola de cuentas no avisa | Mirar `estado` y las cuentas nuevas en el panel de Pollar. Si hay un evento, vigilar las altas a mano hasta que vuelva el conteo |
| **Al vigilante le falta la clave del portero** | No tiene la clave, o el portero ya no la acepta (rotada, o la de solo lectura se cargó en el vigilante antes que en el portero) | Si hay una clave de solo lectura cargada que el portero no conoce: borrarla del vigilante (`npx wrangler@4.160.0 secret delete PORTERO_TOKEN_LECTURA`) y seguir el orden de «La clave de solo lectura del portero: en qué orden se carga». Si no: cargar de nuevo la de operar, `npx wrangler@4.160.0 secret put PORTERO_ADMIN_TOKEN` |
| **La red de Stellar cambió de protocolo (testnet o mainnet)** | La red subió de versión de protocolo y por lo menos un parámetro de costo ya no es el de la línea base guardada en el portero. Sale una vez por cambio, por correo y por Telegram si está prendido, con el antes y el luego de cada parámetro. Cuenta como avisado si llegó por al menos un canal | Leer el correo. Si el cambio es esperado: `node scripts/vigilar-red.mjs --actualizar-base --red <la red>`, subir `scripts/vigilar-red.base.json` y volver a desplegar el portero con la línea nueva (con la palabra de quien mantiene el proyecto, y no durante un evento). Si no se esperaba, mirar los costos del sello y del sorteo en `estado` y en las herramientas de la red antes del próximo evento. Mientras no se actualice la base, el aviso no se repite |
| **La red de Stellar cambió los costos (testnet o mainnet)** | El protocolo es el mismo, pero cambió algún parámetro de costo de Soroban (lo que cuesta sellar y sortear) | Leer el correo y, si el cambio es esperado, actualizar la base con `node scripts/vigilar-red.mjs --actualizar-base --red <la red>` y desplegar el portero con la línea nueva. Si el costo subió mucho, avisar a quien carga el saldo de la cuenta que paga, porque la comisión por sello sube con él |

Si las cifras de un correo dicen al menos junto a los cobros sin explicar, la lista de cobros de Pollar vino llena y la cifra puede quedarse corta: ese día, mirar `estado` a mano cada hora. Si dicen que los créditos se leyeron hace unos minutos, Pollar no está contestando y el portero usa el último saldo que leyó (hasta diez minutos, después los canjes nuevos se pausan solos).

Si el vigilante no puede leer su KV, no manda nada ni escribe, para no repetir avisos ni perder los pendientes: deja `error-kv` en su registro y la hora de la ruta pública deja de avanzar. Mirar el panel de Cloudflare.

Si el correo no llega pero el vigilante anda, el aviso queda pendiente y se reintenta en cada vuelta durante 24 horas. El registro dice por qué (`error-envio`, con el código de Cloudflare).
