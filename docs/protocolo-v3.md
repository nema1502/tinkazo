# Protocolo de sorteo Tinkazo: v3

Este documento es normativo. Cualquier implementación (el contrato v3 en Rust, el sitio en TypeScript o una herramienta de un tercero) que siga estos pasos obtiene exactamente el mismo resultado. Si algo aquí y el código difieren, el código tiene un bug.

**La v2 sigue valiendo.** Todo lo que se selló con la v2 ([protocolo.md](protocolo.md)) se comprueba con la v2, con sus contratos y con [vectors.json](vectors.json), sin cambios. La v3 es otro contrato y otro protocolo, que conviven con la v2. Ningún comprobante de la v2 se lee con estas reglas.

**Estado.** Esta versión es la especificación, los casos de prueba ([vectors-v3.json](vectors-v3.json)), la referencia en TypeScript (`src/protocol/v3/`) y el contrato v3 (`contracts/raffle-v3`), que pasa los mismos casos y todavía no está desplegado en ninguna red. Lo que este documento no deja cerrado, y lo que falta comprobar en la red de prueba, está al final, en la sección 15.

## 0. Qué cambia, en una pantalla

- **Un evento por noche, con tandas adentro.** Quien organiza abre un evento con su cuenta y una clave, y adentro sella tandas una detrás de otra. Cada tanda toma su propio número de drand.
- **La ronda a pedido.** La elige el contrato cuando entra el sello: la primera que nace al menos 30 segundos después de la hora de cierre del bloque del sello. Nadie la elige, y del toque al número pasa lo justo.
- **Una hora límite en cada pedido,** a 10 minutos como mucho de la hora del bloque. Si el sello no entra antes, ya no entra nunca. Y como la hora límite no puede estar más lejos, un pedido firmado solo entra en los 10 minutos que terminan en ella: no se puede guardar para elegir después otro momento del sorteo.
- **La lista solo crece, encadenada.** Quien llega va al final y cada línea conserva su número toda la noche. Nadie puede reordenar la lista ni hacer volver a alguien sin que la comprobación dé rojo.
- **Quien ganó no vuelve a entrar, y lo hace cumplir el contrato,** salvo en una tanda marcada como otra vuelta con todos, en un evento que lo anunció al abrir. Tampoco quien no estaba, con la misma salvedad. Los suplentes que no se usan siguen participando.
- **El orden de los premios queda comprometido.** Una tanda de varios premios sella su programa, una etiqueta por premio, antes de que nazca su número.
- **Suplentes en la misma tanda.** Si alguien no está, su premio pasa al siguiente suplente libre, en el orden en que se tocó No está, sin otro número ni otra espera.
- **La cuenta con gente afuera** numera de nuevo solo a quienes pueden salir y elige con la cuenta de la v2. Sin nadie afuera da exactamente lo de la v2, y su costo tiene un techo fijo.
- **El orden completo** de listas de más de 300 queda definido.
- **Dos correcciones:** el texto corto se cuenta en bytes, y una firma mal formada se rechaza aunque no siempre con el error 8.

## 1. Palabras

| Palabra | Qué es |
|---|---|
| **Evento** | Lo que se abre una vez: una noche con sorteos, el acto de una institución o el pedido de un programa. Lo identifican la cuenta que lo abre y su clave (§5.1) |
| **Tanda** | Un sello dentro del evento. Lleva su lista, sus lugares y su número. Puede tener un solo premio. Se numeran desde 1 |
| **El número** | La ronda de drand quicknet que decide la tanda. Nadie la conoce hasta que nace |
| **Huella** | El SHA-256 que compromete la lista. Los nombres nunca van a la red |
| **Lugar** | Cada elegido de una tanda, por posición: primero los premios, después los suplentes |
| **Ausencia** | Un lugar de la tanda anterior cuya persona no estaba, declarado en el sello siguiente o en el cierre. Es la palabra de quien organiza, no una prueba (§8.2) |
| **Retiro** | Una línea que deja de participar: alguien que se fue, o el renglón viejo de un nombre corregido |
| **Otra vuelta con todos** | Una tanda en la que quienes ganaron vuelven a entrar. Solo en un evento que lo anunció al abrir (§5.4), y cada una queda marcada |
| **Programa** | Las etiquetas de los premios de una tanda, una por premio, en el orden de los lugares (§8.4) |
| **Aparato** | Otra cuenta de quien organiza, anotada al abrir, que también puede sellar y cerrar |
| **T** | La hora de cierre del bloque de una llamada, en segundos enteros (§3) |

## 2. Lo que no cambia, y las constantes

Siguen sin cambios, y se leen en [protocolo.md](protocolo.md):

- **La lista canónica** (§1 de la v2) y su huella, `SHA-256(UTF-8(e_0 ‖ "\n" ‖ … ‖ e_{n−1}))`. Una precisión, que no cambia nada: la longitud mínima de 2 se cuenta en unidades de UTF-16, que es lo que la referencia hizo siempre. «Ñ» sola se descarta y un emoji solo entra. El contrato nunca arma la lista, así que esto solo importa a quien la arma.
- **El faro** (§2 de la v2): drand quicknet, su clave pública, `round_time` y el mensaje firmado `SHA-256(BE64(ronda))`.
- **La semilla:** `SHA-256(firma comprimida de 48 bytes)`, con la compresión de §6 de la v2.
- **La cuenta de §5 de la v2**, que es la base de §7.
- **Al menos 30 segundos** entre la hora de cierre del bloque del sello y el número, en cada tanda.
- **La firma se verifica dentro del contrato**, grabar no pide permiso, un solo resultado por tanda, sin administrador, sin actualizaciones y sin fondos.

| Constante | Valor | Qué es |
|---|---|---|
| `MIN_MARGIN` | 30 s | Margen mínimo de una ronda a pedido, y el de una ronda escrita |
| `MAX_MARGIN` | 600 s | Margen máximo de una ronda a pedido |
| `MAX_LEAD` | 30 días (2.592.000 s) | Lo más lejos que puede estar una ronda escrita, y el plazo máximo de un evento |
| `MAX_PLACES` | 300 | Premios más suplentes de una tanda |
| `MAX_OUT` | 1.024 | Líneas afuera de un evento, contando los lugares de la tanda que se sella |
| `MAX_BATCHES` | 64 | Tandas por evento |
| `MAX_DEVICES` | 5 | Aparatos además de la organizadora |
| `MAX_META_BYTES` | 160 | Largo del texto corto, en bytes de UTF-8 |
| `TAIL_DAYS` | de 1 a 30 | Días que el evento vive en la red después de su última ronda |
| `MAX_VALIDITY` | 600 s | Lo más lejos que puede estar la hora límite de un pedido, contando desde `T` |
| `CLOSE_GRACE` | 1.800 s | Lo que espera una cuenta ajena para cerrar después de que nace el número de la última tanda (§5.5) |
| Banderas | `FIXED_LIST = 1`, `DURABLE_KEY = 2`, `EVERYONE_ROUNDS = 4` | Lo que el evento anuncia al abrir (§5.4) |
| Etiquetas | `tinkazo-v3/evento`, `tinkazo-v3/suma` | Separan cada cuenta de las demás. Se hashean en UTF-8, sin largo delante |

`BE32` y `BE64` son enteros sin signo big-endian de 4 y 8 bytes, como en la v2.

**Tipos.** u32 (entero sin signo de 32 bits) para cantidades, lugares, líneas, tandas, márgenes, días y banderas: `prizes`, `alternates`, `add_count`, cada línea de `retire`, cada lugar de `absent`, `batch`, `batches`, `max_batches`, `tail_days`, `flags`, el margen de `now` y la cantidad de `list_lock`. u64 para rondas y horas: la ronda de `at` y la que devuelve un sello, `valid_until`, `not_before`, `ends_at` y `T`, y para el número de sala. Un valor que no entra en su tipo no llega al contrato: la red corta la llamada antes, como con una firma de otro largo (§10). La referencia lleva los u64 como BigInt y corta esa llamada con un `RangeError`, que no es un error del contrato.

**Sin desbordes.** Las cuentas con horas se hacen sin tope (en el contrato, en 128 bits): `T + 600`, `T + m`, `T + 30 días`, `round_time(R)` y `round_time(R) + 1.800` nunca desbordan. El error de cada borde:

- `premios + suplentes` se suma sin desbordar: si pasa de 300, `BadWinnerCount`, también con dos u32 enormes.
- `n_{i−1} + add_count` tiene que entrar en u32, porque va como `BE32` en la huella (§6). Si no entra, `ListMismatch`.
- Una ronda escrita cuya hora no entra en u64 es `RoundTooFar`, antes de mirar los 30 segundos: una ronda enorme nunca da `RoundTooSoon` (§4.2).
- La ronda a pedido siempre entra en u64, aun con `T` en el máximo. Su hora puede pasarlo, y se compara sin tope.
- Un retiro o una ausencia fuera de rango es `BadDeclaration`, como cualquier declaración que no vale.

En los casos de prueba, un u64 mayor que 2^53 − 1 va como texto decimal (§14).

## 3. La hora de una llamada

`T` es la hora de cierre del bloque en que entró la llamada, en **segundos enteros**: la que el contrato lee con `env.ledger().timestamp()`. Desde el protocolo 30 la red guarda también la hora en milisegundos (`closeTimeMs`). Quien la tenga en milisegundos calcula `T = ⌊closeTimeMs / 1000⌋`. **Se trunca, nunca se redondea.** Redondear sumaría un segundo cuando los milisegundos son 500 o más, y ese segundo de más cambia la ronda solo si además cruza un múltiplo de 3 en la cuenta de §4.1, es decir, cuando `T + m − genesis_time + 2` deja resto 2 al dividirlo por 3. Con los milisegundos repartidos parejo, la mitad de los sellos tiene 500 o más, y de esos, uno de cada tres cruza el múltiplo: uno de cada seis sellos daría otra ronda.

La documentación de la red para el protocolo 30 (CAP-88) dice lo mismo: `closeTime` es `closeTimeMs` redondeada hacia abajo al segundo, los milisegundos crecen siempre de un bloque al siguiente, y lo que lee un contrato con `env.ledger().timestamp()` es `closeTime`. Falta comprobarlo con transacciones reales en la red de prueba (§15.1).

Dos bloques seguidos pueden tener el mismo `T`. La red puede confirmar una hora unos segundos atrasada o hasta 60 adelantada, y por eso el margen tiene un piso de 30 y se puede pedir más (§4.1).

La ronda de un sello sale del bloque en que entró, no del de una simulación previa. Una aplicación nunca muestra ni usa la ronda que devuelve la simulación: la lee del resultado de la transacción o del aviso del sello.

## 4. La ronda de cada tanda

### 4.1 A pedido

Con un margen `m` entre 30 y 600 segundos, la ronda es la primera que nace `m` segundos o más después de `T`:

```
ronda = ⌈(T + m − genesis_time) / 3⌉ + 1  =  ⌊(T + m − genesis_time + 2) / 3⌋ + 1
```

Nace entre `m` y `m + 2` segundos después de `T`. Un margen fuera de 30 a 600 es `BadArguments`. Si `T` es anterior a `genesis_time`, tampoco hay ronda a pedido y es `BadArguments`: solo pasa en una red de pruebas con el reloj en cero, y así la cuenta nunca resta por debajo de cero. Un evento en vivo usa 30, y una institución o un premio caro puede usar 60.

### 4.2 Escrita de antemano

Para lo que se anuncia con fecha, y para seguir un sorteo que empezó sin sello (§8 de la v2), la tanda trae su ronda `R` (u64), como en la v2. Se comprueba en este orden:

1. `R ≥ 1`. Si no, `RoundTooSoon`, sin calcular su hora: la ronda 0 no existe, y su hora daría una resta por debajo de cero.
2. `round_time(R)` entra en u64. Si no, `RoundTooFar`, aunque `T` esté tan cerca del máximo que, contada sin tope, quedaría a menos de 30 segundos.
3. `round_time(R) ≥ T + 30`. Si no, `RoundTooSoon`.
4. `round_time(R) ≤ T + 30 días`. Si no, `RoundTooFar`.

### 4.3 Una tanda por vez

Desde la tanda 2, el sello exige `T ≥ round_time(ronda de la tanda anterior)`: el número anterior ya nació. Si no, `PreviousRoundPending`. Así nunca hay dos números pendientes en un evento, y como cada ronda nace al menos 30 segundos después de su sello, las rondas de un evento siempre crecen. No hace falta otra regla de tiempo: ni horario, ni hueco mínimo entre tandas.

La tanda anterior tiene que estar grabada antes de sellar la siguiente (`PreviousNotDrawn`), porque quienes ganaron en ella salen de la siguiente. Para que el toque nunca dependa de que alguien haya grabado, el sello puede traer la firma del número anterior (`prev_signature`), y entonces el contrato la verifica y graba esa tanda en la misma llamada, con la misma verificación de §10. Si la firma no vale, `InvalidSignature`. Si la anterior ya está grabada, esa firma no se mira. Si el sello falla por cualquier otra comprobación, tampoco queda grabada la anterior: una llamada que falla no cambia nada.

### 4.4 Si el número no llega

No se mueve ninguna ronda. Si drand se frena, al volver publica las rondas que faltan con la misma firma, porque depende solo del número de ronda. Si una ronda no se publica nunca, esa tanda queda sellada y sin resultado para siempre, la siguiente no se puede sellar y quien organiza puede cerrar el evento (§5.5). Qué pasa con ese premio lo dicen las bases del sorteo, no el contrato.

## 5. El evento

### 5.1 El número del evento

```
id = SHA-256( UTF-8("tinkazo-v3/evento") ‖ XDR(organizadora) ‖ clave )
```

- `XDR(organizadora)` es la dirección como valor de contrato de tipo `Address`, lo que da `Address::to_xdr`: 4 bytes con el tipo de valor (18), 4 con el tipo de dirección (0 para una cuenta, 1 para un contrato) y después, para una cuenta, 4 bytes con el tipo de llave (0) y sus 32 bytes, y para un contrato, los 32 bytes de su hash. Una cuenta con muxing no organiza.
- La **clave** son 32 bytes y es obligatoria. En un evento la pone la aplicación al azar. Una institución usa la que anunció, y un programa que pide sorteos usa la que le dio quien va a usar el resultado.
- Una cuenta no puede abrir dos eventos con la misma clave mientras el primero viva: `EventExists`. Un reintento que ya entró recibe ese error y lee el evento.
- El número del evento se conoce antes de abrirlo y sale de los argumentos, así que se comprueba por historial sin depender del estado.
- Son los 32 bytes enteros del SHA-256, sin acortar.

**El número de sala** («Sorteo #171») es otra cosa: un u64 que el contrato lleva aparte. Lo recibe al desplegarse, en su constructor (`__constructor(first_room)`), y cada apertura que pasa toma el siguiente: la primera recibe `first_room`, la segunda `first_room + 1`, y así. Una apertura que falla no gasta número. `open` lo devuelve y lo publica en su aviso (§9.3). No entra en ninguna cuenta.

En cada red, `first_room` es el número siguiente al del último sorteo de la v2 de esa red, y desde el despliegue la aplicación abre los sorteos nuevos de esa red con la v3. Así los números de la v3 siguen a los de la v2 y ningún «Sorteo #N» de una foto se repite entre los dos contratos. El contrato v2 no se apaga: alguien que selle a mano en la v2 después del despliegue recibe un número que la v3 también puede dar, y lo que los distingue es el contrato, que la página de comprobación muestra.

Lo que prueba el número de sala por historial es el resultado de la transacción de apertura, no sus argumentos (§15.2).

### 5.2 Abrir

`open(organizer, key, setup, first?, valid_until)` exige la autorización de la organizadora y comprueba, en este orden, con `T` la hora de la llamada:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | Ya hay un evento vivo con ese número | `EventExists` (10) |
| 2 | `valid_until ≠ 0` y `T ≤ valid_until` | `RequestExpired` (16) |
| 3 | `valid_until ≤ T + 600` | `BadArguments` (21) |
| 4 | Hasta 5 aparatos, distintos entre sí y de la organizadora | `BadArguments` |
| 5 | Banderas conocidas: `FIXED_LIST = 1`, `DURABLE_KEY = 2`, `EVERYONE_ROUNDS = 4` | `BadArguments` |
| 6 | `max_batches` de 0 a 64 (0 quiere decir 64) | `BadArguments` |
| 7 | `tail_days` de 1 a 30 | `BadArguments` |
| 8 | `T ≤ ends_at ≤ T + 30 días` y `not_before ≤ ends_at` | `BadArguments` |
| 9 | `meta` de 160 bytes o menos | `MetaTooLong` (9) |
| 10 | Con lista anunciada, al menos 2 líneas | `TooFewEntries` (3) |

Devuelve el número de sala (§5.1) y, si vino `first`, la ronda de la tanda 1.

El evento guarda la organizadora, los aparatos, las banderas, el tope de tandas, la ventana (`not_before`, `ends_at`), la lista anunciada si la hay, la huella de las bases (`terms`) y el texto corto.

Si viene `first`, la tanda 1 se sella en la misma llamada con las reglas de §9, como un sello de la organizadora con la hora y la hora límite de la apertura, sin `batch` ni firma anterior. Si cualquiera de sus comprobaciones falla, la apertura da ese error y no se abre nada: la misma clave se puede abrir después.

Los argumentos (en los casos de prueba, con estos nombres):

| Campo | Tipo | Qué es |
|---|---|---|
| `organizer` | dirección | La cuenta que abre, con su autorización |
| `key` | 32 bytes | La clave del evento (§5.1) |
| `devices` | hasta 5 direcciones | Los aparatos (§5.3) |
| `flags` | u32 | `FIXED_LIST = 1`, `DURABLE_KEY = 2`, `EVERYONE_ROUNDS = 4` (§5.4) |
| `max_batches` | u32, de 0 a 64 | El tope de tandas. 0 quiere decir 64 |
| `not_before`, `ends_at` | segundos, u64 | La ventana del evento (§5.4) |
| `tail_days` | u32, de 1 a 30 | Días de vida después de la última ronda |
| `list_lock` | huella de 32 bytes y cantidad u32, o nada | La lista anunciada (§5.4) |
| `terms` | 32 bytes | La huella de las bases, o ceros |
| `meta` | texto | El texto corto del evento (§11) |
| `first` | los campos de un sello (§9) sin `by`, `batch`, `valid_until` ni `prev_signature`, o nada | La tanda 1 en la misma llamada |
| `valid_until` | segundos, u64 | La hora límite del pedido, a 600 segundos de `T` como mucho |

### 5.3 Los aparatos

Hasta 5 cuentas más de quien organiza, por ejemplo la de la compu y la del celular. Pueden sellar tandas y cerrar el evento igual que la organizadora. Si un aparato se cuelga, otro sigue la noche. Quedan anotados en público.

### 5.4 Plazo, ventana, lista cerrada, clave durable y otra vuelta con todos

- **Plazo:** después de `ends_at` no se sella más (`OutsideWindow`). La aplicación pone 12 horas en un evento.
- **Ventana:** antes de `not_before` tampoco (`OutsideWindow`). Sirve para lo que una institución anuncia.
- **Lista anunciada (`list_lock`):** si el evento la trae, la tanda 1 tiene que usar esa huella y esa cantidad (`ListMismatch`), con la bandera de lista cerrada o sin ella. Sin la bandera, las tandas siguientes pueden sumar nombres.
- **Lista cerrada (`FIXED_LIST`):** ninguna tanda después de la 1 suma nombres (`ListMismatch`). Con lista anunciada, queda fija desde antes de la tanda 1. Sin lista anunciada, queda fija la que trae la tanda 1.
- **Clave durable (`DURABLE_KEY`):** el contrato deja una marca persistente para que esa cuenta no pueda volver a usar esa clave nunca, ni después de que el evento venza.
- **Otra vuelta con todos (`EVERYONE_ROUNDS`):** solo un evento abierto con esta bandera puede sellar tandas con `pool: everyone` (§7.1). Sin ella, pedirlo es `BadArguments`, también en la tanda 1. Así queda anunciado en público antes de la primera tanda, y nadie lo elige después de ver un resultado. Cada tanda así queda marcada en su aviso (`everyone`, §9.3) y en el recibo.
- **Vida:** el evento vive en la red hasta su última ronda más `tail_days`. Los plazos que importan van dentro del dato (la hora límite, `ends_at` y la ronda anterior), nunca en la vida de la entrada, que cualquiera puede estirar.
- **El contrato mismo:** `extend()` no pide permiso y lleva la instancia y el código a 120 días cuando les quedan menos de 60, como `extend` de la v2. Cuenta los días con un bloque cada 2,5 segundos, la mitad de los 5 de hoy, como la vida de los eventos, para que no se acorten si los bloques se aceleran, y nunca pasa del máximo de la red. Ninguna llamada de un evento lo hace, así que abrir o sellar nunca paga por sorpresa la renta del código.

### 5.5 El cierre

`close(by, batches, absent)` exige la autorización de `by` siempre, también después del plazo, así que el aviso nombra a quien de verdad cerró. Comprueba, en este orden:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | El evento no está cerrado | `EventClosed` (12) |
| 2 | Hasta `ends_at` inclusive (`T ≤ ends_at`), `by` es la organizadora o un aparato. Desde `ends_at + 1` cierra cualquiera, pero una cuenta que no es la organizadora ni un aparato, recién cuando `T ≥ round_time(ronda de la última tanda) + CLOSE_GRACE`. Sin tandas no espera | `NotOperator` (11) |
| 3 | `batches` es la cantidad de tandas selladas | `WrongBatch` (13) |
| 4 | Si trae ausencias: las declara la organizadora o un aparato, y el evento tiene al menos una tanda | `BadDeclaration` (19) |
| 5 | Si trae ausencias: ya nació el número de la última tanda | `PreviousRoundPending` (14) |
| 6 | Si trae ausencias: la última tanda está grabada | `PreviousNotDrawn` (15) |
| 7 | Las ausencias de la última tanda siguen la regla de §8.2 | `BadDeclaration` |

**La media hora del cierre.** Las ausencias de la última tanda solo se declaran al cerrar (§8.2). Si una cuenta ajena pudiera cerrar apenas pasa `ends_at`, le quitaría a quien organiza el tiempo de llamar a quienes ganaron y declararlas. Por eso espera `CLOSE_GRACE`, 30 minutos, desde que nace el número de la última tanda, esté grabada o no. Quien organiza y los aparatos cierran cuando quieran. El contrato mira la ronda de la última tanda en su estado. Si esa tanda ya no está, su ronda pasó hace más de un día (vive al menos eso después de su ronda, §5.4), así que la espera ya terminó y una cuenta ajena cierra enseguida: da lo mismo que la regla de la tabla.

Como `batches` queda en los argumentos, **cuántas tandas hubo se comprueba por historial.** Después del cierre no se sella más. Cerrar sin ninguna tanda cancela a la vista un evento anunciado. Cerrar no impide grabar: si el número de la última tanda llega después del cierre, cualquiera la graba (§9), y queda con sus ganadores tal como salieron, sin ausencias.

## 6. La lista que solo crece

Cada tanda `i` tiene una cantidad `n_i` y una huella `C_i`:

```
tanda 1:                        C_1 = SHA-256(UTF-8(e_0 ‖ "\n" ‖ … ‖ e_{n_1 − 1}))      la huella de la v2
tanda i sin nombres nuevos:     C_i = C_{i−1},   n_i = n_{i−1}
tanda i que suma a_i nombres:   n_i = n_{i−1} + a_i
                                C_i = SHA-256( UTF-8("tinkazo-v3/suma") ‖ C_{i−1} ‖ H(sumados) ‖ BE32(n_i) )
```

`H(sumados)` es la huella de la v2 de las líneas nuevas, `e_{n_{i−1}} … e_{n_i − 1}`, unidas por `"\n"`. El sello trae `add_count = a_i` y `add_hash = H(sumados)`. En la tanda 1, `add_hash` es la huella de toda la lista y `add_count` su cantidad. Sin nombres nuevos, `add_hash` va en ceros (si no, `ListMismatch`).

- **El contrato no puede aceptar una lista que saque o mueva a alguien:** la huella nueva se arma desde la anterior. Quien se va, o un nombre que se corrige, se declara como retiro y queda a la vista. El nombre corregido va al final, como alguien que llega.
- **Cada línea conserva su número toda la noche.** La lista de la tanda `i` son las primeras `n_i` líneas de la lista final.
- **El comprobante lleva una sola lista**, la final, y quien verifica comprueba que la lista final es canónica (así nadie entra dos veces con el mismo nombre) y que, tanda por tanda, la huella encadenada da `C_i`.

## 7. La cuenta con gente afuera

### 7.1 Quiénes están afuera

El evento lleva dos conjuntos de líneas:

- `W`, **quienes ganaron:** todos los premios de cada tanda ya resuelta (también los de quien no estaba) y los suplentes que se llamaron (§8.3).
- `Re`, **quienes se retiraron.** No vuelven nunca, tampoco en otra vuelta con todos.

Al sellar la tanda `i`, primero se resuelven las ausencias de la tanda anterior y se suman sus lugares usados a `W`, y se suman los retiros del sello a `Re`. Quienes no pueden salir en la tanda `i` son:

```
afuera_i = W ∪ Re      en una tanda normal
afuera_i = Re          en otra vuelta con todos, solo en un evento abierto con EVERYONE_ROUNDS
```

En otra vuelta con todos vuelven a entrar todos los de `W`: quienes ganaron y quienes se declararon ausentes. Los retirados nunca. Lo que se gane en ella se suma a `W` como siempre, y desde la tanda siguiente vuelven a estar afuera todos los de `W`. La página muestra cada tanda así marcada, con quiénes volvieron a entrar (`everyoneNotices` en la referencia).

### 7.2 La cuenta

Con `n = n_i`, `C = C_i`, la semilla de la tanda y `K = premios + suplentes`:

```
m        = n − |afuera_i|                         quienes pueden salir
pos      = la cuenta de §5 de la v2 con semilla, C, count = m y k = K
línea(p) = la p-ésima línea (desde 0) de {0, …, n − 1} sin afuera_i, en orden
elegidos = [ línea(p) para cada p de pos ]
```

La cuenta de `línea(p)` que hace el contrato, con `afuera_i` ordenado de menor a mayor:

```
idx = p
para cada f de afuera_i, de menor a mayor:
    si f ≤ idx: idx = idx + 1
```

- **Sin nadie afuera es la v2, palabra por palabra:** `m = n` y `línea(p) = p`. [vectors.json](vectors.json) sigue valiendo, y una tanda sola de la v3 elige lo mismo que un sorteo de la v2 con la misma lista y la misma semilla.
- **Se numera de nuevo solo a quienes pueden salir, como si los demás no estuvieran.** No se saltea con reintentos sobre la lista entera: con muchos afuera, los reintentos crecerían sin techo, y una tanda que pase el límite de cómputo de la red quedaría imposible de grabar para siempre, porque la firma es una sola.
- Los elegidos son `K` líneas distintas: las de las posiciones `0 … premios − 1` son los premios, y las siguientes, los suplentes en orden.

### 7.3 El orden completo

El orden completo de quienes pueden salir es la misma cuenta seguida hasta recorrerlos a todos: `k = m`, sin el tope de 300. Hace falta para listas de más de 300, como un orden de turnos o una prelación, que con la v2 no tenían orden definido. El contrato graba los primeros `K` lugares, como mucho 300, y el resto lo rehace cualquiera. Con 1.591 líneas son unos 13.000 hashes.

Cuando queda una sola posición sin elegir, se puede poner última sin seguir contando: es la única que la cuenta puede dar.

### 7.4 El techo de costo

- `K ≤ 300`, como en la v2. Los reintentos de la cuenta solo pasan por repetidos de la misma tanda, como en la v2, sin importar cuántos hay afuera.
- `|W ∪ Re| + K ≤ 1.024` al sellar cada tanda (si no, `LimitExceeded`), con todo `W` y todo `Re`, también en otra vuelta con todos. Así lo que se sella siempre se puede grabar: `afuera_i` tiene como mucho 1.024 líneas y `línea(p)` cuesta como mucho `300 × 1.024` pasos.
- El tope es del evento entero, no de cada tanda. `W` crece con cada tanda grabada, y cuando quienes ganaron y quienes se retiraron llegan a 1.024, la tanda siguiente ya no entra, ni de un lugar: lo que queda es cerrar. Un evento reparte como mucho unos mil lugares entre todas sus tandas. Es un límite del producto, que se confirma al medir (§15.4).
- El contrato lee `afuera_i` una sola vez, empaquetado, a su memoria. Recorrerlo con una consulta a la red por dato costaría cientos de veces más.
- El peor caso se mide con el contrato compilado antes de subirlo.

## 8. Lugares, suplentes y ausencias

### 8.1 Los lugares

Los `K` elegidos de una tanda son, por posición: de `0` a `premios − 1`, los premios, en el orden de importancia que fija el programa (el 0 es el mayor de la tanda), y de `premios` a `K − 1`, los suplentes en orden.

### 8.2 Las ausencias, en el orden del toque

Si alguien no está, su premio pasa al siguiente suplente libre. Las ausencias de la tanda `i − 1` se declaran **en el sello de la tanda `i`**, o en el cierre si es la última, como una lista de posiciones en el orden en que se tocó No está. Así lo que dice la red es lo que vio la sala, y lo que se declara en un sello no puede mirar el número de la tanda que se sella, que todavía no nació.

```
dueño[p] = p para cada premio p
siguiente = premios
para cada a de las ausencias, en orden:
    si a < premios y dueño[a] = a:                      dueño[a] = tomar()
    si no, si premios ≤ a < siguiente y dueño[p] = a:   dueño[p] = tomar()
    si no:                                              BadDeclaration
tomar(): si siguiente < K, devuelve siguiente y le suma 1
         si no, devuelve «sin dueño»
```

No vale declarar ausente a un suplente que todavía no se llamó, ni un lugar dos veces, ni un lugar que no existe. Con dos ausencias, quien organiza decide en qué orden las toca, y eso decide qué suplente recibe qué premio, entre suplentes que ya salieron. Es el precio de que la red diga lo mismo que vio la sala, y la sala ve el orden.

**Una ausencia es la palabra de quien organiza, no una prueba.** Se declara cuando el número de su tanda ya es público, y el contrato no puede saber si alguien estaba. Con `A` suplentes, quien organiza podría elegir quién se lleva un premio entre las `A + 1` personas que salieron, o dejarlo sin dueño. Declararla antes del número no sirve: en la sala nadie sabe quién falta hasta que se lo llama. Lo que la frena es que queda a la vista: la sala la ve en el momento, la página de comprobación muestra en amarillo cada ausencia declarada, con su lugar, la línea y quién recibió el premio (`absenceNotices` en la referencia), y las bases del sorteo tienen que decir cómo se decide que alguien no está, por ejemplo cuánto se espera al llamarlo.

### 8.3 Qué queda afuera después

Desde la tanda siguiente quedan en `W` todos los premios de la tanda (también quien no estaba, que no vuelve a entrar) y los suplentes que se llamaron, estuvieran o no: las posiciones `premios … siguiente − 1`. **Los suplentes que no se llamaron siguen participando.**

### 8.4 El programa

Cada sello trae `program`, la huella del orden de los premios de la tanda: una etiqueta por premio, no por lugar (los suplentes no tienen premio), en el orden de los lugares, desde el 0, que es el mayor.

```
program = SHA-256(UTF-8(p_0 ‖ "\n" ‖ … ‖ p_{premios−1}))
```

- Una etiqueta no puede tener saltos de línea (`\n` ni `\r`, en ningún lado). Se recorta como una línea de la lista canónica (§1 de la v2: el mismo recorte de espacios al principio y al final, sin normalización Unicode, así que los bytes son los que se escribieron) y no puede quedar vacía. La referencia rechaza una etiqueta así con un error que dice cuál de las dos cosas pasó (`empty-label` o `line-break`).
- No se ordena ni se quitan repetidos: tres «Sticker» seguidos valen, y el mismo programa en otro orden es otra huella.
- **Con dos premios o más, el programa es obligatorio:** `program` en ceros es `BadArguments` (§9.1). Así el orden de los premios queda comprometido antes de que nazca el número, y nadie puede decidir después cuál premio le toca a quién. Con un solo premio no hay orden que fijar, y los ceros valen.
- El contrato no lee las etiquetas, solo que la huella no sea cero. Las etiquetas van en el recibo (§13.1), y quien comprueba rehace la huella (§13.2).

### 8.5 Varias participaciones por persona

Una línea es una participación si termina exactamente en ` (k/m)`: un espacio, un paréntesis, `k`, una barra, `m` y un paréntesis, con `k` y `m` en decimal sin ceros a la izquierda, `1 ≤ k ≤ m ≤ 10`, y nada después. El **grupo** es todo lo que va antes de ese espacio. «Ana Quispe (2/3)» es del grupo «Ana Quispe». Es el sufijo que ya escribe la aplicación.

El contrato no ve nombres, así que estas dos reglas las revisa quien verifica, y si no se cumplen, rojo:

1. **Un premio por grupo en cada tanda.** Si dos premios de una tanda terminan en líneas del mismo grupo, se incumple. Quien organiza lo evita declarando ausente uno de esos lugares, que pasa al suplente.
2. **Si una línea gana, las otras de su grupo salen en la tanda siguiente.** En cada tanda, ninguna línea de un grupo puede estar entre quienes pueden salir si otra línea de ese grupo ya está en `W`. Quien organiza las declara como retiros. Una línea que ya está en `W` no cuenta como hermana: en otra vuelta con todos vuelven a entrar todas las líneas que ganaron, también dos del mismo grupo, y la regla 1 sigue impidiendo que se lleven dos premios en la misma tanda.

### 8.6 Un premio sin dueño

Si se acaban los suplentes, el premio queda sin dueño y se sortea de nuevo en otra tanda, con su propio número. Nadie conocía antes al reemplazo. El contrato no comprueba que un premio que se sortea de nuevo haya quedado sin dueño, porque no sabe qué premio va en cada tanda (§13.3).

## 9. Sellar y grabar una tanda

### 9.1 Sellar

`seal(by, id, batch, args)` exige la autorización de `by` y comprueba, en este orden:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | El evento existe | `NotFound` (1) |
| 2 | No está cerrado | `EventClosed` (12) |
| 3 | `by` es la organizadora o un aparato | `NotOperator` (11) |
| 4 | `batch` es la cantidad de tandas selladas más uno. Cubre el reintento de una tanda que ya entró y dos aparatos que tocan a la vez | `WrongBatch` (13) |
| 5 | `batch ≤ max_batches` | `LimitExceeded` (22) |
| 6 | `valid_until ≠ 0` y `T ≤ valid_until` | `RequestExpired` (16) |
| 7 | `valid_until ≤ T + 600` | `BadArguments` (21) |
| 8 | `not_before ≤ T ≤ ends_at` | `OutsideWindow` (17) |
| 9 | Desde la tanda 2: `T ≥ round_time(ronda anterior)` | `PreviousRoundPending` (14) |
| 10 | Desde la tanda 2: la anterior está grabada, o el sello trae su firma (`prev_signature`) y vale (§10). Si la anterior ya está grabada, esa firma no se mira | `PreviousNotDrawn` (15) o `InvalidSignature` (8) |
| 11 | `meta` de 160 bytes o menos | `MetaTooLong` (9) |
| 12 | La lista (§6). Tanda 1: `add_count ≥ 2`, y con lista anunciada, esa huella y esa cantidad, con `FIXED_LIST` o sin ella | `TooFewEntries` (3) o `ListMismatch` (18) |
| 13 | La lista (§6). Después: si no se suman nombres, `add_hash` en ceros. Con `FIXED_LIST`, no se suman nombres. Y `n_i` entra en u32 | `ListMismatch` |
| 14 | Tanda 1: sin ausencias ni retiros. Después: las ausencias de la anterior siguen §8.2, y los retiros son líneas menores que `n_i`, sin repetir y que no se habían retirado | `BadDeclaration` (19) |
| 15 | `premios ≥ 1` y `premios + suplentes ≤ 300`, sumados sin desbordar | `BadWinnerCount` (4) |
| 16 | Con `premios ≥ 2`, `program` no es ceros (§8.4). Y `pool: everyone` solo si el evento se abrió con `EVERYONE_ROUNDS` (§5.4) | `BadArguments` |
| 17 | `|W ∪ Re| + K ≤ 1.024`, con las ausencias y los retiros de este sello ya sumados | `LimitExceeded` |
| 18 | `m ≥ máx(2, K)` | `NotEnoughEligible` (20) |
| 19 | La ronda (§4): a pedido con margen de 30 a 600 y `T ≥ genesis_time`, o escrita con los cuatro pasos de §4.2 | `BadArguments`, `RoundTooSoon` (5) o `RoundTooFar` (6) |

Si pasa todo, guarda la tanda (su ronda, `n_i`, `C_i`, premios, suplentes y si es otra vuelta), y si trajo la firma de la anterior, lo que eligió la anterior. Actualiza `W`, `Re` y la huella del evento, emite el aviso del sello y devuelve la ronda. Las ausencias, los retiros, el programa, el texto y la hora límite no se guardan: quedan en los argumentos y en el aviso. Si falla cualquier comprobación, no se guarda nada, tampoco la tanda anterior.

Los argumentos de `args` (en los casos de prueba, con estos nombres):

| Campo | Tipo | Qué es |
|---|---|---|
| `valid_until` | segundos, u64 | La hora límite del pedido, a 600 segundos de `T` como mucho |
| `add_count` | u32 | Tanda 1: cuántas líneas tiene la lista. Después: cuántas se suman (§6) |
| `add_hash` | 32 bytes | Tanda 1: la huella de la lista. Después: la de lo sumado, o ceros (§6) |
| `retire` | lista de líneas (u32) | Los retiros de este sello (§7.1) |
| `absent` | lista de lugares (u32) | Las ausencias de la tanda anterior, en el orden del toque (§8.2) |
| `prizes`, `alternates` | u32 | Premios y suplentes de la tanda. `K = prizes + alternates` |
| `pool` | `remaining` o `everyone` | Una tanda normal, u otra vuelta con todos (§7.1), que solo vale en un evento abierto con `EVERYONE_ROUNDS`. Se guarda con la tanda y sale marcada en su aviso. En la tanda 1 da lo mismo que una normal, porque nadie ganó ni se retiró, pero también pide la bandera |
| `when` | `now` con el margen en segundos (u32), o `at` con la ronda (u64) | La ronda a pedido o escrita (§4) |
| `program` | 32 bytes | La huella del programa (§8.4). Ceros solo con un premio |
| `meta` | texto | El texto corto de la tanda (§11) |
| `prev_signature` | 96 bytes, o nada | La firma del número de la tanda anterior (§4.3) |

### 9.2 Grabar

`draw(id, batch, firma_96)` no pide permiso, como en la v2, y vale también después del cierre:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | La tanda existe | `NotFound` (1) |
| 2 | No está grabada | `AlreadyDrawn` (2) |
| 3 | `T ≥ round_time(ronda)` | `RoundNotReady` (7) |
| 4 | La firma es la de esa ronda (§10) | `InvalidSignature` (8) |

Una tanda menor que 1 o mayor que las selladas es `NotFound`. Calcula la semilla y la cuenta de §7.2 con `afuera_i` (que solo cambia al sellar, así que al grabar la última tanda siempre es el de esa tanda), guarda los `K` elegidos y emite el aviso. Solo la última tanda puede estar sin grabar.

### 9.3 Los avisos

Cada llamada que pasa publica sus avisos, en este orden. Una llamada que falla no publica nada.

| Llamada | Avisos, en orden |
|---|---|
| `open` | `opened`, y si trae `first`, el `sealed` de la tanda 1 |
| `seal` | Si graba la anterior con su firma (§4.3), el `drawn` de la anterior. Después, su `sealed` |
| `draw` | `drawn` |
| `close` | `closed` |

Cada aviso es un `#[contractevent]` de Soroban con su forma por omisión: los temas son el nombre del aviso y después los campos marcados como tema, en este orden, y el resto va en el dato como un mapa con estos nombres (en la red, el mapa queda ordenado por nombre).

| Aviso | Temas | Dato |
|---|---|---|
| `opened` | `id` (32 bytes), `organizer` | `room` (u64), `devices`, `flags`, `max_batches` (el tope que queda, de 1 a 64: un 0 se publica como 64), `not_before`, `ends_at`, `tail_days`, `list_lock` (o nada), `terms`, `meta`, `valid_until` |
| `sealed` | `id`, `batch` (u32) | `by`, `round` (u64), `count` (`n_i`), `commitment` (`C_i`), `add_count`, `add_hash`, `retire`, `absent`, `prizes`, `alternates`, `everyone` (verdadero en otra vuelta con todos: la marca de la tanda), `program`, `meta`, `valid_until` |
| `drawn` | `id`, `batch` | `round`, `randomness` (la semilla, 32 bytes), `selected` (las `K` líneas elegidas, primero los premios) |
| `closed` | `id` | `by`, `batches`, `absent` |

Quién puede cerrar, y con qué autorización, está en §5.5. La referencia arma los mismos avisos (`published`, con los tipos de `src/protocol/v3/avisos.ts`).

### 9.4 Las lecturas

El contrato además se lee, sin autorización y sin cambiar nada:

| Lectura | Qué da |
|---|---|
| `get_event(id)` | El evento como está en el estado, si todavía vive: la organizadora, la clave, el número de sala, los aparatos, las banderas, el tope de tandas ya sin el 0, la ventana, la lista anunciada, las bases, el texto, si está cerrado, cuántas tandas hubo, `n` y `C` de la última, y `W` y `Re` empaquetados (4 bytes big-endian por línea, de menor a mayor). `W` no cuenta los lugares usados de la última tanda, que se suman al sellar la siguiente |
| `get_batch(id, batch)` | Una tanda: su ronda, `n_i`, `C_i`, premios, suplentes, si es otra vuelta con todos y, si se grabó, la semilla y los elegidos |
| `event_id(organizer, key)` | El número del evento (§5.1) |
| `next_room()` | El número de sala que toma la próxima apertura |
| `durable_key_used(id)` | Si esa cuenta ya usó esa clave con `DURABLE_KEY` (§5.4). La marca no se borra nunca |
| `round_time(ronda)` | La hora en que nace una ronda, como en la v2: la ronda 0 da `genesis_time` y una hora que no entra en u64 da el mayor u64 |
| `round_at(hora)` | La ronda vigente a esa hora, la última que ya nació, como en la v2. Antes del génesis, 1 |

Y `extend()` (§5.4), que no lee nada: estira la instancia y el código.

## 10. La firma (corrección)

La v2 dice que una firma que no vale da `InvalidSignature` (8). No siempre: un punto mal formado corta la llamada en la red antes de que el contrato pueda contestar. En la v3 la regla es esta:

- **Una firma se acepta o se rechaza, y nunca hay dos semillas válidas para una ronda.** Rechazar es dar el error 8 o cortar la llamada: en los dos casos no se graba nada.
- **El largo lo fija el tipo del argumento**, `BytesN<96>`, como en la v2: una firma de otro largo no llega al contrato, porque la red corta la llamada antes.
- **Antes de usarla, el contrato revisa la forma**, que es barato y no depende de la red: las tres banderas del primer byte apagadas (compresión, infinito y signo), y `x < p` e `y < p`. Si algo falla, error 8, sin cortar la llamada.
- Un punto que no está en la curva o en el subgrupo se rechaza. Puede dar el error 8 o cortar la llamada.
- Un punto válido que no es la firma de esa ronda (otra ronda, el generador, la firma negada) da el error 8.
- La compresión y la semilla salen solo de un punto aceptado, con §6 de la v2. El mismo código revisa la firma en `draw` y cuando un sello graba la tanda anterior.

Los casos de [vectors-v3.json](vectors-v3.json) (`bad_signatures`) traen `x + p`, `y + p`, la bandera de signo y la de compresión en un punto sin comprimir, la bandera de infinito, todo en cero, un punto fuera de la curva, uno fuera del subgrupo, la firma negada, el generador, la firma de otra ronda y una firma corta. Todos tienen que fallar: los marcados `error-8`, con el error 8, y los marcados `rejected` (todo en cero, fuera de la curva, fuera del subgrupo y la corta), con el error 8 o con la llamada cortada.

## 11. El texto corto (corrección)

La v2 dice que `meta` tiene «160 caracteres». Son **160 bytes de UTF-8**, que es lo que el contrato mide: 80 eñes entran, 81 no, y 40 emojis de cuatro bytes entran justo. Vale para el texto del evento y para el de cada tanda.

## 12. Errores

Los nueve de la v2 conservan su número. Los nuevos empiezan en 10. Cuando el contrato v3 se despliegue, esta tabla pasa a ser parte de su interfaz y no se renumera nunca.

| N.º | Nombre | Cuándo |
|---|---|---|
| 1 | `NotFound` | No existe el evento o la tanda |
| 2 | `AlreadyDrawn` | La tanda ya está grabada |
| 3 | `TooFewEntries` | Una lista de menos de 2 |
| 4 | `BadWinnerCount` | Sin premios, o más de 300 lugares, sumados sin desbordar |
| 5 | `RoundTooSoon` | Una ronda escrita a menos de 30 segundos |
| 6 | `RoundTooFar` | Una ronda escrita a más de 30 días, o cuya hora no entra en u64 |
| 7 | `RoundNotReady` | Se quiere grabar antes de que nazca el número |
| 8 | `InvalidSignature` | La firma no es la de esa ronda, o no tiene la forma de §10 |
| 9 | `MetaTooLong` | El texto pasa de 160 bytes |
| 10 | `EventExists` | Esa cuenta ya tiene un evento vivo con esa clave |
| 11 | `NotOperator` | Quien sella o cierra no es la organizadora ni un aparato, o una cuenta ajena cierra antes de su hora (§5.5) |
| 12 | `EventClosed` | El evento ya está cerrado |
| 13 | `WrongBatch` | No es la tanda que sigue, o el cierre no dice cuántas hubo |
| 14 | `PreviousRoundPending` | Todavía no nació el número de la tanda anterior |
| 15 | `PreviousNotDrawn` | La tanda anterior no está grabada y el sello no trae su firma, o un cierre con ausencias cuando la última no está grabada |
| 16 | `RequestExpired` | Sin hora límite, o llegó después |
| 17 | `OutsideWindow` | Antes de la ventana o después del plazo |
| 18 | `ListMismatch` | La lista no es la anunciada, o se suma a una lista cerrada, o la huella de lo sumado no cuadra, o la lista pasaría de u32 líneas |
| 19 | `BadDeclaration` | Ausencias o retiros que no siguen las reglas |
| 20 | `NotEnoughEligible` | Quedan menos que los lugares, o menos de 2 |
| 21 | `BadArguments` | Aparatos, banderas, plazos, vida o margen inválidos, una hora límite a más de 600 segundos, varios premios sin programa, otra vuelta con todos en un evento que no la anunció, o una ronda a pedido con la hora anterior al génesis |
| 22 | `LimitExceeded` | Más tandas que el tope, o más de 1.024 afuera |

## 13. El recibo y la comprobación por un tercero

### 13.1 El recibo

El recibo de un evento es lo que hace falta para comprobarlo años después sin Tinkazo:

| Campo | Qué es |
|---|---|
| `v` | 3 |
| `net`, `contract` | La red y el contrato v3, que tiene que ser uno de los oficiales de esa red |
| `organizer`, `key` | De ellos sale el número del evento (§5.1) |
| `list` | La lista final |
| `open` | El hash de la transacción de apertura y su sobre (`envelope_xdr`), con el ledger y la hora de cierre en milisegundos |
| `batches[]` | Por tanda: el hash de su transacción de sello, su sobre, el ledger, la hora de cierre en milisegundos, la firma de drand de su ronda (48 bytes) y las etiquetas de su programa, una por premio, si las hay (§8.4) |
| `close` | La transacción de cierre y su sobre, si se cerró |

Los sobres atan los argumentos con el hash de cada transacción, que se recalcula. De ellos sale también qué tandas son otra vuelta con todos (`pool`) y si el evento la anunció al abrir (`flags`). Que cada transacción entró a un ledger, que salió bien y a qué hora cerró se comprueba con el historial o con los archivos de historial, como en §7.1 y §7.2 de la v2.

### 13.2 Los pasos

1. El número del evento sale de `organizer` y `key`. El contrato tiene que ser uno de los oficiales.
2. Por cada tanda, en orden, los argumentos del sello salen del estado, si todavía está, o de su transacción, y `T` de la hora de cierre de su bloque (§3). Las tandas van seguidas desde la 1, así que una que falta se nota, y el cierre dice cuántas hubo.
3. Se rehace el evento con las reglas de §5 a §9, en orden. Cada llamada tiene que pasar sus comprobaciones. La ronda de cada tanda sale de `T` (a pedido) o de sus argumentos (escrita).
4. Por cada tanda, la huella encadenada tiene que dar con las primeras `n_i` líneas de la lista final, y la lista final tiene que ser canónica.
5. La firma de cada ronda se verifica (§10), y de ella sale la semilla.
6. La cuenta de §7.2 da los premios y los suplentes de cada tanda, y las ausencias declaradas dan quién se llevó cada premio (§8.2).
7. El programa de cada tanda (§8.4): si el recibo trae sus etiquetas, tienen que ser tantas como los premios y su huella tiene que dar `program`. Si no da, rojo.
8. Las reglas de las participaciones (§8.5).
9. Si el estado o los avisos todavía están, se cruzan con todo lo anterior. Si no cuentan lo mismo, rojo.
10. De cada línea al nombre: quién ganó, quién no estaba, qué suplente se llevó qué premio y qué premio quedó sin dueño.

La página además avisa en amarillo, sin dar rojo:

- cada ausencia declarada (§8.2), con su lugar, la línea y quién recibió el premio (`absenceNotices` en la referencia),
- cada tanda de varios premios cuyo programa no vino en el recibo: el orden de los premios quedó comprometido en la red, pero no está publicado (`programNotices`, que también da el rojo del paso 7),
- si un premio se sortea de nuevo sin que haya quedado sin dueño, y si un mismo premio se sortea de nuevo más de dos veces. Estos dos necesitan saber qué premio es cuál entre tandas, y eso todavía no está definido (§15.6).

Y marca cada tanda de otra vuelta con todos, con quiénes volvieron a entrar (`everyoneNotices`).

### 13.3 Qué prueba y qué no

- **Prueba** que cada tanda comprometió su lista antes de que existiera su número, que la lista solo creció, que quien ganó no volvió a entrar, salvo en una tanda marcada como otra vuelta con todos, en un evento que lo anunció al abrir, que cada tanda de varios premios comprometió el orden de sus premios antes de su número, que cada pedido entró en los 10 minutos que terminan en su hora límite, que las ausencias de cada tanda se declararon en el orden del toque antes de que naciera el número de la tanda siguiente, y que las cuentas dan.
- **No prueba que quien se declaró ausente no estaba.** La ausencia se declara con el número de su tanda ya a la vista: es la palabra de quien organiza. Por eso cada una queda en amarillo, y las bases dicen cómo se decide (§8.2).
- **No impide sortear de nuevo un premio que ya tenía dueño.** Cada tanda tiene su número, y el contrato no sabe qué premio va en cada una: quien organiza podría repetir un premio hasta que salga alguien que le convenga, dentro del tope de tandas. Lo frena que todas las tandas quedan en la red y en el comprobante, con su programa, y que la sala las ve. Que la página lo marque depende de cómo se reconoce un mismo premio entre tandas (§15.6).
- **No prueba que un nombre sea de una persona real** ni que alguien que entró dos veces con otro nombre sea la misma persona: eso lo ve la sala, como en la v2.
- **No ve otros eventos** con la misma gente en otro orden desde otra cuenta. Lo cubren el número de sala en las fotos y un registro por huella fuera de la red, que se pide antes de llevar la v3 a la red principal.
- **Dura lo que el historial se guarde.** El estado vive poco (la última ronda más `tail_days`), y después todo sale del historial, como en §7.1 y §7.2 de la v2, con los mismos límites.

## 14. Los casos de prueba y la referencia

[vectors-v3.json](vectors-v3.json) lo comparten la referencia y el contrato. Los nombres de los campos van en inglés. Las firmas son de drand, de verdad: cinco rondas de quicknet, y la primera es la de [vectors.json](vectors.json). Los eventos sin nadie afuera dan lo mismo que [vectors.json](vectors.json), y lo comprueba `src/protocol/v3/compat-v2.test.ts`. Lo que tiene que dar cada paso de un evento (que pase, o con qué error) sale de este documento. Los elegidos los rehace cualquiera con la cuenta de §7, que con nadie afuera es la de la v2.

| Sección | Qué prueba |
|---|---|
| `on_demand_round` | La ronda a pedido en los tres restos de la cuenta, con la hora en milisegundos truncada, con márgenes de 30, 60 y 600, y con la hora por encima de 2^53 |
| `event_id` | El número del evento con cuentas y con un contrato, y el XDR de la dirección |
| `commitment` | La huella encadenada: la de la v2, sumar, no sumar |
| `eligible_select` | La cuenta con gente afuera, también sin nadie afuera (igual a la v2) y con 334 afuera de mil |
| `full_order` | El orden completo de 301 (entero) y de 1.591 (con su huella, el principio y el final) |
| `absences` | Las ausencias en el orden del toque, los suplentes que se acaban y las declaraciones que no valen |
| `participation_groups` | El sufijo de las participaciones |
| `meta_bytes`, `program`, `canonical` | El texto en bytes (160 entra, 161 no), la huella del programa (con repetidos, el recorte y las etiquetas que no valen, con su `error`) y la precisión de la lista canónica |
| `beacons`, `bad_signatures` | Las firmas de verdad y las malas que tienen que fallar |
| `events` | Eventos enteros, paso por paso: iguales a la v2 sin nadie afuera, dos tandas con ausencias y nombres nuevos, suplentes que se acaban, otra vuelta con todos, una lista de 1.100 con 600 afuera, participaciones, grabar, el sello que trae la firma de la anterior, abrir con la tanda 1, otra vuelta con todos sin anunciarla y con quien se declaró ausente, una tanda de dos premios sin programa, los bordes a los dos lados (la hora límite en `T − 1`, `T`, `T + 600` y `T + 601`, el plazo en 30 días justos y un segundo más, la ventana en `T` y `T + 1`, la ronda escrita a 30 segundos justos y a 30 días justos, los márgenes 29, 30, 600 y 601, 5 y 6 aparatos, `tail_days` 0, 1, 30 y 31, `max_batches` 64 y 65, 160 y 161 bytes, 300 y 301 lugares, 1.024 afuera justos, tantos que pueden salir como lugares, todos retirados, y el cierre de una cuenta ajena un segundo antes y a la media hora justa del número de la última tanda, con ese número grabado o no), rondas y horas por encima de 2^53 y junto al mayor u64, y cada error de §12 al menos una vez |

En los eventos, cada paso es una llamada (`open`, `seal`, `draw` o `close`) con lo que tiene que dar en `expect`: `ok` y sus valores, `error` con su nombre y número, o `rejected`, que es el error 8 o la llamada cortada. Un paso que falla no cambia nada, y el evento sigue con el paso siguiente. Un sello que trae al lado la firma de su ronda (`signature_uncompressed`) se graba enseguida, a la hora en que nace su número, y `expect` trae lo que elige. Un `draw` trae la tanda, la hora y la firma sin comprimir. Un sello puede traer `prev_signature`, y una apertura `first`, con lo que da su tanda 1 en `expect.first`. Las listas largas van como regla (`prefix`, `from`, `to`) y la de la v2 como `v2: true`. Un u64 mayor que 2^53 − 1 (una hora, una ronda) va como texto decimal, en los argumentos y en `expect`, para que nadie lo lea con pérdida. Los menores van como número.

```bash
pnpm exec vitest run src/protocol/v3
```

## 15. Lo que falta comprobar

Quedan abiertos solo estos puntos. Los tres primeros se comprueban con transacciones reales en la red de prueba, en el paso de subir el contrato. Donde la referencia ya hace algo mientras tanto, va entre paréntesis.

1. **La hora que lee el contrato.** Toda la ronda a pedido depende de que `env.ledger().timestamp()` sea la hora de cierre en milisegundos truncada al segundo (§3). La documentación del protocolo 30 lo dice, y falta verlo: varios sellos a pedido en la red de prueba, comparando la ronda que devuelven con `closeTimeMs` de su bloque, también con milisegundos de 500 o más.
2. **El número de sala y el recibo.** Que el resultado de la transacción de apertura prueba el número de sala por historial (la red ata el valor devuelto y los avisos con un hash dentro del resultado) se supone, y hay que probarlo con una apertura real del protocolo 30 antes de usarlo.
3. **La clave durable.** Que una entrada persistente archivada no se pueda volver a crear, y así la clave quede usada para siempre, sale de la documentación de la red y falta comprobarlo con el contrato.
4. **Los topes.** 1.024 afuera y 64 tandas se confirmaron midiendo el peor caso con el contrato compilado con el kit 30: lo más caro usa poco más de la mitad de las instrucciones de una transacción ([deployments.md](deployments.md)). Se vuelven a medir con el `.wasm` del release que se despliegue.
5. **Cómo se leen los argumentos de los sobres.** Depende de los tipos exactos del contrato v3, que se definen con él. La referencia rehace el evento con los argumentos ya leídos.
6. **El mismo premio en tandas distintas.** El programa lleva una etiqueta por premio en cada tanda, pero dos premios iguales en tandas distintas (tres stickers ahora y dos después) se ven como el mismo premio sorteado de nuevo. Falta definir cómo se reconoce un mismo premio entre tandas antes de que la página pinte de amarillo un premio que se sortea de nuevo sin haber quedado sin dueño, o más de dos veces. (La referencia no lo calcula. Los avisos de las ausencias y del programa, sí.)

### Lo que ya quedó decidido

- **Otra vuelta con todos:** se anuncia al abrir con `EVERYONE_ROUNDS`, y cada tanda así queda marcada (§5.4 y §7.1).
- **El programa:** una etiqueta por premio, obligatorio con dos premios o más (§8.4).
- **La hora límite:** a 600 segundos de `T` como mucho (§5.2 y §9.1). La aplicación usa 4 minutos y el servicio que firma acepta hasta 5, por debajo del techo.
- **Los tipos y los bordes numéricos** (§2).
- **El número de sala:** un u64 que empieza en `first_room` (§5.1).
- **El largo del número del evento:** los 32 bytes enteros (§5.1).
- **Qué línea se queda con el premio** si alguien sale dos veces en una tanda: la regla solo exige un premio por grupo, y la aplicación decide cuál declara ausente (§8.5).
- **Los retiros por participaciones son para siempre.** En otra vuelta con todos vuelve a entrar la línea que ganó, pero no sus hermanas, que se retiraron. Si dos líneas del mismo grupo ganaron, vuelven a entrar las dos (§8.5).
- **Retirar una línea recién sumada** en la misma tanda en que se suma se permite.
- **Cerrar con ausencias en el resultado.** Si la última tanda usó suplentes, la aplicación ofrece cerrar para que esas ausencias queden en la red. Sin cierre, la última tanda queda con sus ganadores tal como salieron.
- **La ausencia se declara después del número,** y queda a la vista (§8.2 y §13.3).
- **Quien cierra firma siempre,** y una cuenta ajena espera media hora desde el número de la última tanda (`CLOSE_GRACE`, §5.5), para que quien organiza pueda declarar sus ausencias.
- **`extend()`** estira la instancia y el código como en la v2, con la vara de 2,5 segundos por bloque (§5.4).
- **Las lecturas** (§9.4), entre ellas `round_time` y `round_at`, como en la v2, y la marca de la clave durable. Declararla antes la volvería una prueba, pero en la sala nadie sabe quién falta hasta que se lo llama.
