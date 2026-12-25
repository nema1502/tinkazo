# Despliegues del contrato `tinkazo-raffle`

Registro de cada despliegue. La dirección vigente por red también vive en `src/stellar/deployments.json`; ambos se actualizan en el mismo commit. El contrato es inmutable: una nueva versión es una nueva fila y una nueva dirección.

`deployments.json` es además **la lista oficial**: el contrato vigente de cada red (`contractId`) y los anteriores (`anteriores`), cada uno con el sha256 del `.wasm` que corre (`wasmSha256`). `verificar.html` y `evento.html` solo creen en el registro de uno de esos contratos, y solo si la instancia en la cadena corre ese `.wasm` (`src/stellar/oficiales.ts` y `src/stellar/registro.ts`, desde el 22 de octubre de 2026). Un contrato reemplazado pasa a `anteriores` y no se borra nunca: los comprobantes que se anclaron en él siguen verificando. Pasa con `ultimoId`, el último número que dio mientras era el del sitio: el contrato no tiene dueño y sigue aceptando sellos de cualquiera, y lo que se selle en él después no es un sorteo de Tinkazo (un anterior sin `ultimoId` no se acepta). Lo mismo cuando el sello se verifica por el historial de transacciones (cuando el estado del contrato ya venció, `src/stellar/historial.ts`): la transacción de un sello no trae el número del sorteo, así que el tope es otro, `ultimoLedger`, el `sealed_ledger` del sorteo `ultimoId`; lo que cae en un ledger posterior da rojo, y un anterior sin `ultimoLedger` no se acepta por historial. Se calcula al reemplazar un contrato, con `get_raffle(ultimoId).sealed_ledger` por simulación de solo lectura, y se cruza buscando en Horizon la transacción de ese `seal` (su `ledger` tiene que ser el mismo). Un contrato que no esté en la lista da rojo, aunque sea un despliegue legítimo del mismo código: por eso cada despliegue nuevo se agrega ahí en el mismo commit, con su `wasmSha256`. Mis sorteos (`src/ui/history.ts`) también lee todos los contratos de la lista, el vigente y los anteriores hasta su `ultimoId`: si no, los sorteos hechos antes de un cambio de contrato desaparecían del historial de otro equipo (el número de sorteo arranca en 1 en cada contrato, así que cada sello guarda también la dirección del suyo).

| Fecha | Red | Dirección del contrato | WASM (sha256) | Commit | Cuenta de despliegue | Notas |
|---|---|---|---|---|---|---|
| 2026-10-25 | testnet | `CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A` | `c2403e081fc2d91e…` (11 687 bytes) | `cf07189` | `GD6P7XJV…R526` | **Vigente.** Entradas de 7 días (`TTL_ENTRADA_*`, solo testnet). Medición y transacciones abajo. |
| 2026-09-16 | testnet | `CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH` | `c9f3227ffb92ef04…` (11 688 bytes) | `fd558ce` | `GD6P7XJV…R526` | Reemplazado el 25 de octubre (sus entradas duraban 120 días). Sigue en `anteriores` con `ultimoId` 936 y `ultimoLedger` 5381472 (la transacción `b5075505…`, cerrada el 25 de octubre de 2026 a las 12:22:27 UTC; `next_id` del contrato: 937). Sorteo real `id=1`, ronda 32255926, ganadores `[11, 16, 0]` sobre la lista de `docs/vectors.json` |
| 2026-09-16 | testnet | `CDVAI2RK6DCBP4VVMW5LP7VQ4QH7O2E5WHQQSRNVF367BDIORYDJ3LDJ` | `6008a5e42ca06079…` | `8c98866` | `GD6P7XJV…R526` | Reemplazado el mismo día: `seal`/`draw` extendían el TTL del código y el primer `seal` cobró 15,27 XLM. Sigue en `anteriores` de `deployments.json` con `ultimoId` 1 y `ultimoLedger` 4709441 (tiene un sorteo, el `id=1`, la transacción `2d6b998c…`; `next_id` del contrato: 2) |
| 2026-11-11 | mainnet | `CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K` | `555c5a3810e284f4ae5c8b973ea9f1ed4dbda96bce4507865875acd1b6aa03c3` | 641e083 | `GA354A…VTQQ` | 11737 bytes |
| 2026-12-22 | testnet | `CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW` | `ecc47b4ace4ccba33fdfc103802e8a81110345ec8726186cf144fce103aa1e99` | 1fd8d5d | `GD6P7X…R526` | **Contrato v3**, la primera sala es la 100.001. 35559 bytes. Lo creó la transacción `f785e8c12e8c01f338ab54596640f00812f83bc4a1b2d8c62d7b00692a402782`, en el bloque 6.388.353 |

Transacciones del despliegue del 16 de septiembre (`CD2SSHBU…`, testnet, explorables en [stellar.expert](https://stellar.expert/explorer/testnet)):

| Paso | Hash | Fee cobrado |
|---|---|---|
| Subida del WASM | `f7ce8d064af7d10c…` | 9 429 487 stroops = 0,943 XLM (renta mínima de 7 días en testnet) |
| Creación de la instancia | `92e00f8449a9251f…` | 21 285 stroops = 0,002 XLM |
| `seal` (id 1, ronda 32255926) | `468d58a2c9a07044…` | 988 823 stroops = **0,099 XLM** |
| `draw` (verificación BLS + selección) | `39c4fad01488269e…` | 827 191 stroops = **0,083 XLM** |
| `extend` (renta de instancia y código, 7 → 120 días) | `67e9b763fc86706a…` | 151 530 187 stroops = **15,15 XLM** |

## Contratos de premios

Una campaña con premio no sella en el contrato del sorteo: llama a `seal` de su **contrato de premios**, que sella adentro en el sorteo oficial de esa red (`Config.raffle`). El comprobante acepta ese sello por historial solo si el contrato está designado en la tabla `premios` de `src/stellar/deployments.json`, con la misma forma que el resto de la lista (una entrada por red con `contractId`, `deployedAt` y, si se quiere, `wasmSha256` para comprobar el código que corre la instancia). El mecanismo está completo y probado (`src/stellar/premios.ts`, D-20 y D-30 de [architecture.md](architecture.md), protocolo §7.3).

**La tabla está vacía, en mainnet y en testnet.** La designación oficial de los contratos de premios es el issue **#167**, todavía abierto: hasta que se cierre, ninguna red acepta un sello de premios y el comprobante de una campaña lo informa como un contrato ajeno. Los tres ensayos de testnet (CCJGBEFC…, CD3FDTS7… y CD5UZXNV…) sirven como fixtures de las pruebas con la tabla inyectada, no como designación: no se agregan direcciones que el proyecto no haya elegido. Cerrar el #167 es agregar acá la fila del contrato designado de cada red y la entrada en `deployments.json`, en el mismo commit.

## Cuentas de la passkey de quien organiza

Con la passkey, cada persona que organiza sella desde su propia cuenta de sellar, que corre el código c514d35e y firma con el verificador WebAuthn de su red. Esas cuentas las crea el desplegador propio de cada red, y la dirección de cada una sale de él: por eso va escrito en el código (`src/llave/fila-principal.ts`) y no se cambia nunca. Una vez que alguien preparó un aparato, otro desplegador le daría otra dirección.

| Fecha | Red | Cuenta | Qué es | Quién la firma |
|---|---|---|---|---|
| 2026-12-16 | mainnet | `GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66` | El desplegador de la passkey: crea las cuentas de sellar. Escrito en `src/llave/fila-principal.ts` y en `CUENTA_DESPLEGADOR` del portero de la red principal (`workers/patrocinio/wrangler.toml`) | Su maestra la tiene el portero (el secreto `CLAVE_DESPLEGADOR`). La cuenta fría de quien mantiene el proyecto firma con peso 2 y es la que puede cambiar sus firmantes |

En la red de prueba no hay desplegador fijo: lo crea cada corrida local, porque esa red se reinicia. Las cuentas selladoras y la de la renta las pone el portero al desplegar (`CUENTAS_SELLADORAS` y `CUENTA_RENTA`) y no van en el repositorio.

## Versión 0.2.0, la de mainnet

La versión 0.2.0 del paquete (`contracts/raffle/Cargo.toml`) cambia dos cosas respecto del tag `v0.1.0`: el tope de ganadores sube de 32 a 300 (`MAX_WINNERS`) y las entradas del sorteo (`Raffle`, `Draw`) se renuevan con su propio umbral: cuando les quedan menos de 30 días, `seal`, `draw` y `extend` las dejan en 120 (`TTL_ENTRADA_THRESHOLD` y `TTL_ENTRADA_EXTEND_TO`; el `v0.1.0` usaba 60 y 120, y la variante de testnet del 25 de octubre, 2 y 7). El umbral de 30 es lo que queda de los 120 después de los 90 días que el contrato de premios lee un sorteo desde su `draw`: hasta ahí nadie tiene que renovar nada. Una prueba (`las_entradas_del_sorteo_viven_120_dias_y_extend_las_renueva_bajo_los_30`) comprueba que nacen con 120, que a los 89 días `extend` no las toca y que a los 91 las vuelve a dejar en 120.

La 0.2.0 renueva las entradas a 120 días en cualquier red. **En mainnet el costo medido no cambia**: la red crea toda entrada persistente nueva con su mínimo, que ya son 120 días (`min_persistent_ttl` de 2.073.600 ledgers, en `scripts/vigilar-red.base.json`), así que `seal` y `draw` ya pagaban la renta de 120 días, y el pedido de la 0.2.0 no hace nada al nacer la entrada (le quedan 120, sobre el umbral de 30). Las proyecciones de abajo (0,178 XLM por un sorteo de tres ganadores, 0,331 con 100 y 0,647 con 300) salen de esa renta y siguen valiendo. En testnet sí cambiaría: el mínimo es de 7 días, y el mismo pedido subiría cada entrada a 120 y pagaría unas 17 veces más renta, que es justo lo que la variante del 25 de octubre evitaba.

El paquete está en 0.2.0 porque el workflow de StellarExpert nombra el `.wasm` y el release con la versión del paquete: con el tag `v0.2.0` salen el release `v0.2.0_tinkazo-raffle_cli28.1.0` y el archivo `tinkazo-raffle_v0.2.0.wasm`. Con un tag que no coincida con la versión del paquete, el nombre del release agrega `_pkg<versión>`.

## Costos medidos y proyección a mainnet

**El despliegue en mainnet del 11 de noviembre de 2026** (`CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K`, la fila de mainnet de arriba), con el `.wasm` de 11.737 bytes del release `v0.2.0_tinkazo-raffle_cli28.1.0`, compilado en el commit `641e083`:

| Paso | Simulado | Cobrado |
|---|---|---|
| Subir el código | **16,3822 XLM** (simulación de solo lectura contra `https://mainnet.sorobanrpc.com`, el 10 de noviembre a las 23:51 de Bolivia, 03:51 UTC del 11) | **14,2453 XLM** (transacción `56ba56b0f79a685be9eb1fa612f34365a249135e73382ea4e7d1acf08a917205`, el 11 de noviembre a las 04:51 de Bolivia, 08:51 UTC) |
| Crear la instancia | 0,0209 XLM (la simulación de la CLI al enviar) | 0,0178 XLM (transacción `6dac74fe9905744be64f351f862f02928a8c577e6371ab0204e4c5b34cff452d`) |
| **Total** | | **14,2631 XLM** |

El estado de la red a esa hora: 1.608,0 de 3.000 MB (53,6 % del objetivo), bajando 2,70 MB por hora, en el protocolo 29. Está bajo los 2.000 MB, así que la renta por KB sigue en el piso y las proyecciones de abajo valen sin multiplicar. La cuenta de despliegue solo paga: el contrato no tiene administrador ni se actualiza.

**Medición del 3 de octubre de 2026 (vigente).** Lo que cobró la red según Horizon, en los sorteos 151, 152, 159 y 160:

| Paso | Fee cobrado | En US$ (XLM a 0,215) |
|---|---|---|
| `seal` | 4 202 000 stroops ≈ **0,42 XLM** | ≈ 0,090 |
| `draw` | 3 433 000 stroops ≈ **0,34 XLM** | ≈ 0,074 |
| **Total por sorteo** | **≈ 0,76 XLM** | **≈ 0,16** |

El contrato es el mismo del 16 de septiembre. Lo que cambió es la renta de testnet: casi todo el fee es alquiler de almacenamiento, y la tarifa la pone la red. Lo de abajo es la medición original, que queda como historia; la proyección a mainnet usa los parámetros de esa fecha y hay que rehacerla al desplegar.


Testnet y mainnet comparten los parámetros de renta (al 4 de noviembre de 2026, `fee_write1_kb` 437, `persistent_rent_rate_denominator` 1215). La diferencia es el TTL mínimo de una entrada persistente: **7 días en testnet, 120 días en mainnet** (`min_persistent_ttl` 120 960 vs 2 073 600 ledgers). Por eso en mainnet la subida del WASM paga de entrada la renta de 120 días.

| Concepto | Medido en testnet | Proyección mainnet | En US$ (XLM a 0,196) |
|---|---|---|---|
| Subir el WASM (11,4 KB) | 0,943 XLM por 7 días | **15,86 XLM** por 120 días (simulado el 2026-09-16 contra el RPC de mainnet) | ≈ 3,11 |
| Crear la instancia | 0,002 XLM | ≈ 0,01 XLM | < 0,01 |
| Mantener el contrato vivo (`extend` cada ≈ 60 días) | 15,15 XLM por 113 días | ≈ 0,134 XLM/día ≈ **49 XLM/año** | ≈ 9,6 al año |
| `seal` por sorteo | 0,099 XLM | ≈ 0,10 XLM (la entrada ya nace con 120 días) | ≈ 0,019 |
| `draw` por sorteo | 0,083 XLM | ≈ 0,08 XLM | ≈ 0,016 |
| **Total por sorteo** | **0,18 XLM** | **≈ 0,18 XLM** | **≈ 0,036** |

Notas:
- La verificación BLS es barata: la parte no reembolsable de `draw` (CPU, lectura, tamaño) fue de 29 672 stroops, 0,003 XLM. Es posible gracias a las funciones nativas de BLS12-381 del host, incorporadas por [CAP-0059](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0059.md) en el protocolo 22. Casi todo el fee de `seal` y `draw` es renta de las dos entradas persistentes por 120 días.
- La renta del código depende del tamaño del módulo compilado, no del WASM crudo: un contrato de 11,4 KB paga como si ocupara unos 110 KB. Mantenerlo chico importa.
- `extend` puede llamarlo cualquiera: el mantenedor lo corre cuando el TTL baja de 60 días. Desde el 2 de diciembre de 2026 lo mira cada día `.github/workflows/vigilar-renta.yml` (`scripts/check-renta.mjs --red mainnet --dias 60`): la corrida falla, y GitHub avisa por correo, cuando a una entrada vigilada le quedan menos de 60 días, cuando falta o está archivada, cuando no se puede leer qué código corre el contrato, y vuelve a fallar cada día hasta que alguien extienda. Las vigiladas son la instancia y el código del contrato del sorteo, y lo compartido de la passkey de quien organiza: la instancia y el código del verificador WebAuthn y el código de la cuenta de sellar (c514d35e). Cuándo vence cada una lo dice el guion en cada corrida: la fecha cambia con cada extensión. Lo de la passkey alarma recién cuando la llave está prendida en esa red (el desplegador escrito en su fila, `src/llave/fila-principal.ts`): mientras no, el guion lo muestra como información y no falla por eso. El sorteo alarma siempre. El guion solo lee y sugiere las órdenes: extender en la red principal se paga con plata real y pide la palabra de quien mantiene el proyecto. La vida de cada cuenta de sellar la mantiene el portero (la renta de la llave, `workers/patrocinio/src/llave/renta.ts`), desde su propia cuenta de origen (`CUENTA_RENTA` y su semilla `CLAVE_RENTA`, con solo su reserva, que en la red principal se crea con la palabra de quien mantiene el proyecto, como el desplegador), dentro de sus topes: la que pasa su tope queda sin mantener hasta que baje la tasa o se suba el tope, y el estado del portero la cuenta aparte. Si nadie lo hace y las entradas se archivan, la siguiente transacción las restaura pagando la renta (protocolo 23+).

## Costo según la cantidad de ganadores

**Medido y proyectado el 6 de noviembre de 2026**, para subir `MAX_WINNERS` de 32 a 300 en la versión que vaya a mainnet. Las filas de 3, 32, 50 y 100 se midieron con el tope en 100 (rama `sorteo-100-ganadores`); el tope quedó en 300 y las filas de 300 se midieron y proyectaron después con el mismo método. Nada se envió a ninguna red: lo de testnet y de mainnet son simulaciones de solo lectura. La selección, la serialización y el hash no cambian; es solo el tope.

**Qué crece con los ganadores y qué no.** El sello (`seal`) cuesta lo mismo con 3 que con 300 ganadores: la entrada `Raffle` guarda la cantidad, no la lista. El sorteo (`draw`) crece por dos cosas: la entrada `Draw` guarda la lista de ganadores (8 bytes por ganador) y su renta por 120 días, y el evento `Drawn` la repite. La cantidad de participantes casi no pesa: en la cadena solo va la huella de la lista. Lo único que depende de los participantes es cuántos hashes hace la selección: con muchos más participantes que ganadores son pocos más que `k`, y con `k = participantes` (el «modo orden», una permutación completa) son unos `k · H(k)`: unos 519 con 100 y unos 1.885 con 300 (con 100, en 3.000 pruebas con semillas al azar, de unos 290 a 1.200).

**1. En local, con el presupuesto de Soroban** (`cargo test -p tinkazo-raffle costo -- --nocapture`; con `TINKAZO_WASM=<archivo.wasm>` el contrato corre en la máquina virtual, que es lo que paga la red; el `.wasm` es el de `stellar contract build --optimize`, 11.687 bytes, los mismos que el desplegado, con otra constante). El límite de la red es de 400 millones de instrucciones y 40 MiB de memoria por transacción; la prueba exige quedar bajo la cuarta parte de los dos.

| Ganadores | Participantes | Instrucciones | % del límite | Memoria | Entrada `Draw` (bytes XDR) | Bytes escritos | Evento (bytes) |
|---|---|---|---|---|---|---|---|
| 3 | 18 o 1.000 | 27.387.766 | 6,8 % | 1,39 MB | 316 | 888 | 232 |
| 32 | 32 | 29.142.805 | 7,3 % | 1,44 MB | 548 | 1.120 | 464 |
| 32 | 1.000 | 27.889.872 | 7,0 % | 1,41 MB | 548 | 1.120 | 464 |
| 50 | 50 | 30.061.432 | 7,5 % | 1,47 MB | 692 | 1.264 | 608 |
| 50 | 1.000 | 28.233.015 | 7,1 % | 1,42 MB | 692 | 1.264 | 608 |
| 100 | 100 | 34.609.484 | 8,7 % | 1,60 MB | 1.092 | 1.664 | 1.008 |
| 100 | 1.000 | 29.152.733 | 7,3 % | 1,48 MB | 1.092 | 1.664 | 1.008 |
| **300** | **300** | **58.254.896** | **14,6 %** | 2,24 MB | **2.692** | 3.264 | 2.608 |
| 300 | 1.000 | 36.733.236 | 9,2 % | 1,93 MB | 2.692 | 3.264 | 2.608 |

Las filas de 300 se midieron con el `.wasm` de esta versión (20.656 bytes, optimizado con `stellar contract optimize`), que en las filas que se pueden comparar (3, 32 y 50 ganadores) da entre 0,2 y 4,9 % más instrucciones que el de 11.687 bytes de las filas de arriba.
`seal` en la máquina virtual: 524.529 instrucciones y 700 bytes escritos, con 3 o con 100 ganadores (537.032 y los mismos 700 bytes, con 3 o con 300, en el `.wasm` de las filas de 300). Con 100 de 100, la peor de 300 semillas (`peor_semilla_de_la_seleccion_con_el_tope_de_ganadores`) hace la selección en 10,4 millones de instrucciones, contra 4,8 de la semilla real: el sorteo entero queda en unos 40 millones (10 % del límite), todavía bajo la cuarta parte. Con 300 de 300 y el contrato como Rust nativo, la semilla real hace la selección en 13,5 millones y la peor de las 300 semillas en 33,2: el sorteo entero queda en 40,3 millones con la real y en 60,0 con la peor (15 % del límite), todavía bajo la cuarta parte. La peor semilla no se midió en la máquina virtual.

**2. Simulación en testnet con el contrato vigente** (`CDNWNY26…KYV3A`, tope 32, ledger 5.587.025 a 5.587.032, protocolo 30). Para `seal` con 3 y con 32 ganadores el fee es el mismo; con 33, 50 y 100 el contrato responde `Error(Contract, #4)` (`BadWinnerCount`), que prueba que el tope viejo vive en la red. Para `draw` se simuló sobre cuatro sorteos de ese contrato que seguían sin sortear, con su ronda de drand ya publicada (la firma salió de `api.drand.sh`). Con 50, 100 y 300 ganadores no hay forma de simular en la red hasta desplegar la versión nueva, así que esos salen del ajuste de abajo.

| Paso | Ganadores (participantes) | Fee simulado (stroops) | En XLM | Instrucciones | Bytes escritos | Renta y escritura del TTL |
|---|---|---|---|---|---|---|
| `seal` | 3 o 32 | 66.429 | 0,0066 | 695.647 | 632 | 60.943 |
| `draw` | 1 (18) | 64.953 | 0,0065 | 28.626.865 | 876 | 51.007 |
| `draw` | 2 (18) | 65.900 | 0,0066 | 28.646.046 | 884 | 51.926 |
| `draw` | 12 (40) | 75.391 | 0,0075 | 28.883.296 | 944 | 61.125 |
| `draw` | 32 (40) | 94.530 | 0,0095 | 29.826.379 | 1.104 | 79.522 |

Esta es la renta de 7 días de testnet, y el fee de `draw` queda en una recta exacta de la forma `5.934 + 114,98 · S` stroops de renta (con `S` los bytes de la entrada `Draw`, 392 con un ganador y 8 más por cada uno), que pasa por los cuatro puntos sin error. El resto del fee es fijo o casi: instrucciones (≈ 3 stroops cada 10.000), 2.500 por las dos entradas escritas, 1.831 + 124 por el tamaño de la transacción (624 bytes) y 2.500 por KB de eventos.

**3. Testnet y mainnet comparten los parámetros de fee y de renta** (testnet ya está en el protocolo 30 y mainnet sigue en el 29; el detector no registra cambios al 6 de noviembre desde la línea base del 4): la diferencia es el TTL mínimo de una entrada persistente, 7 días contra 120. La razón de las rentas se midió simulando la subida del mismo `.wasm` (11.687 bytes) en los dos RPC: 0,959 XLM en testnet y **16,373 XLM en mainnet** (la renta, sin la parte fija, sale 17,129 veces mayor; 120 sobre 7 da 17,143, menos de 0,1 % de diferencia). Y la renta por KB es la misma en las dos, el piso de 1.000 stroops, porque el estado vivo está bajo 2/3 del objetivo (testnet 4.417 de 7.000 MB, 63 %; mainnet 1.672 de 3.000 MB, 56 %). Con eso, mainnet = lo fijo + 17,129 veces lo que depende del tamaño de la entrada. Como control, la misma cuenta da para tres ganadores 0,0954 de `seal` y 0,0824 de `draw`, que coinciden con los 0,10 y 0,08 de la proyección del 16 de septiembre. En mainnet las entradas nacen con 120 días por el mínimo de la red, y la 0.2.0 también pide 120 (`TTL_ENTRADA_*`): el pedido no agrega costo allá.

| Ganadores (participantes) | `draw` testnet (7 días) | `draw` mainnet (120 días) | `seal` + `draw` mainnet | En US$ (XLM a 0,196) |
|---|---|---|---|---|
| 3 (18) | 0,0067 | 0,0824 | **0,178 XLM** | ≈ 0,035 |
| 32 (32) | 0,0095 (medido) | 0,1282 | **0,224 XLM** | ≈ 0,044 |
| 50 (50) | 0,0112 | 0,1566 | **0,252 XLM** | ≈ 0,049 |
| 100 (100) | 0,0161 | 0,2356 | 0,331 XLM | ≈ 0,065 |
| 100 (1.000) | 0,0159 | 0,2355 | 0,331 XLM | ≈ 0,065 |
| 300 (300) | 0,0355 | 0,5515 | **0,647 XLM** | ≈ 0,127 |

`seal` vale 0,0066 XLM en testnet (medido) y 0,0954 en mainnet (proyectado). Con 100 ganadores el sorteo cuesta cerca de 2,9 veces el de tres y el par completo 1,9 veces; de los 0,2356 XLM del `draw`, 0,2338 son renta de la entrada `Draw` por 120 días. Las filas de 300 salen de seguir esa recta (el `draw` crece 0,00158 XLM por ganador en mainnet y 0,000097 en testnet, la misma pendiente entre 3, 32, 50 y 100): con 300 ganadores el par completo cuesta 3,6 veces el de tres. Instrucciones y memoria casi no cuentan en el fee (36 millones de instrucciones son 0,0011 XLM).

**Si el estado de mainnet sube, el costo se multiplica, y con muchos ganadores se nota antes.** La renta por KB sale del piso al pasar 2/3 del objetivo (2.000 MB) y llega a ×10 en el objetivo (3.000 MB). Mismos datos que arriba, con la renta de cada nivel:

| Estado de mainnet | Renta por KB | 3 ganadores, `seal` + `draw` | 100 ganadores, solo `draw` | 100 ganadores, `seal` + `draw` | 300 ganadores, solo `draw` | 300 ganadores, `seal` + `draw` |
|---|---|---|---|---|---|---|
| hasta 2.000 MB (1.608 el 11 de noviembre de 2026) | ×1,0 | 0,178 XLM | 0,236 XLM | 0,331 XLM | 0,551 XLM | 0,647 XLM |
| 2.250 MB | ×3,25 | 0,571 | 0,760 | 1,068 | 1,786 | 2,094 |
| 2.500 MB (naranja) | ×5,5 | 0,963 | 1,285 | 1,804 | 3,020 | 3,539 |
| 3.000 MB (el objetivo) | ×10 | 1,749 | 2,334 | 3,278 | 5,489 | 6,433 |

El `draw` de muchos ganadores es el primero que cruza el tope de comisión por transacción del pagador de ese momento (el portero de comisiones o Pollar, según cuál esté encendido, ver [operacion.md](operacion.md)). En mainnet, desde el 11 de noviembre de 2026 la comisión de las cuentas que entran con Google la paga el portero, con su tope de 1 XLM por transacción (`TOPE_TX_STROOPS`): el `draw` de 100 ganadores lo cruza hacia los 2.360 MB y el de 300, hacia los 2.090 MB. Si la pagara Pollar, con su tope de 2 XLM por transacción (antes era de 100), serían hacia los 2.840 y los 2.290 MB. Con tres ganadores ningún tope se toca antes del objetivo. El 11 de noviembre de 2026 el estado bajaba 2,70 MB por hora, así que a ese ritmo ningún cruce tiene fecha; la pendiente la sigue el detector (`pnpm check:red`, niveles de arriba).

## Vigilancia de la red

El costo de guardar datos en Soroban lo pone la red, y la red lo cambia sin avisar. El 25 de octubre de 2026 el sello de testnet pasó de 0,7 a 69 XLM porque el estado vivo cruzó su objetivo (`soroban_state_target_size_bytes`, 4.000 MB), y a las 13:34 la SDF subió ese objetivo a 7.000 MB sin anunciarlo en ningún lado. El 22 de diciembre de 2026, con el estado ya por encima de 7.000 MB, lo subió dos veces más: a 9.000 MB (18:40 UTC) y a 11.000 MB (23:04 UTC). El 23 de diciembre (20:10 UTC, ledger 6.406.590) lo subió a 13.000 MB, otra vez sin un anuncio que se haya encontrado. La renta por KB depende del promedio del estado frente al objetivo: piso hasta 2/3 del objetivo, ×10 al 100 %, ×1.360 al 101 %.

`.github/workflows/vigilar-red.yml` corre `scripts/vigilar-red.mjs` cada media hora (minutos 13 y 43) y una vez al día (12:07 UTC), sin secretos y sin depender de ninguna laptop. Solo lee de los RPC públicos. Si hay algo nuevo, la corrida falla, y GitHub avisa por correo a quien editó el `cron` por última vez.

**Dónde llega el aviso.** Se eligió el camino que no despliega nada: la misma corrida, cuando falla, abre o actualiza **un solo issue** del repositorio, Aviso de la red de Stellar (`scripts/avisar-red.mjs`, con `issues: write` solo en ese trabajo), y GitHub le manda el correo a quien mira el repositorio. Cada cambio de estado suma un comentario, un rojo que sigue igual no, y el recordatorio diario sí. Se cierra a mano cuando ya se atendió. El vigilante de Cloudflare (`workers/vigilante`) sigue mirando solo el portero y los parámetros de costo, no el estado vivo de la red: sumarlo pide desplegarlo. Qué hacer con el aviso: [operacion.md](operacion.md), Si la red de prueba se llena.

| Qué mira | Cómo | Cuándo falla |
|---|---|---|
| Los 17 parámetros de costo de Soroban y el protocolo, en las dos redes | Contra `scripts/vigilar-red.base.json` | La primera vez que ve un cambio: nombra el parámetro, los tres primeros campos (con el nombre del tipo de costo; el resto queda en «y N más»), el antes y el ahora, y en qué ledger cambió. Después pasa (queda en el nombre del paso) hasta que la red cambie otra vez, y en ese aviso dice qué cambió desde el último; la corrida diaria sigue fallando mientras la base esté vieja |
| El estado vivo: el promedio de la ventana de 30 muestras, que es lo que paga la renta | Contra los niveles de abajo: mainnet desde 2.000 MB, testnet desde 11.050 MB | Cuando el nivel cambia o es rojo (ver abajo) |
| La pendiente de 24 horas y las horas hasta el rojo | El promedio de hoy contra el del ledger de hace un día (`getLedgers` guarda 7 días) | Nunca: es información. La de 3 horas engaña, porque el estado crece en sierra |

Los niveles. Testnet tiene uno solo, rojo a 11.050 MB (objetivo 13.000 MB), el 85 % del objetivo. El 25 de diciembre de 2026 iba por 8.442 MB y subía 9 MB por hora: a ese ritmo llega al rojo el 6 de enero de 2027 y quedan casi nueve días hasta el objetivo. Al ritmo del 22 de diciembre, 21 MB por hora, llega el 30 y quedan casi cuatro días. Los de mainnet (objetivo 3.000 MB):

- **Amarillo, 2.000 MB** (2/3 del objetivo): la renta deja el piso. Mirar la pendiente.
- **Naranja, 2.500 MB:** el sello ya cuesta ≈ 0,5 XLM. Pedir ya que suban el objetivo: en mainnet exige un SLP y una votación, de 13 a 17 días desde la propuesta.
- **Rojo, 2.850 MB** (95 %): quedan 150 MB, de 13 a 19 horas al ritmo más alto de la semana. Al cruzar el objetivo la renta se multiplica y el tope de comisión del pagador corta los sellos.

El rojo nunca pasa del 95 % del objetivo vigente: si la red baja el objetivo, el aviso baja con él. Los niveles están en `src/stellar/red-umbrales.json`, compartidos con la app (que decide con ellos antes de sellar, en `src/stellar/chequeo-red.ts`); si el objetivo sube de verdad, hay que revisarlos en el mismo cambio que la línea base (`scripts/lib/umbrales-red.test.mjs` frena si un rojo queda por debajo del 80 % de su objetivo).

**Cuándo falla la corrida** (y manda el correo), en tres líneas, para que el correo no se vuelva ruido:

- **Algo cambió, y se avisa una sola vez por cada cambio:** un parámetro de costo o el protocolo distinto de la línea base, **la primera vez que se ve ese estado de la red** (si la red cambia otra vez, avisa de nuevo y dice qué parámetros cambiaron desde el último aviso); o el nivel de alguna red respecto de la corrida anterior, hacia arriba o hacia abajo (ninguno → amarillo, amarillo → naranja, naranja → amarillo, amarillo → ninguno). **La excepción es el rojo, que falla en cada corrida.**
- **Recordatorio diario:** a las 12:07 UTC la corrida va con `--diario` y falla también si una red sigue en naranja (aunque no se haya movido), o si la línea base sigue vieja (aunque no haya cambiado nada). Puede caer poco después de un aviso, por ejemplo uno de las 11:43 y el recordatorio de las 12:07, a 24 minutos: se acepta.
- **No se pudo mirar** una red tras los reintentos: mainnet prueba `mainnet.sorobanrpc.com`, después `rpc.lightsail.network` y después `rpc.ankr.com` (de la lista de proveedores de la documentación de Stellar); testnet, solo el de la SDF.

El mismo nivel que antes (amarillo o naranja estables) pasa con código 0 y queda en la primera línea del log y en el nombre del paso, siempre con testnet primero («Nivel: testnet normal · mainnet amarillo (igual que antes)»). **Un cambio de parámetros avisa igual, una sola vez:** la primera corrida que ve un estado de la red distinto de la línea base falla (ese es el correo) y guarda su huella; las siguientes, con la misma huella, pasan y lo dicen en el nombre del paso («Nivel: testnet normal · mainnet normal · línea base vieja: testnet, contract_cost_params_cpu_instructions»); si la red vuelve a cambiar, la huella es otra y avisa de nuevo; y la corrida diaria de las 12:07 UTC sigue fallando mientras la base esté vieja, como recordatorio.

Lo que ya se avisó vive en la caché de Actions (clave rodante `vigilar-red-<corrida>`), en un archivo de una línea: el nivel de cada red y, por cada red con la línea base vieja, lo que se avisó: la huella del estado de la red (el sha256 de los 17 parámetros y el protocolo), la de la línea base contra la que se avisó y la de cada parámetro, para decir cuáles cambiaron entre un aviso y el siguiente. Se guarda aunque la corrida falle, y una red que no se pudo mirar o que no tiene línea base conserva lo de antes. Se olvida solo cuando la huella de la base cambia, es decir, cuando alguien commiteó una base nueva. Si la red coincide con la base una sola corrida (un RPC atrasado) o vuelve atrás de verdad, la entrada se queda: es inofensiva hasta la próxima base, y evita un segundo correo por el mismo estado. Sin caché, el nivel es «normal» y nada se avisó, y a mano, sin `--anterior`, cualquier nivel y cualquier cambio cuentan como nuevos. Códigos de salida: **0** sin novedades, **1** alarma, **2** no se pudo mirar o falta la línea base; los dos últimos hacen fallar la corrida.

**Cuando el cambio es legítimo** (la red cambió un parámetro y ya se entendió qué hace), se guarda lo de hoy como línea base y se commitea:

```bash
node scripts/vigilar-red.mjs                                    # qué cambió (también: pnpm check:red; --json para una línea de JSON)
node scripts/vigilar-red.mjs --actualizar-base [--red testnet]  # imprime el cambio contra la anterior y reescribe la línea base
git add scripts/vigilar-red.base.json && git commit
```

Mientras no se actualice, solo la corrida diaria sigue fallando; las demás pasan, porque el cambio ya se avisó. Cuando testnet se reinicia (habitualmente de 2 a 4 veces por año, con al menos dos semanas de aviso) casi todo cambia: se actualiza su línea base con `--actualizar-base --red testnet`. GitHub desactiva los workflows programados de un repositorio público tras 60 días sin actividad, y las corridas programadas pueden demorarse cuando la plataforma está cargada.

**Mainnet recibió esa recalibración el 4 de noviembre de 2026** (ledger 65.305.114, protocolo 29 todavía): los mismos nueve valores que testnet, ahora iguales en las dos redes; la línea base de mainnet la tomó ese día. Ninguno es de `draw`, y la simulación del `draw` en testnet da 28,6 millones de instrucciones, un 7 % del límite de 400 millones por transacción.

**El camino cuando mainnet cambie** es el que se siguió con testnet el 26 de octubre de 2026. Según la SDF (anuncio en el canal #announcements del Discord de Stellar Developers, 26 de octubre de 2026), fue una recalibración menor del costo de instrucciones de algunas funciones del host, sobre todo criptográficas, y mainnet la recibe en un par de semanas. En la cadena (ledger 5.402.084) cambiaron diez valores de `contract_cost_params_cpu_instructions`. El protocolo 30 llega a testnet el 3 de noviembre y a mainnet el 23, y con él cambia `protocol_version`; no es solo eso, ver el paso 2. Siempre igual:

1. Llega **un** correo de GitHub, la corrida «Vigilar la red de Stellar» fallida, con «PARÁMETROS CAMBIADOS» en el nombre del paso «Nivel: …» y, en la anotación, el comando que actualiza la base de esa red. El log muestra los tres primeros campos de cada parámetro y «y N más»; `node scripts/vigilar-red.mjs --red mainnet --json` muestra todo (cada campo con su nombre, el antes, el ahora y el ledger). Las corridas de media hora siguientes pasan y dicen «línea base vieja: mainnet, …»; la diaria de las 12:07 UTC lo recuerda con otro correo.
2. Entender qué cambió. En `contract_cost_params_cpu_instructions` y en `contract_cost_params_memory_bytes`, cada campo lleva el nombre de su tipo de costo (`cpu[10] verifyEd25519Sig.const_term`); los nombres están en `scripts/lib/tipos-de-costo.mjs`, los 86 del protocolo 29. Lo que importa es que no cambie ninguno de los que usa `draw` (`contracts/raffle/src/drand.rs`): `computeSha256Hash`, `bls12381HashToG1`, `bls12381Pairing`, `bls12381DecodeFp`, `bls12381EncodeFp` y las cuatro comprobaciones de puntos de G1 y G2 (`bls12381G1CheckPointOnCurve`, `bls12381G1CheckPointInSubgroup`, `bls12381G2CheckPointOnCurve` y `bls12381G2CheckPointInSubgroup`). El 26 de octubre cambiaron `verifyEd25519Sig`, `computeEd25519PubKey`, `int256Mul`, `int256Pow`, `int256Shift`, `bls12381G1Mul`, `bls12381G2Mul`, `bn254G1Mul` y `bn254G1ProjectiveToAffine`: ninguno es de `draw`. Si cambia alguno de los de `draw`, antes de aceptarlo hay que volver a medir lo que cuesta (sección «Costos medidos y proyección a mainnet»). Con el protocolo 30 hay que revisar además dos cosas: si trae ajustes de configuración nuevos (un id por encima de `MAX_SETTING_ID`, hoy 20, en `scripts/lib/vigilar-red.mjs`: hay que subir ese número para que el detector los lea) y si las listas de costo suman tipos (los nuevos salen con el número hasta regenerar la lista de nombres, con el comando que está en `tipos-de-costo.mjs`). El aviso de `protocol_version` no trae ledger: no es un ajuste de configuración.
3. Guardar lo de hoy de esa red como línea base y revisar el diff: tienen que estar solo los parámetros del aviso y ninguno más (y la fecha de `updated`).
4. Commitear solo `scripts/vigilar-red.base.json`, por ejemplo «La línea base del detector toma la recalibración de mainnet del …», y subirlo a `main`, con el ok que pide [operacion.md](operacion.md): el workflow programado solo lee `main`, así que hasta entonces el aviso sigue, el recordatorio diario incluido.
5. La corrida siguiente a la subida ya no ve diferencias: no avisa, no recuerda y se olvida lo avisado (cambió la huella de la base). Si la red cambia otra vez antes de actualizar la base, avisa de nuevo.

```bash
node scripts/vigilar-red.mjs --red mainnet --json              # paso 1: todo lo que cambió, sin cortar
node scripts/vigilar-red.mjs --actualizar-base --red mainnet   # paso 3: imprime el cambio y reescribe la línea base
git diff scripts/vigilar-red.base.json                         # solo los parámetros del aviso y la fecha
git add scripts/vigilar-red.base.json && git commit            # paso 4
```

**Lo que esto le puede hacer al contrato v3**, que no se cambia después de subido:

- **[CAP-57](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0057.md)**, en borrador. Tal como está escrito, una llamada que declara para leer una entrada que no existe falla. Toda apertura común del v3 lee la marca durable de su número, que no existe. Si avanza, quien arma la apertura declara esa llave como de escritura, y nada cambia en el contrato. Se mira antes de cada protocolo nuevo.
- **El tiempo de bloque** (`ledger_target_close_time_milliseconds`, en `scp_timing`). La vida de un evento se pide contando 2,5 segundos por bloque. Si baja, en los eventos abiertos con un plazo de más de una semana se estiran desde afuera el evento y sus tandas, los nuevos van con la cola más larga (§5.4 de la especificación), y se corrige `LEDGERS_POR_DIA` en `scripts/lib/renta.mjs`.
- **Las entradas congeladas** (`frozen_ledger_keys`). Si aparece la instancia o el código del v3, ninguna llamada entra, y se avisa en el sitio. Lo ya sorteado se comprueba igual.

**Latido.** Si el detector mismo calla (el cron se saltea o GitHub desactiva el workflow) no llega ningún correo: por eso el último paso de `vigilar-red.yml` hace `curl` a la dirección del secreto `HEALTHCHECK_URL`, también cuando la corrida falla; sin el secreto no hace nada.
En healthchecks.io el chequeo va con período de 30 minutos y gracia de 90, para que mande un correo si pasan 2 horas sin latido; el secreto se carga con `gh secret set HEALTHCHECK_URL --repo nema1502/tinkazo` (el chequeo lo crea quien dirige el proyecto).

## El contrato v3, medido

`contracts/raffle-v3` (`tinkazo-raffle-v3`, protocolo `tinkazo-v3`) sigue [protocolo-v3.md](protocolo-v3.md): eventos con tandas a pedido, la lista que solo crece, quienes ganaron afuera, suplentes, cierre y un azar propio en cada sorteo. Convive con el contrato v2, que no cambia. **Desde el 22 de diciembre de 2026 está en la red de prueba**, `CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW`, con una noche entera jugada ([La noche en la red de prueba](#la-noche-en-la-red-de-prueba)). En la red principal todavía no hay ninguno, y ninguna pantalla del sitio lo usa: los sorteos de Prueba siguen en el v2.

**El de ensayo, que ya no se usa.** El 21 de diciembre de 2026 se subió a la red de prueba uno con un código anterior al final, para probar la aplicación: `CA6XX3CDLAF7TISSTQ3CKKEE3RIPI46XOH7UJIZFWCRC5RHVNR56Y3GB`, con el sha256 `865953740ec6c19c91d4d4cda6209528697500e4e2e706e819045f2bd6f58866`. **No es oficial:** no está en la tabla de arriba ni en la de la especificación (§13.1), y nada de lo que se selló en él se comprueba como si lo fuera. En `src/stellar/deployments.json` llevaba `"ensayo": true`, y con esa marca la aplicación lo usaba solo con la página en localhost. Salió de la lista cuando el guion registró el de verdad.

**El kit.** El v3 se compila con soroban-sdk 30.1.0 y stellar-cli 30.1.0, los del protocolo 30 que corre la red principal desde el 23 de noviembre de 2026 (la documentación de Stellar pide Rust 1.91 o más, y el repositorio fija 1.98.1). Va en su propio espacio de trabajo, con su `Cargo.lock`: el de la raíz sigue con el kit 27 del contrato v2, que da el mismo `.wasm` que antes. Con el kit 30 el `.wasm` solo se arma con `stellar contract build` del CLI 30 o más nuevo: un `cargo build` para `wasm32v1-none` se frena en el kit. Ese `.wasm`, optimizado por el CLI, pesa 35.510 bytes (sha256 `25cd531c8d20533a738fa06a038496f91961cdeb55ad3b6291ff4a828d528687`, armado en Linux con el CLI 30.1.0, igual en dos máquinas aparte). **La huella que se despliega es otra, la del release:** `release.yml` lo arma con `--meta source_repo=github:nema1502/tinkazo`, que va adentro del `.wasm` y es lo que deja encontrar su atestación. Con esa opción son 35.559 bytes y el sha256 es `ecc47b4ace4ccba33fdfc103802e8a81110345ec8726186cf144fce103aa1e99`, también igual en las dos. Es la única que el guion acepta, está escrita en `scripts/lib/huella-v3.mjs`, y la CI la vuelve a sacar en cada pedido (`node scripts/comprobar-v3.mjs`). Cambia con cualquier cambio del código, también de los comentarios de tres barras de un tipo o de una función, que van adentro de la interfaz, y con la versión del kit, del CLI o de Rust. La CI lo arma en cada pedido, frena si pasa del tope de código de la red (131.072 bytes) y corre todas las pruebas del v3 con él.

**Dónde guarda.** El evento y sus tandas van en almacenamiento temporal, que paga la mitad de renta y se borra solo al vencer. Cada entrada de un evento vive al menos hasta la mayor entre `ends_at` y la hora de la última ronda, más `tail_days`, mientras los bloques tarden 2,5 segundos o más (hoy tardan 5) y sin pasar del máximo de la red. No todas vencen juntas: la vida solo se estira, y la última tanda puede vencer antes que su evento (§5.5). La marca de la clave durable va en persistente: archivada no se puede volver a crear, solo restaurar, así que la clave queda usada para siempre, y se lee con `durable_key_used`. El contador de salas va en la instancia. El porqué está en el comentario de arriba de `src/lib.rs`.

**La instancia y el código los estira `extend`**, como en la v2: no pide permiso y los lleva a 120 días cuando les quedan menos de 60, con la misma vara que los eventos (un bloque cada 2,5 segundos): 2.073.600 y 4.147.200 bloques. Con los bloques de hoy, de 5 segundos, el umbral son 120 días de verdad y lo pedido no entra en el máximo de la red, así que `extend` los lleva siempre a ese máximo, 3.110.400 bloques, unos 180 días. Lo único que cambia es que la renta se paga antes. Ninguna llamada de un evento lo hace, así que quien abre o sella nunca paga por sorpresa la renta del código, que es la partida cara. Como el contrato no se cambia nunca, alguien tiene que llamar a `extend` cada tanto: `pnpm check:renta` avisa cuando quedan menos de 60 días, y vigila la instancia y el código del v3 desde que la fila de su red en `src/stellar/deployments.json` los tenga (`"v3": { "contractId": …, "wasmSha256": … }`). Si igual vencen, la simulación de la llamada siguiente los restaura y esa llamada paga la restauración.

**Quién cierra** está en §5.5 de la especificación: hasta `ends_at`, quien organiza o un aparato. Después, cualquiera, pero una cuenta ajena recién media hora después de que nació el número de la última tanda (`CLOSE_GRACE`, 1.800 segundos), para que quien organiza pueda declarar sus ausencias. Quien cierra firma siempre, así que el aviso `closed` nombra a quien de verdad cerró. El cierre no lleva hora límite: dice cuántas tandas había, y uno viejo falla si después se selló otra. También lleva la hora de la apertura que cierra, así que no sirve para otra apertura de la misma clave.

**Los límites de la red principal**, leídos el 3 de diciembre de 2026 en el protocolo 30 (documentación de Stellar, «Resource Limits & Fees»): 400.000.000 instrucciones, 41.943.040 bytes de memoria, 400 entradas en la huella, 200 entradas y 132.096 bytes escritos, y 16.384 bytes de avisos y resultado por transacción. Una entrada temporal nace con al menos 17.280 bloques (un día; en la de prueba, 720), una persistente con 2.073.600 (120 días; en la de prueba, 120.960) y ninguna pasa de 3.110.400.

**Lo medido**, con el `.wasm` de `stellar contract build` en la máquina virtual de Soroban del entorno de pruebas del kit 30 y las vidas de la red principal (`test_cost.rs`, `peor_caso`). Las instrucciones son las de la llamada entera, con la verificación de la firma. La comisión es la estimación del kit, en stroops, con una renta por KB que el mismo kit fija por encima de la de la red: sirve para comparar, no como precio.

| Llamada | Instrucciones | % del límite | Memoria (bytes) | Escritos (bytes) | Avisos (bytes) | Devuelve (bytes) | Entrada mayor (bytes) | Comisión estimada |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `open` con la tanda 1: 5 aparatos, textos de 160 bytes, clave durable y 300 lugares | 2.843.920 | 0,7 % | 1.330.562 | 1.900 | 1.744 | 148 | 1.028 | 11.672.841 |
| `seal` de la tanda 64: graba la 63 con su firma (300 lugares, 424 afuera), 299 ausencias, nombres nuevos y 1.024 afuera justos | 46.689.025 | 11,7 % | 2.389.280 | 7.360 | 5.948 | 12 | 3.924 | 21.772.429 |
| El mismo `seal`, con la tanda 63 de lugares justos (300 que pueden salir) y la huella que más vueltas pide entre 64 | 125.581.253 | 31,4 % | 3.441.920 | 7.360 | 5.948 | 12 | 3.924 | 21.827.653 |
| Lo mismo, con su ronda escrita a 45 días: casi toda la comisión es renta de estirar las 64 tandas | 126.921.585 | 31,7 % | 3.747.596 | 7.360 | 5.952 | 12 | 3.924 | 1.381.946.433 |
| `seal` con 1.022 retiros | 10.469.600 | 2,6 % | 1.936.380 | 5.716 | 9.012 | 12 | 5.120 | 24.031.334 |
| `seal` con los avisos más grandes: 1.023 retiros que incluyen a los 300 elegidos, 300 ausencias, su ronda escrita, y graba la tanda anterior de 300 lugares | 49.627.122 | 12,4 % | 2.830.041 | 9.756 | 14.144 | 12 | 6.320 | 114.411.209 |
| `seal` de la tanda 64 con todo lo caro junto, y sale bien: graba la 63 de 150 y 150 lugares justos con la huella que más vueltas pide entre 64, 300 ausencias, 1.023 retiros, 1.024 afuera y su ronda a 45 días | 137.755.545 | 34,4 % | 4.379.060 | 12.648 | 14.144 | 12 | 9.212 | 1.442.018.937 |
| `seal` que graba la anterior con los lugares justos y trae 1.024 retiros (falla con `LimitExceeded`) | 117.897.117 | 29,5 % | 3.560.053 | 0 | 0 | 0 | 1.028 | 88.154 |
| `draw` con 300 lugares y 724 afuera (724 + 300 = 1.024) | 38.124.172 | 9,5 % | 1.958.913 | 2.840 | 2.720 | 2.412 | 2.708 | 12.472.527 |
| `draw` con los lugares justos: 300 lugares, 300 que pueden salir y 724 afuera, con la huella que más vueltas pide entre 64 (3.228 vueltas) | 111.384.763 | 27,8 % | 2.941.173 | 2.840 | 2.720 | 2.412 | 2.708 | 12.523.810 |
| `draw` con 300 lugares y 301 que pueden salir (2.212 vueltas) | 85.206.551 | 21,3 % | 2.595.733 | 2.840 | 2.720 | 2.412 | 2.708 | 12.505.485 |
| `close` con 1 premio y 299 suplentes, todos declarados ausentes, y 724 afuera | 1.673.170 | 0,4 % | 1.468.333 | 4.124 | 2.660 | 4 | 3.924 | 1.169.916 |
| `close` con 150 premios y 150 suplentes: el último premio y todos los suplentes ausentes, lo que más recorre | 3.454.269 | 0,9 % | 1.378.337 | 4.124 | 1.468 | 4 | 3.924 | 1.165.341 |
| `extend` con la instancia y el código por vencer: casi todo es la renta del código | 467.837 | 0,1 % | 1.243.964 | 0 | 0 | 4 | 0 | 22.012.068.438 |
| Una noche común: `open` con la tanda 1 (18 personas, 3 premios, 7 días de cola) | 2.740.337 | 0,7 % | 1.321.388 | 1.416 | 1.240 | 148 | 672 | 2.664.623 |
| Una noche común: `draw` de 3 premios | 27.850.468 | 7,0 % | 1.416.297 | 464 | 344 | 36 | 332 | 113.178 |
| Una noche común: `seal` de la tanda 2 | 2.624.912 | 0,7 % | 1.309.186 | 1.280 | 676 | 12 | 684 | 1.677.540 |

El `seal` de la tanda 64 toca **69 entradas** de las 400 que deja la huella: el evento, sus 64 tandas, la instancia, el código, la cuenta que firma y el nonce de su autorización. Escribe cuatro de ellas: el evento, la tanda 63, que queda grabada, la 64, que nace, y el nonce, que nace también. Las dos últimas de la lista son del permiso: si firma la misma cuenta que paga la transacción, esas dos no van y son 67. Una cuenta que es un contrato lleva, en lugar de la suya, las que lea para firmar. `test_cost.rs` las nombra una por una (`the_last_seal_touches_69_entries`).

**Qué dice.** Todo entra con margen. Lo más caro que se midió y que sale bien es un sello que junta todo: graba una tanda anterior con tantos que pueden salir como lugares, trae 300 ausencias y 1.023 retiros, y lleva su ronda a 45 días. Usa el 34,4 % de las instrucciones, y el 44,1 % con la peor huella que se encontró entre 100.000. Grabar esa misma tanda con `draw` cuesta el 27,8 %: ahí la cuenta de §7.2 junta los 300 lugares entre 300 posiciones y repite mucho (unas `K · H(K)` vueltas, con 300 unas 1.900 de promedio, y 3.228 en la peor huella de 64). El costo de grabar depende de cuántos pueden salir frente a los lugares, no de cuántos están afuera. Un sello que falla no cuesta más que eso, tampoco con la lista de retiros más larga que entra en una transacción (16.512): se rechaza sin recorrerla. **Los avisos más grandes son 14.144 bytes, 14.156 con lo que devuelve la llamada: el 86 % de los 16.384.** Es la razón por la que no se sube el tope de líneas afuera ni se aceptan ausencias de otras tandas: un sello que pasara de ahí se simularía bien y fallaría en la red. Ninguna llamada lee del disco más de lo que deja la red (200.000 bytes), y la prueba lo comprueba también. Los topes de §2 (300 lugares, 1.024 afuera y 64 tandas) se confirman como están (§15.4).

**Varias llamadas en una transacción.** Un contrato que abre o sella varios eventos juntos se topa con los avisos al abrir (una apertura llena publica y devuelve unos 1.900 bytes) y con el cómputo al sellar (unos 30 millones de instrucciones si graba la anterior). Con margen, son hasta **8 aperturas o 10 sellos por transacción**. Si se pasa, la red corta la transacción entera y no queda nada a medias.

**Lo que pesa en la comisión es la renta**, y la renta crece con la vida del evento: la cola (`tail_days`) y el margen de 2,5 segundos por bloque, que la duplica. Una cola de 7 días cuesta un cuarto de una de 30. La cifra de `extend` es casi toda renta del código, con la tarifa inflada del kit: lo que cuesta de verdad lo dice la simulación del día. Un sello con una ronda lejana al final de una noche estira la vida de todas las tandas del evento, no solo la suya: conviene abrir otro evento para eso. Y quien graba paga lo que crece la tanda por toda la vida que le queda, la haya pedido el sello o la haya estirado una cuenta ajena.

**Cuánto es en la red principal.** Una cuenta hecha a mano con sus tarifas de diciembre de 2026, con la renta en su piso, para una noche común con tandas de 3 premios. No está medida en la red principal. Abrir con la tanda 1 y grabarla cuesta unos 0,016 XLM con 7 días de cola, 0,009 con 3 y 0,006 con 1. Cada tanda que sigue, con su `draw`, unos 0,007 con 7 días. La marca de la clave durable va aparte, una sola vez por evento: unos 0,022 XLM.

La marca cuesta lo mismo con cualquier cola porque una entrada persistente nace con 120 días. Subir el contrato paga la renta de su código por 120 días, que sale de su tamaño: el número bueno es el de la simulación de ese día. Si el código llega a vencer, la llamada siguiente paga esa misma renta para restaurarlo, y quien la patrocina con un tope de comisión la rechaza: por eso `extend` se llama el mismo día que se despliega, en las dos redes, y se vigila (en la de prueba el código nace con 7 días).

Para medirlo de nuevo, desde `contracts/raffle-v3` y con stellar-cli 30:

```bash
stellar contract build
cargo test peor_caso -- --nocapture
```

La prueba lee `target/wasm32v1-none/release/tinkazo_raffle_v3.wasm` (u otro archivo, con `TINKAZO_V3_WASM`). Si no puede leerlo, falla en vez de medir solo el contrato nativo.

**Las pruebas, puestas a prueba.** El 21 de diciembre de 2026 se cambió el contrato a propósito, de a una cosa por vez, para ver qué cambios no hacían fallar a ninguna prueba. Una parte la arma `cargo-mutants` 27.1.0 y la otra suma lo que esa herramienta no hace: apagar una comprobación, borrar una línea, correr una constante, cambiar un error por otro y dar vuelta el orden de dos pasos. La prueba del peor caso (`test_cost.rs`) quedó afuera de la cuenta. Un cambio cuenta como notado si una prueba falla o si no termina nunca (18 de ellos).

| | `cargo-mutants` | Los otros | Total |
|---|---:|---:|---:|
| Cambios | 475 | 483 | 958 |
| No compilan | 33 | 38 | 71 |
| Los notaban las pruebas que había | 431 | 398 | 829 |
| No los notaba ninguna y no cambian nada | 6 | 22 | 28 |
| No los notaba ninguna y faltaba la prueba | 5 | 25 | 30 |

Eso fue antes de los últimos cambios del contrato, que van más abajo. Los 30 que faltaban caen ahora con las 17 pruebas de `src/test_mutantes.rs`. Ninguno era un error del contrato: eran cosas que hacía bien y que nadie comprobaba. Los más serios: que `draw` no grabe una tanda vieja que quedó viva de un evento anterior con la misma clave, que el sello de la tanda 3 grabe la 2 y no otra, que las líneas de una lista de más de 65.535 vuelvan bien del estado, y que un evento anunciado sin tandas nazca con toda su vida.

Los 28 que no cambian nada: 8 dan vuelta dos pasos que dan el mismo error o que no pueden fallar juntos; 5 tocan las banderas del primer byte de la firma, que `x < p` ya deja apagadas; 4 cambian el error de un caso al que no se llega, porque cada sello deja como mucho 1.024 líneas afuera y siempre tiene la anterior grabada; y los otros 11 dan el mismo resultado con otra cuenta (por ejemplo `|` por `^` entre banderas distintas, o un segundo menos en 60 días, que redondea a los mismos bloques).

**Otra vez, después de los últimos cambios** (el número durable, la apertura en el cierre, el programa siempre, el azar propio de cada sorteo y los 45 días), el mismo día. A mano, 41 cambios sobre las líneas nuevas: las pruebas notan los 41. Con `cargo-mutants`, 475 cambios: 32 no compilan, las pruebas notan 437 (17 porque no terminan nunca) y 6 no los nota ninguna porque no cambian nada, los mismos 6 de antes. En las dos cuentas quedaron afuera, por lentas, el peor caso, la elección pareja y las que corren sobre el `.wasm`.

**Las otras cuentas, con el contrato final.** Los números de esta sección son del `.wasm` de arriba.

- **24.000 eventos al azar** (378.822 pasos), con ocho semillas nuevas: el contrato da lo mismo que la referencia en cada paso, en el Rust nativo y en el `.wasm`, y el guion suelto rehace las 42.532 tandas grabadas con los mismos elegidos.
- **Las noches enteras, los casos y las firmas de verdad** corren también en los dos.
- **620 millones de sorteos** en 62 listas para ver si la elección es pareja, con la misma lista en dos eventos sumada a la batería: 115.026 comprobaciones, y la peor da 8 en 10 millones, lejos de lo que haría falta para desconfiar con esa cantidad (9 en mil millones). Dos defectos puestos a propósito se notan en las 62 listas.

**Los analizadores automáticos**, el mismo día y antes de esos cambios:

- **Scout 0.3.19**, el de la lista de seguridad de la documentación de Stellar, en la primera versión que anda con el kit 30: 63 avisos, ninguno verdadero. 48 son sumas, restas o cuentas de bits que podrían desbordar, y cada una tiene su tope antes (300 lugares, 1.024 líneas, 64 tandas, u128 para las horas), además de `overflow-checks` en el `.wasm`. Los demás son recorridos con tope (5 aparatos, 300 premios, 1.024 líneas), una lista en memoria que toma por estado, el `unwrap` de una tanda que la misma llamada acaba de leer, `extend_ttl` con el piso igual al destino (a propósito: así estira siempre), las ausencias, que sí se revisan, y cuatro funciones que sí publican su aviso.
- **`cargo audit`** en el v3: dos fallas publicadas (`crypto-bigint` 0.5.5 y `curve25519-dalek` 4.1.3) y dos paquetes sin mantenimiento (`chrono` y `paste`). Los traen las herramientas de prueba del kit y ninguno va adentro del `.wasm`. En el v2, seis fallas en paquetes que solo usan las pruebas o el armado, y nueve avisos de `heapless` 0.8.0, que sí va adentro: el kit usa de él solo el texto y la lista simple, y los avisos son de otras piezas o de tipos que no usa.
- **`cargo clippy -D warnings`**: limpio. Con las reglas más estrictas quedan avisos de estilo y las mismas cuentas con tope.

**El `.wasm` se arma igual.** El 21 de diciembre de 2026, dos corridas en máquinas distintas, una de ellas con las dependencias bajadas de cero y en otra carpeta, dieron el mismo sha256. Hacen falta las mismas versiones, Rust 1.98.1 y stellar-cli 30.1.0, porque el CLI escribe las dos adentro del archivo.

**El release.** `release.yml`, que corre solo con un tag, lleva además un trabajo aparte para el v3: lo arma con stellar-cli 30.1.0, corre sus pruebas con ese `.wasm`, lo firma con una atestación de GitHub y lo publica en su propio release (`<tag>_tinkazo-raffle-v3_cli30.1.0`) junto con su sha256. Antes frena si la etiqueta no es la de una versión (`vN.N.N`), si su commit no está en `main` o si no salió el archivo que está escrito en el repositorio. Después, `comprobar-v3` lo baja, comprueba su firma, lo rearma en otra máquina y otra carpeta, y compara las tres huellas. No toca lo del v2. Corrió con el tag `v0.3.0`, y ese es el archivo que está en la red de prueba. El v3 no pasa por el workflow de StellarExpert, que hoy fija la 28.1.0 y no puede armar el kit 30, así que mientras no la suban StellarExpert no lo va a mostrar con su código. La atestación se comprueba igual:

```bash
gh attestation verify tinkazo-raffle-v3.wasm --repo nema1502/tinkazo
```

**El prevuelo.** `pnpm preflight:mainnet` también arma el v3 y corre sus pruebas (`stellar contract build --locked` y `cargo test --locked` en su carpeta). Pide stellar-cli 30 o más nuevo: con uno anterior esa línea sale en rojo. Con `--first-room` comprueba además todo lo que pide su despliegue, y pide `--wasm`, `--sha256` y `--account`: sin la cuenta no se podrían mirar el saldo, el costo del día ni la dirección, y un LISTO no querría decir eso.

**Desplegarlo.** Con `scripts/deploy-v3.mjs`, siguiendo [Subir el contrato v3](#subir-el-contrato-v3). `scripts/deploy.sh` despliega solo el v2: frena un `.wasm` del v3 antes de llamar a la red. Se sube solo el archivo del release, tal cual: uno armado a mano tiene otra huella y no lleva atestación. La primera sala de cada red (10.001 en la principal y 100.001 en la de prueba, §5.1 de la especificación) no se puede mover después.

## Cómo desplegar

Esta parte es la del contrato v2. La del v3 está en [Subir el contrato v3](#subir-el-contrato-v3).

```bash
# Identidad de la CLI: se guarda en ~/.config/stellar/identity/ (fuera del repo)
stellar keys generate tinkazo-deployer --network testnet --fund

# Testnet, para probar: compila acá, despliega y registra la fila en esta tabla
scripts/deploy.sh testnet
```

En mainnet no se compila acá: se despliega el `.wasm` del release que arma GitHub Actions, tal cual. Otro compilador u otra máquina dan otro hash, y ese contrato ya no se puede verificar.

```bash
# 1. Un tag dispara .github/workflows/release.yml: pruebas, compilación, release y atestación
git tag v0.2.0 && git push origin v0.2.0

# 2. Bajar el .wasm del release (el nombre exacto del release sale en el resumen del workflow)
gh release download v0.2.0_tinkazo-raffle_cli28.1.0 --repo nema1502/tinkazo --pattern '*.wasm'
gh attestation verify tinkazo-raffle_v0.2.0.wasm --repo nema1502/tinkazo \
  --signer-repo stellar-expert/soroban-build-workflow

# Antes del paso 3, el prevuelo, que no gasta nada: corre las pruebas (unos 5 minutos, con un
# tope de 15 por corrida que, si se vence, dice que fue por tiempo), compara la huella del
# .wasm bajado, mira que la cuenta de despliegue exista y que lo que puede gastar (el saldo
# menos su reserva mínima) alcance la cifra de la simulación del día con un 10 % de margen, y
# termina con la orden de deploy.sh. Lleva las cuatro opciones: sin alguna, esa línea sale
# «ojo» en vez de verde. Si las pruebas ya se corrieron aparte ese día, --sin-pruebas las saltea.
pnpm preflight:mainnet -- --wasm tinkazo-raffle_v0.2.0.wasm --sha256 <sha256 del .wasm del release> \
  --account <G de la cuenta de despliegue> --necesario <XLM de la simulación del día>

# 3. Desplegarlo. En mainnet el script pide la identidad (no acepta tinkazo-deployer, que es
#    la de la red de prueba) y la huella del .wasm del release: si el archivo no la tiene,
#    corta antes de llamar a stellar. Tampoco despliega un .wasm sin atestación de GitHub,
#    y al final compara el hash de la red con el del archivo. Después, en el mismo commit,
#    la dirección y el sha256 del .wasm van a deployments.md y a src/stellar/deployments.json:
#    sin eso, la verificación no cree en el contrato nuevo.
stellar network add mainnet --rpc-url https://mainnet.sorobanrpc.com \
  --network-passphrase "Public Global Stellar Network ; September 2015"
# Primero con --ensayo: valida, compara la huella, consulta la atestación, la dirección de la
# identidad y el alias, e imprime la orden y la fila, sin desplegar ni escribir nada. No mira el
# saldo: la G que imprime tiene que ser la misma que se pasó al prevuelo con --account.
scripts/deploy.sh mainnet tinkazo-mainnet --wasm tinkazo-raffle_v0.2.0.wasm \
  --sha256 <sha256 del .wasm del release> --ensayo
scripts/deploy.sh mainnet tinkazo-mainnet --wasm tinkazo-raffle_v0.2.0.wasm \
  --sha256 <sha256 del .wasm del release>
```

**Si el despliegue se corta.** El error de la CLI queda a la vista. Si el script no llegó a imprimir `contrato: C…`, antes de volver a correrlo hay que mirar si el contrato se creó igual, de dos maneras: con `stellar contract alias show tinkazo-mainnet --network mainnet` y con las últimas operaciones de la cuenta de despliegue en Horizon o en stellar.expert (el script imprime los dos enlaces). Las dos hacen falta: la CLI guarda el alias recién cuando la transacción se confirmó, así que un corte mientras esperaba deja el contrato creado y sin alias. En mainnet el script se niega a desplegar si el alias ya apunta a un contrato, pero sin alias no tiene cómo saberlo. Si aparece un contrato recién creado, se retoma con `--id`. Si ya lo imprimió, el contrato existe: se retoma con `scripts/deploy.sh mainnet <identidad> --wasm … --sha256 … --id <C…>` (el script imprime esa orden completa), que lee el contrato, compara el `.wasm` de la red y escribe la fila sin desplegar otro. Nunca se vuelve a correr sin `--id`. Para que nadie lo haga con apuro, el script deja una marca en `.despliegue/<red>.en-curso` (ignorada por git) antes de desplegar y la borra recién al registrar la fila: mientras esté, se niega a desplegar sin `--id` (con Ctrl+C también imprime la pista). Si se comprobó que no se creó ningún contrato, se borra a mano. Una transacción que todavía no se confirmó no aparece en las operaciones: hay que buscar su hash y esperar unos minutos antes de dar por hecho que no entró.

La fila lleva la huella entera, y en mainnet el script imprime al final la entrada de `src/stellar/deployments.json` lista para pegar en lugar de `"mainnet": null`, con la misma huella: no se copia a mano. La guardia de la CI exige que la huella de la entrada sea, carácter por carácter, la de la fila de mainnet. El script también muestra qué versión de la CLI corre y descarta `STELLAR_RPC_URL`, `STELLAR_NETWORK_PASSPHRASE` y `STELLAR_NETWORK` de la consola, para que la red salga solo de `--network`.

Antes de agregar la entrada de mainnet a `src/stellar/deployments.json`, `node scripts/ensayo-entrada-oficial.mjs` la ensaya: pone una entrada inventada con la misma forma (la dirección de 32 bytes en cero), corre tipos, pruebas y build (en una carpeta temporal, sin pisar `dist/`) y deja la lista como estaba, también si falla o se corta. Los únicos rojos que acepta son los que se arreglan copiando al HTML los textos de `src/i18n-modo-oficial.ts`, y los lista con la página y la clave. Si una corrida se corta de golpe, la siguiente devuelve la lista al arrancar; `--restaurar` lo hace sin correr nada más. Una prueba da rojo si la dirección inventada llega a commitearse.

Si el despliegue reemplaza a otro contrato, el anterior pasa a `anteriores` en el mismo commit, con los dos topes que lo cierran (sin ellos, `oficiales.ts` no lo acepta, o no lo acepta por historial): `ultimoId` es `next_id − 1` y `ultimoLedger` es el `sealed_ledger` de ese sorteo. Los dos salen por simulación de solo lectura, sin firmar nada:

```bash
stellar contract invoke --id <C anterior> --network <red> --source-account <cualquiera> --send=no -- next_id
stellar contract invoke --id <C anterior> --network <red> --source-account <cualquiera> --send=no -- get_raffle --raffle_id <ultimoId>
```

y se cruza con Horizon: la transacción de ese `seal` está en `https://horizon-testnet.stellar.org/ledgers/<ultimoLedger>/transactions` (o `horizon.stellar.org` en mainnet) y su hora de cierre es el `sealed_at`. Hacerlo apenas se reemplaza el contrato: mientras no se cierre, cualquiera puede seguir sellando en él.

Antes, pasar las puertas del skill `deploy-stellar-mainnet` (historia 5.1).

## Subir el contrato v3

El v3 se despliega con `scripts/deploy-v3.mjs`, primero en la red de prueba y después en la principal. **No tiene vuelta atrás**: el contrato no se cambia, no tiene administrador, y su primera sala tampoco se puede cambiar. Si algo salió mal, lo único que queda es subir otro.

**La primera sala** es el número que recibe el primer evento, y se pasa con `--first-room`: **10001** en la red principal y **100001** en la de prueba. El guion no acepta otro número: si hiciera falta uno más alto, se cambia `PRIMERA_SALA` en `scripts/lib/despliegue-v3.mjs` y este párrafo, en un commit. Queda bien por encima del contrato v2 a propósito, porque el v2 no se puede apagar y sigue dando números a quien selle en él. Así, en la práctica, ningún número de sorteo se repite entre los dos. El 21 de diciembre de 2026 el v2 iba por el 26 en la principal y por el 1.571 en la de prueba.

**Hace falta tener**, en la máquina que despliega:

- `stellar` **30.1.0**, la misma versión con que se arma y se prueba el contrato. Con otra, el guion no sigue (`stellar --version`).
- `gh` con una sesión, para comprobar la firma del `.wasm`.
- La identidad de la cuenta que paga, creada con la herramienta de Stellar. El guion pide su nombre, nunca la llave.
- Saldo. Lo simulado el 22 de diciembre de 2026 con el archivo final, de 35.559 bytes:

| | Subir el código | Crear el contrato | Alargar la vida al máximo | Total | Saldo libre que pide el guion |
|---|---:|---:|---:|---:|---:|
| Red principal | 46,90 XLM | 0,04 XLM | 23,45 XLM | **70,39 XLM** | 77,43 XLM, conviene tener 80 |
| Red de prueba | 27,05 XLM | 0,02 XLM | 668,46 XLM | **695,54 XLM** | 765,09 XLM, conviene tener 800 |

El saldo libre es lo que queda por encima de la reserva de la cuenta. Si falta, el guion no manda nada.

Subir el código está simulado. Crear el contrato no se puede simular hasta que el código esté en la red, así que se simula uno del v2 y se cuenta el doble. Alargar la vida se calcula con lo que cuesta subirlo, por los días que faltan: el contrato nace con 120 días en la principal y con 7 en la de prueba, y el máximo es de 180 en las dos. Si el código ya está en la red, crear el contrato y alargar el código se simulan, y solo alargar la instancia queda estimado: la pantalla lo dice en cada renglón. El guion hace la cuenta de nuevo cada vez y pide un 10 % de más. Mantener vivos la instancia y el código cuesta unos 143 XLM por año en la principal, con lo que hoy sale alargarlos 60 días.

### 1. El release

Un tag arma el `.wasm`, lo prueba, lo firma y lo publica con su sha256 (`release.yml`, el trabajo del v3). El mismo tag vuelve a publicar el v2, que no se usa para esto.

```bash
git fetch origin main
git tag v0.3.0 origin/main && git push origin v0.3.0    # siempre origin/main, nunca lo que esté abierto en la carpeta
gh release download v0.3.0_tinkazo-raffle-v3_cli30.1.0 --repo nema1502/tinkazo --pattern 'tinkazo-raffle-v3.wasm*'
sha256sum tinkazo-raffle-v3.wasm    # ecc47b4ace4ccba33fdfc103802e8a81110345ec8726186cf144fce103aa1e99
```

La huella se compara con la escrita acá, no con la del mismo release, que siempre coincide con su archivo. Se espera a que el trabajo `comprobar-v3` de esa corrida quede en verde: es otra máquina que rearmó el archivo y sacó el mismo.

### 2. La red de prueba

Va el mismo `.wasm` que después va a la principal, con las mismas exigencias: el archivo escrito en el repositorio, firmado por GitHub en el release de una versión, desde un commit que esté en `main`. Uno armado a mano no se sube tampoco acá.

```bash
# Primero el ensayo: comprueba todo, muestra la pantalla y para. No manda ni escribe nada.
node scripts/deploy-v3.mjs testnet --wasm tinkazo-raffle-v3.wasm --sha256 <huella del release> --first-room 100001 --ensayo
# Y después, de verdad: la misma orden sin --ensayo.
node scripts/deploy-v3.mjs testnet --wasm tinkazo-raffle-v3.wasm --sha256 <huella del release> --first-room 100001
```

**Antes de sacar `--ensayo` se lee la pantalla**: que la red, la cuenta, la huella y la primera sala sean las que se quieren, cuánto cuesta y cuánto saldo queda. Si hay un renglón en `mal`, el guion no manda nada. Un `ojo` se lee y se decide.

**Después** quedan escritos tres archivos, que van en el mismo commit: `docs/deployments.md` (la fila), la especificación ([docs/protocolo-v3.md](protocolo-v3.md), §13.1, de donde saca el contrato quien comprueba sin Tinkazo) y `src/stellar/deployments.json` (`"v3": { "contractId", "wasmSha256", "firstRoom", "creation" }`). `creation` es la transacción que creó el contrato: su hash, su bloque y su sobre entero, porque los servidores de la red la guardan poco más de un año. El sobre queda en el repositorio y no baja con el sitio: el armado lo saca (`src/stellar/lista-en-el-build.ts`). Una prueba falla si a uno de los tres le falta algo de lo que dicen los otros. En la red de prueba, el contrato de ensayo sale de la lista en ese mismo paso, porque el nuevo ocupa su lugar: no se borra a mano antes. Se mira:

```bash
git diff docs/deployments.md docs/protocolo-v3.md src/stellar/deployments.json   # solo lo de esa red
pnpm check:renta --red testnet                              # la instancia y el código del v3, en verde
stellar contract info build --id <C del v3> --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015"  # el commit y la corrida que lo armaron
```

Y se juega una noche entera con `node scripts/noche-v3.mjs`, que tiene que dar verde antes de pasar a la principal ([La noche en la red de prueba](#la-noche-en-la-red-de-prueba)).

### 3. La red principal

Solo se sube el mismo `.wasm` que ya corre en la red de prueba: el guion compara su huella con la del v3 de esa red en `src/stellar/deployments.json`, y sin esa entrada no sigue. Por eso el commit del paso anterior va antes. Además le pregunta a la red de prueba si ese contrato sigue vivo y corre ese código. Esa red se reinicia cada tanto y borra todo: si pasó, hay que volver a subirlo y probarlo ahí.

```bash
# El prevuelo no gasta nada: arma el contrato, corre las pruebas y comprueba lo mismo que el despliegue.
pnpm preflight:mainnet -- --first-room 10001 --wasm tinkazo-raffle-v3.wasm --sha256 <huella del release> \
  --account <G de la cuenta que despliega>
node scripts/deploy-v3.mjs mainnet <identidad> --wasm tinkazo-raffle-v3.wasm --sha256 <huella del release> --first-room 10001 --ensayo
node scripts/deploy-v3.mjs mainnet <identidad> --wasm tinkazo-raffle-v3.wasm --sha256 <huella del release> --first-room 10001
```

La cuenta que muestra el ensayo tiene que ser la misma que se pasó al prevuelo. Después se mira lo mismo que en la de prueba, con `--red mainnet`, y se hace el commit de los tres archivos. Desde ese commit, la vigilancia diaria avisa cuando a la instancia o al código del v3 les quedan menos de 60 días. También desde ese commit, `pnpm metricas:costos` sale con error en la red principal hasta que ese guion sepa leer el v3, y los totales de `scripts/metricas-cadena.mjs` igual: contar sin esos sorteos daría un archivo incompleto que parece entero. No frena el despliegue ni el sitio.

### Qué hace, en orden

1. Lee el archivo una sola vez y lo copia a una carpeta temporal propia. A esa copia se le mira la firma y es la que se sube: si el archivo que se pasó cambia en el medio, no cambia nada, y si cambia la copia, frena.
2. Comprueba todo. Frena, sin mandar nada, si falla cualquiera de estas: la huella del archivo contra la de `--sha256`, que sea el contrato v3, la versión de la herramienta, que sea el archivo escrito en `scripts/lib/huella-v3.mjs`, su firma de GitHub (de este archivo, de este repositorio, del flujo del release tal como estaba en ese commit, con la etiqueta exacta de una versión y desde un commit que esté en `main`), que sea el mismo `.wasm` que corre en la red de prueba (en la principal), que se pueda escribir el registro y no haya ya un v3 en esa red, salvo el de ensayo, que el RPC sea el de esa red y corra el protocolo 30, que la primera sala sea la de esa red y quede por lo menos 5.000 números por encima del `next_id` del v2, que no haya otro despliegue a medias, y el saldo.
3. Sube el código y comprueba que los bytes que quedaron en la red den la huella del archivo. Recién ahí simula la creación con la primera sala y crea el contrato.
4. Comprueba contra la red que el contrato corra su propio código, con esa huella. Desde el protocolo 28 un contrato puede usar el código que diga otro, que lo puede cambiar cuando quiera ([CAP-85](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0085.md)): uno así no se registra. Comprueba también que `next_room` sea la primera sala.
5. Llama a `extend` y muestra hasta cuándo viven la instancia y el código.
6. Busca entre las transacciones de la cuenta la que creó el contrato, y comprueba en ella la primera sala que recibió.
7. Escribe la fila, la tabla de la especificación y la entrada, sin tocar el contrato vigente ni los anteriores.

La dirección se sabe antes de crear nada: sale de la cuenta, de la huella y de la primera sala. Por eso repetir la misma orden no puede crear dos contratos. La red va escrita entera en cada orden (el RPC de `deployments.json` y su frase), sin depender de lo que tenga guardado la máquina.

### Si se corta

Mientras trabaja, el guion deja una marca en `.despliegue/<red>-v3.en-curso` (ignorada por git), y la borra al registrar. Si se corta, dice cuál es el contrato y la orden para retomarlo. Con la marca puesta no empieza otro, tampoco desde otra terminal a la vez.

- **Si el contrato ya está en la red**, se retoma con la misma orden y `--id <C...>`. No sube ni crea nada: comprueba, alarga la vida y registra. Solo acepta el contrato que sale de esa misma cuenta, ese `.wasm` y esa primera sala, y la primera sala la lee de la transacción que lo creó: si no la encuentra, o si dice otra, no registra. Si la marca que hay es de otro despliegue, no la borra y avisa.
- **Si no está**, se esperan unos minutos, porque una transacción puede tardar en aparecer. Si se comprobó que no entró, se borra la marca y se empieza de nuevo. El código que ya se subió no se vuelve a pagar.

### El ensayo en una red propia

`scripts/ensayo-v3.mjs` arma una red de Stellar entera en un contenedor (la imagen oficial, fijada por su huella, con el protocolo 30 y los límites de la red de prueba), sube con `scripts/deploy-v3.mjs` el archivo firmado del release y hace todo con transacciones reales y números de drand de verdad. No habla con la red de prueba ni con la principal, y lo que escribe el despliegue queda en una copia que se tira. Lo corre `.github/workflows/ensayo-v3.yml`, a mano (`gh workflow run ensayo-v3.yml`) y en los pedidos que tocan el contrato, su referencia o estos guiones. Son cuatro partes a la vez, unos 11 minutos en total:

- **`hoy`**: el despliegue, once noches con la hora de verdad, diez cosas que salen mal en la vida real, y cuánto cuesta y tarda cada paso.
- **`archivos`**: las 14 noches enteras, cada llamada en un bloque de la hora exacta de su archivo, también las que duran días. La hora de los bloques la pone el ensayo (`reloj.c`), y los números son los que drand publicó a esa hora. La mitad de los bloques cierra a los 500 milisegundos o más.
- **`durable`**: la marca de una clave durable, vencida en el estado y ya pasada al archivo de la red. En las dos, el contrato no deja abrir otra vez.
- **`al-reves`**: con el archivo, un ganador, un paso o un aviso cambiado, y con la red apagada, el ensayo tiene que dar rojo.

Al terminar cada noche se leen de la red los avisos y los sobres, y se rehace todo con la referencia y con `scripts/rehacer-v3.mjs`. El resumen de la corrida trae las tablas, y cada parte deja un archivo con los números de cada transacción.

**Qué no prueba:** el alquiler de la red principal (la tarifa depende de qué tan lleno está el estado, y acá está vacío: se comparan las instrucciones, las entradas y los bytes), la congestión, varios validadores, los servidores públicos ni las billeteras. Para cambiar la hora y saltar bloques se usan dos cosas que una red pública no tiene, y para sacar la marca del estado en minutos se acorta la vida de las entradas en esa red sola. No reemplaza el paso de la red de prueba, que el guion exige para la principal.

### La noche en la red de prueba

`scripts/noche-v3.mjs` juega una noche entera en la red de prueba pública, contra el contrato de `src/stellar/deployments.json`, con ocho cuentas nuevas y los números de drand de verdad. Las llamadas las arma, las manda y las espera la misma aplicación (`src/evento-v3`), por los servidores públicos. Tarda unos cuatro minutos.

```bash
node scripts/noche-v3.mjs --salida noche     # el resumen, los números y el recibo, en esa carpeta
```

La red no se elige: si el RPC o el historial contestan que son de otra, o el contrato corre otro código, para antes de crear una cuenta. Las llaves viven solo en la memoria de la corrida, y con `--guardar` van a una carpeta que tiene que estar afuera de cualquier repositorio.

**La del 22 de diciembre de 2026**, la sala 100.008, del evento `5ef91a77e81717c5a4dfb89842043d7379d929441914bbcf870a3ffcb7409286`. Abrió con 60 personas, y se sumaron 8 y después 4. En la tanda 1 quien salió no estaba, y el premio pasó a su suplente. La 2 fue de tres premios, con una línea retirada. La 3, del premio mayor, la selló el otro aparato de quien organiza. Los costos van en XLM, y al lado está lo que cobró la red propia por el mismo paso, con los mismos 7 días de cola:

| Paso | Costó | De eso, renta | Red propia | Instrucciones | Bytes escritos | Entradas | Del toque a saberlo | Transacción |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Abrir con la tanda 1 | 0,0617 | 0,0603 | 0,0146 | 2.961.835 | 1.368 | 5 | 7,2 s | [`96c4616b…`](https://stellar.expert/explorer/testnet/tx/96c4616b5b5a98edc67166e72340a7cf2fb0ab86f5cd41688286ff1b6ac42b87) |
| Grabar la tanda 1 | 0,0043 | 0,0030 | 0,0020 | 28.025.931 | 456 | 4 | 5,8 s | [`73251190…`](https://stellar.expert/explorer/testnet/tx/732511901ee702c694e5781c09a6db288b95f7065d48da8de86d016c02ce9ddb) |
| Sellar la tanda 2 | 0,0213 | 0,0202 | 0,0054 | 2.882.355 | 1.232 | 5 | 5,4 s | [`f0be8758…`](https://stellar.expert/explorer/testnet/tx/f0be8758cbc56309e82fb516b62679d9d9a3683db31f1b4cc76c682fee46adde) |
| Sellar la tanda 3, que graba la 2 | 0,0265 | 0,0243 | sin medir igual | 30.327.674 | 1.724 | 6 | 7,0 s | [`370994f6…`](https://stellar.expert/explorer/testnet/tx/370994f6f8a884ca9a34bee50ff0efeb2e6a77fc440aff60ab572a865251864e) |
| Grabar la tanda 3, con una cuenta cualquiera | 0,0039 | 0,0026 | 0,0019 | 28.012.348 | 448 | 4 | 10,0 s | [`34dedd94…`](https://stellar.expert/explorer/testnet/tx/34dedd9413582e07ce3e549ded0ad255f88f7145eaae1eebc73d265421608108) |
| Cerrar | 0,0005 | 0 | 0,0005 | 773.659 | 848 | 3 | 5,3 s | [`20584be7…`](https://stellar.expert/explorer/testnet/tx/20584be7c049578f31caa1cbe4d70f496994b5c0df942afe6c6c09c79d368938) |

La noche entera costó 0,1182 XLM de prueba, sin contar lo que se mandó para que falle. **Lo que no es renta da lo mismo que en la red propia:** las instrucciones, los bytes y las entradas. La renta salió unas 4,6 veces más cara al abrir, porque ese día el estado de la red de prueba estaba en 7.250 de 9.000 MB, y la tarifa sube con lo llena que está.

**En la red principal la tarifa está en su piso** (1.670 de 3.000 MB esa misma hora), como en la red propia. Lo que cobró la red propia da la misma cuenta que la hecha a mano más arriba: abrir y grabar, 0,0166 contra 0,016 XLM, y cada tanda que sigue, cerca de 0,0075 contra 0,007. Una noche como esta saldría unos 0,03 XLM. Es una estimación: en la red principal todavía no se jugó ninguna.

**Lo que tiene que fallar.** Cada cosa se simuló y además se mandó. Entró en un bloque, falló con su error, y lo que la red guarda del evento quedó igual byte por byte, también hasta cuándo vive:

| Qué | Error | Transacción |
|---|---|---|
| Grabar antes de que nazca el número | `RoundNotReady` | [`77756b5c…`](https://stellar.expert/explorer/testnet/tx/77756b5c8501f655e99cf594ab68b034fb232712b38837a053638411673e1f57) |
| Grabar con la firma de otra ronda | `InvalidSignature` | [`0fd0580c…`](https://stellar.expert/explorer/testnet/tx/0fd0580c1ac4fc5175df5673bbeaf75994e5acfc6a94e535e8dc242930035a78) |
| Grabar con un bit de la firma cambiado | `InvalidSignature` | [`0b62b3f2…`](https://stellar.expert/explorer/testnet/tx/0b62b3f2c8554ec8e09f3ae81b2308bc7c7dec1136060f4f7fcb1bfe021ccb6d) |
| Sellar y cerrar con una cuenta que no es del evento | `NotOperator` | [`32156f5a…`](https://stellar.expert/explorer/testnet/tx/32156f5a2eb1f9da9e88558a7752483eda289a7afa43264b827948b439583a3a) y [`c654a8ab…`](https://stellar.expert/explorer/testnet/tx/c654a8ab45ef86c70b652ec503abfc04c04cc86148d2990b3fa857bb62030522) |
| Sellar otra vez la misma tanda | `WrongBatch` | [`3f031370…`](https://stellar.expert/explorer/testnet/tx/3f03137092df359a2804974580e249aaa753f75ca5470292d746eb051357f382) |
| Sellar y cerrar después del cierre | `EventClosed` | [`2483b846…`](https://stellar.expert/explorer/testnet/tx/2483b8460220f40b2e441e6815e5c700ce832aa02ee75e19888c119b57457091) y [`d76f1038…`](https://stellar.expert/explorer/testnet/tx/d76f10385ff4470251d515b98b24305211541b82a7bc22fc2cd58efa7cbabd3a) |

Pedido a la aplicación, lo mismo se frena solo y no sale ninguna transacción: con una cuenta ajena, desde un aparato que no vio la tanda 2 y desde uno que no vio el cierre.

**La clave durable.** Otro evento se abrió con ella ([`5ee6e6b6…`](https://stellar.expert/explorer/testnet/tx/5ee6e6b6db1860536bf514845c0420703c5ecb259512a16dc08af1c5a060cf33)), se grabó y se cerró ([`ee49a39e…`](https://stellar.expert/explorer/testnet/tx/ee49a39e64b0062ef8445e787fddd373339255de91647a8f166826a38753deb9)), y abrirlo otra vez da `EventExists` ([`5ca4f86b…`](https://stellar.expert/explorer/testnet/tx/5ca4f86b09f93c28fe5f8606601592d9830c47a5643831763803935f1401f77f)).

**El recibo** se armó con lo que contestó la red, pasó por un enlace y dio verde. Con una cosa cambiada por vez (un nombre, el orden de la lista, una sal, una etiqueta, la firma, un sobre, la sala, la clave, una tanda menos y el cierre borrado, entre otras) dio rojo las once veces, cada una por su motivo. Ese recibo quedó en `scripts/lib/noche-v3/recibo-de-una-noche.json`, y una prueba lo revisa en cada cambio, sin la red.

Al terminar, el evento se rehace desde la red con la referencia y con `scripts/rehacer-v3.mjs`, como en la red propia. **Qué no prueba:** una sala con mucha gente a la vez, la aplicación en un navegador ni las billeteras.

## Verificar la compilación

Lo que se puede comprobar es que el `.wasm` que corre en la red salió de un commit público de este repositorio, compilado por GitHub Actions. No dice que el código sea correcto: para eso está el código.

1. **stellar.expert.** La página del contrato muestra «Source code» con el enlace al repositorio y al commit; su API, `https://api.stellar.expert/explorer/public/contract/<C…>`, devuelve `"validation": {"status": "verified", …}`. Lo marca el servicio de StellarExpert, que solo acepta lo compilado por `stellar-expert/soroban-build-workflow`: por eso el release usa ese workflow. La marca va por el hash del `.wasm`, así que vale en testnet y en mainnet para cualquier contrato con esos mismos bytes.
2. **Stellar Lab.** El explorador de contratos de [lab.stellar.org](https://lab.stellar.org) muestra «Verified Build» cuando la atestación de GitHub ([SEP-55](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0055.md)) coincide con el hash y con el repositorio que declara el contrato. No depende de stellar.expert.
3. **stellar-cli.** `stellar contract info build --contract-id <C…> --network mainnet` baja el `.wasm` de la red, lee `source_repo` y busca la atestación: muestra el repositorio, el commit, el workflow y la corrida. Con el archivo: `gh attestation verify <archivo.wasm> --repo nema1502/tinkazo --signer-repo stellar-expert/soroban-build-workflow`.
4. **Recompilarlo.** El `.wasm` guarda con qué se compiló (`stellar contract info meta --wasm <archivo>`: `rsver`, `cliver`). En Linux x86_64, con Rust 1.98.1 (lo fija `rust-toolchain.toml`) y stellar-cli 28.1.0:

```bash
git checkout <commit del release>
stellar contract build --optimize --package tinkazo-raffle --out-dir recompilado \
  --meta source_repo=github:nema1502/tinkazo
sha256sum recompilado/tinkazo_raffle.wasm      # el mismo que el del release
stellar contract fetch --id <C…> --network mainnet --out-file red.wasm
sha256sum red.wasm                              # y el mismo que el de la red
```

**El v3** sale con otra orden, también en Linux x86_64 y con Rust 1.98.1, y con stellar-cli **30.1.0**:

```bash
git checkout <commit del release>
node scripts/comprobar-v3.mjs tinkazo-raffle-v3.wasm     # lo rearma y lo compara con el del release y con el escrito
# o a mano:
cd contracts/raffle-v3 && stellar contract build --locked --meta source_repo=github:nema1502/tinkazo
sha256sum target/wasm32v1-none/release/tinkazo_raffle_v3.wasm
stellar contract fetch --id <C del v3> --network mainnet --out-file red.wasm && sha256sum red.wasm
```

El workflow hace esa recompilación en otra máquina en cada release y falla si el hash no coincide. También sube al release el archivo de fuentes con su sha256 (`stellar contract build archive`), el dato que pide [SEP-58](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0058.md) para que un verificador independiente lo recompile. El `.wasm` no lleva los campos de SEP-58 (`bldimg`, `bldopt`, `source_sha256`): el workflow de StellarExpert compila sin contenedor y no deja agregar metadatos propios. SEP-58 admite que esos datos vivan fuera del contrato, en un registro.

### Si StellarExpert no lo marca

Ese servicio es de StellarExpert y no depende de nosotros: entre fines de julio y el 13 de octubre de 2026 no verificó contratos ([soroban-build-workflow#9](https://github.com/stellar-expert/soroban-build-workflow/issues/9)). Si una hora después del release el contrato sigue sin marcar:

1. En la corrida, el paso «Respuesta de StellarExpert» del job «Comprobar el release» dice qué respondió: `{"ok":1}` es que lo recibió.
2. Reenviar el aviso con el workflow «Reenviar el aviso de verificación». Manda el mismo pedido, sin compilar ni crear otro release. Conviene repetirlo después de desplegar en mainnet, con el `.wasm` ya en la red. El commit, la corrida y el hash no tienen valor por defecto, porque son los de un release en particular; para el `v0.2.0`:

   ```bash
   gh workflow run reenviar-verificacion.yml \
     -f commit="$(git rev-list -n 1 v0.2.0)" \
     -f corrida="$(gh run list --workflow release.yml --json databaseId,headBranch --jq '.[] | select(.headBranch=="v0.2.0") | .databaseId')" \
     -f hash="$(sha256sum tinkazo-raffle_v0.2.0.wasm | cut -d' ' -f1)"
   ```
3. Si aun así no lo marca, escribir en `stellar-expert/soroban-build-workflow` con el hash, el commit y la corrida.

Mientras tanto la prueba sigue en pie: la atestación (caminos 2 y 3) y la recompilación (camino 4) no dependen de stellar.expert.

## Redes

| Red | RPC | Passphrase | Protocolo (2026-11-11) | TTL mínimo persistente |
|---|---|---|---|---|
| testnet | `https://soroban-testnet.stellar.org` | `Test SDF Network ; September 2015` | 30 | 7 días |
| mainnet | `https://mainnet.sorobanrpc.com` (o un [proveedor](https://developers.stellar.org/docs/data/apis/rpc/providers)) | `Public Global Stellar Network ; September 2015` | 29 (el 30 se vota el 23 de noviembre) | 120 días |

Testnet se reinicia habitualmente de 2 a 4 veces por año, con al menos dos semanas de aviso: los sorteos de prueba desaparecen y hay que redesplegar.
