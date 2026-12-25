# Los números de la cadena

Cuántos sorteos se hicieron con Tinkazo, contados desde la cadena y no desde un contador que haya que creerle. Cualquiera puede recalcularlos con un script y le da lo mismo.

Los totales de cada red están en `totales-<red>.json` (hoy `totales-testnet.json`; `totales-mainnet.json` aparece cuando haya contrato en mainnet). No traen cuentas, listas ni nombres: cuántos, nunca quiénes.

## Qué se cuenta

| Número | Qué es en la cadena |
|---|---|
| Sorteos sellados | Un evento `sealed` del contrato: una llamada a `seal` que salió bien |
| Sellos a través de otro contrato | Esos mismos sellos, cuando el `seal` del sorteo salió de adentro de la llamada a otro contrato (el de premios sella sus listas así). Son válidos y cuentan como sorteo sellado; `sellosAnidados` dice cuántos y en la salida se nombran los contratos |
| Sorteos registrados | Un evento `drawn`: una llamada a `draw` que salió bien. El contrato verificó la firma BLS de drand y guardó los ganadores. Es la comprobación en cadena de cada sorteo |
| Organizadores distintos | Cuentas que firmaron al menos un `seal` (o el contrato que selló llamando al sorteo desde adentro) |
| Organizadores que vuelven | Cuentas con sellos en dos o más días distintos, o en dos o más semanas (la semana va de lunes a domingo, UTC) |
| Lugares en listas | La suma de `count` de los sellos. **No son personas únicas**: la misma persona está en muchas listas |
| Cierres sin sortear | Listas selladas que no tienen registro una hora después de sellarse |
| Ganadores | La suma de los ganadores de los sorteos registrados |
| Por marca | Sellos cuyo texto empieza con `#fila`, con `#premios=N`, o sin marca |
| Tiempo hasta el primer sorteo | Desde el primer sello de una cuenta hasta su primer registro (mediana, percentil 90 y máximo) |
| Listas repetidas | La misma huella de lista sellada más de una vez |
| Transacciones y comisión | Cada `seal` y cada `draw` es una transacción; la comisión cobrada por la red está en stroops (10 000 000 stroops = 1 XLM). `patrocinadas` son las que pagó otra cuenta (Pollar) |

Los días, semanas y meses son UTC y salen de la hora en que cerró el ledger de la transacción. Un registro cuenta en el día en que se registró, no en el que se selló.

Un sello puede llegar de dos maneras, y las dos son válidas:

- **Directo**: la transacción invoca el `seal` del contrato del sorteo. Se comprueba el sobre contra el evento (organizador, huella de la lista y cantidad tienen que decir lo mismo), y de ahí sale el texto de la marca (`#fila`, `#premios=N`).
- **A través de otro contrato**: el contrato del sorteo emitió el `sealed` adentro de la llamada a otro contrato, como hace el de premios cuando sella sus listas. El sobre no trae los argumentos del `seal` del sorteo, pero sí el contrato que la transacción invocó; el `seal` exige la firma del organizador, así que el sello es de ese contrato cuando el organizador del evento **es** el contrato invocado. Se cuenta marcado (`selloViaContrato`) y en `sellosAnidados`. El texto de la marca no viaja en esas transacciones: cuenta como sin marca.

Lo que no coincide de ninguna de las dos maneras sigue siendo un problema, y el script sale con error.

**No están acá** las aperturas de la página de comprobación, ni los videos, ni los clics: no pasan por la cadena. Esas viven en el contador y se publican aparte.

## Cómo leer los números: tres vistas

Testnet es el ensayo: cualquiera puede sellar en el contrato, y los auditores y las pruebas lo hacen todo el tiempo con una cuenta nueva cada vez. Por eso cada archivo trae tres vistas:

- `todas`: todo lo que hay en la cadena.
- `sinInternas`: sin las cuentas de `docs/cuentas-internas.json` (la de despliegue, las del equipo; solo direcciones con la etiqueta «interna», sin nombres de personas).
- `sinInternasNiEjemplo`: además, sin los sellos de la lista de ejemplo del sitio (la de `src/ejemplo.ts` y la de antes, que es la de `docs/vectors.json`). Es lo que sellan las pruebas, y como usan una cuenta nueva por corrida no se pueden descontar por cuenta. **Es una cota de arriba del uso real, no su medida**: quedan pruebas manuales con otras listas.

Con esto, las cuentas internas que faltan se agregan a `docs/cuentas-internas.json` en el commit en que se las reconoce, y los números se recalculan hacia atrás. El archivo también cuenta aparte lo descontado (`cuentasInternas`, `listasDeEjemplo`), para que se vea cuánto es.

Lo que pesa ante quien financia son los números de mainnet, que son los que no tienen ensayo mezclado. Los de testnet son la historia.

## Cómo recalcularlos

```bash
pnpm install
node scripts/metricas-cadena.mjs --red testnet --hasta-ledger LEDGER_DE_CORTE --crudos RUTA_CRUDOS --totales /tmp/mis-totales.json
cmp /tmp/mis-totales.json docs/metricas/totales-testnet.json     # comparar los totales
```

`corte.ledger` dice dónde cortó el archivo. Sin `--hasta-ledger` corta en el último ledger cerrado. `--crudos RUTA_CRUDOS` aporta los eventos y transacciones guardados de corridas anteriores, y `--desde-crudos RUTA_CRUDOS` recalcula sin red. En Actions, el flujo Metricas de la cadena hace lo mismo a mano (`workflow_dispatch`). La salida guarda `datosDesde` y avisa qué fuentes se usaron.

De dónde sale cada dato, para no creerle a un solo servidor:

1. **Eventos**: se mezclan tres fuentes. El índice de eventos de StellarExpert aporta el historial, los crudos de `--crudos` conservan lo que ya se consultó y el RPC de Stellar aporta los eventos recientes, de unos 7 días. Las copias del mismo evento se unen una sola vez.
2. **Transacciones**: cada evento se confronta con su transacción en Horizon, por el identificador del evento o por el hash cuando viene del RPC. De la transacción se decodifica el sobre (`envelope_xdr`): organizador, huella de la lista, cantidad, texto, hora de cierre y quién pagó la comisión.
3. **Comprobaciones que el script hace solo** (sale con error si alguna falla):
   - los números de sorteo de cada contrato van de 1 a N, sin huecos ni repetidos;
   - N coincide con `next_id - 1` que el contrato lleva en su instancia (leído del RPC);
   - cada evento tiene su transacción y los dos dicen lo mismo: la llamada directa al `seal` del sorteo con sus argumentos, o —cuando el sello llegó por otro contrato— el contrato invocado igual al organizador del evento;
   - en la ventana de 7 días, el RPC y el índice se cruzan. Si el RPC tiene eventos que todavía no aparecen en el índice, se informa sin fallar. Si el índice tiene más eventos, la comprobación falla.
4. Cuenta el contrato vigente y los anteriores de `src/stellar/deployments.json`. De un contrato anterior solo entra lo que llega a su `ultimoId`: lo que se selle después ya no es un sorteo de Tinkazo.

## El margen de los sellos

`scripts/margen-sellos.mjs` dice con cuánto margen entró de verdad cada sello: el nacimiento de la ronda elegida menos la hora del ledger donde quedó (issue 76). El contrato pide 30 s como mínimo.

```bash
node scripts/margen-sellos.mjs --red mainnet
node scripts/margen-sellos.mjs --red testnet --desde 2026-11-14 --hasta 2026-11-15
```

No usa el índice de eventos. La ronda y la hora del sello las guarda el propio contrato en cada sorteo (`round` y `sealed_at`), y se leen de su almacenamiento con el RPC mientras el sorteo siga vivo, unos 120 días. Quién pagó la comisión sale de la transacción del `seal`, buscada en Horizon entre las del ledger del sello. La tabla separa el uso real de las cuentas internas y de la lista de ejemplo, y cada uno por camino: la comisión la pagó otra cuenta (el portero, que se reconoce por su configuración, o el proveedor de la billetera de Google), la pagó quien firma (Varial, la cuenta de prueba o la línea de comandos), o el sello llegó desde otro contrato. No muestra cuentas de quien organiza, y `--json` guarda el margen de cada sello sin ellas.

## Los datos crudos de testnet

El historial de testnet se borra en cada reinicio de la red de prueba, que suele ser de 2 a 4 veces por año, a las 17:00 UTC y con al menos dos semanas de aviso en el panel de Stellar. Los eventos, las transacciones y la foto del día están guardados fuera del repo (privados, porque traen cuentas): `--crudos <carpeta>` los escribe, y `--desde-crudos <carpeta>` recalcula sin red. Los totales de este directorio son lo público; lo recalculable contra la red es todo lo de mainnet y, hasta el próximo reinicio, lo de testnet.

## Cómo programarlo

El flujo `.github/workflows/metricas-cadena.yml` es solo manual. Para correrlo una vez por día hay que decidir dónde queda la foto, porque la corrida de Actions no commitea:

- La foto del día se guarda con `--crudos` en una carpeta fuera del repo, y `totales-<red>.json` se actualiza y se commitea (el historial de git guarda cada foto).
- Para programarlo: agregar un bloque `schedule` con un cron fuera de los minutos 0 y 30 en el flujo, o crear una tarea del sistema que corra `pnpm metricas:cadena -- --red mainnet --crudos <carpeta>` y commitee el archivo.

## Listar la actividad de una cuenta o un contrato

`actividadDe({ contrato })` y `actividadDe({ cuenta })`, en `scripts/lib/metricas-cadena.mjs`, devuelven eventos o transacciones con ledger y hora. Es la pieza para listar, por ejemplo, las cuentas que firmaron algo en un contrato. No decide qué cuenta como una inscripción: devuelve las piezas y quien consume filtra.

## Cuánto cuesta cada sorteo y por qué camino salió

`costos-<red>.json` (hoy `costos-mainnet.json`) lista, por sorteo, lo que costó: el número, el camino, los hashes de la transacción del sello y de la del sorteo, las comisiones que cobró la red en stroops, los créditos del proveedor de billeteras y la hora, y trae la mediana por camino. Aparte, en `cuentasCreadas`, va lo que costó crear cada cuenta de la llave, con su transacción y su hora, y en `intentosFallidos` van los sellos y los sorteos que fallaron, con lo que la red cobró por cada uno. Crear una cuenta se paga una vez y no es parte de ningún sorteo. Después la red cobra una renta cada tanto para mantenerla viva, que paga el servicio: ese gasto no está en este archivo ni en ninguna cifra de la página, y la página lo dice. Es lo que lee la página de costos, que entra al sitio solo con la llave de quien organiza prendida (`VITE_LLAVE`). No lleva cuentas, listas ni nombres.

```bash
pnpm metricas:costos                                    # escribe docs/metricas/costos-mainnet.json
node scripts/metricas-cadena.mjs --costos --red mainnet --sin-escribir   # solo imprime
```

Se arma sin el índice de terceros de arriba, que en la red principal ya cobra, y sin el RPC, que guarda unos 7 días: lee de Horizon las transacciones de la cuenta de comisiones del servicio, que paga con un aumento de comisión los sellos y los sorteos de los dos caminos, y las de la sorteadora y las selladoras de la llave, que mandan transacciones y no pagan. De cada sobre saca la función, la comisión y la hora. El número del sorteo no viaja en el sobre del sello: se asigna por orden de llegada y solo se acepta si la cuenta cierra, tantos sellos leídos como `next_id - 1`. Si no cierra (por ejemplo, un sello que pagó otra cuenta que no se lee), los sorteos salen sin número ni enlace, la comprobación falla y el guion sale con 1: no se adivina. Cada sorteo se enlaza con su sello por el número que lleva el `draw`, y se descarta el que cerró antes de la ronda que decidía.

Los caminos (`scripts/lib/caminos.mjs`, configuración en `caminos.json`):

| Camino | Cómo se reconoce |
|---|---|
| `passkey` | La organizadora del sello es una dirección de contrato (empieza con C) con el código de la cuenta de la llave, la transacción sale de una de las selladoras, y la comisión la paga la cuenta de comisiones con un aumento de comisión (fee bump). Suma 0 créditos |
| `firma-de-hoy` | La organizadora es una cuenta común (G), suya la transacción, y la comisión la paga la cuenta de comisiones con un aumento de comisión (fee bump). Cuesta lo que dice la regla |
| `sin-clasificar` | Todo lo demás, con su motivo. Nunca se adivina |

Los créditos no están en la cadena: salen de `regla` en `caminos.json`, que copia la que dicen `workers/patrocinio/README.md` y `docs/operacion.md` (cada confirmación de una cuenta con cofirma, 20 créditos; 100 créditos, 1 dólar). El sello de hoy cuesta una confirmación. El sorteo cuesta otra si lo manda la propia organizadora, y ninguna si lo manda una sorteadora del servicio (desde el 30 de noviembre de 2026). Si no se sabe quién lo mandó, queda sin dato, no en cero.

Las medianas van por camino y por quién mandó el sorteo (`regimenes`): hasta el 30 de noviembre lo mandaba la propia organizadora y desde entonces lo manda una sorteadora del servicio, así que la cifra de hoy y la de antes no se mezclan. Los créditos de cada régimen salen de la misma población (`creditosSobre`). Los créditos son un máximo por la regla de hoy, no una medida: una organizadora con su propia billetera no le cuesta créditos y se cuenta igual (`regla.creditosSonUnMaximo`). De un sello sin sorteo leído, `estadoDelSorteo` dice si el contrato lo da por sellado todavía (`sin-sortear`), por sorteado con su transacción fuera de las cuentas leídas (`sorteo-sin-leer`) o no se pudo preguntar (`sin-dato`). Se leen la cuenta de comisiones, las sorteadoras y las selladoras de `caminos.json`.

`--costos` pide `--red` explícita y rechaza `--desde-crudos`, `--crudos`, `--totales` y `--concurrencia`, que no usa. Si una comprobación da mal, sale con 1 y no pisa el archivo versionado: escribe `costos-<red>.fallido.json` al lado, que no se versiona.

**Recalcularlo.** La página dice hasta qué ledger se contó, que es el `corte.ledger` del archivo. Con ese mismo corte sale el mismo archivo, aunque después haya habido más sorteos:

```bash
node scripts/metricas-cadena.mjs --costos --red mainnet --hasta-ledger LEDGER_DE_CORTE --archivo-costos mis-costos.json
git diff --no-index docs/metricas/costos-mainnet.json mis-costos.json     # sin salida: son iguales
```

Funciona porque el contrato numera por orden de llegada. Lo que entró después del corte se lee para que la cuenta cierre con el `next_id` de hoy, y no sale en el archivo. Hay tres cosas que con el tiempo ya no se pueden volver a leer igual. El Horizon público guarda alrededor de un año, y sin los primeros sellos la comprobación falla y lo dice. El RPC deja de mostrar lo que la red archiva: un sello viejo sin sortear pasa a `sin-dato`, y si se archivara la cuenta de una llave, su sorteo saldría como `sin-clasificar`. Y los créditos salen de la regla de `caminos.json`, no de la red.

**Lo que falló.** Un sello o un sorteo que falla también paga comisión. El guion los pide a Horizon (`include_failed=true`), los guarda en `intentosFallidos` y los dice al correr. No entran en ninguna mediana, y la página dice cuántos hubo después de la línea de base y cuánto cobró la red por ellos. Uno que pagó otra cuenta, por ejemplo la de quien organiza, no se vería. Al 25 de diciembre de 2026 hay uno, un sello del 13 de noviembre a la noche en Bolivia, anterior a los días que se comparan: pagó 5 478 stroops.

Si `src/stellar/deployments.json` tiene en la red principal un contrato que este guion no sabe leer (el `v3`) y no es de ensayo, el guion sale con error antes de empezar, dice cuál es y no escribe nada: sin esos sorteos el archivo parecería completo y no lo sería.

**Las selladoras y el código de la cuenta de la llave de `caminos.json` ya son los reales** (las selladoras de la red principal desde el 20 de diciembre de 2026). Una prueba (`src/costos-vista.test.ts`) falla si la configuración es real y el archivo dice que se hizo con la de prueba. Los dos primeros sellos con la llave en la red principal son los sorteos 26 y 27, del 23 de diciembre de 2026 a la noche en Bolivia (24 de diciembre en hora universal). Los que vengan se clasifican solos en la próxima corrida. Si algún día vuelve a haber un bloque marcado `prueba: true`, el guion lo ignora y avisa. Otra cosa que no cubre: un sello que pagó una cuenta que el guion no lee (la propia organizadora, por ejemplo) rompe la cuenta de arriba y se dice, en lugar de repartir mal los números.

## La línea de base: lo que costaba antes de la llave

`linea-de-base-mainnet.json` es la foto de lo que costaba un sorteo en la red principal antes del primer sello con la llave. Está cortada en el ledger 66140950, el 22 de diciembre de 2026 a las 23:22 en Bolivia (23 de diciembre, 03:22 UTC). Contra ese archivo se compara lo que cueste con la llave, así que **no se cambia nunca**. Lo que se actualiza es `costos-mainnet.json`.

**Qué entra.** Cada sello desde el 30 de noviembre de 2026 por el camino `firma-de-hoy`: lo firma quien organiza con la firma conjunta del proveedor de billeteras, y el sorteo lo manda nuestro servidor. Son 13, del 13 al 25, cada uno con los hashes de sus transacciones, las comisiones, los créditos y las horas.

**Qué no entra en las medianas.** Los sorteos 16 y 20 están en la lista, pero quedaron sellados y sin sortear: pagaron el sello y no tienen comisión del sorteo. Las medianas salen de los otros 11.

| Mediana de los 11 | Stroops | XLM |
|---|---|---|
| Comisión del sello | 814 082 | 0,0814082 |
| Comisión del sorteo | 669 474 | 0,0669474 |
| Las dos juntas | 1 483 556 | 0,1483556 |

A eso se suman 20 créditos del proveedor por sorteo, por la misma regla de arriba: no están en la red y son un máximo.

**Qué se contó aparte.** Un sello que falla también paga, y Horizon no lo muestra si no se le pide (`include_failed=true`). Entre lo que pagaron las cuentas del servicio no hubo ninguno en esos días. Sellos con la llave que salieron bien había 0, y entre los que pagó el servicio tampoco había fallidos. Uno que falló y pagó otra cuenta, por ejemplo la de quien organiza, no se vería: no gasta número en el contrato.

**Lo que no se ve en la red.** La firma conjunta: la cuenta de quien organiza figura con una sola firma. Alguien que selló con su propia billetera, con la comisión pagada por el servicio, cuenta igual.

Para comprobarla, sin cuenta ni llave:

```bash
pnpm install
node scripts/metricas-cadena.mjs --comprobar-linea-de-base
```

Lee Horizon hasta ese corte, vuelve a armar la foto y compara sorteo por sorteo: hashes, comisiones, créditos, horas y medianas. Si algo no coincide dice qué y sale con 1. De la red salen los hashes, las comisiones y las horas. Hay dos cosas que no puede volver a leer ahí y que quedaron fijas en `scripts/lib/linea-de-base.mjs`: la cantidad de sellos hasta el corte, que es la que dio el contrato el día de la foto, y la regla de los créditos, que es la de `caminos.json` ese día.

Los sellos nuevos no la cambian, porque el contrato numera por orden de llegada y lo que vino después del corte no se mira. El Horizon público guarda alrededor de un año: cuando ya no tenga el primer sello del contrato, del 11 de noviembre de 2026, la orden dice que no se pudo comprobar, y cada hash se sigue pudiendo buscar en un servidor con más historia.

El archivo lo escribió `--linea-de-base`, que sirve una sola vez: si ya existe, sale con error y no lo toca. Una prueba (`scripts/lib/linea-de-base.test.mjs`) falla si alguien le cambia algo.

## Qué días se comparan: `medicion.json`

La página de costos pone la línea de base al lado de lo que se midió después, por cada camino. Lo que puede cambiar de esa comparación está en un solo archivo, `medicion.json`:

| Campo | Qué es |
|---|---|
| `desde` | El primer instante que cuenta, con su huso: el 11 de enero de 2027 a las 00:00 de Bolivia. Vale la hora en que se selló |
| `hasta` | El último, o `null` mientras no se sepa. Para cerrarla se escribe el último segundo del último día, siempre con `T23:59:59-04:00`: con otra hora, ese día queda cortado y una prueba falla |
| `precioDelXlm` | A cuánto se toma el XLM en toda la página, con su fecha y hora, de dónde salió y si es provisorio. Es uno solo para la línea de base y para los dos caminos. Mientras `provisorio` sea `true`, la página lo dice |
| `cuotaMensual` | Los créditos que cobra el proveedor por cada cuenta que firmó en el mes. La página la nombra y no la suma |

**Qué entra en cada mediana.** Los sorteos sellados en esos días que mandó el servicio y que tienen leídas sus dos transacciones, igual que en la línea de base. Los que no terminaron, los que no mandó el servicio y los que no se pudieron clasificar no entran, y la página dice cuántos son. Los de otras fechas (el 26 y el 27, por ejemplo) van aparte, con su día, y también se dice cuántos de ellos no entran en ninguna cifra. El día de un sorteo es siempre el de su sello.

**La cuenta.** El total de un camino en dólares es la mediana de sello y sorteo juntos, por el precio del XLM, más la mediana de los créditos a lo que diga la regla. La diferencia es lo que baja ese total contra el de la línea de base. La línea de base lleva siempre la lista de precios del proveedor de su fecha: si `caminos.json` pasa a tener otra, la tarjeta de antes lo dice. El porcentaje va con un decimal, sin redondear a favor. Con el precio del 25 de diciembre de 2026, la línea de base da 0,1483556 × 0,1182 + 0,20 = 0,2175 dólares.

**La hora.** Los archivos llevan la hora universal, como la red. La página muestra todas las fechas en hora de Bolivia y lo dice.

### Después de cada grupo de sorteos

```bash
pnpm metricas:costos
node scripts/metricas-cadena.mjs --comprobar-linea-de-base
pnpm exec vitest run src/costos-vista.test.ts src/costos-pagina.test.ts src/costos-pagina-dom.test.ts scripts/lib/caminos.test.mjs
```

La primera no gasta nada: solo lee. Antes de subir `costos-mainnet.json` se mira:

1. Que diga `ok` en las dos comprobaciones y que la cantidad de sellos sea la que se esperaba.
2. Que cada sorteo hecho con la llave esté en `passkey`. Si alguno quedó en `sin-clasificar`, su `motivo` dice por qué: `paga-otra-cuenta` y `sin-aumento-de-comision` quieren decir que no lo pagó la cuenta de comisiones, `codigo-sin-leer` que la red no tiene a la vista el código de esa cuenta (por ejemplo, porque quedó archivada). Si el RPC directamente no contestó, la comprobación falla y hay que correrlo otra vez.
3. Que ninguno haya quedado sin su sorteo (`estadoDelSorteo`) si ya se hizo.
4. Que `linea-de-base-mainnet.json` no figure entre los cambios.

Los números de la página cambian recién cuando se publica el sitio con ese archivo.

## Por qué Node y no otra cosa

El script es JavaScript de Node con el SDK de Stellar que el sitio ya usa. Alcanza: son unos 2 000 eventos y unas 2 000 transacciones por corrida, que baja en un par de minutos con 3 o 4 pedidos a la vez, y no hace falta un indexador propio ni una base de datos. Si algún día el volumen de mainnet lo supera, la salida es un indexador sobre Galexie o Hubble, y los totales que se verifican con este script no cambian.
