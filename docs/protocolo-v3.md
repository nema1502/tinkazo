# Protocolo de sorteo Tinkazo: v3

Este documento es normativo. Cualquier implementación (el contrato v3 en Rust, el sitio en TypeScript o una herramienta de un tercero) que siga estos pasos obtiene exactamente el mismo resultado. Si algo aquí y el código difieren, el código tiene un bug.

**La v2 sigue valiendo.** Todo lo que se selló con la v2 ([protocolo.md](protocolo.md)) se comprueba con la v2, con sus contratos y con [vectors.json](vectors.json), sin cambios. La v3 es otro contrato y otro protocolo, que conviven con la v2. Ningún comprobante de la v2 se lee con estas reglas.

**Estado.** Esta versión es la especificación, los casos de prueba ([vectors-v3.json](vectors-v3.json)) y la referencia en TypeScript (`src/protocol/v3/`). El contrato v3 todavía no existe: va a tener que pasar los mismos casos. Lo que este documento no deja cerrado está al final, en la sección 15.

## 0. Qué cambia, en una pantalla

- **Un evento por noche, con tandas adentro.** Quien organiza abre un evento con su cuenta y una clave, y adentro sella tandas una detrás de otra. Cada tanda toma su propio número de drand.
- **La ronda a pedido.** La elige el contrato cuando entra el sello: la primera que nace al menos 30 segundos después de la hora de cierre del bloque del sello. Nadie la elige, y del toque al número pasa lo justo.
- **Una hora límite en cada pedido.** Si el sello no entra antes, ya no entra nunca.
- **La lista solo crece, encadenada.** Quien llega va al final y cada línea conserva su número toda la noche. Nadie puede reordenar la lista ni hacer volver a alguien sin que la comprobación dé rojo.
- **Quien ganó no vuelve a entrar, y lo hace cumplir el contrato.** Tampoco quien no estaba. Los suplentes que no se usan siguen participando.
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
| **Otra vuelta con todos** | Una tanda en la que quienes ganaron vuelven a entrar |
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
| Etiquetas | `tinkazo-v3/evento`, `tinkazo-v3/suma` | Separan cada cuenta de las demás. Se hashean en UTF-8, sin largo delante |

`BE32` y `BE64` son enteros sin signo big-endian de 4 y 8 bytes, como en la v2.

## 3. La hora de una llamada

`T` es la hora de cierre del bloque en que entró la llamada, en **segundos enteros**: la que el contrato lee con `env.ledger().timestamp()`. Desde el protocolo 30 la red guarda también la hora en milisegundos (`closeTimeMs`). Quien la tenga en milisegundos calcula `T = ⌊closeTimeMs / 1000⌋`. **Se trunca, nunca se redondea**: redondeando, uno de cada tres segundos daría otra ronda.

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

Para lo que se anuncia con fecha, y para seguir un sorteo que empezó sin sello (§8 de la v2), la tanda trae su ronda `R`, como en la v2: `round_time(R) ≥ T + 30` (si no, `RoundTooSoon`) y `round_time(R) ≤ T + 30 días` (si no, `RoundTooFar`). Una ronda menor que 1 es `RoundTooSoon` sin calcular su hora: la ronda 0 no existe, y su hora daría una resta por debajo de cero.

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

**El número de sala** («Sorteo #171») es otra cosa: un contador que solo usan los eventos, que el contrato devuelve al abrir. No entra en ninguna cuenta. Lo que lo prueba por historial es el resultado de la transacción de apertura, no sus argumentos (ver la sección 15).

### 5.2 Abrir

`open(organizer, key, setup, first?, valid_until)` exige la autorización de la organizadora y comprueba, en este orden, con `T` la hora de la llamada:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | Ya hay un evento vivo con ese número | `EventExists` (10) |
| 2 | `valid_until ≠ 0` y `T ≤ valid_until` | `RequestExpired` (16) |
| 3 | Hasta 5 aparatos, distintos entre sí y de la organizadora | `BadArguments` (21) |
| 4 | Banderas conocidas: `FIXED_LIST = 1`, `DURABLE_KEY = 2` | `BadArguments` |
| 5 | `max_batches` de 0 a 64 (0 quiere decir 64) | `BadArguments` |
| 6 | `tail_days` de 1 a 30 | `BadArguments` |
| 7 | `T ≤ ends_at ≤ T + 30 días` y `not_before ≤ ends_at` | `BadArguments` |
| 8 | `meta` de 160 bytes o menos | `MetaTooLong` (9) |
| 9 | Con lista anunciada, al menos 2 líneas | `TooFewEntries` (3) |

El evento guarda la organizadora, los aparatos, las banderas, el tope de tandas, la ventana (`not_before`, `ends_at`), la lista anunciada si la hay, la huella de las bases (`terms`) y el texto corto.

Si viene `first`, la tanda 1 se sella en la misma llamada con las reglas de §9, como un sello de la organizadora con la hora y la hora límite de la apertura, sin `batch` ni firma anterior. Si cualquiera de sus comprobaciones falla, la apertura da ese error y no se abre nada: la misma clave se puede abrir después.

Los argumentos (en los casos de prueba, con estos nombres):

| Campo | Tipo | Qué es |
|---|---|---|
| `organizer` | dirección | La cuenta que abre, con su autorización |
| `key` | 32 bytes | La clave del evento (§5.1) |
| `devices` | hasta 5 direcciones | Los aparatos (§5.3) |
| `flags` | entero sin signo de 32 bits | `FIXED_LIST = 1`, `DURABLE_KEY = 2` |
| `max_batches` | entero de 0 a 64 | El tope de tandas. 0 quiere decir 64 |
| `not_before`, `ends_at` | segundos, entero sin signo de 64 bits | La ventana del evento (§5.4) |
| `tail_days` | entero de 1 a 30 | Días de vida después de la última ronda |
| `list_lock` | huella de 32 bytes y cantidad de 32 bits, o nada | La lista anunciada (§5.4) |
| `terms` | 32 bytes | La huella de las bases, o ceros |
| `meta` | texto | El texto corto del evento (§11) |
| `first` | los campos de un sello (§9) sin `by`, `batch`, `valid_until` ni `prev_signature`, o nada | La tanda 1 en la misma llamada |
| `valid_until` | segundos, entero sin signo de 64 bits | La hora límite del pedido |

### 5.3 Los aparatos

Hasta 5 cuentas más de quien organiza, por ejemplo la de la compu y la del celular. Pueden sellar tandas y cerrar el evento igual que la organizadora. Si un aparato se cuelga, otro sigue la noche. Quedan anotados en público.

### 5.4 Plazo, ventana, lista cerrada y clave durable

- **Plazo:** después de `ends_at` no se sella más (`OutsideWindow`). La aplicación pone 12 horas en un evento.
- **Ventana:** antes de `not_before` tampoco (`OutsideWindow`). Sirve para lo que una institución anuncia.
- **Lista anunciada (`list_lock`):** si el evento la trae, la tanda 1 tiene que usar esa huella y esa cantidad (`ListMismatch`), con la bandera de lista cerrada o sin ella. Sin la bandera, las tandas siguientes pueden sumar nombres.
- **Lista cerrada (`FIXED_LIST`):** ninguna tanda después de la 1 suma nombres (`ListMismatch`). Con lista anunciada, queda fija desde antes de la tanda 1. Sin lista anunciada, queda fija la que trae la tanda 1.
- **Clave durable (`DURABLE_KEY`):** el contrato deja una marca persistente para que esa cuenta no pueda volver a usar esa clave nunca, ni después de que el evento venza.
- **Vida:** el evento vive en la red hasta su última ronda más `tail_days`. Los plazos que importan van dentro del dato (la hora límite, `ends_at` y la ronda anterior), nunca en la vida de la entrada, que cualquiera puede estirar.

### 5.5 El cierre

`close(by, batches, absent)`:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | El evento no está cerrado | `EventClosed` (12) |
| 2 | Hasta `ends_at` inclusive (`T ≤ ends_at`), `by` es la organizadora o un aparato, con su autorización. Desde `ends_at + 1` cierra cualquiera | `NotOperator` (11) |
| 3 | `batches` es la cantidad de tandas selladas | `WrongBatch` (13) |
| 4 | Si trae ausencias: las declara la organizadora o un aparato, y el evento tiene al menos una tanda | `BadDeclaration` (19) |
| 5 | Si trae ausencias: ya nació el número de la última tanda | `PreviousRoundPending` (14) |
| 6 | Si trae ausencias: la última tanda está grabada | `PreviousNotDrawn` (15) |
| 7 | Las ausencias de la última tanda siguen la regla de §8.2 | `BadDeclaration` |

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
afuera_i = Re          en otra vuelta con todos
```

En otra vuelta con todos vuelven a entrar quienes ganaron. Lo que se gane en ella se suma a `W` como siempre, y desde la tanda siguiente vuelven a estar afuera todos los que ganaron.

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
- El tope es del evento entero, no de cada tanda. `W` crece con cada tanda grabada, y cuando quienes ganaron y quienes se retiraron llegan a 1.024, la tanda siguiente ya no entra, ni de un lugar: lo que queda es cerrar. Un evento reparte como mucho unos mil lugares entre todas sus tandas. Es un límite del producto, que se confirma al medir (§15.8).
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

Cada sello trae `program`, la huella de qué premio va en cada lugar: los nombres de los premios de la tanda, uno por lugar en el orden de los lugares, con la misma codificación que la lista (`SHA-256(UTF-8(p_0 ‖ "\n" ‖ … ))`). Sin programa escrito, 32 bytes en cero. El contrato no lo lee: queda en los argumentos para que la página lo muestre al lado del resultado.

### 8.5 Varias participaciones por persona

Una línea es una participación si termina exactamente en ` (k/m)`: un espacio, un paréntesis, `k`, una barra, `m` y un paréntesis, con `k` y `m` en decimal sin ceros a la izquierda, `1 ≤ k ≤ m ≤ 10`, y nada después. El **grupo** es todo lo que va antes de ese espacio. «Ana Quispe (2/3)» es del grupo «Ana Quispe». Es el sufijo que ya escribe la aplicación.

El contrato no ve nombres, así que estas dos reglas las revisa quien verifica, y si no se cumplen, rojo:

1. **Un premio por grupo en cada tanda.** Si dos premios de una tanda terminan en líneas del mismo grupo, se incumple. Quien organiza lo evita declarando ausente uno de esos lugares, que pasa al suplente.
2. **Si una línea gana, las otras de su grupo salen en la tanda siguiente.** En cada tanda, ninguna línea de un grupo puede estar entre quienes pueden salir si otra línea de ese grupo ya está en `W`. Quien organiza las declara como retiros. Una línea que ya está en `W` no cuenta como hermana: en otra vuelta con todos vuelven a entrar todas las líneas que ganaron, también dos del mismo grupo, y la regla 1 sigue impidiendo que se lleven dos premios en la misma tanda.

### 8.6 Un premio sin dueño

Si se acaban los suplentes, el premio queda sin dueño y se sortea de nuevo en otra tanda, con su propio número. Nadie conocía antes al reemplazo. El contrato no comprueba que un premio que se sortea de nuevo haya quedado sin dueño, porque no sabe qué premio va en cada tanda (§13.3).

## 9. Sellar y grabar una tanda

`seal(by, id, batch, args)` exige la autorización de `by` y comprueba, en este orden:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | El evento existe | `NotFound` (1) |
| 2 | No está cerrado | `EventClosed` (12) |
| 3 | `by` es la organizadora o un aparato | `NotOperator` (11) |
| 4 | `batch` es la cantidad de tandas selladas más uno. Cubre el reintento de una tanda que ya entró y dos aparatos que tocan a la vez | `WrongBatch` (13) |
| 5 | `batch ≤ max_batches` | `LimitExceeded` (22) |
| 6 | `valid_until ≠ 0` y `T ≤ valid_until` | `RequestExpired` (16) |
| 7 | `not_before ≤ T ≤ ends_at` | `OutsideWindow` (17) |
| 8 | Desde la tanda 2: `T ≥ round_time(ronda anterior)` | `PreviousRoundPending` (14) |
| 9 | Desde la tanda 2: la anterior está grabada, o el sello trae su firma (`prev_signature`) y vale (§10). Si la anterior ya está grabada, esa firma no se mira | `PreviousNotDrawn` (15) o `InvalidSignature` (8) |
| 10 | `meta` de 160 bytes o menos | `MetaTooLong` (9) |
| 11 | La lista (§6). Tanda 1: `add_count ≥ 2`, y con lista anunciada, esa huella y esa cantidad, con `FIXED_LIST` o sin ella | `TooFewEntries` (3) o `ListMismatch` (18) |
| 12 | La lista (§6). Después: sin nombres nuevos, `add_hash` en ceros, y con `FIXED_LIST`, sin nombres nuevos | `ListMismatch` |
| 13 | Tanda 1: sin ausencias ni retiros. Después: las ausencias de la anterior siguen §8.2, y los retiros son líneas menores que `n_i`, sin repetir y que no se habían retirado | `BadDeclaration` (19) |
| 14 | `premios ≥ 1` y `premios + suplentes ≤ 300` | `BadWinnerCount` (4) |
| 15 | `|W ∪ Re| + K ≤ 1.024`, con las ausencias y los retiros de este sello ya sumados | `LimitExceeded` |
| 16 | `m ≥ máx(2, K)` | `NotEnoughEligible` (20) |
| 17 | La ronda (§4): a pedido con margen de 30 a 600 y `T ≥ genesis_time`, o escrita y desde la ronda 1 | `BadArguments` (21), `RoundTooSoon` (5) o `RoundTooFar` (6) |

Si pasa todo, guarda la tanda (su ronda, `n_i`, `C_i`, premios, suplentes y si es otra vuelta), y si trajo la firma de la anterior, lo que eligió la anterior. Actualiza `W`, `Re` y la huella del evento, emite el aviso del sello y devuelve la ronda. Las ausencias, los retiros, el programa, el texto y la hora límite no se guardan: quedan en los argumentos y en el aviso. Si falla cualquier comprobación, no se guarda nada, tampoco la tanda anterior.

Los argumentos de `args` (en los casos de prueba, con estos nombres):

| Campo | Tipo | Qué es |
|---|---|---|
| `valid_until` | segundos, entero sin signo de 64 bits | La hora límite del pedido |
| `add_count` | entero sin signo de 32 bits | Tanda 1: cuántas líneas tiene la lista. Después: cuántas se suman (§6) |
| `add_hash` | 32 bytes | Tanda 1: la huella de la lista. Después: la de lo sumado, o ceros (§6) |
| `retire` | lista de líneas | Los retiros de este sello (§7.1) |
| `absent` | lista de lugares | Las ausencias de la tanda anterior, en el orden del toque (§8.2) |
| `prizes`, `alternates` | enteros | Premios y suplentes de la tanda. `K = prizes + alternates` |
| `pool` | `remaining` o `everyone` | Una tanda normal, u otra vuelta con todos (§7.1). Se guarda con la tanda. Vale en cualquier tanda, y en la tanda 1 da lo mismo, porque nadie ganó ni se retiró |
| `when` | `now` con el margen en segundos, o `at` con la ronda | La ronda a pedido o escrita (§4) |
| `program` | 32 bytes | La huella del programa, o ceros (§8.4) |
| `meta` | texto | El texto corto de la tanda (§11) |
| `prev_signature` | 96 bytes, o nada | La firma del número de la tanda anterior (§4.3) |

`draw(id, batch, firma_96)` no pide permiso, como en la v2, y vale también después del cierre:

| Paso | Comprobación | Error |
|---|---|---|
| 1 | La tanda existe | `NotFound` (1) |
| 2 | No está grabada | `AlreadyDrawn` (2) |
| 3 | `T ≥ round_time(ronda)` | `RoundNotReady` (7) |
| 4 | La firma es la de esa ronda (§10) | `InvalidSignature` (8) |

Una tanda menor que 1 o mayor que las selladas es `NotFound`. Calcula la semilla y la cuenta de §7.2 con `afuera_i` (que solo cambia al sellar, así que al grabar la última tanda siempre es el de esa tanda), guarda los `K` elegidos y emite el aviso. Solo la última tanda puede estar sin grabar.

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
| 4 | `BadWinnerCount` | Sin premios, o más de 300 lugares |
| 5 | `RoundTooSoon` | Una ronda escrita a menos de 30 segundos |
| 6 | `RoundTooFar` | Una ronda escrita a más de 30 días |
| 7 | `RoundNotReady` | Se quiere grabar antes de que nazca el número |
| 8 | `InvalidSignature` | La firma no es la de esa ronda, o no tiene la forma de §10 |
| 9 | `MetaTooLong` | El texto pasa de 160 bytes |
| 10 | `EventExists` | Esa cuenta ya tiene un evento vivo con esa clave |
| 11 | `NotOperator` | Quien sella o cierra no es la organizadora ni un aparato |
| 12 | `EventClosed` | El evento ya está cerrado |
| 13 | `WrongBatch` | No es la tanda que sigue, o el cierre no dice cuántas hubo |
| 14 | `PreviousRoundPending` | Todavía no nació el número de la tanda anterior |
| 15 | `PreviousNotDrawn` | La tanda anterior no está grabada y el sello no trae su firma, o un cierre con ausencias cuando la última no está grabada |
| 16 | `RequestExpired` | Sin hora límite, o llegó después |
| 17 | `OutsideWindow` | Antes de la ventana o después del plazo |
| 18 | `ListMismatch` | La lista no es la anunciada, o se suma a una lista cerrada, o la huella de lo sumado no cuadra |
| 19 | `BadDeclaration` | Ausencias o retiros que no siguen las reglas |
| 20 | `NotEnoughEligible` | Quedan menos que los lugares, o menos de 2 |
| 21 | `BadArguments` | Aparatos, banderas, plazos, vida o margen inválidos, o una ronda a pedido con la hora anterior al génesis |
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
| `batches[]` | Por tanda: el hash de su transacción de sello, su sobre, el ledger, la hora de cierre en milisegundos, la firma de drand de su ronda (48 bytes) y su programa escrito, si lo hay |
| `close` | La transacción de cierre y su sobre, si se cerró |

Los sobres atan los argumentos con el hash de cada transacción, que se recalcula. Que cada transacción entró a un ledger, que salió bien y a qué hora cerró se comprueba con el historial o con los archivos de historial, como en §7.1 y §7.2 de la v2.

### 13.2 Los pasos

1. El número del evento sale de `organizer` y `key`. El contrato tiene que ser uno de los oficiales.
2. Por cada tanda, en orden, los argumentos del sello salen del estado, si todavía está, o de su transacción, y `T` de la hora de cierre de su bloque (§3). Las tandas van seguidas desde la 1, así que una que falta se nota, y el cierre dice cuántas hubo.
3. Se rehace el evento con las reglas de §5 a §9, en orden. Cada llamada tiene que pasar sus comprobaciones. La ronda de cada tanda sale de `T` (a pedido) o de sus argumentos (escrita).
4. Por cada tanda, la huella encadenada tiene que dar con las primeras `n_i` líneas de la lista final, y la lista final tiene que ser canónica.
5. La firma de cada ronda se verifica (§10), y de ella sale la semilla.
6. La cuenta de §7.2 da los premios y los suplentes de cada tanda, y las ausencias declaradas dan quién se llevó cada premio (§8.2).
7. Las reglas de las participaciones (§8.5).
8. Si el estado o los avisos todavía están, se cruzan con todo lo anterior. Si no cuentan lo mismo, rojo.
9. De cada línea al nombre: quién ganó, quién no estaba, qué suplente se llevó qué premio y qué premio quedó sin dueño.

La página además avisa en amarillo, sin dar rojo, cada ausencia declarada (§8.2), si un premio se sortea de nuevo sin que haya quedado sin dueño, y si un mismo premio se sortea de nuevo más de dos veces. El primer aviso está en la referencia (`absenceNotices`). Los otros dos necesitan saber qué premio es cuál, y eso todavía no está definido (§15.7).

### 13.3 Qué prueba y qué no

- **Prueba** que cada tanda comprometió su lista antes de que existiera su número, que la lista solo creció, que nadie volvió a salir después de ganar, que las ausencias de cada tanda se declararon en el orden del toque antes de que naciera el número de la tanda siguiente, y que las cuentas dan.
- **No prueba que quien se declaró ausente no estaba.** La ausencia se declara con el número de su tanda ya a la vista: es la palabra de quien organiza. Por eso cada una queda en amarillo, y las bases dicen cómo se decide (§8.2).
- **No impide sortear de nuevo un premio que ya tenía dueño.** Cada tanda tiene su número, y el contrato no sabe qué premio va en cada una: quien organiza podría repetir un premio hasta que salga alguien que le convenga, dentro del tope de tandas. Lo frena que todas las tandas quedan en la red y en el comprobante, con su programa, y que la sala las ve. Que la página lo marque depende de cómo se nombra cada premio (§15.7).
- **No prueba que un nombre sea de una persona real** ni que alguien que entró dos veces con otro nombre sea la misma persona: eso lo ve la sala, como en la v2.
- **No ve otros eventos** con la misma gente en otro orden desde otra cuenta. Lo cubren el número de sala en las fotos y un registro por huella fuera de la red, que se pide antes de llevar la v3 a la red principal.
- **Dura lo que el historial se guarde.** El estado vive poco (la última ronda más `tail_days`), y después todo sale del historial, como en §7.1 y §7.2 de la v2, con los mismos límites.

## 14. Los casos de prueba y la referencia

[vectors-v3.json](vectors-v3.json) lo comparten la referencia y el contrato. Los nombres de los campos van en inglés. Las firmas son de drand, de verdad: cinco rondas de quicknet, y la primera es la de [vectors.json](vectors.json). Los eventos sin nadie afuera dan lo mismo que [vectors.json](vectors.json), y lo comprueba `src/protocol/v3/compat-v2.test.ts`. Lo que tiene que dar cada paso de un evento (que pase, o con qué error) sale de este documento. Los elegidos los rehace cualquiera con la cuenta de §7, que con nadie afuera es la de la v2.

| Sección | Qué prueba |
|---|---|
| `on_demand_round` | La ronda a pedido en los tres restos de la cuenta, con la hora en milisegundos truncada, y con márgenes de 30, 60 y 600 |
| `event_id` | El número del evento con cuentas y con un contrato, y el XDR de la dirección |
| `commitment` | La huella encadenada: la de la v2, sumar, no sumar |
| `eligible_select` | La cuenta con gente afuera, también sin nadie afuera (igual a la v2) y con 334 afuera de mil |
| `full_order` | El orden completo de 301 (entero) y de 1.591 (con su huella, el principio y el final) |
| `absences` | Las ausencias en el orden del toque, los suplentes que se acaban y las declaraciones que no valen |
| `participation_groups` | El sufijo de las participaciones |
| `meta_bytes`, `program`, `canonical` | El texto en bytes, la huella del programa y la precisión de la lista canónica |
| `beacons`, `bad_signatures` | Las firmas de verdad y las malas que tienen que fallar |
| `events` | Eventos enteros, paso por paso: iguales a la v2 sin nadie afuera, dos tandas con ausencias y nombres nuevos, suplentes que se acaban, otra vuelta con todos, una lista de 1.100 con 600 afuera, participaciones, grabar, el sello que trae la firma de la anterior, abrir con la tanda 1, los bordes del plazo, de la ronda y de las cantidades (300 lugares justos, 1.024 afuera justos, tantos que pueden salir como lugares, todos retirados), y cada error de §12 al menos una vez |

En los eventos, cada paso es una llamada (`open`, `seal`, `draw` o `close`) con lo que tiene que dar en `expect`: `ok` y sus valores, `error` con su nombre y número, o `rejected`, que es el error 8 o la llamada cortada. Un paso que falla no cambia nada, y el evento sigue con el paso siguiente. Un sello que trae al lado la firma de su ronda (`signature_uncompressed`) se graba enseguida, a la hora en que nace su número, y `expect` trae lo que elige. Un `draw` trae la tanda, la hora y la firma sin comprimir. Un sello puede traer `prev_signature`, y una apertura `first`, con lo que da su tanda 1 en `expect.first`. Las listas largas van como regla (`prefix`, `from`, `to`) y la de la v2 como `v2: true`.

```bash
pnpm exec vitest run src/protocol/v3
```

## 15. Lo que falta decidir

Puntos que no quedan cerrados. La referencia toma la opción que se dice entre paréntesis, y cambiarla cambia los casos de prueba.

1. **El número de sala y el recibo.** Que el resultado de la transacción de apertura prueba el número de sala por historial (la red ata el valor devuelto y los avisos con un hash dentro del resultado) se supone, y hay que probarlo con una transacción real del protocolo 30 antes de usarlo.
2. **La clave durable.** Que una entrada persistente archivada no se pueda volver a crear, y así la clave quede usada para siempre, sale de la documentación de la red y falta comprobarlo con el contrato.
3. **El largo del número del evento.** (Los 32 bytes enteros.) Podría bastar con 16.
4. **Un tope para la hora límite.** El contrato exige que exista y que no haya pasado, pero no le pone techo. La aplicación usa 4 minutos y el servicio que firma acepta hasta 5. (Sin techo en el contrato.)
5. **Qué línea se queda con el premio** si alguien sale dos veces en una tanda. La regla solo exige un premio por grupo. (La aplicación decide cuál declara ausente.)
6. **Los retiros por participaciones son para siempre.** En otra vuelta con todos vuelve a entrar la línea que ganó, pero no sus hermanas, que se retiraron. Si dos líneas del mismo grupo ganaron, vuelven a entrar las dos (§8.5). (Así.)
7. **El formato del programa y el aviso amarillo.** Con un nombre por lugar, dos premios iguales en tandas distintas (tres stickers ahora y dos después) parecen el mismo premio sorteado de nuevo. Todavía no está definido cómo se distinguen antes de que la página pinte de amarillo. (La referencia solo calcula la huella. El aviso amarillo de los premios repetidos todavía no está en la referencia. El de las ausencias sí, `absenceNotices`.)
8. **Los topes.** 1.024 afuera y 64 tandas son estimados: se confirman midiendo el peor caso con el contrato compilado.
9. **Retirar una línea recién sumada** en la misma tanda en que se suma. (Se permite.)
10. **Cómo se leen los argumentos de los sobres.** Depende de los tipos exactos del contrato v3, que se definen con él. La referencia rehace el evento con los argumentos ya leídos.
11. **Cerrar con ausencias en el resultado.** Si la última tanda usó suplentes, la aplicación ofrece cerrar para que esas ausencias queden en la red. Sin cierre, la última tanda queda con sus ganadores tal como salieron. (Así.)
12. **Declarar la ausencia antes del número.** La volvería una prueba, con una ventana para anotarse antes de que nazca la ronda, pero en la sala nadie sabe quién falta hasta que se lo llama. (Se declara después, y queda a la vista: §8.2 y §13.3.)
