# Enlaces cortos de comprobantes (y el contador del embudo)

Un Worker de Cloudflare en `c.tinkazo.app` que guarda el comprobante de un sorteo detrás de un id de 8 caracteres, para que el enlace que se comparte por WhatsApp sea corto y su QR se lea bien desde una foto. Lleva también el [contador anónimo del embudo](#el-contador-anónimo-del-embudo): cuántas veces se usa cada paso del sorteo, por día, sin nada de nadie.

- **Lo que guarda son bytes opacos.** El navegador cifra el comprobante antes de mandarlo, y la clave viaja en el fragmento del enlace (`tinkazo.app/c/<id>#<clave>`), que el navegador nunca envía al servidor. Tinkazo no puede leer los nombres.
- **Desde el 2 de noviembre de 2026 puede incluir un logo, y al Worker no le cambia nada.** Lo cifrado pasa de `{"v":1,"u":"…"}` a `{"v":1,"u":"…","l":{"t":"image/webp","b":"<base64>"}}`: el logo de la comunidad de quien armó el enlace (`src/logo.ts`, hasta 48 KB). Sigue siendo `v` 1, el tope de 256 KB y los 2.000 por día no cambian, y el Worker no se vuelve a desplegar: son bytes que no puede leer. Un corto con logo pesa unas siete veces más que sin él (de unos 3 KB a unos 25 KB), así que 5 GB siguen siendo unos 200.000 enlaces. Borrar a pedido un logo ofensivo o falso es borrar ese enlace corto: el sorteo y su enlace largo siguen.
- **No hay que confiar en él para verificar.** La página del comprobante vuelve a calcular el sello de la lista y lo compara con el que está en Stellar. Si el servicio se cae, un enlace corto ya compartido no abre mientras dure la caída; el enlace largo de siempre sigue funcionando, y quien organiza lo tiene en Mis sorteos («Ver comprobante»), en el equipo donde sorteó.
- **No vence.** Un enlace queda guardado para que el sorteo se pueda volver a comprobar. La interfaz no ofrece borrarlo: hacerlo cortaba la verificación de todos los que ya lo tenían (el grupo de WhatsApp, el QR de la foto, el del proyector), podía parecer que se quería esconder un resultado y se tocaba sin querer. Si alguien necesita que se borre, por ejemplo porque alguien de la lista lo pide, escribe a hola@tinkazo.app y lo borra Tinkazo (ver [Borrar a pedido](#borrar-a-pedido)).
- **Dónde guarda:** Durable Objects con SQLite, en la misma cuenta de Cloudflare. Son consistentes apenas escriben (un enlace recién creado abre al instante en cualquier país) y entran en el plan gratis: 5 GB por cuenta, 100.000 filas escritas y 5 millones leídas por día. Los enlaces se reparten en 62 objetos según el primer carácter del id, porque en el plan gratis cada objeto llega a 1 GB, y un objeto aparte lleva los cupos. No usa R2: para activarlo, Cloudflare pide cargar un medio de pago.

## La API

Los orígenes desde los que se puede **crear** un enlace son `https://tinkazo.app`, `https://www.tinkazo.app`, `https://tinkazo(-algo).vercel.app` y `http://localhost:<puerto>`. Viven en un solo lugar, `workers/origenes.ts`, y cambiarlos es un renglón ahí. El portero tiene su propia copia de la regla, en `workers/patrocinio/src/http.ts`: cambiar la lista pide cambiarla también ahí. **Leer** sigue abierto a cualquier origen, a propósito: lo que guarda está cifrado.

| Pedido | Qué hace |
| --- | --- |
| `POST /v1` con el cuerpo binario (hasta 256 KB) | Crea el enlace. Responde `201 {"id", "borrar"}`. Solo desde tinkazo.app, www, las vistas de Vercel y localhost |
| `POST /v1?cambia=1` | Lo mismo, para un enlace que se puede reescribir: el del QR de espectadores. Responde `201 {"id", "borrar", "cambia": true, "version": "\"1\""}`. El servicio de antes no mira el `?cambia=1` y no lo dice: así la sala sabe si puede reescribirlo |
| `GET /v1/<id>` | Devuelve los mismos bytes, desde cualquier origen. Uno que puede cambiar suma `X-Enlace-Cambia: 1`, su versión en `ETag` y `Cache-Control: no-cache`; los demás, `max-age=300` como siempre |
| `PUT /v1/<id>` con `Authorization: Bearer <borrar>` y, si se quiere, `If-Match: <versión>` | Reescribe los bytes de un enlace que nació para cambiar. `204` con la versión nueva en `ETag`; `412` si la versión pedida ya no es la que está; `409` si no nació para cambiar o pasaron más de 6 horas desde que se creó; `429` pasadas 50 reescrituras, o el cupo de 300 por hora por dirección o de 20.000 por día; `401`, `403`, `404`, `411` y `413` como el alta |
| `DELETE /v1/<id>` con `Authorization: Bearer <borrar>` | Lo borra con el permiso de ese enlace. El navegador que lo creó lo guarda en silencio; la interfaz ya no lo usa |
| `DELETE /v1/<id>` con `Authorization: Bearer <ADMIN_TOKEN>` | Lo borra Tinkazo, a pedido. Existe solo si el Worker tiene el secreto `ADMIN_TOKEN`, de 32 caracteres o más; se compara en tiempo constante |
| `GET /<id>` | Redirige a `https://tinkazo.app/c/<id>`; el navegador conserva el fragmento |

Límites: 256 KB por enlace, 60 altas por hora por dirección IP (se cuentan en memoria, sin guardar la IP) y 2.000 altas por día en total (`POR_DIA` en `src/index.ts`). El tope del día era de 20.000, y 20.000 × 256 KB llenan los 5 GB gratis de la cuenta en un día; con 2.000 son 512 MB por día y llenarlos lleva unos diez. Si el uso real pasa de 2.000 enlaces por día, se sube `POR_DIA` a la vez que se pasa a Workers Paid.

### Cabeceras de seguridad

Toda respuesta que arma el servicio, buena, de error o una redirección, sale con las mismas cabeceras que cuenta y sala
(`workers/cabeceras.ts`, las pone el `fetch` que exporta el Worker). Si algo falla sin que el servicio lo espere, contesta un
`500` con `{"error":"interno"}` y las cabeceras de seguridad, pero sin las de CORS: para una página de otro origen sigue
siendo un error de red, como antes. Esa falla ya no cuenta como un error de la plataforma: se nota por el estado 500 y por la línea
que queda en el registro, que con la observabilidad apagada se ve solo con la cola en vivo. La lectura de un enlace sigue abierta
a cualquier origen, como está pensada: lo que guarda está cifrado.

| Cabecera | Valor |
| --- | --- |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (dos años, con los subdominios, sin la lista de precarga) |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'`, en las respuestas JSON |

## Reescribir el enlace del QR de espectadores

Desde el 16 de noviembre de 2026 (escrito y probado con `wrangler dev`, todavía sin desplegar). Con el QR de espectadores de la espera en grande a la vista, quien organiza puede cambiar el juego. La sala reescribe su propio enlace con el juego nuevo, cifrado con la misma clave, y los celulares que ya escanearon lo vuelven a leer antes del show (`src/enlace-corto.ts`, `actualizarCorto` y `releerCorto`). El QR no cambia y el servicio sigue sin ver nada:

- **Solo cambia un enlace que nació para cambiar.** Un comprobante no puede cambiar nunca: con una reescritura libre, quien armó uno podría cambiarlo por el de otro sorteo después de compartirlo. Un `PUT` a un enlace creado sin `?cambia=1` contesta `409`. Y la página del enlace corto (`src/c.ts`) no abre un comprobante ni un evento desde un enlace que puede cambiar: lo dice como un enlace roto.
- **Con el permiso de ese enlace**, el mismo que sirve para borrarlo, y desde los mismos orígenes que el alta.
- **Sin pisar una versión más nueva.** La sala manda la versión que tiene anotada en `If-Match`; un reintento lento u otra pestaña con una versión vieja reciben `412`. Dentro de lo cifrado va además un contador, y el celular nunca vuelve a uno menor.
- **Todas las versiones de un enlace miden lo mismo.** La página rellena el contenido hasta un múltiplo de 256 bytes antes de cifrarlo: el servicio no puede saber, por el largo, qué juego se eligió.
- **Vence y tiene tope.** Se reescribe hasta 6 horas después de creado y hasta 50 veces (`src/reescribir.ts`), con 300 reescrituras por hora por dirección y 20.000 por día en total. Reescribir no hace crecer lo guardado.
- **La migración:** las columnas `cambia`, `version` y `cambios` se suman a la tabla de enlaces al despertar cada objeto. Los enlaces de antes quedan sin poder cambiar.

Mientras no se despliegue, el sitio anda igual: el servicio de hoy crea el enlace como siempre, la sala no intenta reescribirlo y, si se cambia el juego con el QR a la vista, arma un QR nuevo para quienes escanean después.

## Borrar a pedido

Cuando alguien escribe a hola@tinkazo.app para que se borre un enlace, alcanza con el id: los 8 caracteres que siguen a `tinkazo.app/c/`. La parte que va después del `#` es la clave y no hace falta; sin ella, Tinkazo tampoco puede abrir la copia.

```bash
# Una sola vez: crear el secreto y cargarlo en el Worker (desde esta carpeta,
# con la sesión de wrangler login de la cuenta de Tinkazo). Pide el valor.
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
npx wrangler@4 secret put ADMIN_TOKEN

# Borrar un enlace: 204 si lo borró, 404 si ya no estaba.
curl -i -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" https://c.tinkazo.app/v1/<id>
```

El secreto no se versiona: va en el gestor de contraseñas o en `.env.local`, que git ignora. Para probarlo en local, `npx wrangler@4 dev --port 8787 --var ADMIN_TOKEN:<secreto>` o un archivo `.dev.vars` en esta carpeta (también ignorado).

Lo que hay que saber antes de borrar:

- Quien tenga el enlace corto o su QR deja de poder abrirlo: el grupo de WhatsApp, la foto y el proyector se quedan sin comprobante. El sorteo y su enlace largo no cambian.
- No le quita la lista a quien ya la abrió: su navegador guarda el enlace largo. Uno que lo abrió en los últimos cinco minutos puede seguir viéndolo desde su caché (`Cache-Control: max-age=300`).
- El navegador que armó el enlace lo tiene anotado y, si vuelve a compartir ese sorteo, manda el mismo enlace, que ya no abre. Conviene avisarle a quien organiza.

## Probar y desplegar

```bash
# En local (workerd, sin tocar Cloudflare)
npx wrangler@4 dev --port 8787 --var ADMIN_TOKEN:una-clave-de-prueba-de-al-menos-32-caracteres
ADMIN_TOKEN=una-clave-de-prueba-de-al-menos-32-caracteres node probar.mjs http://localhost:8787

# Desplegar (con la sesión de wrangler login de la cuenta de Tinkazo)
npx wrangler@4 deploy
ADMIN_TOKEN=<el secreto> node probar.mjs https://c.tinkazo.app
```

`probar.mjs` crea un enlace, lo lee, prueba los límites, la redirección y el borrado con el permiso del enlace, y no deja nada guardado. Con `ADMIN_TOKEN` en el entorno prueba también el borrado a pedido; sin él, lo saltea. Del contador prueba lo que se rechaza y la lectura; en local, además, suma conteos de prueba y los lee de vuelta (contra producción no: quedarían en los números públicos), y con `--tope` (después de la dirección) el tope por dirección y por hora, que deja esa dirección una hora sin contar.

La dirección `c.tinkazo.app` es un registro AAAA a `100::` con el proxy de Cloudflare, creado el 21 de octubre de 2026; el sitio sigue en Vercel y su DNS no cambió.

## Los errores de la gente

Cuando algo falla en el sitio, la página avisa sola (issue 525): qué código, en qué página, en qué paso y en qué guion, sin ningún dato de la persona. Este servicio junta los iguales, y el [vigilante](../vigilante/README.md) manda los correos. Qué quiere decir cada código está en [docs/errores.md](../../docs/errores.md).

| Pedido | Qué hace |
| --- | --- |
| `POST /v1/errores` con `{"c", "p", "s", "v", "l", "m", "o", "t", "k"?, "u"?}`, hasta 700 bytes | Suma uno a lo de hoy y responde `204`. Solo desde `https://tinkazo.app` (y `www`). `400` si algo no está en las listas, `413` si es largo, `429` pasado un tope. El aviso de prueba (`SITIO-99`) pide además la clave |
| `GET /v1/errores?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` con `Authorization: Bearer <ERRORES_TOKEN>` | `{"filas", "horas", "cortes"}`. No es público: diría dónde fallamos. Sin el secreto cargado, o con menos de 32 caracteres, contesta `401` siempre |

**Qué lleva un aviso.** Todo sale de las listas de [`src/errores.ts`](src/errores.ts), que el sitio comparte: `c` el código, `p` la página, `s` el paso, `v` la versión publicada, `l` el idioma, `m` el modo, `o` si había conexión, `t` el tipo del error, `k` una pista (una palabra de la lista, nunca el texto del error) y `u` hasta tres lugares del código publicado. El navegador y el sistema los lee el servicio de la cabecera que ya llega y guarda solo la familia, el número mayor y el sistema. Nunca el mensaje del error, ni nombres, listas, correos, cuentas, cupones, enlaces o la dirección IP. Un campo de más y se rechaza entero.

**Qué guarda.** Un renglón por día (UTC) de los iguales, con cuántos y con qué navegadores, y aparte cuántos de cada código hubo en cada hora. Se borra a los 30 días, también si no llega ningún error nuevo: leer borra lo vencido, y el vigilante lee cada diez minutos. Vive en la misma clase `Contador`, en otro objeto (`errores`) y con sus propias tablas. Sin una clase nueva, este servicio puede volver a una versión anterior.

**Lo inventado no pasa por publicado.** El sitio publica en cada armado `errores.json`, con su versión y los nombres de sus guiones. El servicio lo mira cuando llega una versión que no conoce, cada cinco minutos como mucho, y recuerda las últimas doce. Una versión que no existe queda como `otra`, y un guion que no es de esa versión se descarta. El aviso entra igual.

**Los topes**, pensados para que nadie calle un aviso de verdad con avisos inventados (`TOPES` en [`src/libro-errores.ts`](src/libro-errores.ts)):

- Por conexión y por hora: 300 comunes y, aparte, 60 urgentes (lo grave, lo que toca dinero y lo que pasa en pleno sorteo oficial). Un salón entero sale por una sola conexión, y quien organiza también. En IPv6 cuenta el /48.
- Por código y por día: 300 comunes y 60 urgentes, cada código con su cuenta. Llenar uno no tapa a otro. Lo común tiene además 1.500 por día entre todos, y 200 iguales.
- 300 renglones con detalle por día, y diez nuevos por conexión y por hora. Pasado eso, un error nuevo no se pierde: se suma al renglón general de su código, que siempre tiene lugar.
- Lo que un tope corta se cuenta y sale en el correo.

**Los números del plan gratis.** Cada aviso escribe dos filas. El peor día posible, con todos los códigos llenos y miles de conexiones, escribe menos de 11.000 de las 100.000 filas por día (una prueba lo comprueba). El vigilante hace 144 lecturas por día. Un pedido rechazado también cuenta como un pedido, igual que en el contador.

**Lo que no puede evitar, y se dice:** cualquiera puede mandar avisos inventados con un guion. Son señal y no prueba, y los correos lo dicen.

**Del lado del sitio** (`src/errores/`): el oyente va en `version-nueva.ts`, que ya cargan todas las páginas, y lo demás baja solo si algo falla. Cada error sale una vez por pestaña, con cinco avisos por pestaña como mucho. Rigen las mismas reglas que en el contador para quién avisa (solo `tinkazo.app`, sin navegadores automatizados y sin quien pide que no lo sigan). Si el sitio sale antes que este servicio, el de antes contesta `404` y la página no insiste. Para apagarlo: `ERRORES_URL = ""` en `src/errores/avisar.ts` y sacar `tmErrores` de los Términos en el mismo cambio.

### Desplegarlo

Espera la palabra de quien mantiene el proyecto. En orden:

1. **Este servicio**, con su secreto nuevo: `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`, `npx wrangler@4 deploy` y `npx wrangler@4 secret put ERRORES_TOKEN`. Comprobar que un enlace de antes abre, que `curl -s -o /dev/null -w "%{http_code}" https://c.tinkazo.app/v1/errores` da `401` y que `node probar.mjs` pasa.
2. **El vigilante**, con el mismo secreto ([docs/operacion.md](../../docs/operacion.md), El vigilante). Después, `ERRORES_TOKEN=<el secreto> node scripts/errores.mjs --probar`: el correo tiene que llegar en diez minutos.
3. **El sitio**, con los Términos en la misma publicación. Si sube otro día que el 16 de diciembre de 2026, se cambia la fecha en `tmErrores` y `tmMore4` (`src/i18n.ts`, `src/i18n-modo-oficial.ts`, `src/alta-textos-con-cobro.ts` y `terminos.html`) y el `lastmod` de `public/sitemap.xml`.

## El contador anónimo del embudo

Para medir el recorrido del organizador sin datos personales: sin nombres y sin rastreadores de terceros. Es la sección 4.8 de la arquitectura de métricas del proyecto; los eventos y sus propiedades son los de la 4.5, con los agregados del onboarding que aceptó la 4.9.

| Pedido | Qué hace |
| --- | --- |
| `POST /v1/contar` con `{"e", "p"?, "ref"?}`, hasta 512 bytes | Suma uno a lo de hoy y responde `204`. Solo desde `https://tinkazo.app` (y `www`); `400` si algo no está en la lista cerrada, `413` si pasa de 512 bytes, `429` pasado un tope |
| `GET /v1/conteos?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` | Las sumas por día, crudas y públicas, desde cualquier origen: `[{"dia", "e", "p", "ref"?, "n"}]`. Sin fechas, los últimos 30 días (UTC); hasta 92 días y 5.000 filas por consulta. Se puede guardar 5 minutos |

**La lista cerrada** está en [`src/conteo.ts`](src/conteo.ts), y el sitio toma de ahí los tipos (`src/contar.ts`): un evento, una propiedad o un valor que no está en la lista no compila en el sitio, y el Worker lo rechaza entero.

**El Worker se despliega antes que el sitio** cada vez que la lista cerrada suma un evento o un valor. Al revés, el sitio manda algo que el Worker desplegado todavía no conoce: cada conteo vuelve con `400`, no se suma, y cada pedido rechazado gasta uno del tope de 100.000 por día que la cuenta comparte con los enlaces. Ninguna CI despliega el Worker: se hace a mano, desde esta carpeta (más abajo). Pasa con `google_window`, que nace con `closed` y `late` y suma `timeout` y `no_api` en el mismo cambio: el Worker con esos cuatro valores va primero, y recién después sube el sitio que los manda.

| Evento | Cuándo lo manda el sitio | Propiedades |
| --- | --- | --- |
| `tutorial_open` | Se abre "¿Cómo se usa?" | `step` (1 a 4); `from`, opcional: `offer`, `button`, `menu`, `end` |
| `practice_done` | El ensayo o la demo llegaron al ganador | `kind`: `practice`, `demo` |
| `account_connected` | La primera cuenta conectada de la pestaña (retomar una sesión no cuenta) | `kind`: `google`, `email`, `freighter`, `test`; `from`, opcional: el origen (abajo) |
| `oficial_step` | Una etapa del paso para dejar la cuenta lista de una cuenta de Google o de correo, solo en la red principal, una vez por pestaña y por etapa | `paso`: `abrio` (se abrió), `cupon` (se canjeó un cupón nuevo, el mismo cupón otra vez no cuenta), `activada`, `protegida`, `lista`, `prueba` (el cambio a Prueba se pidió y salió) |
| `cupon_llegada` | Se abrió un enlace con un cupón con la forma correcta (`#cupon=`), en Oficial y una vez por pestaña. Cuenta la forma del código, no si el cupón sirve, y nunca manda el código | `donde`: `app` (dentro del navegador de otra aplicación) u `oficial` (cualquier otro navegador). Quien lo abre en una app y después lo copia afuera suma las dos |
| `list_ready` | La primera lista de dos o más de la pestaña, puesta por la persona | `source`: `paste`, `typed`, `csv`, `luma`; `size`: `2-9`, `10-49`, `50-199`, `200+` |
| `list_shown` | "Mostrar la lista en grande" | — |
| `seal_sent`, `seal_confirmed`, `seal_failed` | Se pide sellar con cuenta, se confirma o falla | `network`: `mainnet`, `testnet`; en la falla, `error`: la clave de `errorKey` (`src/stellar/errores.ts`); al confirmar, `from`, opcional: el origen (abajo) |
| `draw_confirmed`, `draw_failed` | El sorteo anclado queda grabado o no se pudo grabar | `network`; en la falla, `error` (las mismas claves) |
| `share` | Se copia o se comparte el mensaje, se avisa al ganador o se muestra el QR en grande | `channel`: `copy`, `native`, `whatsapp`, `email`, `qr_big`, `event`; `ref` si el sorteo está anclado (un evento va sin `ref`) |
| `proof_open` | Se abre un comprobante anclado (con `ref`) o un enlace de evento (sin `ref`) | `via`: `long`, `short`, `qr`, `video` |
| `proof_verdict` | Termina la verificación de un comprobante anclado | `verdict`: `green`, `yellow`, `red`, `error`; `ref` siempre |
| `proof_trust` | Respuesta opcional después de comprobar, incluso si la comprobación queda roja o incompleta; servicio del sitio aún apagado | `answer`: `yes`, `no`, `unsure`; `ref` siempre |
| `reveal_next` | Quien sortea pasa al siguiente en la revelación de a uno | — |
| `absent_marked` | Quien sortea marca "No está" y se saca a otra persona | — |
| `list_saved` | Se guarda una lista para volver a usarla en el mismo navegador | — |
| `list_reused` | Se vuelve a usar una lista guardada | `age`: `same_day`, `week`, `older` |
| `preview_own_list` | Se prueba el show con la lista propia, sin ganador y sin grabar (sale también de la demo y del ensayo) | — |
| `video_made` | Se arma el video del resultado | `format`: `mp4`, `webm`; `result`: `ok`, `fail`, `unsupported` |
| `video_shared` | Se manda o se descarga el video | `channel`: `native`, `download` |
| `proof_cta` | Quien miró un comprobante o un video toca "Hacer mi sorteo" | `from`: `proof`, `video` |
| `google_window` | Entrar con Google con la ventana ya cerrada: sale el aviso de que se cerró antes de entrar, se entra igual con la ventana cerrada hace más de 6 segundos, vence el plazo largo de 50 segundos sin cuenta, o el SDK no deja mirar sus pedidos y vuelve la regla de los 6 segundos | `what`: `closed`, `late`, `timeout`, `no_api` |

**Los límites del conteo una vez por pestaña** (`contarUnaVez` en `src/contar.ts`): la marca de lo ya contado vive en
`sessionStorage`. Sin ese almacenamiento (modo privado o datos bloqueados), `cupon_llegada` y cada etapa de `oficial_step`
se cuentan de nuevo en cada recarga. Y un canje que el servidor aceptó pero cuya respuesta se perdió queda fuera del total:
al reintentar, el servidor contesta que ese cupón ya se canjeó por esa cuenta y eso tampoco cuenta. Son límites aceptados del conteo, no un
cambio de lo que se guarda.

**El origen** (`from` en `account_connected` y en `seal_confirmed`) es de qué enlace llegó quien sortea: la marca `?o=` de la dirección a la que entró, una palabra de la lista cerrada `ORIGENES`: `home` (la portada, y lo que se asume sin marca), `aula`, `meetup`, `ruleta`, `eventos`, `proof` (el comprobante de otro sorteo) y `video`. La pestaña la recuerda mientras vive, y `conOrigen` la pone dentro de un enlace para que siga al cambiar de navegador en los enlaces que la usen; no lleva nada de nadie. `?o=qr` y `?o=short` son otra cosa: dicen por dónde se abrió un comprobante (`via`).

`ref` es `{"net", "contract", "id"}`: la red, el contrato y el número del sorteo, que ya son públicos en la cadena, y el contrato tiene que ser el oficial de esa red en `src/stellar/deployments.json`: un sorteo de otro contrato (un enlace fabricado) no se cuenta. Por eso, **cuando cambia `deployments.json` (el contrato de mainnet), el Worker se vuelve a desplegar**: hasta entonces, nada de mainnet con referencia entra. Ningún evento de antes del sello lleva nada que identifique a nadie. Lo que no está en la lista no se cuenta: por ejemplo, "Bajar la foto" del diálogo de compartir.

**Excepción exclusiva de `proof_trust`:** admite también contratos anteriores oficiales de `deployments.json`, solo con `ultimoId` entero seguro no negativo y un número de sorteo dentro de ese tope. El resto de los eventos conserva referencias del contrato vigente. Esta admisibilidad no demuestra que exista el sorteo: no se añade ninguna consulta a Stellar. Un POST válido repetido suma otra vez, sin idempotencia ni unicidad de personas.

**Lo que guarda:** una fila por día (UTC), evento, propiedades y sorteo, con cuántas veces pasó. Nada más: ni el evento suelto, ni la hora, ni la dirección IP, ni el navegador, ni cookies, ni un identificador de persona, de equipo o de sesión. Cada conteo se escribe al llegar, una fila escrita por conteo: con el tope de 20.000 por día, el contador no puede usar más de una quinta parte de las 100.000 filas escritas por día de la cuenta, y los enlaces siguen teniendo las suyas. Juntarlos en memoria y escribir una vez por minuto, como sugiere §4.8, se probó el 22 de octubre y se descartó: un objeto quieto se apaga antes de su alarma y pierde lo que tenía, sin aviso, justo cuando hay poco movimiento. Fuera de la cadena no hay nada que una un paso con el siguiente, a propósito: el seguimiento por cuenta (cuánto tarda alguien en hacer su primer sorteo, quién vuelve) sale de la cadena, con el script de métricas.

**Lo que no puede evitar, y se dice:** cualquiera puede mandar conteos inventados con un script. Por eso los conteos son señal y no prueba: se muestran al lado de lo que sí está en la cadena, y se publican crudos.

**Los topes**, para que nadie lo llene ni le quite el plan gratis a los enlaces (los dos comparten las 100.000 filas escritas y los 5 millones de filas leídas por día de la cuenta):

- 5.000 conteos y 60 consultas por dirección y por hora, en memoria, como el tope de los enlaces: la IP no se guarda, y si el objeto se duerme vuelven a cero. En IPv6 cuenta el /64, no la dirección entera (con la entera, un solo bloque /64 daba millones de topes). Se recuerdan hasta 20.000 direcciones por hora; con el mapa lleno, una dirección nueva espera (antes se vaciaba, y vaciarlo se podía forzar).
  Los 5.000 conteos por hora (eran 1.000) cubren un evento entero de unas 150 personas que sale por una sola conexión, con el wifi de un salón. Vale desde que se despliegue este servicio: hasta entonces el que está publicado sigue con 1.000 y con lo que ya tiene.
- 20.000 conteos por día en total, y 2.000 combinaciones distintas por día (evento, propiedades y sorteo): con el día lleno, solo suman las que ya existen.
- 500 consultas por día que leen la base; una consulta repetida sale de la memoria durante 5 minutos.

**Si el sitio sale antes que este servicio:** el servicio publicado hoy rechaza (400) lo que todavía no conoce. El sitio lo toma así. La cuenta conectada con la red o con el origen tarjeta se reenvía una vez sin esa novedad, y se cuenta como antes. Las etapas del paso de la cuenta (`oficial_step`) y la llegada con cupón (`cupon_llegada`) no tienen equivalente anterior: el sitio manda la primera, ve el rechazo y descarta en silencio las demás de esa pestaña. Hasta desplegar este servicio no se cuentan. Con el servicio ya desplegado, todo sale una sola vez y completo.

**Lo que los topes no cuidan:** en el plan gratis, la cuenta de Cloudflare tiene 100.000 pedidos por día para todos sus Workers, y un conteo rechazado también es un pedido. Pasado eso, `c.tinkazo.app` deja de abrir enlaces y QR hasta la medianoche UTC. Por eso, antes de encenderlo, una de dos, que decide quien mantiene el proyecto (§4.8): Workers Paid (US$5 por mes; 10 millones de pedidos por mes) o una regla de límite de pedidos de Cloudflare delante de `/v1/contar`.

**Del lado del sitio** (`src/contar.ts`): solo en `tinkazo.app` (ni localhost, ni las vistas previas, ni los auditores), ni desde un navegador automatizado (`navigator.webdriver`), ni si el navegador pide que no lo sigan (`globalPrivacyControl` o `doNotTrack`). En la demo (`?demo=`) y en el ensayo salen solo `practice_done`, `tutorial_open` y `preview_own_list`. Un verde de un contrato que no es oficial se cuenta como `red` (y el Worker, igual, no lo suma). Se manda con `navigator.sendBeacon` y un cuerpo de texto: sin consulta previa (CORS), sin esperar respuesta y sin frenar nada; si falla, no pasa nada. El QR de un comprobante lleva `?o=qr` antes del `#`, y la página del enlace corto pasa `?o=short`, para saber por dónde se abrió; la página lo saca de la dirección al abrir. Los términos lo cuentan (`tmMore2`, en `terminos.html` y `src/i18n.ts`).

### Respuestas de confianza: preparadas y apagadas

El emisor explícito (`src/respuestas-confianza.ts`) reutiliza las guardas del embudo, pero **no usa beacon**: usa fetch CORS legible, sin credenciales ni referente. Solo confirma POST 204; sin confirmación no reintenta solo y advierte que reintentar podría contar dos veces. Una marca de confirmación por sorteo se guarda en el navegador (`localStorage`), una respuesta por navegador y por sorteo, y nunca viaja en la solicitud. No representa una identidad.

El POST existente espera `Contador.sumar` y devuelve 204 solo con `ok`, sin cambiar SQL ni desactivar output gates. La [documentación de SQLite Durable Objects](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) describe que las salidas de red esperan las escrituras anteriores; un fallo reinicia el objeto y descarta salidas. No se usa `allowUnconfirmed`. El booleano de beacon no prueba almacenamiento.

`SERVICIO_CONFIANZA` en `src/confianza-activacion.ts` está vacío, independiente de `CONTADOR`, que se enciende aparte. Los términos ES/EN describen el servicio en futuro, apagado y sin fecha nueva. Activarlo espera la protección de cuota **y** el despliegue del Worker; esta implementación no autoriza ninguno.

Totales de solo lectura: `node scripts/conteos-confianza.mjs --desde AAAA-MM-DD --hasta AAAA-MM-DD` desde la raíz. Ambas fechas son obligatorias, reales e inclusivas UTC. Ventanas disjuntas de hasta 92 días; solo se subdivide 413 `muchas`, sin cambiar el GET de fechas ni el rechazo de más de 5.000 filas. Un error cancela stdout entero (exit 1). Publica red, contrato, número, Sí/No/No sé y respuestas recibidas, nunca personas únicas. El día actual puede retrasarse cinco minutos por caché. Ver `--help`. Las pruebas del script corren con `pnpm exec vitest run scripts/lib/conteos-confianza.test.mjs`.

Prueba HTTP nueva, **solo en Wrangler local aislado**, antes de reutilizar sus rangos de caché: `node probar-confianza.mjs http://localhost:8792`. Conserva también `probar.mjs` para la regresión de enlaces cortos.

### Desplegarlo y encenderlo

Desplegar espera la aprobación de quien mantiene el proyecto. Son tres pasos, y el sitio no manda nada hasta el último:

```bash
# 1. El Worker, con la clase nueva: la migración v2 crea el objeto del contador
#    y los enlaces no cambian. Desde esta carpeta, con la sesión de wrangler login.
npx wrangler@4 deploy
ADMIN_TOKEN=<el secreto> node probar.mjs https://c.tinkazo.app   # no suma conteos de prueba
curl -s https://c.tinkazo.app/v1/conteos                          # [] mientras nadie cuente
```

2. Lo que cuida los 100.000 pedidos por día (de arriba): Workers Paid o la regla de límite de pedidos delante de `c.tinkazo.app/v1/contar`.

3. Subir el sitio. En `src/contar.ts` ya está `CONTADOR = "https://c.tinkazo.app/v1/contar"`, y `tmMore2` y `tmMore4` (en `src/i18n.ts` en los dos idiomas y en `terminos.html`) ya dicen que se cuenta. Si el sitio sube en otro día que el 4 de noviembre de 2026, cambiar la fecha de `tmMore4` en esos tres lugares y el `lastmod` de `terminos.html` en `public/sitemap.xml`: el día en que empieza a contar. El sitio sube después del Worker, nunca antes: antes de eso, cada conteo cae en el Worker viejo y gasta un pedido del tope.

Después de subir el sitio, para ver que cuenta: abrir `https://tinkazo.app/?demo=wheel` en un navegador que no pida "no seguir" y, cuando salga el ganador, `GET /v1/conteos` tiene que traer un `practice_done` con `kind: demo` del día (hasta 5 minutos después, por la memoria de las consultas).

Para apagarlo: `CONTADOR = ""` en el sitio, sin tocar el Worker, y en el mismo cambio los términos (`tmMore2` y `tmMore4`) vuelven a decir que todavía no se cuenta nada: una prueba vigila que digan lo mismo. Borrar lo contado no tiene camino en la API, a propósito: se haría con un despliegue que vacíe la tabla.
