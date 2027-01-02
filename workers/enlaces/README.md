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
| `PUT /v1/<id>` con `Authorization: Bearer <borrar>` y, si se quiere, `If-Match: <versión>` | Reescribe los bytes de un enlace que nació para cambiar. `204` con la versión nueva en `ETag`; `412` si la versión pedida ya no es la que está; `409` si no nació para cambiar o pasaron más de 6 horas desde que se creó; `429` pasadas 50 reescrituras, o el cupo de 300 reescrituras por hora por conexión o de 20.000 por día, y también pasados 300 pedidos sin el permiso bueno desde una conexión; `401`, `403`, `404`, `411` y `413` como el alta |
| `DELETE /v1/<id>` con `Authorization: Bearer <borrar>` | Lo borra con el permiso de ese enlace. El navegador que lo creó lo guarda en silencio. La interfaz lo usa solo para las hojas del en vivo |
| `DELETE /v1/<id>` con `Authorization: Bearer <ADMIN_TOKEN>` | Lo borra Tinkazo, a pedido. Existe solo si el Worker tiene el secreto `ADMIN_TOKEN`, de 32 caracteres o más; se compara en tiempo constante |
| `GET /v1/<id>/cuantos` con `Authorization: Bearer <borrar>` | `{"n"}`: cuántos celulares lo están leyendo (ver [Cuántos ya entraron](#cuántos-ya-entraron)) |
| `/v1/nombres/<pedir>` | Los nombres de los enlaces (ver [Los nombres](#los-nombres)) |
| `GET /<id>` | Redirige a `https://tinkazo.app/c/<id>`; el navegador conserva el fragmento |

Límites: 256 KB por enlace, 60 altas por hora por dirección IP (se cuentan en memoria, sin guardar la IP) y 2.000 altas por día en total (`POR_DIA` en `src/index.ts`). De esas 2.000, una conexión sola (en IPv6, el /48) se lleva como mucho un cuarto, 500. Un /48 puede ser de muchas personas, así que un /64 solo, que puede ser el wifi entero de un evento, se lleva como mucho 400 y no deja sin enlaces a sus vecinos. Quien maneja varios /64 de ese /48 sí lo puede llenar, y sus vecinos comparten el enlace largo hasta el día siguiente. El tope del día era de 20.000, y 20.000 × 256 KB llenan los 5 GB gratis de la cuenta en un día. Con 2.000 son 512 MB por día y llenarlos lleva unos diez. Si el uso real pasa de 2.000 enlaces por día, se sube `POR_DIA` (la cuenta ya está en Workers Paid).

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

Desde el 16 de noviembre de 2026, en producción desde el 25 de noviembre. Con el QR de espectadores de la espera en grande a la vista, quien organiza puede cambiar el juego. La sala reescribe su propio enlace con el juego nuevo, cifrado con la misma clave, y los celulares que ya escanearon lo vuelven a leer antes del show (`src/enlace-corto.ts`, `actualizarCorto` y `releerCorto`). El QR no cambia y el servicio sigue sin ver nada:

- **Solo cambia un enlace que nació para cambiar.** Un comprobante no puede cambiar nunca: con una reescritura libre, quien armó uno podría cambiarlo por el de otro sorteo después de compartirlo. Un `PUT` a un enlace creado sin `?cambia=1` contesta `409`. Y la página del enlace corto (`src/c.ts`) no abre un comprobante ni un evento desde un enlace que puede cambiar: lo dice como un enlace roto.
- **Con el permiso de ese enlace**, el mismo que sirve para borrarlo, y desde los mismos orígenes que el alta.
- **Sin pisar una versión más nueva.** La sala manda la versión que tiene anotada en `If-Match`; un reintento lento u otra pestaña con una versión vieja reciben `412`. Dentro de lo cifrado va además un contador, y el celular nunca vuelve a uno menor.
- **Todas las versiones de un enlace miden lo mismo.** La página rellena el contenido hasta un múltiplo de 256 bytes antes de cifrarlo: el servicio no puede saber, por el largo, qué juego se eligió. Lo que sí se ve es cuándo se reescribe y cuántas veces: el servicio cuenta las versiones, y la de `ETag` la lee cualquiera que tenga el id, sin la clave. No dice qué cambió.
- **Vence y tiene tope.** Se reescribe hasta 6 horas después de creado y hasta 50 veces (`src/reescribir.ts`), con 300 reescrituras por hora por conexión (en IPv6, por /64) y 20.000 por día en total. En los dos cuenta solo lo que se reescribió: primero se comprueba el permiso, después se aparta el lugar y recién ahí se escribe, así muchos pedidos juntos no pasan el tope. Si al final no se escribió, el lugar vuelve. Los pedidos sin el permiso bueno se cuentan aparte, 300 por hora por conexión (en IPv6, por /48), y pasados esos solo se frena a quien no lo trae: quien no tiene permisos no deja sin reescribir a la sala que comparte su wifi. Las 300 hechas sí se comparten entre todos los enlaces de esa conexión: alguien del mismo wifi que reescriba mucho sus propios enlaces puede dejar a la sala sin lugar hasta la hora siguiente. No hay una reserva por enlace a propósito: una sola conexión crea hasta 60 enlaces por hora, y con unas pocas reescrituras más para cada uno se llevaría sola su parte del día. Del total, que es de todos, una conexión (en IPv6, el /48) se lleva como mucho un cuarto, 5.000: una sala que use sus 300 por hora doce horas seguidas gasta 3.600. Un /64 solo, como mucho 4.000, para no gastar lo de todo su /48. Mover o confirmar un nombre cuenta en las dos. Esa cuenta va en memoria, como la de la hora. Lo pueden llenar igual cuatro conexiones distintas con enlaces propios. Una reserva que no sume al total tampoco alcanza: el tope de altas del día se llena con menos pedidos. Reescribir no hace crecer lo guardado.
- **La migración:** las columnas `cambia`, `version` y `cambios` se suman a la tabla de enlaces al despertar cada objeto. Los enlaces de antes quedan sin poder cambiar.

Desde el 22 de diciembre de 2026 lo usa también **la pizarra de la noche** (`src/juntos/`): un solo enlace para todo el evento, con dos hojas que se reescriben, la pizarra y la lista. No cambia nada de este servicio. Antes de llegar a los topes (46 cambios o cinco horas y media), la sala abre otra pizarra y deja escrito en la primera dónde sigue: el QR de la pared no cambia. Con la página cerrada más de seis horas ya no se puede, y nace un enlace nuevo. Una lista que cambia sin parar gasta menos de 200 de las 300 reescrituras por hora de su conexión, porque los borradores se van espaciando. El servicio tampoco vence estas hojas: las borra la página que las creó, y nadie más tiene el permiso. Manda el `DELETE` de cada una cuando quien organiza termina el en vivo o a las doce horas del último sorteo (si estaba cerrada, la próxima vez que se abre en ese navegador), y el de una lista que ya no se usa, en el momento. Si ese navegador no vuelve a abrir Tinkazo, quedan guardadas. Para borrarlas a pedido alcanza con el id del enlace: la clave de la lista está solo adentro de la pizarra, así que sin ella nadie más la puede abrir. El largo de la hoja de la lista crece de a dobles desde 4 KB: el servicio ve de qué tamaño es la lista, más o menos, y no cuánta gente hay. Un celular con la página a la vista lee unas 700 veces en una hora de evento. Con 300 celulares son unas 60 lecturas por segundo en promedio y unas 100 en el pico, mientras puede empezar un premio, todas al objeto que guarda esa pizarra (`node scripts/carga-juntos.mjs`, contra un servicio local). Una pizarra no se guarda en ninguna caché y leerla no tiene tope por dirección: cada lectura es un pedido y una fila leída. Esas más de 200.000 lecturas de una hora pasan los 100.000 pedidos por día del plan gratis, así que cuentan con el plan de pago que la cuenta ya tiene.

## Los nombres

Un enlace puede llevar un nombre: `tinkazo.app/devfest` en vez de `tinkazo.app/c/Ab3dE6gH#…` (issue 535). Sirve para la noche en vivo y la página de un evento. En el sitio, detrás de `VITE_NOMBRES`. A una campaña no se le ofrece: su dirección trae la clave que abre los nombres de quienes se anotan, y con un nombre fácil de adivinar esa clave quedaría al alcance de quien tenga esta base.

**El servicio no sabe qué nombre guarda.** El enlace de siempre lleva su clave después del `#`, que no llega a ningún servidor. Un nombre no tiene `#`, así que el navegador saca de él dos cosas distintas (`src/nombre/clave.ts`, PBKDF2 con 600.000 vueltas y HKDF): `<pedir>`, 32 bytes con que lo pide, y la clave con que abre lo guardado. Acá llega y se guarda solo la primera, y al lado, cifrado con la segunda, adónde lleva. Todo lo guardado mide lo mismo.

| Pedido | Qué hace |
| --- | --- |
| `GET /v1/nombres/<pedir>` | Los bytes cifrados, o `404`. Con `X-Nombre-Dado: 1` si Tinkazo se lo dio a una marca |
| `GET /v1/nombres/<pedir>/libre` | `{"libre": true}` o `{"libre": false}`, y nada más: lo mismo para uno en uso que para uno que descansa. Con `?e=<enlace>`, y solo si Tinkazo lo guardó para ese enlace, dice además `"dado": true` |
| `POST /v1/nombres/<pedir>` con `{"e", "p", "d"}` | Lo toma para el enlace `e`, con su permiso `p`. `201 {"permiso"}`, el del nombre. `409` si no está libre. Si el enlace llevaba otro, se cambia en el mismo pedido y, si el nuevo no sale, el de antes queda. Repetido para el mismo enlace vuelve a salir bien, con un permiso nuevo: así se recupera uno cuya respuesta se perdió |
| `PUT /v1/nombres/<pedir>` con el permiso del nombre y `{"e", "p", "d"}` | Lo lleva a otro enlace. `204` |
| `DELETE /v1/nombres/<pedir>` con el permiso del nombre | Lo deja. `204` |
| `DELETE /v1/nombres/<pedir>?como=` con `ADMIN_TOKEN` | Lo saca Tinkazo: `descansa` (sin nada es esto), `reserva` o `libre`. Con `?como=reserva&para=<enlace>` queda guardado para ese enlace, y solo ese lo puede tomar. `204` |

**De quién es y cuánto dura.** De quien tiene el permiso del enlace al que lleva, uno por enlace. Dura treinta días desde la última vez que alguien entró con su enlace todavía vivo, y se anota una vez por día como mucho. Uno que se dejó, o que venció, descansa treinta días antes de ser de otra persona, para que quien lo tenía anotado no termine en el evento de un desconocido. Siempre, también el que se dejó al minuto: ya se pudo dictar o proyectar. Quien lo dejó, o lo cambió por otro, lo puede volver a usar mientras descansa, con el permiso que le quedó en su navegador: cambiarlo no lo pierde. El que sacó Tinkazo no se recupera.

**Qué se borra y cuándo.** Lo cifrado, que es adónde lleva, se borra al dejarlo o al vencer, aunque nadie lo vuelva a pedir: cada objeto tiene una alarma para cuando vence el primero. Mientras descansa queda una huella de su permiso y de qué enlace era, y después nada. Si se borra el enlace, no queda anotado qué nombre llevaba. El nombre de una noche que terminó sigue contestando hasta que vence, para que la página diga que ese evento ya terminó y no que nunca existió. Si el borrado se pidió por correo, se va también adónde llevaba el nombre.

**Cada error dice qué pasó** (`nombre-no-existe`, `nombre-ajeno`, `enlace-no-existe`, `enlace-ajeno`): el sitio tira un permiso solo con uno de los dos primeros. Un `404` sin ese motivo, como el que contesta una versión que no conoce los nombres, no le hace perder a nadie el suyo.

**Los topes** (`PEDIDOS_POR_ENLACE` y `TOPES_DE_NOMBRES` en [`src/nombres.ts`](src/nombres.ts)). Por enlace, 12 nombres nuevos pedidos cada treinta días, estén libres o no, y aparte 12 cambios a uno que ya se tenía. Uno que se dejó se guarda treinta días, y guardarlo más pide volver a él, que se cuenta: con un solo enlace nunca hay más que unas decenas guardados, por más meses que se insista, ni se le termina el cupo a un wifi entero. Confirmar el que lleva no cuenta, y lo que rechaza otro tope, tampoco. Pasado el suyo contesta `cupo-enlace`, con lo que falta en `Retry-After`, y el sitio ofrece los que ya usó. Por conexión y, en IPv6, por /48: 20 nombres pedidos por día, 60 preguntas de si está libre por hora y 1.000 por hora de nombres que no existen, ajenos que se quieran mover o dejar, o pedidos con un enlace que no es de quien pide. Y 2.000 tomados por día entre todos, tantos como los enlaces que se pueden crear: ese cupo cuenta solo los que de verdad se tomaron, y se gasta recién después de comprobar que el enlace es de quien pide. Confirmar un nombre o llevarlo a otro enlace gasta las reescrituras de la conexión, y cuando no quedan, 20 por hora propias de ese enlace, que nadie puede gastar sin su permiso. Las que se hicieron cuentan también en el tope de reescrituras del día, que es de todos. Un pedido sin el permiso del nombre no suma ahí. Quedan anotados, así que no vuelven a cero cuando el objeto se duerme. El intento de abrir uno se gasta antes de mirar y se devuelve si existe: muchos pedidos a la vez no pasan todos. Lo que una conexión ya abrió sigue abriendo en ella por una hora, también sin intentos.

**Qué queda de la dirección de quien pide.** La dirección no se escribe. Va una huella hecha con una clave al azar que cambia cada día, y esa clave está en la misma base: quien tenga la base entera puede probar direcciones hasta dar con las de ese día. Dice qué conexión pidió, preguntó o falló, y cuántas veces, sin decir qué nombre. La clave se borra con el primer pedido del día siguiente, y desde ahí las huellas de ayer no se pueden rehacer. Si nadie pide nada, queda hasta que alguien pida.

**Lo que no cubre, y se dice:**

- **Un nombre fácil se adivina.** Quien lo sabe o lo acierta, entra. Por eso, en una noche en vivo, el celular que entra por un nombre no ve pasar la lista mientras espera y la persona escribe su nombre y su apellido para encontrarse. Es una cortesía de la pantalla y no un candado: el celular baja la lista entera, porque el juego la necesita, y quien abre la dirección con el final cambiado en otra pestaña, o mira adentro de la página, la lee. Dura hasta el resultado: con el resultado cualquiera lo puede comprobar, y comprobarlo muestra la lista. El nombre de un evento abre su página, con quién ganó y la lista desde el principio. Las dos cosas se le dicen a quien organiza cuando lo elige. Para una lista que no puede ver cualquiera va el QR o el enlace entero, que no se adivinan.
- **Quien se lleve la base puede probar nombres.** Cada prueba cuesta 600.000 vueltas, y eso frena poco: la cuenta es la misma para todos los nombres, así que una lista de palabras se prepara una sola vez y sirve para la base entera. Con una placa de video, cien mil palabras son cuestión de minutos. Con cada acierto sale el enlace y su clave, y con eso la lista de esa noche, si no se borró, o la dirección de la campaña. Un nombre que está en un diccionario no esconde nada de quien tenga la base. Y sin adivinar nada, la base ya dice a qué enlace lleva cada nombre, y por cómo es ese enlace, si es una noche en vivo, un evento o una campaña.
- **Lo borrado tarda en irse del todo.** Cloudflare guarda treinta días de historia de cada base para poder recuperarla. En ese tiempo, quien maneje la cuenta de Cloudflare puede volver a un momento anterior, con los nombres que se sacaron, las huellas de cada día y la clave con que se hicieron.
- **Se puede averiguar qué nombres existen.** Preguntar si uno está libre es justamente eso. Los topes lo hacen lento desde una conexión.
- **El que sirve el sitio ve la dirección que se pide**, como en cualquier página: `tinkazo.app/devfest` llega a Vercel. Con esa dirección, quien vea el registro puede entrar como cualquiera que la sepa. La base de este servicio no la dice, pero se puede adivinar.
- **Con varios enlaces propios se puede gastar el cupo de nombres nuevos de un wifi.** Son 20 por día, y cada enlace gasta hasta 12. Con el cupo gastado, desde ese wifi no se pone un nombre nuevo hasta el día siguiente. Los que ya están puestos siguen, se confirman y se llevan a otra noche, y con los datos del celular se puede poner uno: la página lo dice, y lo que rechazó ese wifi no le gastó al enlace los suyos. Gastar las preguntas de si está libre no frena a nadie: la página lo pide igual y el servicio contesta. Subir ese cupo para quien trae un enlace propio dejaría juntar nombres a quien cree muchos.
- **Quien prueba nombres desde el wifi de un salón** gasta los 1.000 intentos de esa conexión. El nombre que alguien ya abrió desde ese wifi en la última hora sigue abriendo para todos. La pantalla de quien organiza cuenta como una de esas veces: mientras tiene abierta la invitación o la lista en grande, le confirma el nombre al servicio al abrirla y cada diez minutos. El de un evento no tiene esa confirmación. Si quien organiza está en otra red y nadie lo abrió antes desde el wifi, no abre hasta la hora siguiente, y la página manda a entrar con el QR, que anda igual, o con los datos del celular.

**Las reglas** de qué nombre vale (páginas del sitio, marcas grandes, malas palabras) las cumple el sitio, al elegirlo y al abrirlo (`src/nombre/reglas.ts`): el servicio no las puede mirar. Uno guardado por fuera de la página no abre en ningún lado. Una marca que prueba que es suya se le da a mano, atada a su enlace, así nadie más lo puede tomar en el medio:

1. La marca lo escribe en Tinkazo y toca Escribirnos. El correo llega con el nombre y, al lado, el enlace para el que lo quiere, sin su clave.
2. Comprobar que quien escribe es la marca.
3. Guardárselo a ese enlace. Dura treinta días, y se repite si hace falta más:

   ```bash
   curl -i -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "https://c.tinkazo.app/v1/nombres/$(node nombre.mjs banco-tal)?como=reserva&para=<enlace>"
   ```

4. Avisarle que lo elija otra vez, en el mismo lugar. Ahora la página se lo deja usar, y abre para todos.

Desde ahí es suyo como cualquier otro, y lo puede llevar a su próximo evento. Si lo deja o vence, hay que volver a dárselo. El repositorio no dice qué marcas lo tienen. Para que nadie lo use, tampoco una marca, va `?como=reserva` sin `para`.

**Sacar uno a pedido**, por ejemplo si se hace pasar por otro. Deja de abrir en diez segundos como mucho (es lo que cada lugar donde corre el servicio recuerda un nombre recién abierto, y lo mismo tarda en verse uno que se llevó a otro enlace) y descansa treinta días:

```bash
curl -i -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "https://c.tinkazo.app/v1/nombres/$(node nombre.mjs devfest)"
```

## Cuántos ya entraron

Quien organiza ve cuántos celulares siguen la noche, para saber cuándo arrancar (issue 751). Cada celular elige al azar una marca de doce letras para esa noche y la manda con cada lectura (`GET /v1/<id>?a=<marca>`). El objeto que guarda el enlace junta las marcas distintas de la última hora, en memoria: no escribe nada, no anota ninguna dirección y la marca no se repite de una noche a otra. Si el objeto se apaga, el número se rehace con las lecturas que siguen. Son celulares y no personas, y es una hora y no un momento porque un celular con la pantalla apagada no lee: con un rato corto, el número bajaba mientras la gente esperaba.

**La memoria de un segundo.** Las lecturas con marca salen de una memoria de un segundo en cada lugar donde corre el servicio (`src/seguidas.ts`). Dos mil celulares leyendo cada tres segundos son unas 670 lecturas por segundo, y al objeto le llega cerca de una por segundo de cada lugar. Un celular puede leer algo de hace un segundo. Las lecturas sin marca, que son todas las del sitio sin la bandera, van al objeto como siempre.

**Es una guía y no una prueba.** Quien tiene el enlace puede inventar marcas. Hay un tope de 5.000 por enlace y 40.000 por objeto, y ninguna decisión del sorteo mira este número.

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

Para ver el sitio entero contra este código, sin wrangler: `node scripts/probar-nombres.mjs`, desde la raíz.

`probar.mjs` crea un enlace, lo lee, prueba los límites, la redirección, los nombres, el conteo y el borrado con el permiso del enlace, y no deja nada guardado. Con `ADMIN_TOKEN` en el entorno prueba también el borrado a pedido; sin él, lo saltea. Del contador prueba lo que se rechaza y la lectura; en local, además, suma conteos de prueba y los lee de vuelta (contra producción no: quedarían en los números públicos), y con `--tope` (después de la dirección) el tope por dirección y por hora, que deja esa dirección una hora sin contar.

La dirección `c.tinkazo.app` es un registro AAAA a `100::` con el proxy de Cloudflare, creado el 21 de octubre de 2026; el sitio sigue en Vercel y su DNS no cambió.

## Los errores de la gente

Cuando algo falla en el sitio, la página avisa sola (issue 525): qué código, en qué página, en qué paso y en qué guion, sin ningún dato de la persona. Este servicio junta los iguales, y el [vigilante](../vigilante/README.md) manda los correos. Qué quiere decir cada código está en [docs/errores.md](../../docs/errores.md).

| Pedido | Qué hace |
| --- | --- |
| `POST /v1/errores` con `{"c", "p", "s", "v", "l", "m", "o", "t", "k"?, "u"?}`, hasta 700 bytes | Suma uno a lo de hoy y responde `204`. Solo desde `https://tinkazo.app` (y `www`). `400` si algo no está en las listas, `413` si es largo, `429` pasado un tope, `503` si no se pudo guardar. El aviso de prueba (`SITIO-99`) pide además la clave |
| `GET /v1/errores?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` con `Authorization: Bearer <ERRORES_TOKEN>` | `{"filas", "horas", "cortes"}`. No es público: diría dónde fallamos. Sin el secreto cargado, o con menos de 32 caracteres, contesta `401` siempre |

**Qué lleva un aviso.** Todo sale de las listas de [`src/errores.ts`](src/errores.ts), que el sitio comparte: `c` el código, `p` la página, `s` el paso, `v` la versión publicada, `l` el idioma, `m` el modo, `o` si había conexión, `t` el tipo del error, `k` una pista (una palabra de la lista, nunca el texto del error) y `u` hasta tres lugares del código publicado. El navegador y el sistema los lee el servicio de la cabecera que ya llega y guarda solo la familia, el número mayor y el sistema. Nunca el mensaje del error, ni nombres, listas, correos, cuentas, cupones, enlaces o la dirección IP. Un campo de más y se rechaza entero.

**Qué guarda.** Un renglón por día (UTC) de los iguales, con cuántos y con qué navegadores, y aparte cuántos de cada código hubo en cada hora. Se borra a los 30 días, también si no llega ningún error nuevo: leer borra lo vencido, y el vigilante lee cada diez minutos. Vive en la misma clase `Contador`, en otro objeto (`errores`) y con sus propias tablas. Sin una clase nueva, este servicio puede volver a una versión anterior.

**Lo inventado no pasa por publicado.** El sitio publica en cada armado `errores.json`, con su versión y los nombres de sus guiones. El servicio lo mira cuando llega una versión que no conoce, cada cinco minutos como mucho (a los quince segundos si la lectura falló), y recuerda las últimas doce. Los avisos que llegan mientras se lee esperan esa misma lectura. Una versión que no existe queda como `otra`, y un guion que no es de esa versión se descarta. El aviso entra igual, con topes propios por día para que no le saque lugar a ninguno de verdad, y el vigilante no le gasta sus correos.

**Los topes**, pensados para que nadie calle un aviso de verdad con avisos inventados (`TOPES` en [`src/libro-errores.ts`](src/libro-errores.ts)):

- Por conexión y por hora: 300 comunes y, aparte, 20 urgentes de cada código (lo grave, lo que toca dinero y lo que pasa en pleno sorteo oficial). Un salón entero sale por una sola conexión, y quien organiza también: por eso un error que no para no tapa a otro, y el primero urgente del día de cada código entra siempre. En IPv6 cuenta el /48.
- Por código y por día: 300 comunes y 60 urgentes, cada código con su cuenta. Llenar uno no tapa a otro. Lo común tiene además 1.500 por día entre todos, y 200 iguales. Lo que dice una versión que no existe tiene los suyos: 60 comunes y 20 urgentes por código, 300 comunes entre todos y 60 renglones con detalle.
- 300 renglones con detalle por día, y diez nuevos por conexión y por hora. Pasado eso, un error nuevo no se pierde: se suma al renglón general de su código, que siempre tiene lugar y dice `varias` en la versión.
- Lo que un tope corta se cuenta y sale en el correo.

**Los números del plan gratis.** Cada aviso escribe dos filas. El peor día posible, con todos los códigos llenos y miles de conexiones, escribe menos de 15.000 de las 100.000 filas por día (una prueba lo comprueba). El vigilante hace 144 lecturas por día. Un pedido rechazado también cuenta como un pedido, igual que en el contador.

**Lo que no puede evitar, y se dice:** cualquiera puede mandar avisos inventados con un guion, y quien copia la versión publicada no se distingue de una pestaña de verdad. Son señal y no prueba, y los correos lo dicen.

**Del lado del sitio** (`src/errores/`): el oyente va en `version-nueva.ts`, que ya cargan todas las páginas, y lo demás baja solo si algo falla. Cada error sale una vez por pestaña, con cinco avisos por pestaña como mucho. Antes de armar uno se mira si ya hubo otro igual, y cada código tiene ocho intentos por página: un error que se repite en cada cuadro del show no la traba. Lo de una extensión se descarta antes y no gasta esos intentos. Si el servicio contesta 500 o más, el aviso sale una vez más a los treinta segundos. Con un `429` u otro 4xx no insiste, y uno urgente no se da por mandado: sale si vuelve a pasar. Rigen las mismas reglas que en el contador para quién avisa (solo `tinkazo.app`, sin navegadores automatizados y sin quien pide que no lo sigan). Si el sitio sale antes que este servicio, el de antes contesta `404` y la página no insiste. Para apagarlo: `ERRORES_URL = ""` en `src/errores/avisar.ts` y sacar `tmErrores` de los Términos en el mismo cambio.

### Desplegarlo

Espera la palabra de quien mantiene el proyecto. El servicio va antes que el vigilante. El sitio puede salir antes que los dos: mientras tanto muestra el código de cada error y, con el `404` del servicio de antes, no insiste.

1. **Este servicio**, con su secreto nuevo: `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`, `npx wrangler@4 deploy` y `npx wrangler@4 secret put ERRORES_TOKEN`. Comprobar que un enlace de antes abre, que `curl -s -o /dev/null -w "%{http_code}" https://c.tinkazo.app/v1/errores` da `401` y que `node probar.mjs` pasa.
   Lo mismo cada vez que la lista de páginas (`PAGINAS`, en `src/errores.ts`) suma una, como `vivo`: primero este servicio y después el sitio. Al revés, los avisos de esa página vuelven con `400` y se pierden.
2. **El vigilante**, con el mismo secreto ([docs/operacion.md](../../docs/operacion.md), El vigilante). Después, `ERRORES_TOKEN=<el secreto> node scripts/errores.mjs --probar`: el correo tiene que llegar en diez minutos.
3. **El sitio**, con los Términos en la misma publicación. Si sube otro día que el 16 de diciembre de 2026, se cambia `FECHA_DEL_AVISO_DE_ERRORES` (`src/errores/fecha.ts`), la fecha en `tmErrores` y `tmMore4` (`src/i18n.ts`, `src/i18n-modo-oficial.ts` y `terminos.html`, una prueba dice cuál falta) y se corre `node scripts/fechas-del-mapa.mjs`.

## El contador anónimo del embudo

Para medir el recorrido del organizador sin datos personales: sin nombres y sin rastreadores de terceros. Es la sección 4.8 de la arquitectura de métricas del proyecto; los eventos y sus propiedades son los de la 4.5, con los agregados del onboarding que aceptó la 4.9.

| Pedido | Qué hace |
| --- | --- |
| `POST /v1/contar` con `{"e", "p"?, "ref"?}`, hasta 512 bytes | Suma uno a lo de hoy y responde `204`. Solo desde `https://tinkazo.app` (y `www`); `400` si algo no está en la lista cerrada, `413` si pasa de 512 bytes, `429` pasado un tope |
| `GET /v1/conteos?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` | Las sumas por día, crudas y públicas, desde cualquier origen: `[{"dia", "e", "p", "ref"?, "n"}]`. Sin fechas, los últimos 30 días (UTC); hasta 92 días y 5.000 filas por consulta. Se puede guardar 5 minutos |

**La lista cerrada** está en [`src/conteo.ts`](src/conteo.ts), y el sitio toma de ahí los tipos (`src/contar.ts`): un evento, una propiedad o un valor que no está en la lista no compila en el sitio, y el Worker lo rechaza entero.

**El Worker se despliega antes que el sitio** cada vez que la lista cerrada suma un evento o un valor. Al revés, el sitio manda algo que el Worker desplegado todavía no conoce: cada conteo vuelve con `400`, no se suma, y cada pedido rechazado gasta uno del tope de 100.000 por día que la cuenta comparte con los enlaces. Ninguna CI despliega el Worker: se hace a mano, desde esta carpeta (más abajo). Pasa con `google_window`, que nace con `closed` y `late` y suma `timeout` y `no_api` en el mismo cambio: el Worker con esos cuatro valores va primero, y recién después sube el sitio que los manda. Lo mismo con `entry_open`, que el sitio manda solo con `VITE_PERMISO` prendida.

| Evento | Cuándo lo manda el sitio | Propiedades |
| --- | --- | --- |
| `tutorial_open` | Se abre "¿Cómo se usa?" | `step` (1 a 4); `from`, opcional: `offer`, `button`, `menu`, `end` |
| `practice_done` | El ensayo o la demo llegaron al ganador | `kind`: `practice`, `demo` |
| `account_connected` | La primera cuenta conectada de la pestaña (retomar una sesión no cuenta) | `kind`: `google`, `email`, `freighter`, `test`, `key` (con la huella); `from`, opcional: el origen (abajo) |
| `oficial_step` | Una etapa del paso para dejar la cuenta lista de una cuenta de Google o de correo, solo en la red principal, una vez por pestaña y por etapa | `paso`: `abrio` (se abrió), `cupon` (se canjeó un cupón nuevo, el mismo cupón otra vez no cuenta), `activada`, `protegida`, `lista`, `prueba` (el cambio a Prueba se pidió y salió) |
| `cupon_llegada` | Se abrió un enlace con un cupón con la forma correcta (`#cupon=`), en Oficial y una vez por pestaña. Cuenta la forma del código, no si el cupón sirve, y nunca manda el código | `donde`: `app` (dentro del navegador de otra aplicación) u `oficial` (cualquier otro navegador). Quien lo abre en una app y después lo copia afuera suma las dos |
| `list_ready` | La primera lista de dos o más de la pestaña, puesta por la persona | `source`: `paste`, `typed`, `csv`, `luma`; `size`: `2-9`, `10-49`, `50-199`, `200+` |
| `list_shown` | "Mostrar la lista en grande" | — |
| `seal_sent`, `seal_confirmed`, `seal_failed` | Se pide sellar con cuenta, se confirma o falla | `network`: `mainnet`, `testnet`; en la falla, `error`: la clave de `errorKey` (`src/stellar/errores.ts`); al confirmar, `from`, opcional: el origen (abajo) |
| `draw_confirmed`, `draw_failed` | El sorteo anclado queda grabado o no se pudo grabar | `network`; en la falla, `error` (las mismas claves) |
| `share` | Se copia o se comparte el mensaje, se avisa al ganador o se muestra el QR en grande | `channel`: `copy`, `native`, `whatsapp`, `email`, `qr_big`, `event`; `ref` si el sorteo está anclado (un evento va sin `ref`) |
| `proof_open` | Se abre un comprobante anclado (con `ref`) o un enlace de evento (sin `ref`) | `via`: `long`, `short`, `qr`, `video` |
| `proof_verdict` | Termina la verificación de un comprobante anclado. Sale antes de su show, así que no dice que la persona haya visto quién ganó | `verdict`: `green`, `yellow`, `red`, `error`; `ref` siempre |
| `proof_trust` | Respuesta opcional después de comprobar, solo si hay un resultado sobre el que opinar: en verde, o en rojo cuando el sorteo se hizo y lo que no cuadra es el comprobante (mientras se espera el sorteo, si no se pudo terminar de comprobar, o si el rojo es de un sorteo que no se hizo o que no existe, la pregunta no aparece). El sitio la manda desde el 16 de diciembre de 2026 | `answer`: `yes`, `no`, `unsure`; `ref` siempre |
| `reveal_next` | Quien sortea pasa al siguiente en la revelación de a uno | — |
| `absent_marked` | Quien sortea marca "No está" y se saca a otra persona | — |
| `list_saved` | Se guarda una lista para volver a usarla en el mismo navegador | — |
| `list_reused` | Se vuelve a usar una lista guardada | `age`: `same_day`, `week`, `older` |
| `preview_own_list` | Se prueba el show con la lista propia, sin ganador y sin grabar (sale también de la demo y del ensayo) | — |
| `video_made` | Se arma el video del resultado | `format`: `mp4`, `webm`; `result`: `ok`, `fail`, `unsupported` |
| `video_shared` | Se manda o se descarga el video | `channel`: `native`, `download` |
| `proof_cta` | Quien miró un comprobante o un video toca "Hacer mi sorteo" | `from`: `proof`, `video` |
| `entry_open` | Alguien toca Entrar, una vez por pestaña. Contra `account_connected`, dice cuánta gente se va con la ventana de entrar abierta | `from`: `portada`, `tecla` (la de sortear), `otra` |
| `google_window` | Entrar con Google con la ventana ya cerrada: sale el aviso de que se cerró antes de entrar, se entra igual con la ventana cerrada hace más de 6 segundos, vence el plazo largo de 50 segundos sin cuenta, o el SDK no deja mirar sus pedidos y vuelve la regla de los 6 segundos | `what`: `closed`, `late`, `timeout`, `no_api` |
| `entry_key` | Se pidió la huella para entrar, y cómo terminó | `end`: `in` (entró), `none` (no había ninguna llave), `no` (la persona dijo que no), `closed` (esa llave no abre), `google` (falta pasar por Google), `error`; `way`: `list` (con las llaves que ese navegador recuerda) o `silent` (preguntándole al navegador); `took`, opcional, con `none`: cuánto tardó en decirlo, `0-150`, `150-300`, `300-500`, `500-700` o `700+` milisegundos |

**Los límites del conteo una vez por pestaña** (`contarUnaVez` en `src/contar.ts`): la marca de lo ya contado vive en
`sessionStorage`. Sin ese almacenamiento (modo privado o datos bloqueados), `cupon_llegada` y cada etapa de `oficial_step`
se cuentan de nuevo en cada recarga. Y un canje que el servidor aceptó pero cuya respuesta se perdió queda fuera del total:
al reintentar, el servidor contesta que ese cupón ya se canjeó por esa cuenta y eso tampoco cuenta. Son límites aceptados del conteo, no un
cambio de lo que se guarda.

**El origen** (`from` en `account_connected` y en `seal_confirmed`) es de qué enlace llegó quien sortea: la marca `?o=` de la dirección a la que entró, una palabra de la lista cerrada `ORIGENES`: `home` (la portada, y lo que se asume sin marca), `aula`, `meetup`, `ruleta`, `eventos`, `proof` (el comprobante de otro sorteo) y `video`. La pestaña la recuerda mientras vive, y `conOrigen` la pone dentro de un enlace para que siga al cambiar de navegador en los enlaces que la usen; no lleva nada de nadie. `?o=qr` y `?o=short` son otra cosa: dicen por dónde se abrió un comprobante (`via`).

`ref` es `{"net", "contract", "id"}`: la red, el contrato y el número del sorteo, que ya son públicos en la cadena, y el contrato tiene que ser el oficial de esa red en `src/stellar/deployments.json`: un sorteo de otro contrato (un enlace fabricado) no se cuenta. Por eso, **cuando cambia `deployments.json` (el contrato de mainnet), el Worker se vuelve a desplegar**: hasta entonces, nada de mainnet con referencia entra. Ningún evento de antes del sello lleva nada que identifique a nadie. Lo que no está en la lista no se cuenta: por ejemplo, "Bajar la foto" del diálogo de compartir.

**Excepción exclusiva de `proof_trust`:** admite también contratos anteriores oficiales de `deployments.json`, solo con `ultimoId` entero seguro no negativo y un número de sorteo dentro de ese tope. El resto de los eventos conserva referencias del contrato vigente. Esta admisibilidad no demuestra que exista el sorteo: no se añade ninguna consulta a Stellar. Un POST válido repetido suma otra vez, sin idempotencia ni unicidad de personas.

**Lo que guarda:** una fila por día (UTC), evento, propiedades y sorteo, con cuántas veces pasó. Nada más: ni el evento suelto, ni la hora, ni la dirección IP, ni el modelo del navegador, ni cookies, ni un identificador de persona, de equipo o de sesión. Cada conteo se escribe al llegar, una fila escrita por conteo: hasta 20.000 por día en el objeto `conteos` y otras 20.000 en `visitas`. Juntarlos en memoria y escribir una vez por minuto, como sugiere §4.8, se probó el 22 de octubre y se descartó: un objeto quieto se apaga antes de su alarma y pierde lo que tenía, sin aviso, justo cuando hay poco movimiento. Fuera de la cadena no hay nada que una un paso con el siguiente, a propósito: el seguimiento por cuenta (cuánto tarda alguien en hacer su primer sorteo, quién vuelve) sale de la cadena, con el script de métricas.

**Visitas (envío apagado).** Los Términos ya lo dicen, en los dos idiomas, con el día desde el que se puede contar (`src/visitas-desde.ts`, el único lugar donde está). Para prenderlo, en este orden: se despliega este servicio, se pone `VITE_VISITAS` en `1` y se publica el sitio, con su fila en la tabla de banderas de [operacion.md](../../docs/operacion.md) una línea en [privacidad.md](../../docs/privacidad.md) y [privacy.en.md](../../docs/privacy.en.md), y la de la vigencia de los Términos (`tmMore4`), que hoy no nombra ese día. Aunque se prenda antes, no cuenta hasta las 12:00 UTC de ese día, cuando ya empezó en todo el mundo: el primer día completo es el siguiente. Para apagarlo, se saca la variable y se publica. Ejemplo: `{"e":"visita","p":{"pagina":"portada","navegador":"nuevo"}}`. Solo se acepta una página de `PAGINAS` en `src/conteo.ts` (sin nombres ni códigos) y una marca: `nuevo`, `mes`, `semana`, `dia` u `otra`. Nunca la fecha anterior. Las filas salen en la misma consulta pública, con el mismo límite de 5.000 filas entre ambos objetos. Si `visitas` no contesta, la consulta devuelve los conteos solos, con `Cache-Control: no-store`: que un día no traiga visitas puede ser eso.

Son **navegadores, no personas**. Para el mes se suman `nuevo` y `mes`; para el día también `semana` y `dia`. En una semana que cruza dos meses, sumar `nuevo`, `mes` y `semana` puede contar dos veces un navegador. Dos equipos cuentan por separado, una ventana privada parece nueva y Safari puede borrar la fecha tras siete días de uso sin visitar el sitio. Quien pide que no lo sigan no aparece.

**Lo que no puede evitar, y se dice:** cualquiera puede mandar conteos inventados con un script. Por eso los conteos son señal y no prueba: se muestran al lado de lo que sí está en la cadena, y se publican crudos.

**Los topes**, para que nadie lo llene ni le quite el plan gratis a los enlaces (los dos comparten las 100.000 filas escritas y los 5 millones de filas leídas por día de la cuenta):

- 5.000 conteos y 60 consultas por dirección y por hora, en memoria, como el tope de los enlaces: la IP no se guarda, y si el objeto se duerme vuelven a cero. En IPv6 cuenta el /64, no la dirección entera (con la entera, un solo bloque /64 daba millones de topes). Se recuerdan hasta 20.000 direcciones por hora; con el mapa lleno, una dirección nueva espera (antes se vaciaba, y vaciarlo se podía forzar).
  Los 5.000 conteos por hora (eran 1.000) cubren un evento entero de unas 150 personas que sale por una sola conexión, con el wifi de un salón. Vale desde que se despliegue este servicio: hasta entonces el que está publicado sigue con 1.000 y con lo que ya tiene.
- Por objeto (`conteos` y `visitas`, con cupos por dirección también separados), 20.000 conteos por día, y 2.000 combinaciones distintas por día (evento, propiedades y sorteo): con el día lleno, solo suman las que ya existen.
- 500 consultas por día que leen la base; una consulta repetida sale de la memoria durante 5 minutos.

**Si el sitio sale antes que este servicio:** el servicio publicado hoy rechaza (400) lo que todavía no conoce. El sitio lo toma así. La cuenta conectada con la red o con el origen tarjeta se reenvía una vez sin esa novedad, y se cuenta como antes. Las etapas del paso de la cuenta (`oficial_step`) y la llegada con cupón (`cupon_llegada`) no tienen equivalente anterior: el sitio manda la primera, ve el rechazo y descarta en silencio las demás de esa pestaña. Hasta desplegar este servicio no se cuentan. Con el servicio ya desplegado, todo sale una sola vez y completo.

**Lo que los topes no cuidan, y cómo se resolvió:** en el plan gratis, la cuenta de Cloudflare tiene 100.000 pedidos por día para todos sus Workers, y un conteo rechazado también es un pedido. Pasado eso, `c.tinkazo.app` dejaría de abrir enlaces y QR hasta la medianoche UTC. Había dos caminos (§4.8): Workers Paid (US$5 por mes, 10 millones de pedidos por mes) o una regla de límite de pedidos de Cloudflare delante de `/v1/contar`. Se eligió el primero: la cuenta está en Workers Paid, como dice `workers/vigilante/README.md`, y no hay una regla de límite delante de `/v1/contar`. Los conteos y las respuestas de confianza comparten ese cupo con los enlaces, y los topes de abajo siguen valiendo.

**Del lado del sitio** (`src/contar.ts`): solo en `tinkazo.app` (ni localhost, ni las vistas previas, ni los auditores), ni desde un navegador automatizado (`navigator.webdriver`), ni si el navegador pide que no lo sigan (`globalPrivacyControl` o `doNotTrack`). En la demo (`?demo=`) y en el ensayo salen solo `practice_done`, `tutorial_open` y `preview_own_list`. Un verde de un contrato que no es oficial se cuenta como `red` (y el Worker, igual, no lo suma). Se manda con `navigator.sendBeacon` y un cuerpo de texto: sin consulta previa (CORS), sin esperar respuesta y sin frenar nada; si falla, no pasa nada. El QR de un comprobante lleva `?o=qr` antes del `#`, y la página del enlace corto pasa `?o=short`, para saber por dónde se abrió; la página lo saca de la dirección al abrir. Los términos lo cuentan (`tmMore2`, en `terminos.html` y `src/i18n.ts`).

### Respuestas de confianza: prendidas desde el 16 de diciembre de 2026

La pregunta aparece en `verificar.html` solo cuando hay un resultado sobre el que opinar (`preguntaConResultado` en `src/verify.ts`): en verde siempre, y en rojo solo si el sorteo se hizo, es decir, si el contrato oficial tiene grabado el resultado de ese número y lo que no cuadra es el comprobante. Un rojo de un sorteo que todavía no se hizo, de un número que nunca existió o de un contrato que no es el de Tinkazo no la muestra. Mientras se espera el sorteo, si no se pudo leer la cadena o si la ronda no llega, tampoco aparece y no sale nada: aparece cuando se vuelve a abrir el comprobante con el resultado.

El emisor explícito (`src/respuestas-confianza.ts`) reutiliza las guardas del embudo, pero **no usa beacon**: usa fetch CORS legible, sin credenciales ni referente, con un plazo de 10 segundos. Nunca reintenta solo. La pregunta se ofrece solo si el navegador deja escribir y volver a leer en `localStorage` una clave y un valor del largo de la marca real, y eso se prueba una vez, al montarla. Si después el navegador no deja escribir la marca al responder, no sale nada y la pregunta dice que este navegador no deja recordar que respondiste, sin culpar al servicio.

Hay una marca por sorteo en el navegador, que nunca guarda la respuesta ni viaja en la solicitud, y no representa una identidad. Antes de mandar se escribe `saliendo:<código>:<hora>`, con un código al azar propio de ese envío y la hora en que salió, y se vuelve a leer: si no quedó, no sale nada. Con 204 la marca pasa a `1`. Los estados que ve quien responde:

- **Recibida**, con 204, o si la marca ya dice `1` (también si la puso otra pestaña).
- **Enviando**, en otra pestaña (o después de recargar) mientras el envío está en camino: hasta 12 segundos desde la hora de la marca (el plazo y un margen). El botón queda desactivado y, si vence sin confirmación, pasa a la duda.
- **En duda**, sin red, con 5xx, con otra respuesta inesperada o con el plazo vencido: la marca `saliendo:` queda, también al recargar y en otras pestañas, y solo un reintento pedido después de avisar que podría contar dos veces vuelve a mandar.
- **No se guardó**, con 400, 403, 411, 413 o 429, y solo si no queda otro envío de ese sorteo en duda. El envío rechazado se anota como rechazado en `tinkazo.confianza-descartada:<sorteo>`, deshace solo su propia marca (devuelve la que había antes) y nunca toca la de otra pestaña ni una confirmación. Una marca anotada como rechazada no cuenta como duda: si dos envíos se rechazan, en cualquier orden, no queda ninguna. La anotación se borra cuando la marca deja de estar en duda. Si queda una duda anterior o de otra pestaña, se ve el aviso de duda mientras esa marca siga, y la duda no pasa a ser de esta pestaña: si la otra se rechaza después, esta dice que no se guardó.

La vista (`src/ui/confianza.ts`) decide con lo que mostró: si la marca cambió entre el último repintado y el clic, repinta y no manda nada en ese clic. Cuando otra pestaña confirma, manda o deshace su marca, se entera por el evento `storage` y se repinta, y cuando vence el plazo de un envío en camino de otra pestaña, se repinta sola.

El POST existente espera `Contador.sumar` y devuelve 204 solo con `ok`, sin cambiar SQL ni desactivar output gates. La [documentación de SQLite Durable Objects](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) describe que las salidas de red esperan las escrituras anteriores; un fallo hace que el objeto arranque de nuevo y descarta salidas. No se usa `allowUnconfirmed`. El booleano de beacon no prueba almacenamiento.

`SERVICIO_CONFIANZA` en `src/confianza-activacion.ts` apunta a `https://c.tinkazo.app/v1/contar` desde el 16 de diciembre de 2026, independiente de `CONTADOR`, que se enciende aparte. Los términos ES/EN lo describen en presente, con esa vigencia. La condición de la cuota se cumplió con Workers Paid (arriba).

**Comprobación del servicio publicado, hecha el 6 de diciembre de 2026** contra `https://c.tinkazo.app`, con cuatro pedidos inválidos a propósito, que no suman nada:

- `POST /v1/contar` con `{"e":"evento_que_no_existe"}` respondió `400 {"error":"evento"}`.
- `POST /v1/contar` con `{"e":"proof_trust","p":{"answer":"quizas"}}` respondió `400 {"error":"valor"}`.
- `POST /v1/contar` con `{"e":"proof_trust","p":{"answer":"yes"}}`, sin referencia, respondió `400 {"error":"ref"}`.
- `POST /v1/contar` con `{"e":"proof_trust","p":{"respuesta":"yes"}}` respondió `400 {"error":"prop"}`.
- `GET /v1/conteos` respondió 200 con 270 filas. De ellas, 21 traen referencia de la red principal, todas del contrato oficial de hoy, y ninguna es de `proof_trust`.

`validarConteo` (`workers/enlaces/src/conteo.ts`) revisa en este orden: cuerpo, campo, evento, props, prop, valor, falta y ref. Que `proof_trust` con un valor fuera de lista falle por `valor`, y que con `answer` en `yes` y sin referencia falle por `ref`, dice que el servicio publicado conoce el evento `proof_trust`, su propiedad `answer` y sus valores, y que le exige referencia. Eso es lo que se vio.

Lo que no se vio es una respuesta válida aceptada. No se mandó ninguna, a propósito: habría sumado a los totales públicos una respuesta que nadie dio. Lo que hay es una deducción por el código. Las 21 filas con referencia de la red principal son de otros eventos, que validan la referencia con `validarRef` contra `OFICIALES`, y `OFICIALES` sale del `contractId` de `src/stellar/deployments.json` que el servicio lleva adentro: el servicio publicado tiene como oficial el contrato de hoy. La referencia de `proof_trust` se valida por otro camino, `validarRefConfianza`, que lee ese mismo `contractId` y entró al código en el mismo cambio que el evento. Un servicio que conoce `proof_trust` trae entonces esa validación, y con el contrato de hoy como oficial tiene que aceptar la respuesta de un sorteo de ese contrato.

La prueba directa se hace el día en que se prenda la pregunta, con la primera respuesta real: tiene que volver con 204 y sumar una fila de `proof_trust` en `GET /v1/conteos`, que se guarda en memoria hasta cinco minutos.

**Comprobación del 16 de diciembre de 2026**, el día de prenderla, solo de lectura: `GET /v1/conteos` respondió 200 con 176 filas (los últimos 30 días), 25 con referencia de la red principal y ninguna de `proof_trust`. Con un `GET` solo se ve que el servicio está vivo y que todavía no tiene respuestas: que conoce la pregunta sigue apoyado en la comprobación del 6 de diciembre, y no se mandó ningún pedido de escritura.

Para apagarlo, en el mismo cambio: `SERVICIO_CONFIANZA` vuelve a vacío, y se escriben un `tmTrust` y un `tmMore4` nuevos (es y en, en `src/i18n.ts` y `src/i18n-modo-oficial.ts`, y su texto en `terminos.html`) con la fecha en que se apaga: que la pregunta se hizo desde el 16 de diciembre de 2026 hasta ese día, que ya no se hace y que los totales que ya se publicaron siguen públicos. No se vuelve al texto de antes de prenderla, que dejaría de ser cierto. También se escribe igual la vigencia que arma `vigenciaDeLosTerminos` en `src/alta-textos-con-cobro.ts` (es y en), y se saca la marca de la pregunta de `tmQ4B` (`src/i18n.ts`, `src/i18n-modo-oficial.ts` y `terminos.html`), como dice el comentario de `src/confianza-activacion.ts`. Con la vigencia cambia también la fecha de `terminos.html` en el mapa del sitio: la pone `node scripts/fechas-del-mapa.mjs`.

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

2. Lo que cuida los 100.000 pedidos por día (de arriba): ya resuelto, la cuenta está en Workers Paid.

3. Subir el sitio. En `src/contar.ts` ya está `CONTADOR = "https://c.tinkazo.app/v1/contar"`, y `tmMore2` y `tmMore4` (en `src/i18n.ts` en los dos idiomas y en `terminos.html`) ya dicen que se cuenta. Si el sitio sube en otro día que el 4 de noviembre de 2026, cambiar la fecha de `tmMore4` en esos tres lugares, el día en que empieza a contar, y correr `node scripts/fechas-del-mapa.mjs`. El sitio sube después del Worker, nunca antes: antes de eso, cada conteo cae en el Worker viejo y gasta un pedido del tope.

Después de subir el sitio, para ver que cuenta: abrir `https://tinkazo.app/?demo=wheel` en un navegador que no pida "no seguir" y, cuando salga el ganador, `GET /v1/conteos` tiene que traer un `practice_done` con `kind: demo` del día (hasta 5 minutos después, por la memoria de las consultas).

Para apagarlo: `CONTADOR = ""` en el sitio, sin tocar el Worker, y en el mismo cambio los términos (`tmMore2` y `tmMore4`) vuelven a decir que todavía no se cuenta nada: una prueba vigila que digan lo mismo. Borrar lo contado no tiene camino en la API, a propósito: se haría con un despliegue que vacíe la tabla.
