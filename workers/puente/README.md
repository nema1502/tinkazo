# El puente a Stellar

Un servicio que lleva dólares de una cuenta de paso a la cuenta de cobros de Tinkazo en Stellar, solo, por el puente oficial de Circle. Nace apagado. Cómo se prende, se corta y se recupera está en [`docs/operacion.md`](../../docs/operacion.md), sección "El puente a Stellar".

## Para quien nunca vio un puente

Un dólar digital de Circle (USDC) vive en una red. El que está en Polygon no se puede mandar a una cuenta de Stellar: son dos libros distintos, que no se hablan. Un puente es la forma de que lo que sale de un libro aparezca en el otro.

Hay dos clases de puente:

- **Con un fondo en el medio.** Alguien guarda tus dólares de un lado y te da otros, o un papel que los representa, del otro. Si a ese fondo lo roban, tu papel no vale nada. Es lo que pasó en los robos grandes de puentes.
- **Quemar y emitir.** Quien emite el dólar destruye los tuyos de un lado y emite los mismos del otro. No hay fondo que robar ni dólares envueltos: los dos son el dólar de verdad.

El de Circle es de la segunda clase, y Circle es quien emite el dólar. Por eso se eligió. Lo que hace este servicio es pedir la quema, esperar el comprobante y llevarlo a Stellar.

## El recorrido del dinero

```
  POLYGON                          CIRCLE                     STELLAR

  cuenta de paso
  (caen los pagos)
        |
        | 1. permiso: el mensajero de Circle
        |    puede tomar hasta el tope de un pase
        |
        | 2. pase: quema los dólares y deja
        |    escrito a qué cuenta van
        v
  mensajero de Circle  ------>  ve la quema y firma
  (los destruye)                un comprobante
                                     |
                                     | 3. el servicio lo pide, lo lee
                                     |    byte por byte y lo lleva
                                     v
                                reenviador de Circle  ------>  cuenta de cobros
                                (emite los dólares y           (llega el mismo
                                 los entrega, todo o nada)      monto, entero)
```

El permiso no hace falta en cada pase: se pide otra vez cuando el que hay no alcanza. Un pase lleva lo de varias ventas juntas. Sale cuando se juntó lo que dice `PUENTE_JUNTA`, o cuando lo que hay lleva `PUENTE_HORAS` esperando.

A la cuenta de paso los dólares los manda el cobro de los packs (`workers/patrocinio/src/qr-pack/`), desde la cuenta de cada persona que compró.

Nadie espera por un pase: lo que se compra se entrega cuando el dinero cae en la cuenta de paso. El puente no sabe qué ventas hay adentro de lo que mueve.

## Qué puede firmar y qué no

El servicio tiene dos llaves, y ninguna es la de la cuenta de cobros.

| Llave | Qué firma | Qué no puede firmar |
| --- | --- | --- |
| La de la cuenta de paso | El permiso al mensajero de Circle, hasta el tope de un pase. Y el pase hacia la cuenta de cobros | Un envío a otra cuenta, otro contrato, otro monto que el que decidió, una comisión para Circle o una transacción de otra red |
| La de la cuenta que paga la llegada | La entrega de un comprobante por el reenviador de Circle, con un tope de comisión | Nada que mueva dólares: esa cuenta no tiene permiso sobre ninguno |

Cómo se cumple:

- **No hay forma de pedir otra cosa.** Quien firma recibe solo "permiso" o "pase" y un monto. Ninguna ruta, función ni variable acepta una transacción ya armada, un destino ni una llave.
- **El destino está escrito en el código.** En la red principal es una sola cuenta (`src/redes.ts`). Si la variable dice otra, el servicio no mueve nada.
- **Lo firmado se vuelve a leer entero** con otro código (`src/lector.ts`, que no usa nada del que arma), antes de guardarlo y antes de cada envío. Un solo byte distinto y no sale.
- **El comprobante de Circle también se lee entero.** Circle firma cualquier mensaje que pase por su contrato, también uno inventado por otro. Se comprueba quién lo mandó, el monto, las cuentas y que no haya comisión.

Quien robe la llave de la cuenta de paso sí puede llevarse lo que haya en ella: una llave es una llave. Por eso la cuenta se vacía seguido, los topes son bajos y el servicio mira en la red cada salida, también las que no gastan ningún lugar de la cuenta. Una que no firmó él avisa en la vuelta siguiente.

## Qué pasa si se corta en cada paso

Primero se guarda y después se hace. Cada transacción queda en el libro, ya firmada y con su número, antes de salir a la red. Al volver, el servicio mira en qué quedó y sigue desde ahí. Nunca arma otro envío por el mismo dinero.

| Estado | Dónde está el dinero | Si se corta acá |
| --- | --- | --- |
| `armado` | En la cuenta de paso | Al volver mira si ya entró. Si no, manda la misma. Dos con el mismo lugar de la cuenta no pueden entrar |
| `mandado` | En la cuenta de paso, o quemado | Mira el recibo. Si no entra en unos minutos la cambia por una que paga más, con el mismo lugar: entra una sola |
| `quemado` | En camino. La quema es pública y no vence | Le pide el comprobante a Circle, todas las veces que haga falta |
| `comprobado` | En camino, con el comprobante guardado | Arma la llegada |
| `llegando` | En camino, o entregado | Mira si entró. Si venció, arma otra. Un comprobante sirve una sola vez: repetirlo no entrega dos veces |
| `llegado` | En la cuenta de cobros | Nada. Se vio en la red cuánto entró y a quién. Sin verlo no se da por llegado |
| `fallado` | En la cuenta de paso | La red la deshizo. Espera y prueba de nuevo |
| `a-mano` | Lo dice el pase | Algo no cuadra. Avisa y espera a una persona |

Lo mismo si se cae todo el servicio y no vuelve: la quema queda escrita en la red y cualquiera la puede terminar con `node scripts/puente.mjs`, desde cualquier compu y sin ninguna llave de Tinkazo. El dinero va igual a la cuenta que dice el pase.

**No saber no es un no.** Un servidor que no contesta, que está atrasado o que dice algo distinto de los demás no decide nada. Lo que mueve dinero se les pregunta a todos. Si uno solo no coincide, lo peor que puede hacer es que el puente espere, y eso avisa. Con uno solo contestando en la red de salida no se arma ningún pase ni se da uno por deshecho.

## Las rutas

| Pedido | Clave | Qué hace |
| --- | --- | --- |
| `GET /` | Ninguna | `{"servicio","ultimaVuelta","cobrar"}`. Ni montos ni cuentas. `cobrar` es falso solo si salió dinero que no sacó el puente y nadie lo dio por visto. Es un dato: hoy nadie lo lee y ningún cobro se cierra solo |
| `GET /v1/estado` | La de leer o la de operar | Cuánto hay, para cuántos pases alcanza la comisión en cada red, el pase vivo, los últimos, los de una cuenta de paso anterior, las variables con las que anda, cuántos servidores de cada red contestan, cuántas salidas ajenas hubo en total, cuántos pases llegaron y cuánto suman, y lo que necesita atención |
| `POST /v1/operar/pasar` | La de operar | Pasa lo que hay ahora, sin esperar a juntar y con los mismos topes. Con una salida ajena sin ver saca todo, un pase atrás de otro y sin el tope del día, y lo que caiga después también, hasta que se dé por vista. El pedido queda anotado aunque haya uno en camino. Dice qué pasó |
| `POST /v1/operar/pausar` | La de operar | No empieza otro y termina el que esté a la mitad |
| `POST /v1/operar/cortar` | La de operar | Para todo, también lo que esté a la mitad |
| `POST /v1/operar/seguir` | La de operar | Saca la pausa y el corte puestos a mano. Lo que dicen las variables no lo cambia, y contesta cuáles lo frenan |
| `POST /v1/operar/reintentar` | La de operar | El que quedó a mano sigue desde donde estaba. Uno de la cuenta de paso anterior que no había salido no se manda: se vuelve a mirar, y si no salió se cierra |
| `POST /v1/operar/cerrar` | La de operar | Cierra el que quedó a mano, sin mover nada. No cierra uno que ya salió de la cuenta y no llegó, ni uno que todavía puede entrar en la red: quedaría dinero en el camino sin que nadie lo termine |
| `POST /v1/operar/visto` | La de operar | Da por vista una salida que no hizo el puente |

Ninguna lee el cuerpo del pedido: no hay ningún dato que se le pueda pasar. Cada uso de operar queda anotado. El estado nunca muestra una transacción firmada ni un comprobante, porque quien los vea los puede mandar.

## Cómo está hecho

| Archivo | Qué es |
| --- | --- |
| `src/index.ts`, `src/servicio.ts`, `src/claves.ts` | El Worker, su objeto con la alarma, lo que se ve y lo que se puede pedir |
| `src/maquina.ts`, `src/decidir.ts`, `src/libro.ts` | Los pasos, cuándo sale un pase y de cuánto, y lo que se guarda |
| `src/redes.ts` | Cada dirección y cada servidor, con su fuente oficial al lado. Una red de salida más es una fila más |
| `src/sobre.ts`, `src/firma.ts`, `src/lector.ts` | Armar, firmar y volver a leer |
| `src/origen.ts`, `src/circle.ts`, `src/stellar.ts`, `src/llegada.ts` | La red de salida, Circle y Stellar |
| `src/mensaje.ts` | El comprobante y la quema, leídos byte por byte |
| `src/ajeno.ts`, `src/rescate.ts` | El guion de rescate, `scripts/puente.mjs`. El servicio no los usa |
| `src/mundo-falso.ts` | Las tres redes de mentira, para las pruebas |

La alarma del objeto hace avanzar: cada pocos segundos con un pase vivo y cada diez minutos sin nada. Cloudflare repite una alarma que falla unas pocas veces y después la deja, así que la siguiente queda puesta antes de trabajar, y un reloj de diez minutos la vuelve a prender si se perdió.

Lo que se guarda va atado a la cuenta de paso. Al cambiarla, la nueva empieza de cero y lo de la vieja queda entero y a la vista, en `anteriores`. Si había un pase a la mitad que ya se quemó, el servicio lo termina igual: eso pide solo la llave que paga la llegada. Si quedó a mano espera a que lo reintenten, y uno que nunca salió se puede cerrar cuando está probado que no puede entrar.

## Probarlo

```bash
pnpm exec vitest run workers/puente       # sin red: cada paso, cada corte, cada servidor que miente
pnpm exec tsc -p workers/puente
node workers/puente/probar.mjs            # de verdad, en las redes de prueba: unos diez minutos
node workers/puente/probar.mjs pase       # una sola parte. Con --lista dice cuáles hay
```

`probar.mjs` corre el código del servicio, no una copia, de Arc de prueba a Stellar de prueba. Crea cuentas de usar y tirar y consigue los dólares de prueba sin pedirle nada a nadie: los compra con los XLM que regala la red de prueba y los lleva a Arc por el mismo puente. Prueba un pase, diez ingresos juntos, un corte en cada estado, la llegada mandada por otro, el destino que no puede recibir, la comisión que falta, dos robos, el cambio de la cuenta de paso, el ensayo, un envío a un contrato y un pase en el motor de Cloudflare, en local.

No hace falta la red de prueba de Polygon: el contrato de Circle es el mismo en todas las redes de esa familia, y lo que cambia está en `src/redes.ts`.
