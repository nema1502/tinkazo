# Protocolo de sorteo Tinkazo: v2

Este documento es normativo. Cualquier implementación (el contrato en Rust, el sitio en TypeScript o una herramienta de un tercero) que siga estos pasos obtiene exactamente el mismo resultado. Si algo aquí y el código difieren, el código tiene un bug.

## 1. Lista canónica

Entrada: texto con un participante por línea (o la primera columna de un CSV).

1. Separar por saltos de línea (`\n` o `\r\n`).
2. Para cada línea, tomar el texto antes de la primera coma y recortar espacios al inicio y al final.
3. Descartar líneas de longitud menor a 2.
4. Descartar duplicados exactos (comparación byte a byte, sensible a mayúsculas), conservando la primera aparición.
5. El orden es el de entrada. No se ordena.

La **lista canónica** es la secuencia resultante `e_0, e_1, …, e_{n-1}`. `count = n`.

**Sello:** `list_hash = SHA-256( UTF-8( e_0 ‖ "\n" ‖ e_1 ‖ "\n" ‖ … ‖ e_{n-1} ) )`. Sin salto de línea final. Sin normalización Unicode: los bytes son los que se pegaron.

## 2. Faro: drand quicknet

| Parámetro | Valor |
|---|---|
| Cadena (`chain_hash`) | `52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971` |
| Esquema | `bls-unchained-g1-rfc9380` (firma en G1, clave pública en G2) |
| Período | 3 segundos |
| Génesis (`genesis_time`) | `1692803367` (Unix, segundos) |
| Clave pública (G2, comprimida, 96 bytes) | `83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a` |
| Relays | `https://api.drand.sh`, `https://api2.drand.sh`, `https://api3.drand.sh`, `https://drand.cloudflare.com` |
| Endpoint de ronda | API v2: `/v2/chains/{chain_hash}/rounds/{round}` → `{ "round", "signature" }`. API v1: `/{chain_hash}/public/{round}` → `{ "round", "signature", "randomness" }`. Los relays de drand.sh sirven las dos; `drand.cloudflare.com`, solo la v1. Las dos rutas dan la misma firma, y la semilla se calcula de la firma verificada, no del campo `randomness` |

**Tiempo de una ronda:** `round_time(r) = genesis_time + (r − 1) · 3`.
**Ronda de un instante:** `round_at(t) = 1` si `t < genesis_time`; si no, `⌊(t − genesis_time) / 3⌋ + 1`.

**Mensaje firmado:** `msg = SHA-256( BE64(round) )`, donde `BE64` es el número de ronda como entero sin signo de 8 bytes big-endian.

**Verificación de la firma** (BLS12-381, RFC 9380):
- `H = hash_to_G1(msg, DST)` con `DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_"`.
- La firma `sig` (48 bytes comprimidos, o su forma sin comprimir de 96 bytes) es válida si `e(sig, G2) = e(H, PK)`, es decir `pairing_check([sig, H], [−G2, PK]) = true`.

**Semilla:** `randomness = SHA-256( sig_comprimida_48_bytes )`. Coincide byte a byte con el campo `randomness` que publica drand en su API v1.

## 3. Compromiso (sello)

El organizador elige una **ronda objetivo** `R` y registra en el contrato:

`seal(organizer, list_hash, count, winners, R, meta)`

El contrato exige, con `now = env.ledger().timestamp()`:

- `count ≥ 2`
- `1 ≤ winners ≤ min(count, 300)` (`MAX_WINNERS`; los contratos de testnet anteriores a noviembre de 2026 tienen 32)
- `round_time(R) ≥ now + 30` (la semilla todavía no existe cuando se sella)
- `round_time(R) ≤ now + 30 · 86400` (a lo sumo 30 días)
- `len(meta) ≤ 160` caracteres
- autorización de `organizer`

Guarda `sealed_at = now` y el número de ledger. Devuelve el `id` del sorteo (secuencial desde 1).

## 4. Sorteo (registro)

Cualquiera puede llamar `draw(id, sig_uncompressed_96)` una vez que `now ≥ round_time(R)`:

1. Verificar la firma según §2 contra `R` del sorteo. Si falla: `InvalidSignature`.
2. Comprimir la firma a 48 bytes (§6) y calcular `randomness = SHA-256(sig_48)`.
3. Ejecutar la selección (§5).
4. Guardar el registro `{ id, round, signature_48, randomness, winners[], drawn_at }` y marcar el sorteo como `Drawn`.

Un sorteo se registra una sola vez (`AlreadyDrawn`).

## 5. Selección

Entradas: `randomness` (32 bytes), `list_hash` (32 bytes), `count = n`, `winners = k`.

```
elegidos = []
ctr = 0
mientras len(elegidos) < k:
    h   = SHA-256( randomness ‖ list_hash ‖ BE32(ctr) )
    idx = BE64( h[0..8] ) mod n
    si idx ∉ elegidos: elegidos.append(idx)
    ctr = ctr + 1
```

`BE32` y `BE64` son enteros sin signo big-endian de 4 y 8 bytes. El ganador `j`-ésimo es la entrada `e_{elegidos[j]}` de la lista canónica. El orden de `elegidos` es el orden de los premios. Con `k = n` el salteo de repetidos recorre toda la lista y `elegidos` es una permutación completa (el «modo orden»: turnos, pasanakus, grupos); el recorrido cuesta unos `n · H(n)` hashes, unos 519 con 100 entradas.

El sesgo del módulo con 64 bits de entropía sobre `n ≤ 2^32` es menor a `2^-32` y se considera despreciable.

## 6. Compresión de un punto G1

Dado el punto sin comprimir `x ‖ y` (48 + 48 bytes, big-endian, bits de bandera en cero):

```
c = x
c[0] |= 0x80                       # bandera "comprimido"
si y > (p − 1) / 2:  c[0] |= 0x20  # bandera de signo: y es la raíz "mayor"
```

con `p` el módulo del cuerpo base de BLS12-381 y `(p − 1)/2 = 0x0d0088f51cbff34d258dd3db21a5d66bb23ba5c279c2895fb39869507b587b120f55ffff58a9ffffdcff7fffffffd555`. La comparación es numérica sobre enteros de 384 bits (equivale a la comparación lexicográfica de los 48 bytes big-endian).

## 7. Verificación por un tercero

Con el comprobante (red, dirección del contrato, `id`, lista canónica):

1. Recomputar `list_hash` (§1) y compararlo con el del sello leído del contrato; comparar `count`.
2. Leer `R`, `sealed_at` del sello y comprobar `round_time(R) ≥ sealed_at + 30`.
3. Obtener la firma de la ronda `R` de un relay de drand (§2) y verificarla con la clave pública de quicknet. Comparar con la firma del registro.
4. Recomputar `randomness` y la selección (§5) y comparar con el registro.
5. Mapear los índices a nombres.

Si los cinco pasos coinciden, el resultado es el único posible para esa lista sellada en ese momento. Nadie, ni el organizador ni Tinkazo, pudo elegirlo.

### 7.1 Verificación por el historial de transacciones

El estado del contrato vence: sus entradas viven 7 días en testnet y 120 en mainnet, y mantenerlas cuesta renta. La transacción que selló la lista, en cambio, no necesita renta: sigue en el historial de transacciones mientras alguien lo guarde, y ese «mientras» no es para siempre. Medido el 25 de octubre de 2026: el Horizon público de mainnet guarda unos 413 días (una ventana que avanza, y la SDF lo describe cerca del final de su vida), el RPC de Soroban guarda 7 días, y la testnet entera se borra en cada reinicio, que suele pasar de 2 a 4 veces por año, a las 17:00 UTC y con al menos dos semanas de aviso. Por eso el comprobante puede traer, además de lo de arriba, el hash de la transacción del sello (`stx`) y el de la transacción del sorteo (`dtx`): 64 caracteres hexadecimales, en minúsculas. Los dos son opcionales; un comprobante sin ellos se verifica como siempre, y lo que no tiene esa forma se descarta al leerlo.

Cuando el estado del contrato no tiene el sorteo (la instancia ya no está o la entrada se archivó) y el comprobante trae `stx`, los pasos 1 y 2 salen de la transacción y no del estado:

1. Pedir la transacción al historial de la red del comprobante (en Horizon, `GET /transactions/{stx}`) y decodificar su sobre (`envelope_xdr`) con la passphrase de esa red. Si un fee-bump la envolvió, se lee la transacción interior. El hash del sobre, sea el de la transacción o el de la interior, tiene que ser `stx`: la respuesta de otra transacción no sirve.
2. La transacción tiene que haber salido bien, tener una sola operación y ser una llamada a `seal` del contrato del comprobante, que tiene que ser uno de los oficiales de esa red (`src/stellar/deployments.json`). Un contrato anterior solo vale hasta su último sello oficial: el ledger de la transacción no puede pasar de su `ultimoLedger`, que es el `sealed_ledger` del sorteo `ultimoId`. El número del sorteo no viaja en la transacción (lo devuelve el contrato), así que el tope por número no se puede aplicar por este camino y este lo reemplaza. Un contrato anterior sin `ultimoLedger` no se acepta por historial.
3. De los argumentos de `seal` salen `organizer`, `list_hash`, `count`, `winners`, `R` y `meta`. Del registro de Horizon salen el ledger de la transacción y la hora en que cerró, que es el `sealed_at` que habría guardado el contrato. Se comprueba lo mismo que con el estado: `list_hash` y `count` contra la lista canónica del comprobante, `R` contra la ronda del comprobante, `1 ≤ winners ≤ min(count, MAX_WINNERS)` y `round_time(R) ≥ cierre + 30`.
4. Se siguen los pasos 3, 4 y 5 de arriba, con `winners` como cantidad de ganadores. La firma de la ronda sale del comprobante o de un relay de drand, y se verifica igual.

Si el estado sí tiene el sorteo, manda el estado, y la transacción solo se cruza con él: si no cuentan lo mismo del sello (quién lo hizo, la huella, la cantidad, los ganadores, la ronda, la hora, el ledger o el premio), el resultado es rojo. Una transacción que el comprobante cita y que falló, o que no es un `seal` de un contrato oficial, también da rojo. Si el estado no tiene el sorteo y la transacción no se puede leer —no hay red, hay límite de pedidos, el historial contesta algo que no se entiende, esa fuente ya no guarda operaciones tan antiguas (HTTP 410) o no conoce la transacción (HTTP 404)—, el resultado es **no confirmado** (`sin-red`): ni verde, ni «no está», ni rojo. Con un 404 no se distingue «nunca existió» de «esa fuente ya no la guarda», así que tampoco se afirma una ausencia. «No está» (`falta`) queda para lo que no tiene a quién preguntar: un comprobante sin `stx`, o con el de un contrato anterior sin `ultimoLedger`. Rojo, solo para una contradicción: el historial leído no cuadra con el comprobante o con el estado, o la transacción no es un sello oficial. Con el estado a mano, un historial que no se pudo leer no cambia el resultado.

**El estado vivo no es condición de la verificación.** Quien abre un comprobante no elige camino ni hace nada: la verificación lee el estado del contrato y, a la vez, pide la transacción del sello al historial. Si el estado tiene el sorteo, manda él y la transacción lo cruza. Si el contrato ya no lo tiene (la entrada archivada, la instancia ausente) o no se pudo leer el estado (el RPC no contesta), el testigo es la transacción y el veredicto es el mismo: verde, con una línea que dice que el sorteo ya no está en la memoria rápida de la red y se comprobó con su historial. Los ganadores no necesitan el registro del resultado: salen de la firma de la ronda, la huella y la cantidad, que se rehacen aparte. Un estado vencido que el RPC todavía devuelve (medido en testnet el 6 de noviembre de 2026: `liveUntilLedgerSeq` 0, entradas de hace más de una semana) se lee como estado, con la transacción de cruce; cuando la red lo desaloja, el estado «no está» y se pasa solo al historial.

De la transacción se lee, y alcanza para los pasos 1 a 5, esto: del sobre, el contrato al que llamó, quién lo firmó, `list_hash`, `count`, `winners`, `R` y `meta` (atados por el hash de la transacción, que se recalcula); de Horizon, que salió bien, el ledger y la hora en que cerró. Con la huella y la cantidad queda comprometida la lista; con `R` y la hora de cierre, que la firma no existía al sellar (paso 2); con la firma de drand, la huella, la cantidad y `winners`, los ganadores (pasos 3 a 5, deterministas). Lo único que el estado tiene y la transacción no es el número del sorteo, y eso se dice abajo. Si Horizon tampoco conserva la transacción (más de unos 413 días en mainnet, o testnet después de su reinicio), el resultado es «no confirmado» y la página explica dónde está la historia completa: los archivos de historia de Stellar (§7.2, con `scripts/verificar-archivo.mjs`, que no pasa por Horizon ni por Tinkazo) y los exploradores como stellar.expert, con la transacción citada en los detalles técnicos. Pegar a mano el sobre de la transacción no está previsto: un sobre solo trae lo que se firmó, no prueba que haya entrado a un ledger ni a qué hora cerró, y sin eso no hay ni verde ni margen de 30 segundos que comprobar.

**Quién organiza y quién paga.** La organizadora de un sorteo es siempre la dirección que figura en los argumentos de `seal` y en el sorteo guardado (`organizer`), no la cuenta de origen de la transacción, que es la que la paga y le pone el número de secuencia, y que puede ser otra. La organizadora puede ser una cuenta de contrato, por ejemplo una cuenta inteligente con passkey: en ese caso su autorización es una credencial de dirección que comprueba esa misma cuenta, no una firma de la cuenta de origen. Ninguna regla cambia. El contrato exige la autorización de `organizer` y nada más, y quien verifica lee la organizadora de los argumentos de `seal` y del sorteo, nunca de la cuenta de origen. Donde este documento dice quién firmó, se refiere a esa autorización.

**Qué prueba y qué no.** Prueba que una transacción exitosa, autorizada por el organizador, comprometió esa huella, esa cantidad, esos ganadores y esa ronda en un contrato oficial, en un ledger que cerró al menos 30 segundos antes de que existiera la firma de la ronda, y que las cuentas dan. Los argumentos quedan atados por el hash de la transacción. Lo demás tiene límites, y esta versión los dice:

- **El número del sorteo no se comprueba.** La transacción no lo trae (lo devuelve el contrato): el mismo sello sale verde con cualquier número en el enlace. Por este camino, quien muestre el resultado identifica el sorteo por la fecha en que cerró el ledger del sello y por el código corto de su transacción (los primeros 8 caracteres del hash de la transacción interior), y el número, si lo muestra, va aparte, como el que figura en el comprobante. Un mismo sello citado por el hash de afuera de un fee-bump o por el de adentro es el mismo sello.
- **La misma lista sellada otras veces, por otra cuenta, no se ve.** Dos sellos de la misma lista, en rondas y cuentas distintas, salen verdes los dos por este camino. Eso solo se detecta mirando el estado vivo del contrato (docs/amenazas.md, «El ataque real: selección del compromiso»), que por acá no se lee. Los otros sellos de **la misma cuenta** esa noche sí se buscan en el historial, por las cuentas que pagan y sellan (§7.4).
- **No prueba nada del estado del contrato**: ni que el resultado esté grabado en él (da lo mismo, porque sale de la firma de la ronda), ni los otros sellos de la lista.
- **Una sola fuente.** Que la transacción entró, que salió bien, en qué ledger y a qué hora cerró ese ledger se le cree a Horizon, igual que el estado se le cree al RPC. Si Horizon mintiera en la hora o el ledger, el verde por historial se equivocaría. Una segunda fuente independiente y los sobres de las transacciones dentro del comprobante (para no depender de que una fuente conserve la transacción) están previstos para más adelante; esta versión no los incluye.
- **Dura lo que la fuente guarde.** Con los tiempos de arriba: pasada la ventana, o si la fuente desaparece, el resultado vuelve a ser «no confirmado». Nunca «no existe», y tampoco para siempre.

### 7.2 Comprobación contra los archivos de historial

§7.1 le cree a una sola fuente, Horizon, que la transacción entró, en qué ledger y a qué hora cerró ese ledger. Esta comprobación no se lo cree: lo rehace con los archivos de historial que publican, cada una por su cuenta, organizaciones distintas de la SDF, y para dar verde exige que al menos dos devuelvan lo mismo. La hace una herramienta de línea de comandos, `scripts/verificar-archivo.mjs`, con el hash de una transacción (el `stx` o el `dtx` del comprobante) o con el comprobante entero. La página de verificación todavía no la usa.

```bash
node scripts/verificar-archivo.mjs mainnet <hash de la transacción>
node scripts/verificar-archivo.mjs --enlace <enlace de verificación | comprobante.json>
```

Cada 64 ledgers los validadores publican un punto de control. El del ledger `L` termina en `P = L − (L mod 64) + 63` y son tres archivos comprimidos: `ledger` (las cabeceras de los 64 ledgers), `transactions` (el conjunto de transacciones de cada uno) y `results` (sus resultados), en `<base>/<categoría>/xx/yy/zz/<categoría>-xxyyzzww.xdr.gz`, con `xxyyzzww` igual a `P` en ocho hexadecimales. Para cada fuente se comprueba:

1. **Cabeceras.** El hash de cada una es el SHA-256 de su XDR, los ledgers son seguidos, cada cabecera apunta (`previousLedgerHash`) al hash de la anterior, la hora de cierre no retrocede (desde el Protocolo 30 dos ledgers seguidos pueden cerrar en el mismo segundo) y el archivo termina en `P`.
2. **La transacción.** Un sobre del conjunto de `L` tiene el hash buscado, SHA-256(id de red ‖ tipo de sobre ‖ transacción), con el id de red igual al SHA-256 de la frase de la red. En un fee-bump el sello es la transacción interior: vale el hash de la de adentro o el de afuera, y el resultado se busca por el de afuera.
3. **El ledger.** El SHA-256 del conjunto (el del conjunto generalizado, o el del hash del ledger anterior seguido de los sobres) es el `txSetHash` de la cabecera de `L`, y el SHA-256 de los resultados es su `txSetResultHash`.
4. **El éxito.** El resultado de la transacción es un éxito (en un fee-bump, también el de la interior).
5. **La hora.** La hora de cierre es la `closeTime` de esa cabecera. Horizon solo sirve, si se lo deja, para saber en qué ledger buscar (`--ledger` lo evita): si dice un ledger equivocado, la transacción no aparece en él y no hay verde.

| Qué pasó | Veredicto | Salida |
|---|---|---|
| Dos o más organizaciones distintas confirman y devuelven la misma cabecera de `L` (y la del punto de control) | verde | 0 |
| Una sola organización confirma | una sola fuente | 2 |
| Ninguna confirma, o una fuente cuyo archivo llegó y no cuadra contradice a las que sí, o dos devuelven cabeceras distintas | no verificado | 1 |

Una fuente que no responde (caída, 404, descarga cortada) ni suma ni resta. Dos direcciones del mismo dominio cuentan como una sola organización. Las fuentes de siempre están en `scripts/lib/fuentes-historial.json` (mainnet: la SDF, Franklin Templeton, LOBSTR, Blockdaemon y MoneyGram, con PublicNode de reserva; testnet: solo la SDF) y se reemplazan con `--fuentes`. Las direcciones se pudren (ya se vio una que desapareció y otra que retiró dos nodos): la lista es un archivo de datos que se actualiza, y el comprobante no apunta a ninguna.

**Qué prueba y qué no.**

- **Prueba** que esas organizaciones publican el mismo historial y que en él la transacción estuvo en ese ledger, salió bien y el ledger cerró a esa hora. Entre fuentes se compara el hash de la cabecera, que ata todo lo anterior.
- **No comprueba las firmas SCP** (la categoría `scp` del archivo), que son lo que prueba que la red aceptó esa cabecera. Un archivo malicioso podría fabricar 64 cabeceras coherentes; lo que lo frena es que habría que fabricar la misma en cada organización que se consulta. Es una confirmación social, no criptográfica, y «independientes» quiere decir dominios distintos, no una garantía sobre quién opera qué.
- No dice nada del sorteo: ni que el sello sea de un contrato oficial ni que la huella sea la de la lista. Eso lo comprueba §7.1, con el comprobante.
- **Testnet.** Hasta donde se sabe, solo la SDF publica el historial de testnet: con las fuentes de siempre el resultado es, como mucho, «una sola fuente». Y como la red entera se borra en cada reinicio (suele pasar de 2 a 4 veces por año, con al menos dos semanas de aviso), después de un reinicio no hay de dónde comprobar. Quien quiera conservar la prueba de un sorteo de testnet tiene que guardar los tres archivos de su punto de control (unos 0,5 MB).
- **Mainnet.** Funciona mientras al menos dos de esas organizaciones sigan publicando, y ninguna se comprometió a hacerlo. Un punto de control recién cerrado tarda en publicarse (hasta 64 ledgers, unos 5 a 10 minutos, más la demora de publicación): antes da 404 y el resultado es «no verificado». Baja unos 10 MB por fuente.
- **Protocolo 30.** La cabecera del ledger cambia (las dos votaciones ya pasaron: la de testnet el 3 de noviembre de 2026 y la de mainnet el 23 de noviembre de 2026). La herramienta lee los registros con el XDR del SDK de Stellar (17.3.0 o posterior) y exige que al volver a codificarlos den los mismos bytes, así que una cabecera que el SDK no lee entera falla en voz alta. Está probada con cabeceras reales de testnet anteriores (`ledgerVersion` 29) y posteriores a su votación (las 64 del punto de control 5798207, ya con `ledgerVersion` 30); y con una de mainnet posterior a su votación: la del sello del ledger 65718445, que cerró el 28 de noviembre de 2026 con `ledgerVersion` 30 y que cinco organizaciones publican con la misma cabecera.

Mientras los archivos públicos de Stellar existan, tu comprobante se puede volver a comprobar con herramientas abiertas. Nadie nos garantiza ese plazo, ni nosotros.

### 7.3 Un sorteo con premio: el sello del contrato de premios

Una campaña con premio (el contrato de premios, `src/stellar/premios.ts`) no sella en el contrato del sorteo: llama a `seal` de su **contrato de premios**, `seal(promo_id: u64, entradas: Vec<address>, round: u64)`, que guarda la promoción y sella adentro, en el sorteo oficial que declara su `Config.raffle`. La transacción de ese sello no trae la huella, la cantidad ni los ganadores que el sorteo guardó: trae la promoción, las entradas y la ronda. Por eso el comprobante de una campaña (`net`, `contract` e `id` del sorteo oficial en ese contrato, `stx` del sello de la campaña) se comprueba con §7.1 y, además, con el estado del contrato de premios:

1. **El contrato de premios tiene que estar designado** para la red del comprobante en `src/stellar/deployments.json` (tabla `premios`), y si la tabla declara el `.wasm`, la instancia tiene que correr ese código. Uno que no esté ahí es un contrato ajeno, aunque sea un despliegue legítimo: la designación es una decisión del proyecto (por ahora vacía, ver el issue #167).
2. **La huella se recalcula del sobre:** `list_hash = SHA-256(UTF-8(entradas unidas por "\n"))` con las entradas tal como viajaron (una cuenta por línea, sin ordenar ni normalizar), y tiene que ser la de la promoción (`Promo.list_hash`). La cantidad tiene que ser la de las entradas y la de la promoción (`count`).
3. **Los ganadores son los premios:** `num_winners` es la cantidad de premios de la promoción (`len(Promo.prizes)`), y la ronda es la del sobre y la de la promoción (`Promo.round`).
4. **El sello entró al sorteo oficial:** `Config.raffle` tiene que ser el contrato del sorteo **vigente** de esa red, la promoción tiene que estar sellada (`Sealed` o `Settled`) y tiene que guardar el número del sorteo que creó (`Promo.raffle_id`, un u64 distinto de cero). Ese número es el del comprobante: es lo único que ata la transacción al sorteo, y por eso acá el número de sorteo **sí se comprueba** (a diferencia de §7.1 con un sello directo).
5. Con eso, el sello aceptado se comprueba **como si lo hubiera hecho el contrato del sorteo**: la huella, la cantidad, los ganadores, la ronda y el margen de 30 segundos del paso 3 de §7.1, contra el cierre del ledger de la transacción. El contrato del sello que se informa es el del sorteo oficial, y el organizador, la dirección del contrato de premios (es quien firma el sello adentro).

Si el contrato está designado y el estado de la promoción se leyó sin coincidir con el sobre (otra huella, otra cantidad, otra ronda, sin número de sorteo, sin premios o apuntando a un contrato que no es el vigente), el comprobante dice que la transacción no es un sello de esa promoción y da rojo. Si el estado de la promoción no se pudo leer (el RPC no contesta, o sus entradas ya se archivaron), es **no confirmado**: igual que §7.1, nunca «no está» ni rojo. La promoción vence como todo estado del contrato (7 días en testnet, 120 en mainnet), así que ese límite también aplica a la prueba de la campaña: mientras el historial guarde la transacción y el estado de la promoción exista, el comprobante da verde.

La sección de premios del comprobante muestra lo que el contrato guardó: el depósito (la suma de los premios y el activo), la huella de las bases (`Promo.rules_hash`) y la de la lista (`Promo.list_hash`), y el pago de cada premio con su puesto, su monto, su estado (`Held`, `Owed`, `Paid`, `Returned`) y la cuenta del ganador, al lado del índice que da la selección (§5) con la firma de la ronda. Un sorteo sin premio no tiene promoción: sus comprobaciones son las de §7.1, sin cambios.

### 7.4 Las tandas de una noche

Con el contrato de hoy, cada tanda de un evento es un sello aparte de la misma cuenta. Un comprobante suelto no dice nada de los otros sellos de esa noche, y eso deja abierta la forma más barata de la selección del compromiso: sellar varias listas y mostrar solo la que conviene (docs/amenazas.md). Por eso la verificación mira la noche entera.

**Para todos, y cómo se apaga.** Desde el 23 de diciembre de 2026, lo que esta sección dice que hacen las páginas pasa siempre: la página del evento busca la noche, la muestra y pone las tandas hermanas en los enlaces de verificación de cada sorteo, Comprobar dice qué tanda es y lee la noche, y la herramienta pone `otras` en las partes de un evento. Hasta ese día hacía falta un parámetro en la dirección. Si falla en pleno evento, `?noche=0` la apaga (`src/noche-bandera.ts`): las páginas y la herramienta hacen lo de antes de esta sección, y un `noche` o un `otras` que llegue en un enlace se ignora: al leer el enlace se saca, y el código que los limpia (`src/protocol/noche.ts`) ni siquiera baja. Esa dirección la puede escribir quien arma el enlace, así que apagarla no da verde: la página de un evento con sorteos anclados queda en amarillo suave ("Los sorteos cuadran. Falta mirar esa noche"), igual que si el código de la noche no bajó. En Comprobar la noche no cambia ningún color, y apagada solo deja de mostrar sus líneas. El enlace que la página del evento manda o copia sale siempre sin el parámetro.

**Las tandas hermanas en el comprobante.** El comprobante puede traer `noche: { t: [{ id?, stx? }, …] }`: las tandas de su evento, con la suya, en el orden en que se sellaron, cada una por su número de sorteo en el contrato del comprobante, por el hash de la transacción de su sello o por los dos (`src/protocol/noche.ts`). Es un campo opcional, **fuera de lo que se comprueba**: no entra en la huella, no cambia la ronda ni quién gana, y un comprobante sin él se verifica igual. Al leerlo se descarta lo que no es un número (hasta 20 cifras) o un hash de 64 hexadecimales, las repetidas (la misma entrada con el mismo número y el mismo hash de transacción), una noche de una sola tanda y una de más de 50. El tope se mira dos veces: una lista de más de 100 entradas no se lee, aunque casi todas sean la misma, y después de quitar las repetidas tienen que quedar 50 o menos. Lo arma la página del evento para el enlace de verificación de cada sorteo (`nochesDelEvento`, en `src/protocol/evento.ts`): los otros sorteos anclados del mismo enlace y del mismo contrato. Si el evento va en partes, cada comprobante cuenta también los sorteos anclados de las otras (`otras`, abajo) que son de su mismo contrato, así Comprobar numera la noche entera y no solo la parte abierta. Un grupo de más de 50 no se pone en los enlaces, y la página del evento lo dice. Si un sorteo del enlace del evento trae su propio `noche`, no pasa al enlace de verificación: va solo la que calcula la página, o ninguna. Con la noche apagada, el enlace de verificación es el de antes, con el comprobante del sorteo tal como quedó al leer el enlace. Lo escribe quien arma el enlace y nada lo ata, así que no prueba nada por sí solo: sirve para numerar la tanda y para saber qué noche mirar. Por eso en Comprobar no cambia ningún color: con él cualquiera podría poner en amarillo un sorteo ajeno nombrando otro sorteo de la misma cuenta, o apagar el amarillo nombrando el que escondió.

**Qué se busca.** Para cada cuenta organizadora (la de `seal`, §7.1), los sellos de esa cuenta en la noche: de 12 horas antes de su primer sello en el evento a 12 horas después del último. Un evento son los sorteos de una cuenta con pausas de 12 horas o menos (`src/ui/agrupar.ts`), así que puede durar más de 12 horas. En Comprobar, las tandas hermanas que se encuentran en el contrato, de esa cuenta y a menos de dos días del sello, cuentan para esa cuenta: así una tanda de hace 14 horas de un evento largo entra. Se leen:

1. **Del contrato**, mientras guarda esos sorteos: los últimos 2.000 sorteos del contrato, como los otros sellos (`src/stellar/seals.ts`), con su número y si se sortearon. Si la lectura se cortó por ese tope antes de llegar al principio de la noche, la noche queda **incompleta** y se dice. También queda incompleta si el principio de la noche está a menos de un día de lo que el contrato guarda cada sorteo (7 días en la red de prueba, 120 en la principal): un sello escondido se selló antes que el del evento y vence antes.
2. **Del historial**, cuando el sello del comprobante salió de ahí porque el contrato ya no lo guarda (§7.1): Horizon no busca por organizadora, así que se listan las transacciones de las cuentas por donde pasa un sello (`src/stellar/cuentas-que-sellan.ts`, las mismas de `docs/metricas/caminos.json`): la cuenta de comisiones que paga, las selladoras de la llave, las sorteadoras y la propia organizadora si es una cuenta común (una cuenta de contrato no tiene historial propio). Se arranca desde un ledger que seguro es anterior a la noche (contando un ledger cada 4 segundos hacia atrás desde el del sello comprobado), y cada `seal` se lee con §7.1: el sobre tiene que ser el del hash, el contrato uno oficial y la organizadora la misma. Las cuentas se leen de a tres a la vez, con la que paga al final porque es la que más páginas tiene. Hasta 10 pedidos de 200 transacciones por cuenta, y 15 segundos para toda la lectura: si no alcanza, la noche queda incompleta. Si Horizon ya no guarda el principio de la noche, la lista empieza en lo más viejo que guarda: en orden ascendente no contesta 410, así que antes de dar la noche por completa se le pregunta desde qué ledger guarda (`history_elder_ledger`, en su raíz), y si es posterior al de arranque, o no lo dice, la noche queda incompleta. Lo leído del historial **nunca da la noche por completa**: Horizon lista solo las transacciones en las que participa una cuenta, y un `seal` lo puede mandar cualquier cuenta con la autorización de la organizadora adentro, sin que aparezcan ella ni la que paga. Lo leído vale (un sorteo que falta sigue en amarillo), pero nunca se dice que están todos. En Comprobar, cada tanda hermana que trae el hash de su sello se pide sola (de a tres, hasta 50): las de la misma cuenta a menos de dos días estiran la noche, como en el contrato, y la que no se pudo pedir (sin hash, o sin respuesta) se dice como no vista, nunca como ajena. Comprobar lee el historial solo para un comprobante con tandas hermanas: para uno suelto serían muchos pedidos para decir poco. Si se sorteó no lo dice el sello: lo dice un `draw` de las cuentas leídas, que salió bien, hasta un día después de la noche, con el número de ese sello en el mismo contrato. El número no viaja en los argumentos de `seal` (lo devuelve el contrato), pero sí en su sobre: la huella de lo que escribe lleva la entrada `Raffle(número)` que crea. La firma de la ronda no alcanza para atarlos, porque dos sellos con la misma ronda tienen la misma firma. Sin ese `draw`, o sin el número en el sobre, no se sabe, porque el sorteo lo puede mandar cualquiera.

**Qué se muestra** (`src/noche.ts`). Cada sello de la cuenta en la noche es del evento (si es uno de sus sorteos, por número, transacción o huella con ronda) o queda afuera. Un sorteo del enlace que la página no pudo comprobar también es del evento: no falta, y se dice sin color que está y no se pudo comprobar (su tarjeta dice qué pasó). Lo que queda afuera:

- **se sorteó, no está y cae en el tramo del evento**: en la página del evento el veredicto verde baja a amarillo ("Los sorteos cuadran. Esta cuenta hizo otro ese día"). El tramo va de 12 horas antes de su primera tanda a 12 horas después de ella, o a media hora después de la última si el evento dura más. Es la jugada barata: sellar varias listas y mostrar la que conviene. Empieza 12 horas antes porque un evento entero puede contar como uno: lo que una persona sella en las 12 horas desde su primer sello le cuesta un solo sorteo, y mostrar solo el final de la noche también sale gratis. **Desde cuándo:** vale para un evento cuya primera tanda a la vista se selló desde el 23 de diciembre de 2026 a las 20:30 de Bolivia (`EVENTO_COMO_UNO_DESDE_S`, en `src/evento-desde.ts`). Uno de antes sigue con media hora antes de su primera tanda: cada sello costaba el suyo, y un enlace que ya se compartió dice lo mismo que decía abierto con `?noche=1`. Sin ese parámetro puede decir más que entonces, porque la noche no se miraba y ahora se mira sola. Un sorteo hecho en ese tramo puede ser de otro evento de la misma cuenta, y el texto lo dice: no acusa, cuenta a qué hora fue y a quién pedirle su enlace.
- **se sorteó, no está y cae fuera del tramo** (después de él, o también horas antes de la primera tanda en un evento de antes de esa fecha): una línea sin color, con su número y su hora. Puede ser otro evento de la misma cuenta ese día, y acusarlo sería afirmar lo que no se sabe.
- **se selló y nunca se sorteó**: una línea sin color y sin acusar. Pasa, por ejemplo, con una lista que se corrigió antes de sortear.
- **no se sabe si se sorteó** (del historial, sin el `draw` entre las cuentas leídas): una línea sin color que lo dice, y la noche ya no se da por completa en verde.

**Un evento en varios enlaces.** Si el enlace corto no sale, un evento largo va en partes (`partirEvento`). Cada parte lleva `otras: [{ contract?, id?, stx? }, …]`, fuera de lo que se comprueba: los sorteos anclados de las demás partes, por su contrato y su número o por el hash de su sello (`otrasPartesDe`, en `src/protocol/evento.ts`). Al leerlo se descarta un número sin contrato, lo que no tiene la forma y una lista de más de 200. La página de una parte no marca esos sorteos como escondidos: dice sin color cuántos van en otras partes del evento y que, para verlos, hay que pedir las otras partes, y en esa noche nunca dice "están todos acá". Un sorteo que ninguna parte nombra sigue en amarillo. `otras` entra al partir: cada parte, con su nombre de parte y los sorteos de las otras, sigue sin pasar el tamaño de un enlace, y si no entran (o son más de 200, o una parte de un solo sorteo no entra nombrando a las otras) las partes van sin nombrarse y se le dice a quien comparte que las mande todas juntas. Una parte que no nombra a las otras (así son las que se armaron antes del 23 de diciembre de 2026, o con la noche apagada) y cuyo nombre dice que es una parte ("Parte 2 de 3") no acusa: lo que faltaría se dice sin color, porque puede ir en otra parte. Tampoco da la noche por vista: mientras haya otro sorteo de esa cuenta esa noche, el veredicto sale en amarillo suave ("Los sorteos cuadran. Faltan las otras partes del evento") y no en verde, porque el nombre de la parte lo escribe quien arma el enlace y escribir "Parte 1 de 2" no puede apagar la defensa. Sin otro sorteo esa noche no hay nada que ocultar y sale verde. Lo escribe quien arma el enlace: sirve para no acusar en falso a quien compartió todo, y quien quiera ver esos sorteos pide las otras partes.

La lista de ejemplo del sitio no cuenta. Con las tandas hermanas, Comprobar dice qué tanda es ("Tanda 2 de 6 de este evento") contando solo las que de verdad son de esa cuenta en esa noche, y cuántas de las que nombra el enlace pueden ser de otra cuenta (no aparecen entre sus sorteos: un evento puede traer sorteos de varias cuentas en el mismo contrato, y el enlace no dice de quién es cada uno). La página de una parte de un evento numera solo las de su parte ("Tanda 2 de 3 de esta parte del evento"): de las otras partes no sabe la cuenta ni la hora. Como muestra un solo sorteo y las hermanas no las ata nada, todo lo de la noche va sin color y el veredicto no cambia: dice qué otros sorteos hizo la cuenta, y nunca "están todos acá". El amarillo y el verde de noche completa son de la página del evento, que tiene los sorteos a la vista. Si Comprobar no pudo leer la noche, lo dice. La página del evento muestra el veredicto de los sorteos apenas los comprueba y, mientras mira la noche, lo deja en Revisando con "Los sorteos cuadran. Falta mirar esa noche" hasta 3 segundos. Del contrato la noche llega antes. Si tarda más (del historial), el veredicto sale con lo comprobado, Esa noche sigue diciendo que mira, y el veredicto baja a amarillo si después aparece un sorteo que falta. Esa noche es una región que el lector de pantalla anuncia cuando aparece o cambia. La página del evento dice además, en cada tanda, quién entró y quién salió desde la anterior de la misma cuenta. Si no se pudo leer la noche de una cuenta, no se afirma nada: la página del evento lo dice en una línea y el veredicto no sale verde, queda en amarillo suave ("Los sorteos cuadran. No pudimos mirar esa noche"), sin acusar a nadie. Lo mismo si la lectura terminó y ninguna cuenta se pudo leer.

**Qué no prueba.** No junta cuentas: lo que se selló desde otra cuenta (otro aparato con otra llave, otra billetera) no aparece en la noche, y para eso siguen los avisos de la misma lista y de la misma cantidad de gente desde otra cuenta. Del historial, se le cree a Horizon que la transacción entró y a qué hora, como en §7.1, y un sello pagado por una cuenta que no está en la lista no se ve. Un sorteo que se hizo pero cuyo `draw` mandó otra cuenta queda como "no se sabe", nunca como escondido. Del historial se leen solo los `seal` que llaman directo a un contrato oficial: los de una campaña con premio (§7.3), que pasan por su contrato de premios, no entran en la noche. Quien arma un enlace de evento en partes puede nombrar en `otras` un sorteo que escondió: entonces se dice que va en otra parte, sin amarillo de acusar, y es en las otras partes donde hay que buscarlo. Esa parte tampoco sale verde: el veredicto queda en amarillo suave mientras haya un sorteo de esa noche nombrado como de otra parte.

## 8. Modo libre (sin contrato)

El mismo protocolo, sin §3 ni §4. El navegador sella la lista (§1), toma la ronda más reciente del faro posterior al sello, verifica la firma (§2) y ejecuta la selección (§5). El comprobante lo indica explícitamente: el orden temporal entre sello y semilla no está atestiguado por un tercero.

**Sorteo sin sello.** Es también el modo libre cuando una cuenta que podría sellar sigue sin sello porque la red no lo dejó (la comisión por encima de lo que cubre el patrocinador, el RPC caído, un protocolo que la app todavía no conoce): quien organiza lo decide y confirma, y el comprobante, el resultado, lo que se comparte, Mis sorteos y el evento dicen "Sin sello: no se puede comprobar". La ronda se elige a 90 segundos (no a 45) y es una sola, R. Hasta `round_time(R) − 40` la app sigue intentando sellar **la misma lista con la misma R**; si el sello entra antes de `round_time(R) − 30`, el sorteo es anclado (§3) y el ganador es el mismo, porque lo decide la lista y R y no el momento del sello. Sellar otra ronda no es "anclar" ese sorteo: es otro sorteo. El mecanismo (§1 a §5) no cambia: solo cambia cómo se presentan los estados.

**La marca en el comprobante.** El comprobante de un sorteo sin sello lleva `sinSello: true`: un campo opcional del comprobante (§7) que solo puede ser `true`; falta en todos los demás, y lo que no es `true` se descarta al leerlo. Solo cuenta si el comprobante no dice estar anclado (sin red, contrato ni número): si trae un ancla, manda el ancla, y un sello que entró a tiempo apaga la marca. Viaja en el enlace de verificación y dentro de cada sorteo del enlace de evento, así que el mensaje para compartir, la foto, el mensaje al ganador, la pantalla grande, Mis sorteos, el enlace y la página del evento y la página de verificación dicen «Sin sello: no se puede comprobar» de ese sorteo, y ninguno lo llama «verificable» (un evento con alguno sin sello no dice «todos verificables»). La página de verificación muestra el mismo estado de un sorteo sin anclar (`libre`: la cuenta cierra, sin testigo) y además esa frase. Un comprobante sin la marca se lee como siempre, y una página anterior a la marca la ignora. La marca no prueba nada: quien arme un enlace puede quitarla, y entonces queda un sorteo libre, que la página ya muestra sin anclar y nunca como verificable.

**Cuántos ganaron, en el comprobante.** Un sorteo anclado guarda en el contrato la cantidad de ganadores; uno sin anclar, no. Por eso su comprobante puede llevar `numWinners`: un campo opcional (§7), un entero de 1 a la cantidad de participantes y nunca mayor que `MAX_WINNERS`. Lo que no tiene esa forma se descarta al leerlo. La app lo escribe cuando ganó más de una persona, o cuando el texto del premio haría contar otra cantidad. Quien verifica rehace §5 con `k = numWinners`; con estado del contrato o historial del sello (§7, §7.1) manda lo sellado y el campo no se mira. Un comprobante sin el campo se verifica como antes, con `k = 1`, salvo que el premio traiga uno por lugar («1.er premio: …, 2.º premio: …»): ahí `k` es el último lugar escrito, si entra en la lista. El campo no entra en la huella ni cambia la ronda, y no prueba nada por sí solo: cambiarlo muestra más o menos lugares de la misma selección, en un sorteo que ya se muestra sin testigo.

## 9. Diferencias con v1

El demo original (agosto de 2026) usaba la cadena *default* de drand (30 s, firmas encadenadas) y la fórmula `sha256("randomness|digest|p") mod pool` con extracción sin reemplazo. v2 cambia a quicknet, compromete una ronda futura, incluye `list_hash` en cada iteración de la selección y define la compresión de la firma para que `randomness` coincida con drand. Los sorteos v1 no son verificables con este documento.
