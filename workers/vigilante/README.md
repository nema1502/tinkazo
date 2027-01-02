# El vigilante del portero de mainnet

Un Worker de Cloudflare (`tinkazo-vigilante`) que cada diez minutos le pregunta al portero de mainnet cómo está y avisa por correo si hace falta. Está desplegado desde el 11 de noviembre de 2026 y responde en `vigilante.tinkazo.app`. Armarlo de nuevo, o cambiar el KV, el dominio, el correo o los secretos, pide la palabra de quien mantiene el proyecto. Los pasos, en orden, están en [`docs/operacion.md`](../../docs/operacion.md), sección "El vigilante".

Es un script aparte de los otros (portero, enlaces, sala, cuenta, música): un error acá no puede tumbarlos, ni al revés.

## Por qué existe

El portero de mainnet paga las comisiones de sellar y sortear. Si los créditos de Pollar bajan del piso, deja de aceptar canjes de cupones, y el día de un evento alguien tiene que enterarse en minutos. La vigilancia anterior era un flujo de GitHub Actions con horario (`.github/workflows/vigilar-portero.yml`), pero GitHub dispara cerca del 10 % de las corridas programadas y no hay forma de pagarlo para que cumpla. Un Cron Trigger de Cloudflare no tiene ese problema. El flujo de GitHub queda de respaldo.

## Qué hace en cada vuelta

1. Lee lo recordado del KV (una lectura).
2. Pide `GET https://pm.tinkazo.app/v1/patrocinio/estado` con la clave de operar (`Authorization: Bearer ...`), como el flujo de GitHub.
3. Revisa la respuesta con **la misma lógica que el flujo de GitHub**: `scripts/lib/revision-portero.mjs`, un módulo puro (sin nada de Node) que importan los dos. No hay una copia.
4. Decide a quién avisar de qué, y manda.
5. Guarda todo junto en el KV (una escritura como mucho, y solo si cambió el estado).

## Cuándo avisa

Lo mismo que decide el flujo de GitHub:

- un **problema nuevo**, o uno que **empeoró** (créditos bajos que pasan a bajo el piso, un tramo de cobros sin explicar que pasa al siguiente).
- el **mismo problema que sigue** pasadas **23 horas** del último aviso (un recordatorio).
- **el portero que no contesta dos vueltas seguidas**. Con una sola vuelta es un tropiezo y no avisa. Con dos, es un problema.
- **las cuentas nuevas por hora** cuando pasan su umbral (issue 177). El portero le pide al proveedor de cuentas cuántas se abrieron en los últimos 60 minutos y manda el número en `/estado`. El vigilante manda un correo cuando ese número pasa el umbral, una sola vez por oleada: no lo repite durante los 60 minutos siguientes, cambie o no la hora de reloj. Si pasada esa hora sigue arriba, avisa de nuevo como recordatorio.
- **un problema que se arregla** se olvida y manda un aviso corto de que se arregló. Si vuelve, es nuevo. Si el vigilante no puede entrar al portero (la clave no está, el portero la rechaza o contesta algo que no se entiende), no sabe cómo están las cosas: no da nada por arreglado y conserva lo avisado, así que al recuperar el acceso lo que seguía mal no se avisa otra vez.

Los problemas que revisa están en la cabecera de `scripts/lib/revision-portero.mjs`: el portero que no paga los sellos ni los sorteos (apagado, devuelto a Pollar o sin decir su modo), el portero sin su llave (`llave` en null), créditos de Pollar bajos o bajo el piso o sin leer, créditos que no cubren lo reservado por las compras con QR en curso (`reservasCompras`), la cuenta que paga con poco saldo o casi sin saldo o sin leer, las altas pausadas, los cobros de Pollar sin explicar (por tramos), el patrocinio de la app prendido o sin leer, las variables mal escritas, las devoluciones de sellos a mano, un portero que no es el de mainnet y una respuesta que no se entiende. A eso se suma uno propio del vigilante: que no tenga la clave para entrar al portero, o que el portero ya no se la acepte (`401` o `403`), que se avisa enseguida.

### El correo es privado, así que lleva las cifras

A diferencia del registro de GitHub (público), el correo dice qué pasa, los créditos, el piso, el margen, lo reservado por las compras con QR en curso (si el portero lo manda), el saldo de la cuenta que paga y qué hacer, en frases cortas y sin tecnicismos. El asunto se entiende en la pantalla bloqueada del celular: lo que pasa primero, y "y 2 más" si hay varios. Los textos están en `src/mensaje.ts` y una prueba cuida que no lleven punto y coma, comillas angulares, rayas largas ni tecnicismos.

## Las cuentas nuevas por hora

Un guion puede crear o activar muchas cuentas sin pasar por el stand: con el QR del evento a la vista, el equipo tiene que enterarse en minutos, no al otro día (issue 177).

**De dónde sale el número.** Lo cuenta el proveedor de cuentas, no el vigilante ni una lista de movimientos. El portero le hace una sola consulta de uso por ventana de tiempo (`from` y `to`, los últimos 60 minutos corridos), que devuelve la cantidad exacta por tipo de cobro aunque en ese rato haya miles de firmas. Una cuenta nueva se reconoce por el comienzo del nombre del cobro (`wallet.created`, que en la práctica llega como `wallet.created:STELLAR:COSIGNED`), y se suman todos los que empiezan así. El portero manda el bloque `cuentas` en `/estado` con la forma `{ minutos: 60, nuevas, activaciones }`.

**Cada cuánto se pide.** Como mucho una vez por minuto, y solo cuando alguien lee el estado del portero (el vigilante lo hace cada 10 minutos). Nunca va en el camino de un pago ni de un sello. Si dos lecturas del estado caen dentro del mismo minuto, comparten la misma respuesta.

**Cuando no se puede contar.** Si la consulta falla, tarda más que la espera de siempre con el proveedor o contesta algo que no se entiende (falta la lista de eventos, o una cantidad no es un número entero mayor o igual a cero), el bloque viaja en `null`: nunca un cero inventado. El vigilante lo anota en su registro como `error-cuentas` y no avisa nada esa vuelta. Si pasa dos vueltas seguidas (unos 20 minutos), manda un correo propio, `No se están contando las cuentas nuevas`, que sigue saliendo en el resumen del día mientras dure. Un campo que no sea un entero mayor o igual a cero invalida el bloque entero: cuenta como sin conteo, no como cero.

**El aviso.** El vigilante compara las cuentas de los últimos 60 minutos con el umbral. Después de avisar no repite el aviso durante 60 minutos, cambie o no la hora de reloj: una oleada, un correo. Cada correo nombra qué pasó, la cifra y qué hacer. Pausar las altas del portero no sirve acá: esa pausa frena el canje de cupones y el alta de quien ganó, pero las cuentas las crea Pollar cuando alguien entra, antes de pasar por el portero. El correo manda a mirar el panel de Pollar y a avisar a quien mantiene el proyecto, porque el único corte está en ese panel y frena también a quien entra de verdad. La hoja de operación tiene la fila de este aviso con los pasos.

El umbral son las dos variables de la tabla de abajo: `CUENTAS_UMBRAL` (200 por hora, para que un evento de 150 personas no dé falsa alarma) fuera de un evento, y el cupo del evento en `CUENTAS_EVENTO_CUPO` el día del evento, que toma el lugar del umbral mientras esté puesta. Un valor raro vuelve al de siempre. El cupo reemplaza al umbral y no se suma: con el cupo en 150, una sola cuenta de más ya avisa. Para un evento de 150 personas conviene dejarlo vacío (vale 200) o poner uno holgado, por ejemplo una vez y media la gente que se espera. El aviso por activaciones está apagado hasta confirmar contra una lectura real el nombre del cobro de la activación: hoy solo avisa por cuentas nuevas, aunque el bloque ya traiga las dos cifras.

## El resumen del día

A las **12:00 UTC (las 8 de la mañana en Bolivia)** llega un resumen: todo bien o no, con las cifras. Es la señal de vida: **si un día no llega, el vigilante se cayó.** Sale en la primera vuelta que encuentra la hora, una sola vez, y si el envío falla se reintenta. La primera vuelta de un Worker recién puesto también manda uno, y sirve de prueba.

Con la variable `RESUMEN_CADA_HORAS` se pide el resumen cada N horas (de 1 a 24), contadas desde las 12:00 UTC: con `6`, a las 12, 18, 0 y 6 UTC. Un valor raro vale 24.

## Los errores de la gente (issue 525)

Antes de mirar al portero, cada vuelta lee los avisos de error que juntó el servicio de enlaces (`GET /v1/errores`, por el enlace entre servicios `ENLACES` y con la clave `ERRORES_TOKEN`) y decide qué merece un correo ya (`src/errores.ts`). Todo lo de una vuelta va en un solo correo:

- **Urgente**, con un solo caso: lo grave, lo que toca dinero y lo que pasa en pleno sorteo oficial. El primero del día de cada código sale siempre, por afuera de cualquier tope, así que avisos inventados de un código no callan a otro. Después, uno por hora.
- **Nuevo**: un código nuestro que no se vio en 30 días, o uno conocido en otro lugar o en otra versión, con dos casos. Un código que no se conocía sale siempre.
- **Se repite**: 5 o más en una vuelta si es nuestro, 20 si es de la red o de otro servicio. Para lo inesperado del código hacen falta 10 y dos navegadores distintos.
- **Los topes** de lo que no sale siempre son por código: cuatro correos de más por día de cada uno, y 24 entre todos. Gastar los de un código no calla a otro.
- **Puede ser inventado**: un aviso que dice una versión que no es ninguna publicada no gasta esos correos ni marca nada como visto. Si es urgente sale una vez por día, con ese asunto, y lo demás espera al resumen. Cuando llega uno de una versión publicada, sale igual. Quien copia la versión publicada no se distingue.
- **Un rechazo sin traza** (`SITIO-02` sin lugar) suele ser de una extensión o de la aplicación que abrió la página: va al resumen y nunca manda un correo.
- **Lo demás** va en un resumen a las 12:00 UTC, con lo juntado desde el anterior. Sin errores no hay correo.

El correo llega entre cero y diez minutos después, más lo que tarde el envío: sirve para arreglar, no para rescatar a quien está en el escenario. Para eso está el código a la vista y la columna Qué hacer ahora de [docs/errores.md](../../docs/errores.md).

Si no puede leer tres vueltas seguidas, avisa, y avisa al volver. El resumen del portero dice además si los errores se están leyendo: así, que no lleguen correos quiere decir algo. Si un correo no sale, no se da nada por avisado y la vuelta siguiente lo reintenta con todo lo que llegó.

Lo recordado va en la clave `errores` del mismo KV, con tope de tamaño, vence a los 30 días y se escribe solo si cambió algo o una vez por hora. Al registro del Worker van solo cuentas, nunca códigos ni lugares, para que no se puedan cruzar con otros registros. Sin el enlace o sin la clave, este paso no hace nada y lo demás sigue igual.

## La memoria

La vuelta del portero usa una entrada del KV (`MEMORIA`, clave `memoria`), escrita una vez por vuelta. El paso de la red usa la clave `protocolo` en ese mismo espacio, sin un almacén nuevo:

| Campo | Qué guarda |
| --- | --- |
| `claves`, `avisadoEn` | Los problemas ya avisados (claves estables, sin cifras) y cuándo fue el último aviso. Es el mismo formato que usa el flujo de GitHub |
| `sinRespuesta` | Vueltas seguidas en que el portero no contestó |
| `ultimaVuelta`, `salioBien` | Lo que muestra la ruta pública |
| `resumenEn` | El comienzo de la hora del último resumen armado |
| `pendientes` | Avisos que no salieron, con los canales que les faltan |

Si el vigilante tiene un KV que no se puede leer, no es una primera vuelta: no sabe qué se avisó, así que no manda nada, no da nada por nuevo y no escribe (deja `error-kv` en el registro, y la hora de la ruta pública deja de avanzar). Lo que había queda como estaba. Un KV vacío sí es la primera vuelta.

Se escribe después de enviar: si la vuelta se corta justo en el medio, un aviso puede salir repetido, pero no se pierde. Un KV no es del todo inmediato entre regiones (una lectura puede tardar hasta un minuto en ver una escritura), pero las vueltas están a diez minutos.

## Si un envío falla

No se pierde el aviso. Queda como pendiente con los canales que le faltan y se reintenta en la vuelta siguiente, y cada intento queda anotado en el registro del Worker (`error-envio`, con el código del error y sin secretos). Cada envío de correo tiene un tope de 15 segundos: si se cuelga, falla con `CORREO_TIEMPO` y queda pendiente como cualquier otra falla. Un aviso que lleva más de 24 horas sin poder salir se descarta, anotado (`aviso-descartado`), para no mandar algo viejo. Se guardan diez pendientes como mucho. Si falta algo de configuración, queda como `error-config` (con el nombre de lo que falta, nunca su valor) y la vuelta no sale bien. Sin a quién avisar (falta `AVISAR_A` o el binding, y Telegram está apagado) no se da nada por avisado y tampoco se gasta el resumen: apenas se configure, avisa como si fuera la primera vez. Lo que ya estaba pendiente se guarda y sale cuando vuelva a haber a quién mandarlo, si no pasaron las 24 horas. Por eso se puede desplegar primero y cargar los secretos después.

## Telegram, opcional y apagado

Si existen los secretos `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`, el mismo aviso sale también por `sendMessage` de Telegram. Sin los dos, no hace nada. Un fallo de un canal se reintenta solo en ese canal: si el correo salió y Telegram no, el correo no se repite.

## Las rutas

| Pedido | Qué hace |
| --- | --- |
| `GET /` | `{"servicio","ultimaVuelta","salioBien"}`. La hora de la última vuelta (ISO) y si salió bien. **Pública y sin ningún secreto ni cifra ni problema**, para que algo de afuera mire que el vigilante sigue vivo. `salioBien` es falso si no se pudo leer al portero, si falta configuración o si quedó un aviso sin mandar. Si `ultimaVuelta` tiene más de unos 30 minutos, el reloj se cayó |
| `POST /prueba` con `Authorization: Bearer <la clave de prueba>` | Manda un aviso de prueba por el correo (y por Telegram si está prendido) con las cifras de ahora y dice cómo salió: `{"correo":"enviado"\|"error"\|"sin-configurar","telegram":...}`. No cambia lo recordado. `401` sin clave, `403` con otra (también con la clave de operar cruda), `503` si el vigilante no tiene la clave de operar |

**La clave de prueba** no es la clave de operar: es un derivado de ella, el HMAC-SHA-256 del texto fijo `tinkazo-vigilante/prueba/v1` con la clave de operar (sin los espacios de los extremos) como llave, en hexadecimal minúsculo (64 caracteres). Así la clave de operar no viaja hasta el vigilante, y de la clave de prueba no se puede sacar la de operar ni la acepta el portero. Si se rota la clave de operar, la de prueba cambia sola. Se calcula en Node, sin imprimirla: `createHmac("sha256", clave.trim()).update("tinkazo-vigilante/prueba/v1").digest("hex")` (el comando entero está en la hoja de operación).

`GET /` guarda lo que lee del KV 60 segundos en la memoria del Worker, así que una lluvia de pedidos casi nunca llega al KV, y una vuelta nueva se ve enseguida. Una vuelta cada diez minutos y la ruta quedan muy por debajo de lo incluido en Workers Paid, que es el plan de la cuenta. `POST /prueba` espera 60 segundos entre una prueba y la siguiente (`429` con cuánto esperar). Ese tope es por instancia del Worker y vuelve a cero con cada despliegue: es un resguardo contra un descuido, y lo que cuida la ruta es la clave. La clave de operar se lee sin los espacios ni el salto de línea de los extremos: un secreto cargado a mano suele traer uno al final.

Lo demás es `404`, y un método que no corresponde, `405`. Ninguna ruta manda cabeceras CORS: un navegador de otro sitio no puede leerlas. Las respuestas nunca se guardan en una caché (`Cache-Control: no-store`) ni se indexan.

### Cabeceras de seguridad

El `fetch` agrega a cada respuesta las cabeceras de [los demás servicios](../cabeceras.ts): HSTS por dos años con subdominios, `nosniff`, `Referrer-Policy: no-referrer` y la política de los JSON que impide cargar contenido o mostrarlos en un marco. Ante una excepción inesperada contesta `500` con `{"motivo":"interno"}`, también con `no-store` y `noindex`, y la deja anotada como `error-interno`. Esto no cambia las vueltas del reloj: una que falla se sigue contando como falla en Cloudflare.

## Qué necesita (secretos y variables)

| Nombre | Tipo | De dónde sale |
| --- | --- | --- |
| `PORTERO_TOKEN_LECTURA` | secreto | La clave de solo lectura del portero (issue #219): abre apenas `/estado`. Si está cargada es la que viaja a ese pedido; si no, el vigilante usa `PORTERO_ADMIN_TOKEN` como siempre. Se carga en el vigilante con `npx wrangler@4.160.0 secret put PORTERO_TOKEN_LECTURA` (el mismo valor que su `TOKEN_LECTURA` en el portero). |
| `PORTERO_ADMIN_TOKEN` | secreto | La clave de operar del portero de mainnet: el mismo valor que su `ADMIN_TOKEN`, el que el flujo de GitHub guarda como `PORTERO_MAINNET_ADMIN_TOKEN` |
| `AVISAR_A` | secreto | La dirección (o varias, separadas por comas) a la que llega el aviso. Tiene que estar verificada en la cuenta de Cloudflare |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | secretos, opcionales | Un bot de Telegram propio y el chat al que escribe. Sin los dos, Telegram está apagado |
| `ERRORES_TOKEN` | secreto | La clave con que se leen los errores de la gente: el mismo valor que tiene el servicio de enlaces (`workers/enlaces`). Sin ella, ese paso no hace nada |
| `PUENTE_CLAVE_LEER` | secreto, opcional | La clave de leer del puente a Stellar: el mismo valor que tiene el puente (`workers/puente`). Sin ella, ese paso no hace nada |
| `PORTERO_URL` | variable | `https://pm.tinkazo.app` |
| `PUENTE_URL` | variable | `https://puente.tinkazo.app` |
| `CORREO_USUARIO`, `CORREO_DOMINIO` | variables | Desde qué dirección sale el correo (`avisos` en `tinkazo.app`). La dirección entera no se escribe en el repositorio |
| `RESUMEN_CADA_HORAS` | variable | `24` por defecto |
| `CUENTAS_UMBRAL` | variable | El umbral por hora del aviso de cuentas nuevas y activaciones (issue 177). `200` por defecto |
| `CUENTAS_EVENTO_CUPO` | variable | El cupo de cuentas del evento: con la variable puesta, ese cupo toma el lugar del umbral. Vacía, no hay evento y vale el umbral de siempre |
| `MEMORIA` | KV | Se crea con `npx wrangler@4 kv namespace create MEMORIA` |
| `CORREO` | `send_email` | El binding de correo de Cloudflare |
| `ENLACES` | enlace entre servicios | El servicio de enlaces, que junta los errores. Tiene que estar desplegado antes |

La clave de operar es la más poderosa del portero (apaga, sube el tope, exporta las tablas). El vigilante la usa solo para leer `estado` y para calcular la clave de prueba con la que reconoce a quien pide `POST /prueba`. Nunca va al registro, a una respuesta ni a un correo.

La clave solo viaja a un host de `*.tinkazo.app`: con un `PORTERO_URL` de otro host, de otro puerto o con usuario pegado, el vigilante vuelve a `pm.tinkazo.app`. Y el pedido que la lleva no sigue redirecciones: una redirección es una falla (cuenta como vuelta sin respuesta). Los secretos se leen sin los espacios ni el salto de línea de los extremos.

La clave de operar sí viaja en una cabecera al portero, en cada pedido de `estado`. Hay que mirar en el panel de Cloudflare si los registros de invocación de los dos Workers, `tinkazo-patrocinio-mainnet` y `tinkazo-vigilante` (el primer `POST /prueba` todavía llevó la clave de operar cruda), guardan la cabecera `Authorization` en claro o dicen `REDACTED`. Si la guardan en claro, después del evento se apagan esos registros y se rota la clave (pasos en la hoja de operación).

## El correo de Cloudflare: qué pide

Según la documentación vigente de Cloudflare (leída el 11 de noviembre de 2026, páginas de Email Service y Email Routing):

- El binding se declara con `[[send_email]]` y un `name`. `send()` recibe un objeto con `to`, `from`, `subject` y `text` o `html`, y devuelve un `messageId`. Un fallo es un `Error` con un `code` que empieza con `E_` (por ejemplo `E_SENDER_NOT_VERIFIED`, `E_SENDER_DOMAIN_NOT_AVAILABLE`, `E_RECIPIENT_NOT_ALLOWED`, `E_DAILY_LIMIT_EXCEEDED`). El vigilante registra ese código y nada más.
- **El remitente** tiene que ser una dirección de un dominio de la cuenta con el ruteo de correo prendido (Email Routing). Se usa un usuario del dominio de Tinkazo. El ruteo de correo de `tinkazo.app` ya está prendido (hoy hay direcciones que reenvían): solo se comprueba que sigue prendido. No se toca ningún registro del dominio.
- **El destino**: mientras el dominio no esté dado de alta para enviar a cualquiera (Email Sending, en beta y solo con Workers Paid), el correo solo puede ir a **direcciones de destino ya verificadas de la cuenta**. Se agregan y verifican en el panel (Email, Email Routing, Destination addresses: se agrega la dirección y se toca el enlace del correo de verificación). Son de la cuenta y sirven para cualquier dominio. Esos envíos son gratis en todos los planes y no cuentan para ningún límite. Es el único camino que usa el vigilante.
- Una dirección no verificada, o fuera de la cuenta, falla con `E_RECIPIENT_NOT_ALLOWED`. Se ve en el registro y en `POST /prueba`.

Lo que **no se pudo confirmar** de la documentación, y se comprueba en el primer despliegue con `POST /prueba`:

- Si el usuario del remitente (`avisos`) tiene que existir como regla o dirección de ruteo, o si basta con el dominio.
- Cómo se comporta `wrangler dev` con el binding (la documentación habla de una simulación local que escribe el correo en archivos, sin entregarlo).
- El tope diario exacto de envíos (la documentación solo dice que arranca conservador).

## Probarlo

Todas las pruebas (`pnpm exec vitest run workers/vigilante`) corren sin Cloudflare ni red, con funciones puras y un mundo de mentira (`src/mundo-falso.ts`): el portero que contesta lo que se le diga, un KV en memoria, un binding de correo que anota lo que recibe, un Telegram que hace lo mismo y un reloj que se mueve a mano. Cubren cada tipo de problema, que no avisa dos veces lo mismo, el recordatorio a las 23 horas, el arreglo, el portero que no contesta, el resumen, el envío que falla y se reintenta, y que la ruta pública no deja ver nada privado.

En local, `npx wrangler@4 dev --port 8795` desde esta carpeta, con un `.dev.vars` (que no se versiona) con los secretos. Una vuelta se dispara con `curl "http://localhost:8795/cdn-cgi/local/scheduled"`, la ruta que da la documentación de Cloudflare para probar un Cron Trigger. Cuidado: la vuelta le habla al portero de verdad si `PORTERO_URL` no se cambia en el `.dev.vars`, y manda el correo si el binding anda en local. Para probar sin tocar nada, `PORTERO_URL` apunta a un servidor propio.

Ya desplegado, se prueba que anda con `GET /` (la hora de la última vuelta) y `POST /prueba` (un correo de prueba): ver [`docs/operacion.md`](../../docs/operacion.md).

## Qué hacer con cada aviso

La tabla de los avisos, con qué quiere decir cada uno y qué hacer, está en [`docs/operacion.md`](../../docs/operacion.md), sección "El vigilante". Cada correo trae además el "Qué hacer" de su problema.

## El puente a Stellar (issue 486)

Con `PUENTE_URL` y el secreto `PUENTE_CLAVE_LEER`, cada vuelta lee también `GET /v1/estado` del [puente](../puente/README.md) y avisa con el mismo criterio que los problemas del portero: una vez, un recordatorio a las 23 horas y uno corto cuando se arregla. Sin cualquiera de las dos no pide nada y el vigilante queda como estaba.

Qué necesita atención lo dice el puente: un pase que lleva más de una hora, uno que quedó a mano, comisión para menos de cinco pases en cualquiera de las dos redes, dinero que lleva horas quieto, o dinero que salió de la cuenta de paso y no sacó él. El vigilante suma lo que el puente no puede decir de sí mismo: que no contesta dos vueltas seguidas, que contesta pero hace media hora que no trabaja, que no acepta la clave, que tiene una variable mal escrita, o que salió dinero y alguien lo dio por visto antes de que se pudiera avisar: para eso recuerda cuántas salidas contó. Apagado y bien escrito no es un problema, salvo que se junte dinero. En pausa, cortado o apagado, lo que trababa al puente no se da por arreglado: se sabe al seguir.

El paso vive en `src/vuelta-puente.ts` y los textos en `src/puente-mensaje.ts`. Lo avisado va en su propia entrada del KV, `puente`, que con todo en orden no se escribe. La clave viaja solo a un servicio de `tinkazo.app` y sin seguir redirecciones. Una falla de este paso queda en el registro y no tumba a los demás.

## La red de Stellar, además del portero (issue 220)

Además de la vuelta del portero, cada vuelta engancha un paso propio: el protocolo y los 17 parámetros de costo de Soroban de testnet y de mainnet, contra la línea base guardada en el servicio. Es la misma línea base que compara el detector de GitHub (`scripts/vigilar-red.mjs`, que queda de respaldo): el portero la sirve en `GET https://pm.tinkazo.app/v1/patrocinio/linea-base`, sin llaves, importada del mismo archivo (`scripts/vigilar-red.base.json`), así que no hay una segunda copia que diverge.

La lógica vive en dos módulos que no tocan la vuelta ni `mensaje.ts`, siguiendo el patrón aditivo de las cuentas (issue 177):

- `src/protocolo.ts`: la lógica, sin red ni KV ni Cloudflare. La comparación es la del detector (diferencia campo por campo contra la línea base, huella de cada estado con sha256 del JSON canónico, un aviso por cambio y una sola vez) y las pruebas comparan esas piezas una por una con `scripts/lib/vigilar-red.mjs`, para que no se separen. Lo que el detector no hace y el vigilante sí: validar que lo leído sea de ahora y pasar al siguiente RPC cuando uno contesta 200 con algo que no sirve (el detector solo cambia de nodo cuando uno no contesta). No lo importa directo porque esa librería usa cosas de Node (`node:crypto` y, por los umbrales, `node:fs`) que en un Worker no hay. La lectura de una red son dos pedidos chicos (`getLatestLedger` y los ajustes): el vigilante no mira los niveles del estado, solo el protocolo y los costos, así que no pide el ledger de ayer ni calcula pendientes.
- `src/vuelta-protocolo.ts`: el paso (`pasoProtocolo(env, dep)`). Lee la línea base del portero, lee las dos redes en paralelo, decide, manda lo que sale y guarda. No se puede caer (todo queda anotado en el registro con `protocolo-…`) y no toca la memoria de la vuelta: lo avisado va en su entrada propia del KV (`protocolo`, al lado de `memoria`).

El criterio de comparación es el del detector, con la validación de frescura y el salto de nodos que se cuentan abajo:

- protocolo y costos iguales a la línea base: no avisa nada, y la corrida termina sin pedir nada más;
- un cambio de protocolo o de costo: un aviso por red, que nombra el parámetro con el antes y el luego, hasta que se actualice la base (con `node scripts/vigilar-red.mjs --actualizar-base --red <red>` y el despliegue del portero con la base nueva);
- la red caída, una lectura sin protocolo o con un número ilegible, y un ledger que no es de ahora no son un cambio: se descartan, dicen por qué no se pudo mirar y conservan lo que ya se avisó. Un ledger no es de ahora si su hora de cierre es de hace más de 10 minutos o de más de 2 minutos en el futuro, contra el reloj del Worker: es de un nodo atrasado o roto. Se mide por la hora y no por el número de ledger, así que un reinicio de testnet (ledger bajo, hora fresca) se compara solo y avisa si cambió algo. La validación corre dentro de cada pedido al RPC: un nodo que contesta 200 con un ledger viejo, sin `closeTime` o `protocolVersion`, con un número ilegible o sin ajustes, o con ajustes de un nodo atrasado (su `latestLedger` a más de 12 ledgers atrás del ledger ya leído) cuenta como caído y se prueba con el siguiente de la lista (mainnet tiene tres). El segundo pedido prueba primero el mismo nodo del primero y, si cae a otro, la lectura se rehace con el ledger de ese otro. El reloj del Worker se mira una vez por vuelta, así que un nodo ya aceptado no se tira por los segundos que tardó el segundo pedido. Solo si ninguno sirve la vuelta cuenta como no poder mirar, y el motivo dice qué falló en cada nodo y en qué campo.
- un parámetro que la línea base tiene y la red ya no, con la lectura entera, sí es un cambio: avisa en esa vuelta como `removed` (por ejemplo, cuando un protocolo nuevo quita un parámetro).
- seis vueltas seguidas sin poder mirar, una hora con la vuelta de diez minutos, mandan un aviso con el motivo. Sale una vez por racha y por red, o una vez si falta la línea base para las dos. Cuando vuelve una lectura completa y actualizada, la racha se reinicia y, si había avisado, sale otro aviso corto de recuperación.

El aviso de cambio queda escrito en voseo y recuerda que actualizar la línea base no despliega nada por sí solo: cualquier despliegue pide la palabra de quien lleva la operación.

Un aviso cuenta como avisado si salió por al menos un canal: un canal que no anda (por ejemplo un Telegram mal configurado) no repite el correo cada diez minutos, y el canal que falló queda en el registro como `error-envio`. Si no salió por ninguno, no se marca y la vuelta siguiente lo reintenta.

**El paso ya corre en cada vuelta**: `src/index.ts` lo llama dentro de `scheduled`, después de la vuelta del portero. La entrada `protocolo` del KV guarda lo avisado y las rachas sin lectura, para no repetir avisos. Se escribe solo cuando el estado cambia de verdad (un aviso, una racha que empieza, avanza o termina): con la red sana y sin cambios no se escribe en ninguna vuelta. Un estado guardado por una versión anterior, con `ultimoLedger`, se sigue leyendo y ese campo se ignora.

Las pruebas (`pnpm exec vitest run workers/vigilante/src/protocolo.test.ts workers/vigilante/src/vuelta-protocolo.test.ts`) corren con la red simulada: un RPC de mentira que contesta lo que se le pide, una línea base de mentira, el KV, el correo y Telegram de mentira. Cubren el protocolo igual (sin aviso), el protocolo nuevo (un aviso, una sola vez), un costo que cambia (un aviso, una vez), la red caída durante seis vueltas (avisa que no puede mirar y avisa al volver), una lectura sin protocolo o con un número ilegible (se descarta), un ledger cerrado hace 15 minutos (se descarta, también en mainnet), testnet que vuelve a empezar con un ledger bajo (se compara y avisa si cambió el protocolo), un parámetro quitado (avisa `removed` en la primera vuelta), varias vueltas sanas (no escriben el KV), la línea base que no contesta (no pide nada a la red), el envío fallido (se reintenta y no se marca nada por avisado) y las mismas reglas contra el detector.
