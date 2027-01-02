# La sala del stand

Un Worker de Cloudflare en `s.tinkazo.app` para que la gente de un stand escanee un QR, escriba su nombre o apodo en el celular y lo vea aparecer en la pantalla grande. **Solo alimenta rondas de ejemplo** (el modo stand del sitio): esos nombres nunca van a un sorteo sellado ni a un comprobante. La única excepción son los **equipos de un evento** (ver [más abajo](#los-equipos-de-un-evento-registro-con-cuenta)): ahí lo que va a la lista sellada es la cuenta pública del equipo, que se anota con su consentimiento; el nombre del equipo y los de sus integrantes siguen cifrados y no salen de la sala.

Es un script aparte (`tinkazo-sala`) del de los enlaces (`tinkazo-enlaces`, en `workers/enlaces`), en la misma cuenta: un error de despliegue acá no puede tumbar los enlaces de los comprobantes. La cuenta de Cloudflare sí es la misma, con un solo plan, Workers Paid, para todos (ver [Plan y gasto](#plan-y-gasto)).

- **Lo que guarda son bytes cifrados.** El navegador de la pantalla genera una clave (AES-GCM, 16 bytes) y la pone en el QR, después del `#`: `s.tinkazo.app/<id>#<clave>`. El fragmento no llega a ningún servidor. El celular cifra el nombre con esa clave antes de mandarlo, así que el servicio no puede leerlo.
- **No guarda** nombres en claro, la clave del QR, la llave del celular, direcciones IP, navegador ni hora por persona. En las salas nuevas guarda una huella HMAC de cada nombre normalizado, calculada con una llave derivada de la clave del QR para rechazar repetidos sin poder probar candidatos, y solo la huella SHA-256 de la llave al azar del celular para reconocer sus correcciones. El celular sí recuerda localmente su llave y el nombre con que quedó, por sala y durante 12 horas como máximo. El token de la pantalla se guarda solo como huella SHA-256. Para contar las salas que arma cada dirección guarda, a lo sumo una hora, una huella de la dirección con una sal de esa hora (no se puede devolver a la dirección). Para el tope de altas de equipos por conexión, cada sala guarda una huella del grupo de dirección con una sal suya: queda hasta que se borra la sala, y las ventanas de 10 minutos que ya pasaron se limpian con cada envío.
- **La excepción es el perfil de quien se anota con Google** en una campaña de personas. Nace apagado en el código, y en la red principal está prendido desde el 28 de noviembre de 2026. Con el interruptor `PERFILES` prendido, y solo si el pedido del celular trae el permiso, el servicio guarda en claro el correo, el nombre y la dirección de la foto de esa persona, con la hora de la primera vez que se anotó y la de la última vez que entró con Google a una campaña, en un objeto que no se borra con las salas. Está en [El perfil de quien se anota con Google](#el-perfil-de-quien-se-anota-con-google).
- **Se borra solo:** una alarma a las 10 horas de creada hace `deleteAll()`; antes, «Cerrar la sala» hace lo mismo. Los nombres cifrados quedan en el objeto hasta entonces (no 5 minutos): una compu que se cuelga en una feria no puede perder la lista, y el servicio sigue sin poder leerlos.
- **El personaje de quien se anota a una campaña**, si lo eligió desde su celular, queda al lado de su inscripción como un código corto que solo elige entre piezas que existen. Se borra con ella y con la sala. Está en [El personaje de quien se anota](#el-personaje-de-quien-se-anota).
- **Quitar un nombre** con un toque lo saca también del objeto.
- **El filtro de palabras corre en la pantalla** (`src/sala/filtro.ts`), no acá: ningún servidor lee los nombres. Lo que coincide queda en «Para revisar».

## La API

Los orígenes desde los que se puede crear, administrar y abrir la pantalla de una sala (casi toda la API de la sala, y también lo que decide el `Access-Control-Allow-Origin` del CORS) son `https://tinkazo.app`, `https://www.tinkazo.app`, `https://tinkazo(-algo).vercel.app` y `http://localhost:<puerto>`. Viven en un solo lugar, `workers/origenes.ts`, y cambiarlos es un renglón ahí. El portero tiene su propia copia de la regla, en `workers/patrocinio/src/http.ts`: cambiar la lista pide cambiarla también ahí.

| Pedido | Qué hace | Límite |
| --- | --- | --- |
| `POST /v1/sala` | Crea la sala: `201 {"id", "token", "vence"}`. Solo desde `tinkazo.app`, `www`, las vistas de Vercel y `localhost` | 30 por dirección y por hora, 400 por día en total |
| `POST /v1/sala/<id>` | JSON `{"d","h","llave"}`: el nombre cifrado (base64url, de 30 a 256 bytes), su huella de 32 bytes y la llave del celular de 16 bytes, las dos en base64url sin relleno. `201 {"n"}` al anotarse; `200 {"n","r"}` al corregir. Cuerpo de hasta 700 bytes | 400 por sala; 240 por minuto por sala; cinco correcciones por celular |
| `GET /v1/sala/<id>/nombres?desde=N` | Los nombres cifrados desde `N`: `[{"n","d","r"?}]`. `r` trae los números que reemplaza una corrección. Con `Authorization: Bearer <token>`. Lo usa la pantalla al recargarse y, si el WebSocket se cae, cada 3 s | |
| `DELETE /v1/sala/<id>/nombres/<n>` | Saca un nombre. Con el token | |
| `GET /v1/sala/<id>/pantalla` | WebSocket hacia la pantalla. El token va en el primer mensaje (`{"t":"hola","token"}`), no en la dirección. Una pantalla a la vez: la que se presenta desplaza a la anterior (cierre 4000). Un token malo cierra con 4401 | hasta 6 sockets sin presentarse |
| `DELETE /v1/sala/<id>` | Cierra la sala y borra todo. Con el token | |
| `PUT /v1/sala/<id>/anuncio` | La pantalla del stand dice qué pasa en la ronda: `{"a"}`, un texto cifrado con la clave del QR. Con el token. `204`. Vale el último | 8.000 caracteres |
| `GET /v1/sala/<id>/anuncio` | Sin token, el último anuncio: `{"a"}`, o `{"a":null}` si todavía no hubo. Lo pide la página del celular de quien ya se sumó, mientras está a la vista | |
| `GET /<id>` | La página del celular: un HTML con su CSS y su JS adentro, en español y en inglés. Sin bajar el sitio, sin depender de Vercel y sin CORS | |

Mensajes del socket hacia la pantalla: `{"t":"listo","hay":N,"estado":...,"ronda":...}`, `{"t":"nombre","n","d","r"?}`, `{"t":"quitado","n"}`, `{"t":"ronda",...}` y `{"t":"lista-cerrada"}`. Un `ping` de texto se contesta solo con `pong` sin despertar al objeto.

### Una alta por celular y nombres únicos

En una sala de la **forma 2**, el alta exige `h` y `llave`; sin alguno contesta `400 {"error":"forma"}`. La primera vez entra con `201`. Si otro celular ya anotó el mismo nombre, sin distinguir mayúsculas, espacios de más ni caracteres invisibles, contesta `409 {"error":"repetido"}` y no cambia nada. La huella se calcula como HMAC-SHA-256 del nombre normalizado en UTF-8, con una llave que es SHA-256 de `Tinkazo/sala/huella-de-nombre/v1` más los 16 bytes de la clave del QR. Otra sala tiene otra clave y, por tanto, otras huellas.

Si la llave ya tiene una fila, el alta es una **corrección**: borra el número viejo e inserta uno nuevo, con `200`. La respuesta, el mensaje del socket y la consulta traen en `r` todos los números que ese celular tuvo antes. La pantalla quita primero esos números y después suma el nombre nuevo, incluso si perdió el WebSocket. Hay hasta cinco correcciones con cambio de nombre; la sexta contesta `429 {"error":"correcciones"}`. Volver a mandar el mismo nombre conserva el número, contesta `200`, no emite mensajes y no gasta una corrección. Si quien organiza quita la fila, se borran también las huellas y ese celular puede anotarse otra vez.

**Qué pasó en la ronda.** Quien se sumó lee en su celular que su ronda empezó, o que entra en la que sigue si llegó con una andando, y al final quién salió. A quien salió se lo dice a él. Lo escribe la pantalla (`src/ui/stand-avisa.ts` en el sitio) con los números de quienes entraron, de quienes salieron y de quienes no están en la lista (esperan que alguien mire su nombre, los quitaron o se borraron a mano), y hasta ocho nombres, todo cifrado con la clave del QR: acá se guarda un texto que nadie puede leer, y se borra con la sala. Quién salió se manda recién cuando la pantalla ya lo mostró. El celular pregunta cada 4 segundos, cada 10 si en tres minutos no cambió nada y después cada 30, y con la página escondida no pregunta. A quien no está en la lista se lo dice, con el botón para corregir su nombre, y nunca le promete la ronda que sigue. Al empezar con gente nueva la pantalla saca de la sala a los de antes, así cada uno se puede anotar otra vez. Si no pudo, sigue probando. Mientras el número de antes siga en la sala, quien vuelve a sumarse recibe ese mismo número, menor que `desde`: la página no lo da por adentro, dice que le están haciendo lugar y vuelve a mandar el alta con cada pregunta hasta que le toca uno nuevo. Sin señal lo avisa a la segunda pregunta sin respuesta, y al volver pregunta enseguida. Una pantalla abierta desde antes de este cambio no manda nada, y el celular dice lo de siempre.

**Qué se publica primero: la sala, siempre.** Con el sitio de antes anda igual, y su celular no promete nada que esa pantalla no vaya a mandar. Al revés no: los términos del sitio dicen que cada celular del stand ve quiénes salieron, y eso lo hace la página que sirve la sala. Si la salida se corre de día, se cambia `DIA_DEL_STAND` (`src/video-desde.ts`) y se corre `node scripts/fechas-del-mapa.mjs`.

Al recargar, el celular muestra con qué nombre se anotó desde ese navegador, pero no afirma que el nombre siga en la pantalla: quien organiza pudo quitarlo o la sala pudo terminar. Es una decisión deliberada no consultar a la sala por ese estado, para no agregar una consulta que diga quién está anotado. El texto pide corregir el nombre o avisar a quien atiende si la persona no se ve.

Una sala creada antes de este cambio no tiene la marca `forma = 2` ni las columnas nuevas. Mientras viva (diez horas como máximo), acepta tanto el `text/plain` anterior con `d` solo como el JSON nuevo, del que usa únicamente `d`, y mantiene las reglas viejas: no reconoce al celular ni rechaza repetidos. No se migra su tabla.

### El flujo interactivo (juegos interactivos)

Además del stand, la misma sala sirve para que la gente viva el sorteo desde su celular (juegos interactivos, tipo Kahoot): la pantalla comparte la ronda que decide, cierra la lista y cada celular calcula su resultado personal.

| Pedido | Qué hace | Límite |
| --- | --- | --- |
| `PUT /v1/sala/<id>/ronda` | La pantalla comparte la ronda que decide: `{"r","randomness","listHash","k"}` (el número de 32 bytes en hex, la huella de la lista sellada y cuántos ganadores). Con el token. `204`. Se puede volver a mandar: la última es la que vale | 300 bytes |
| `POST /v1/sala/<id>/cierre` | Quien organiza cierra la lista desde la pantalla: con el token, `204`. Después ya no entra nadie (`409 {"error":"cerrada"}`) | |
| `DELETE /v1/sala/<id>/cierre` | Otra ronda con el mismo QR: con el token, `204`. La lista se vuelve a abrir y la ronda compartida se olvida. En una campaña contesta `409 {"error":"campana"}` | |
| `GET /v1/sala/<id>/vivo?desde=N` | Sin token, lo que mira el celular del participante cada 3 s: `{"hay","estado","ronda","ns","nombres","reabre"}`. Los nombres siguen cifrados (la clave viaja en el QR); el estado es `abierta` o `cerrada`, la ronda es la compartida, o `null`, y `ns` son los números que siguen en la sala, para que el celular sepa a quién quitaron. `reabre` es `true` en una sala que sabe volver a abrir la lista (no en una campaña): sin eso el celular no le promete a quien llegó tarde que se va a poder anotar | |

Mensajes nuevos del socket hacia la pantalla: `{"t":"ronda","r","randomness","listHash","k"}` (la pantalla la volvió a compartir) y `{"t":"lista-cerrada"}`. Al presentarse, el `listo` trae además `estado` y `ronda`, así que la pantalla que se recarga se pone al día sin pedir nada más.

**Cada celular con el enlace completo del QR puede leer la lista de nombres**, no solo el suyo. El servicio recibe nombres cifrados y no tiene la clave. Quien recibe el enlace, en cambio, recibe también la clave después del `#` y puede descifrar los nombres que devuelve `/vivo`. Cerrar las inscripciones no impide consultar la lista mientras exista la sala. Conviene usar un apodo si no se quiere compartir el nombre y no reenviar el enlace fuera del grupo.

La ronda compartida no incluye la lista. Con la huella, el número y la lista que descifró, cada celular calcula los ganadores con el mismo `select` del protocolo. Si la huella de la lista no coincide con la sellada, la vista no afirma que haya ganado nadie.


### El personaje de quien se anota

Mientras espera el sorteo, quien se anotó a una campaña desde su celular puede elegir cómo se ve su personaje. Lo elegido viaja a la sala como un código corto (`1` o `2` y un carácter por cada parte, por ejemplo `22030001`. El primero dice si lo que no tocó sale del personaje que le tocó en la lista o del de su nombre solo) y así sale igual en la pantalla grande. No cambia nada del sorteo: la lista que se sella son los nombres o las cuentas. En una sala de juegos no hay nada de esto: la pantalla de quien organiza muestra los nombres escritos y no dibuja a nadie.

| Pedido | Qué hace | Límite |
| --- | --- | --- |
| `POST /v1/sala/<id>/personaje` | JSON `{"llave","p"?,"cuenta"?}`: el celular que se anotó guarda su personaje. `204`. Con `p` vacío vuelve al de su nombre. Sin `p` solo mira lo suyo: `200 {"p","d"}`, con su nombre cifrado, para quien recargó la página o entró desde otro celular. Con `?con=mira` contesta también al celular que alguien dejó por otro, con `"mira": true`: ahí se la dibuja y no se elige. Sin eso, que es como lo pide una página de antes, ese celular recibe `404 no-esta`. En una sala que no es de una campaña, `404`. `cuenta` va solo en una campaña de cuentas, y ahí es obligatoria | Desde el sitio. Hasta 250 bytes. 12 por minuto por celular. Nunca se recuerda (`no-store`) |
| `GET /v1/sala/<id>/campana/personajes` | `{"personajes":[[linea,p]]}`: los que eligieron, por la línea con la que van en la lista | Con el token. Nunca se recuerda (`no-store`) |

- **Cada quien cambia solo el suyo.** La prueba es la llave del celular que se anotó, la misma de sus correcciones, y la sala guarda solo su huella. Con la llave de otro, o con una que no anotó a nadie, `404 {"error":"no-esta"}`.
- **La sala no le cree al sitio.** `personaje.ts` tiene su propia lista de hasta dónde llega cada parte y rechaza con `400 {"error":"forma"}` lo que no sea una combinación que existe, escrita de la única manera en que la escribe el vestidor. `src/sala/personaje-sala.test.ts` exige que esa lista y el catálogo del sitio digan lo mismo. **Con una pieza nueva se publica primero la sala:** una de antes contesta `400`, y ese personaje se ve solo en el celular de quien lo eligió.
- **Hasta cuándo.** Mientras la lista está abierta. Así, con una lectura después de cerrarla, la pantalla grande tiene los mismos que los celulares. Después, `409 {"error":"fase"}`, y el celular puede seguir leyendo el suyo.
- **Cuándo se borra.** Al quitar a esa persona, al cerrar la sala o al vencer. Vive en una tabla que nace con el primer personaje, así que una sala que ya estaba abierta al publicar esto también lo guarda.
- **Qué se publica primero: la sala.** Anda igual con el sitio de antes, que no pide ni manda nada de esto. El sitio pregunta al llegar, y con una sala de antes, que contesta `404`, no ofrece elegir. El orden está en [operacion.md](../../docs/operacion.md).

### Los equipos de un evento (registro con cuenta)

La misma sala sirve para que los equipos de un evento (Space Apps y parecidos) se anoten con su cuenta de Stellar desde el celular de su encargado: la página `equipos.html` del sitio (no la de este Worker) abre el QR, y habla con estos pedidos desde `tinkazo.app`. Detrás de la bandera `VITE_EQUIPOS` del sitio; el Worker no sabe de banderas: sin registro armado, nadie puede anotar nada (`409`).

| Pedido | Qué hace | Límite |
| --- | --- | --- |
| `PUT /v1/sala/<id>/config` | Quien organiza arma el registro: `{"modo","evento","cuenta"}`. `modo` es `cupon` (el equipo queda anotado y recibe el cupón gratis) o `sorteo` (pide participar, quien organiza lo acepta y tiene que haber hecho un sorteo con su cuenta). Con el token. `204` | 1.000 bytes |
| `GET /v1/sala/<id>/publico` | Sin token: `{"config","equipos"}` (cuántos hay), y `"sinCuenta": true` con el registro armado: esta sala acepta equipos sin cuenta. Es lo que lee la página del celular antes de pedir nada | |
| `POST /v1/sala/<id>/equipos` | `{"cuenta","d","llave"}`: la cuenta `G…` en claro (es pública), los datos del equipo cifrados con la clave del QR (de 30 a 1.100 bytes) y la llave del celular (ver abajo). Solo desde el sitio. `201 {"n","estado"}`; con la misma cuenta y la misma llave cambia los datos y conserva el número y el estado; con otra llave, `409 {"error":"ajena"}` y no cambia nada. Sin llave o con una mal formada, `400`. Sin cuenta todavía, `cuenta` es un nombre provisorio que inventa el celular (`pendiente-` y de 16 a 32 bytes al azar en base64url): el equipo queda anotado igual, nunca recibe un cupón y pone su cuenta después con `{"cuenta","llave","correccion"}`, la cuenta `G…` con el nombre provisorio como corrección y sin `d`: la fila se mueve a la cuenta con sus nombres y su estado. Si quien organiza ya lo quitó, `409 {"error":"quitado"}`, y si esa cuenta ya tiene otro equipo del mismo celular, `409 {"error":"ocupada"}` sin tocar nada. Con el nombre provisorio de un equipo que ya puso su cuenta, el pedido va a ese equipo y la respuesta suma `"cuenta"` | 200 por sala; 120 por minuto por sala, con una ventana propia e independiente de la de nombres; por conexión, 60 equipos nuevos y 300 envíos cada 10 minutos (`429 {"error":"cupo-conexion"}` con `Retry-After`) |
| `GET /v1/sala/<id>/equipos?desde=V` | Con el token: los equipos que cambiaron desde la versión `V` (`[{"n","cuenta","d","estado","v"}]`). `v` sube con cada alta o cambio de estado | |
| `GET /v1/sala/<id>/equipos/<cuenta>` | Sin token: `{"n","estado"}` de ese equipo, o `404`. Lo pregunta el celular del encargado cada 15 s mientras la página está a la vista. Por el nombre provisorio de un equipo que ya puso su cuenta contesta ese equipo y suma `"cuenta"`, la que puso: el celular donde se anotó la adopta. Deja de contestar cuando quien organiza quita al equipo | |
| `PUT /v1/sala/<id>/equipos/<n>` | Con el token: `{"estado"}`, uno de `solicitud`, `aceptado`, `sorteo`, `cupon`. `204` | |
| `DELETE /v1/sala/<id>/equipos/<n>` | Con el token: saca un equipo. `204` | |

Mensajes nuevos del socket: `{"t":"equipo","v","n","cuenta","d","estado"}` (alta o cambio) y `{"t":"equipo-quitado","n"}`. El nombre del equipo y los de sus integrantes nunca llegan en claro: la cuenta es lo único que este servicio ve de un equipo. Una sala creada antes de este cambio no tiene la tabla de equipos; se crea al configurar el registro. Se borra con la sala (10 horas, o «Cerrar la sala»).

#### La llave del celular: nadie pisa el registro de otro equipo

La dirección de una cuenta es pública (se ve en la pantalla y en la red), así que no alcanza para decidir quién puede cambiar los datos de un equipo. En la primera alta, la página del celular inventa una llave (16 bytes al azar, en base64url, `llaveDelCelular` en `src/equipos/celular.ts`), la guarda en ese navegador (una por sala, las últimas ocho) **antes** de mandarla, y la manda con el alta. La sala guarda solo su huella SHA-256 junto al equipo (`workers/sala/src/registro.ts`) y nunca la devuelve.

- Para volver a mandar esa cuenta (corregir los nombres, reintentar después de un corte) hay que presentar la misma llave. Sin ella, `409 {"error":"ajena"}`, el equipo queda como estaba y la pantalla no recibe nada.
- El celular que recarga la página o vuelve más tarde tiene la llave en su navegador: ve su estado (eso no pide llave: `GET /equipos/<cuenta>` es público, como la cuenta) y puede corregir sus datos.
- Un equipo que perdió el celular o borró el navegador ve «Esta cuenta ya está anotada desde otro celular. Pedile a quien organiza que la quite de la lista y volvé a anotarte.». Quien organiza lo quita con su token (`DELETE /equipos/<n>`, el botón «Quitar» de su pantalla): la fila se va con la huella y la cuenta queda libre para anotarse desde cualquier celular.

#### El tope por conexión

Las altas y los envíos de equipos se cuentan por grupo de dirección (la IPv4 entera, o el bloque /64 en IPv6) en ventanas fijas de 10 minutos: **60 equipos nuevos y 300 envíos** (altas, correcciones e intentos rechazados) por ventana. Es generoso a propósito: en un evento decenas de celulares salen por la misma red del lugar, y con esto 40 equipos detrás de una sola dirección se anotan y corrigen varias veces en diez minutos sin tocarlo, mientras que una sola conexión no llena los 200 lugares en dos minutos (a lo sumo 120, si cruza el cambio de ventana). El tope de envíos se mira antes que el de 120 por minuto de la sala, así que una sola conexión tampoco lo gasta para todos. La dirección no se guarda: cada sala tiene una sal al azar y guarda una huella del grupo con sus cuentas de la ventana en curso (las ventanas que pasaron se borran en cada envío), y todo se borra con la sala.

Lo que no frena: alguien con muchas direcciones distintas (eso es la regla de Cloudflare de [Muchas direcciones](#muchas-direcciones)), ni que alguien anote primero una cuenta ajena que todavía no se anotó (eso lo resuelve comprobar que quien anota controla la cuenta, aparte de esto). Quien organiza puede quitar cualquier equipo.

#### Versiones que van juntas

Este protocolo (`llave` en el alta, `ajena` y `cupo-conexion`) pide subir **juntos** el Worker y el sitio de esta misma versión. El Worker publicado hasta ahora es anterior al registro de equipos (con él, el registro del sitio no abre), así que no hay celulares viejos que cuidar. Un sitio anterior a este cambio no puede anotar equipos contra el Worker nuevo (`400`, por falta de llave), y un Worker con equipos pero sin este cambio aceptaría el alta del sitio nuevo sin protegerla (ignora la llave). Se despliega el Worker y en seguida el sitio, antes de abrir un registro. La tabla `equipos` nace con la columna de la huella; una sala armada con un Worker anterior a este cambio que tuviera la tabla sin esa columna no puede anotar equipos (se cierra y se arma otra).

Qué significa cada estado y cuándo lo cambia la pantalla de quien organiza (con lo que lee de la cadena: los pagos de la cuenta del evento y los sellos del contrato por organizador) está en `src/equipos/estado.ts`.

**Los topes viven en los objetos, porque ahí son exactos:** 400 nombres por sala (exacto, en SQLite) y 240 por minuto (en memoria: si el objeto se desaloja a mitad de un minuto, ese minuto cabe otra ventana entera; solo frena el ritmo, el de 400 no se reinicia); 30 salas por dirección por hora (en IPv6, por bloque /64) y 400 por día en un objeto aparte (`Cupos`), los dos en su SQLite: dormirse o reiniciarse no los pone en cero. El límite es por sala y no por dirección porque todo un recinto puede salir por una sola IP. Son 30 por hora porque en un evento todo el recinto sale por una sola conexión.

### Las salas de campaña firmadas

Una sala de campaña nace con un solo `POST /v1/campana`, desde un origen permitido y con un cuerpo de hasta 90.000 bytes:
`{"texto","firma"}`. El texto es el archivo completo de la campaña y la firma es Ed25519, en base64url. El Worker comprueba
la firma antes de leer el JSON. Después revisa que tenga `v: 1`, un `evento` válido, la red `mainnet` o `testnet`,
`cierra_ms` y `sorteo_ms` enteros positivos y `premios`, de uno a diez montos enteros en texto. Puede traer `organizadora`, la
cuenta de Stellar que tiene que sellar: sin ella, sella cualquier cuenta. La firma tiene una sola escritura posible: una firma
con los bits sobrantes del final distintos de cero no es canónica y no verifica. Un cierre pasado contesta
`409 {"error":"vencida"}`. Sin llave pública configurada, no se crea ninguna campaña y contesta `503 {"error":"sin-llave"}`. Un texto que firmó la activación automática, de un evento cuya inscripción Tinkazo devolvió, contesta `409 {"error":"evento-devuelto"}` (ver Usar una campaña en esta compu).

| Pedido | Qué hace | Límite o permiso |
| --- | --- | --- |
| `POST /v1/campana` | Crea la sala: `201 {"id","token","vence"}` | Una sala viva por evento, y los topes del día que se explican abajo, fuera del cupo general |
| `GET /v1/sala/<id>/campana` | Devuelve `{"texto","firma"}`, exactamente como llegaron | Sin token |
| `GET /v1/sala/<id>/campana/estado?p=P` | Devuelve `{"fase","total","cierraMs","pase","quitadas","correo"}`. Con la lista sellada o sorteada suma `"sorteo"` (el número) y `"ronda"` (la del sello, si la sala la guardó). Con un token suma `"tuya"`: verdadero si es el vigente, falso si otra compu ya tomó la campaña. En una campaña de personas con `PERFILES` prendida suma `"perfil": true` (apagada, el campo no existe), y donde el premio es de la persona, `"vuelve": true`: con la lista cerrada, quien se anotó vuelve a lo suyo con su Google. Pasadas las 24 horas, si queda algún premio sin mandar, dice `"vuelve": "premio"`: la lista ya se borró y vuelve solo quien tiene el suyo pendiente | Sin token. Sin pase y sin token se recuerda 2 segundos en el borde |
| `GET /v1/sala/<id>/campana/pase` | Devuelve `{"p","hasta"}` para la pantalla | Con el token |
| `PUT /v1/sala/<id>/campana/fase` | JSON `{"fase","cierraMs"?}`. Cambia la fase y avisa por el socket | Con el token. Hasta 200 bytes. `204` |
| `PUT /v1/sala/<id>/campana/resultado` | Comprueba el resultado en la red y guarda las ganadoras y el comprobante, si es el de ese sorteo. `204`. Pasadas las 24 horas, el del mismo sorteo contesta igual y no escribe nada | Con el token |
| `GET /v1/sala/<id>/campana/resultado` | Devuelve `{"sorteo","ganadoras","comprobante"}`, o `404` mientras no hay | Sin token. Se recuerda 2 segundos en el borde |
| `POST /v1/sala/<id>/campana/quitar` | JSON `{"n","motivo"}`: saca a una persona antes del sello. `204` | Con el token. Hasta 200 bytes |
| `GET /v1/sala/<id>/campana/quitadas` | `{"quitadas":[{"cuenta","motivo","n"?,"d"?}]}`: a quiénes se quitó, la última arriba, con su número y su nombre cifrado | Con el token. Nunca se recuerda (`no-store`) |
| `GET /v1/sala/<id>/campana/personajes` | `{"personajes":[[linea,p]]}`: los personajes que eligieron ([más arriba](#el-personaje-de-quien-se-anota)) | Con el token. Nunca se recuerda (`no-store`) |
| `POST /v1/sala/<id>/campana/volver` | JSON `{"cuenta"}`: esa persona se puede anotar de nuevo desde su celular. `204`. Con la lista cerrada o pasada la hora, `409 {"error":"cerrada"}`. Con la lista llena, `429 {"error":"llena"}` y sigue quitada. Si no estaba quitada, `404 {"error":"no-esta"}` | Con el token. Hasta 200 bytes |
| `POST /v1/sala/<id>/campana/avisar` | JSON `{"cuenta"}`: avisa a una ganadora después del sorteo. `204` | Con el token. Hasta 200 bytes |
| `GET /v1/sala/<id>/campana/entrega` | `{"codigos"}`: el código de entrega de cuatro cifras de cada ganadora, en orden de puesto. Solo en una campaña de personas ya sorteada | Con el token. Nunca se recuerda (`no-store`). No escribe nada. Donde el código abre el premio (ver abajo) contesta `409 {"error":"se-escribe"}`: ahí la sala no los da |
| `GET /v1/sala/<id>/campana/premios` | `{"premios","desde","hasta"?}`: `desde` es la hora en que nació la sala y `hasta`, donde el premio es de la persona, cuándo termina la espera, en milisegundos. En `premios`, por cada ganadora, en orden de puesto, la cuenta que dejó (`cuenta`, con `dejada`, la hora en milisegundos, y `letras`, cuatro al azar que ella también ve) y cómo va su premio en dólares (`estado`: `apartado` o `mandado`, con `destino` y `tx`, la huella del pago). Sin `estado` está libre. Con `vencio`, pasó más de un minuto desde la hora límite del pago apartado y se puede anotar como pagado por fuera. Uno que se apartó sin `sobre` lo lleva recién a la hora de apartado. Solo en una campaña de personas ya sorteada | Con el token. Nunca se recuerda (`no-store`) |
| `POST /v1/sala/<id>/campana/premios` | JSON `{"puesto","paso","tx"?,"destino"?,"quien"?,"cuenta"?,"sobre"?,"confirma"?}`: un paso de un premio, y contesta `204`. `apartar` (con `tx`, `destino`, `quien`, 32 cifras hexadecimales al azar que dicen qué ventana lo armó, `cuenta`, la que dejó quien ganó según esa ventana, o `null`, y `sobre`, el pago armado entero, sin firmar) va justo antes de firmar. La sala lee el sobre: si no es un solo pago a `destino` por el monto firmado de ese puesto, con la huella `tx` y con hora límite, `409 {"error":"sobre"}`, y si su hora límite ya pasó o está a más de 6 minutos, `409 {"error":"reloj"}`. El sobre puede llevar un segundo pago, el costo del envío, a otra cuenta y por no más que `COSTO_RETIRO` (o `COSTO_RETIRO_ANTES`, si es mayor) o por exactamente `COSTO_PREMIO`, y quien paga no puede ser `destino`. Sin `sobre`, como lo manda un panel de antes, se acepta igual, pero ese pago no se puede soltar con prueba, y anotar como pagado por fuera recién a la hora. Solo un premio libre, si no `409 {"error":"en-camino"}` o `409 {"error":"mandado"}`, y el mismo pago otra vez desde la misma ventana contesta `204`. Si la cuenta ya no es esa, `409 {"error":"cambio"}`. Con el pago de otro premio de la sala apartado hace menos de 6 minutos, `409 {"error":"ocupada"}`. Un pago es de un solo premio: con el que ya está anotado en otro, `409 {"error":"de-otro"}`. `mandado`, `soltar` (con el mismo `quien`) y `fallo` (la red muestra que ese pago entró y falló) piden la huella del pago apartado, si no `409 {"error":"distinto"}`. `anotar` (con `tx` y `destino`, o los dos en `null` si no se sabe cuál fue) deja mandado un premio libre que quien organiza ya pagó por fuera, o uno en camino con `vencio`. `comprobar` (con `tx`) mira ese pago en las direcciones de `RPC_MAINNET` y contesta `200 {"como","en"?,"mirando"?,"confirmable"?}`: `mandado` (entró), `fallo` (entró y no movió plata) y `no-salio` (no entró ni puede entrar nunca más) dejan el premio mandado o libre, `en-camino` es que no se sabe, con `en`, los segundos para volver a probar, con `mirando` si la red todavía está contestando a otra pregunta por ese premio, y con `confirmable` si una sola dirección probó que no salió y el pago ya venció: con `"confirma":true`, que es quien organiza diciendo que a quien ganó no le llegó, la sala lo suelta (`no-salio`). Sin esa prueba, `confirma` no cambia nada. Y `distinto` es que ya no está apartado para ese pago. Le pregunta a la red una vez cada 5 segundos por premio, como mucho. `descartar` (con la `cuenta` que se está viendo) saca la que dejó quien ganó, con el premio libre. Los estados y los pasos están en `src/premios.ts`, el único lugar que decide si un premio ya salió. Donde el código abre el premio, `{"paso":"codigo","codigo":"0421"}`, sin puesto, contesta `200 {"puesto"}` y deja esa fila abierta, o `409 {"error":"codigo-no-es"}`. Con cinco mal seguidos, `429 {"error":"muchos-codigos"}` con `Retry-After` por un minuto, también para el bueno. Ahí `apartar` y `anotar` con la fila cerrada contestan `409 {"error":"falta-codigo"}`. La regla para soltar uno que nunca salió está en `src/pago-en-la-red.ts`: hacen falta dos direcciones que digan lo mismo, o una y quien organiza que lo confirme, y con cualquier duda sigue apartado. Para saber que entró, bien o mal, alcanza con una si la otra no la contradice. Nada se suelta solo por tiempo | Con el token. Hasta 3.000 bytes. `comprobar` nunca se recuerda (`no-store`) |
| `POST /v1/sala/<id>/campana/cuenta` | JSON `{"llave","cuenta"?}`: quien ganó una campaña de personas deja la cuenta donde recibe su premio, con la llave de su celular, y la cambia mientras el premio esté libre. Sin `cuenta` solo mira. `200` con su premio (`cuenta`, `dejada`, `letras`, `estado` y `destino`, los que haya) y `d`, su nombre cifrado. Donde el código abre el premio y nadie lo escribió, suma `codigo` y `empresa`. Con su premio apartado o mandado, salvo que vaya a esa misma cuenta, `409 {"error":"en-camino"}`. Con más de 3 cambios en un minuto o de 10 en una hora, `429 {"error":"muchos-cambios"}` con `Retry-After`, y vale la última guardada. Si quien organiza la descarta, se cuenta de nuevo desde cero. Con `{"sesion","cuenta"?,"celular"?}` va sin la llave: la sala le pregunta al proveedor de cuentas qué correo comprobado tiene esa sesión y, si es el de quien se anotó y ganó, guarda la cuenta. Con otro correo no guarda nada y contesta `409 {"error":"otro-correo"}`, con `"con"`, el correo tapado, solo si `celular` es la llave del que ganó. Con una sesión sin ningún correo comprobado, `409 {"error":"sin-correo"}`. Con el pago ya apartado o mandado, y la llave o el correo de quien ganó, contesta cómo va, también a quien entró con otra cuenta. Si salió, la red lo mostró y la sala ya borró a qué cuenta fue, suma `"salio": true`. El sitio suma `?con=sesion` a la dirección: dice que entiende estas respuestas, y a una página de antes, que no lo suma, la llave sola le contesta `400 no-gano` al querer dejar una cuenta. Donde no se sabe de quién es el premio, `409 {"error":"sin-dueno"}`, antes de mirar la sesión. Donde sí se sabe, la llave sola mira y ya no deja una cuenta (`otro-correo`). Antes del sorteo, `409 {"error":"fase"}`. Sin haber ganado, `400 {"error":"no-gano"}`. Atiende solo con la variable `CUENTA_DEL_PREMIO` en `"1"`: si no, `503 {"error":"apagada"}`. Se borra con la sala | Desde el sitio. Hasta 200 bytes. Nunca se recuerda (`no-store`) |
| `POST /v1/mis-premios` | JSON `{"google"}`, `{"pase"}` o `{"sesion"}`: los premios que esperan a esa persona, `200 {"premios":[{"sala","empresa","hasta","falta"?}],"pase"?}`, sin la clave del evento. `falta` en `codigo`: ya dejó su cuenta y nadie escribió su código. Uno que ya no espera nada de esa persona no viene. La sala comprueba el token de Google, o le pregunta al proveedor de cuentas qué correo comprobado tiene la sesión. Con el token de Google suma `pase`: el navegador lo guarda y con él vuelve a preguntar lo mismo cuando la persona abre la página con su sesión puesta. Vale 30 días, no dice de quién es y no sirve para nada más (`src/pase-de-la-persona.ts`). Vencido o sin su forma, `401 {"error":"sesion"}`. Un correo escrito es `400 forma`. Con `PREMIO_DE_LA_PERSONA` apagada sigue contestando mientras algún premio espere a su persona, y dice solo los de las salas que ya pasaron sus 24 horas. Sin ninguno, `503 {"error":"apagada"}` | Desde el sitio. Nunca se recuerda (`no-store`) |
| `POST /v1/sala/<id>/campana/alta` | Sesión, datos cifrados, llave y pase. `201`, o `200` si ya estaba. Si ya estaba y la lista todavía acepta altas, el nombre cifrado de su fila pasa al nuevo (con la clave de la compu nueva) y sube su versión | Desde el sitio. Hasta 6.000 bytes |
| `POST /v1/sala/<id>/campana/yo` | `{"cuenta","llave"}`: fase, total, cierre y si ese celular está anotado. Con la lista sellada o sorteada suma `"sorteo"` y `"ronda"`, como el estado, y `"volvio": true` si a esa persona la dejaron volver y todavía no se anotó de nuevo. Con la lista ya cerrada, en lugar de `volvio` va `quitada`, y en una campaña de personas también `"tarde": true`. El celular que esa persona dejó por otro lleva `"mira": true`, y con el sorteo hecho dice cómo le fue solo con `?con=mira`. Con `"suelta": true` la sala olvida de quién era ese celular | No cambia la lista. Hasta 300 bytes. Con `"c": true` y la marca prendida (ver abajo) deja de ser lectura y pide un origen del sitio |

El permiso del evento se da en dos tiempos en el objeto de cupos: se reserva antes de crear la sala y se confirma, con el id de
la sala, recién cuando quedó creada. Si la creación falla (`503 {"error":"ocupado"}`, un corte), la reserva se suelta y el mismo
archivo firmado se puede mandar de nuevo. Una reserva que nadie confirmó se da por abandonada al minuto. Mientras la sala del
evento vive, un segundo pedido con el mismo archivo contesta `409 {"error":"ya-existe"}` sin crear otra sala y sin dar el
token. Si la reserva nunca llegó a confirmarse, el mismo archivo vuelve a servir pasado el minuto. Si la sala se cerró o venció,
el mismo archivo firmado vuelve a servir solo con `Authorization: Bearer <token de esa sala>`: el archivo es público desde que
la sala existe (`GET campana`), y sin ese token cualquiera que lo copió se quedaría con el evento y con un token nuevo apenas
quien organiza cierra. Sin el token, o con otro, contesta el mismo `409 {"error":"ya-existe"}`. Si el token se perdió con la
sala, hace falta otro archivo con otro `evento`. La sala vive
**24 horas** y su alarma borra todo al vencer, menos lo justo de los premios en dólares que esperan a su persona (El premio es de la
persona, más abajo). Un ensayo con el mismo evento ya no quema el evento del sábado: alcanza con cerrar
la sala del ensayo y crear la nueva con su token.

Los topes son por día UTC y cuentan solo las salas que de verdad se crearon, aunque después se cierren:

- **Los eventos nuevos de todos**: 20, o lo que diga la variable `CAMPANAS_POR_DIA` (de 1 a 1000). Pasado eso,
  `429 {"error":"cupo-campanas"}` con `Retry-After: 86400`.
- **Los eventos nuevos de una cuenta**, la que nombra el archivo firmado: 10, o lo que diga la variable `CAMPANAS_POR_CUENTA_DIA` (de 1
  a 1000). Son más que las 5 que activa por día, porque lo activado en días distintos puede abrir el mismo. Pasado eso,
  `429 {"error":"cupo-cuenta"}`.
- **Volver a crear la sala de un evento** que se cerró o venció: 5 veces por evento. No gasta de los otros dos, así un ensayo nunca
  le quita lugar a otra empresa, y se puede aunque el cupo de todos esté lleno. Pasado eso, `429 {"error":"cupo-evento"}`.

Los dos últimos traen en `Retry-After` lo que falta para la medianoche UTC. Un sitio que no conoce esos dos motivos dice que no hay
conexión y deja probar de nuevo.

Las fases posibles son `lista`, `abierta`, `cerrada`, `sellada` y `sorteada`. Quien organiza puede abrir una lista, cerrar una
campaña abierta, volver a abrirla o correr el cierre mientras está abierta. Un cierre nuevo tiene que quedar entre un minuto y
doce horas desde el pedido. `sorteada` llega solo con el resultado.

Para pasar de `cerrada` a `sellada`, la misma ruta recibe `{"fase":"sellada","sorteo":"42"}`. El número es texto de
una a veinte cifras. El Worker lee en el contrato oficial la instancia y el sello, comprueba que la instancia corra el
`.wasm` oficial y calcula la huella de las cuentas anotadas, sin repetidas y ordenadas como texto. La lista sellada queda
guardada en ese mismo orden. El sello tiene que estar atado a lo que Tinkazo firmó: la cantidad de ganadoras del sello es la
cantidad de `premios` del archivo (`409 {"error":"ganadores-distintos"}`), quien selló es la cuenta de `organizadora` si la
campaña la nombra (`409 {"error":"organizador-distinto"}`) y la huella es la de las anotadas que no fueron quitadas, ordenadas
por cuenta. Si la cantidad de cuentas o la huella no coincide, contesta `409 {"error":"lista-distinta"}`. Además, la ronda de
drand del sello tiene que salir por lo menos tres segundos después del pedido y el sorteo no puede estar hecho: si no, contesta
`409 {"error":"ronda-pasada"}`. Sin esto, quien tiene el token podría sellar varias veces la misma lista, esperar las semillas y
avisar a la sala solo el sello que le conviene. El contrato exige 30 segundos al sellar y el panel sella con 45 o más, así que
el panel tiene que avisar a la sala apenas confirma el sello, sin esperar el sorteo. En cualquiera de estos casos no cambia la
fase y se puede reintentar (con un sello nuevo, si la ronda ya pasó). Si el sorteo no existe, contesta
`409 {"error":"sin-sorteo"}`.

Si ningún RPC contesta de forma válida, el sellado o el resultado contesta `502 {"error":"red"}` y la sala conserva su fase.
El panel no anuncia un cambio que no ocurrió: mantiene el paso anterior y permite reintentar. En la red principal se prueban,
en orden, las direcciones de `RPC_MAINNET`; en la de prueba se usa el RPC de `src/stellar/deployments.json`. Cada intento
tiene un tope de diez segundos y se hace en el Worker, nunca dentro del objeto persistente.

`PUT /v1/sala/<id>/campana/resultado` recibe `{"sorteo","comprobante"}`. El comprobante es el enlace de Cómo se eligió que ven los
celulares, sin el dominio y con la forma exacta que arma el sitio: `/verificar.html#<comprobante>`, o con el modo del sorteo delante,
`/verificar.html?modo=<modo>#<comprobante>` (`src/comprobante.ts`). Cualquier otra página, otra búsqueda, un fragmento que no se puede
leer o uno que abierto pasa de 512 KB contesta `400 {"error":"forma"}`. El Worker lo abre y mira que sea de ese sorteo: la red de la
campaña, el contrato vigente del que leyó y el mismo número. Si es de otro, `409 {"error":"distinto"}` y queda el que estaba. Lo demás
que diga el comprobante no se mira acá: lo comprueba la página que lo abre. Un enlace corto no se acepta, porque su clave no llega
nunca a un servidor y no se podría saber de qué sorteo es. El sitio no manda ninguno. El celular y lo que él recuerda usan la misma
regla para la página (`src/campana/camino-comprobante.ts`): lo que no lleva a la de comprobar se descarta y lo demás sigue.
El Worker vuelve a leer el contrato: no acepta cuentas ni índices ganadores del cuerpo. La sala comprueba el número del
sorteo, la cantidad y los índices, y traduce los puestos con su propia lista sellada. Sin sello o sin resultado en la red,
contesta `409 {"error":"sin-resultado"}`. Una diferencia con lo ya sellado o sorteado da `409 {"error":"distinto"}`.
Repetir el mismo resultado solo actualiza el comprobante, para sumar después el enlace con la transacción del sorteo.

`GET /v1/sala/<id>/campana/resultado` es público. Antes del resultado contesta `404 {"error":"sin-resultado"}`, distinto
del `404 {"error":"no-existe"}` de una sala que no existe. Así el celular sabe que debe seguir esperando.

Quitar se puede únicamente con la fase `abierta` o `cerrada`. El motivo es `repetida`, `evento`, `pidio` u `otro`.
Ni la misma persona con otra cuenta ni otra persona con esa cuenta pueden volver a entrar, salvo que quien organiza la deje volver.
Con la lista ya sellada contesta `409 {"error":"fase"}`. Si el número no está, contesta `404 {"error":"no-esta"}`.
El estado público suma `quitadas`, con cuántas personas salieron por cada motivo. Nunca publica quiénes salieron.

**Quitar tiene vuelta mientras la lista está abierta** (`volver.ts`). Quien organiza ve a quiénes quitó y puede dejar que una vuelva
a entrar, con el mismo token que pide quitar. Eso borra su marca y nada más: no la anota. La persona se anota otra vez desde su
celular, con el pase y los topes de siempre, entra con un número nuevo y la lista la cuenta una sola vez. Tampoco suma de nuevo en
las vías ni en las activaciones del día. El nombre de quien se quitó sigue cifrado, con la clave solo en la compu de quien organiza,
y la sala lo borra al dejarla volver y al sellar la lista. Vive en una tabla que se suma (`campana_quitadas_nombres`) y que se crea
sola la primera vez que hace falta, también en una sala creada antes. Con la lista llena no la deja volver: seguiría sin poder
anotarse. Que una persona ya había entrado se recuerda en una clave de la tabla `sala` con su huella (`vuelta:<huella>`), así que un
alta solo suma unas lecturas por clave.

Sus celulares se enteran de que volvió. Cada uno recuerda que ella está en la lista, y sin un aviso lo seguiría diciendo: la persona se
queda tranquila y el sorteo se hace sin ella. `campana/yo` les contesta `"volvio": true` hasta que se anota de nuevo desde cualquiera. Una
página que ya estaba abierta al publicar esto no conoce `volvio`: la primera respuesta lleva además `quitada`, y la siguiente no, que es lo
que esa página entiende como salir y poder anotarse de nuevo. Con la lista cerrada, o pasada su hora, ya no se puede anotar: la respuesta
lleva siempre `quitada`, así ninguna página le dice que está en la lista, y en una campaña de personas `"tarde": true` en lugar de `volvio`.
En los dos casos `quitada` va en `otro`: el motivo de antes ya no vale. Que cerró lo decide el reloj de la sala, no el del celular.

**Los celulares de una persona.** En una campaña de personas el código de quien ganó está en el celular de su fila, el último donde entró
con la lista abierta, y nada se lo saca. Hay dos clases más:

- *El que dejó.* Con la lista abierta, entrar con la misma cuenta de Google en otro celular pasa la fila al nuevo. El de antes sigue diciendo
  si está en la lista, si salió y si ganó, pero pudo ser prestado: su respuesta lleva `"mira": true`, sin `puesto`, `codigo` ni `visto`, y
  `quitada` en `otro`. La página habla de quien se anotó ahí, no festeja ni lo recuerda. En `campana/cuenta` es uno que no ganó, y lee su nombre
  cifrado y su personaje para dibujarla igual, sin poder cambiarlo. Una página de antes no conoce `mira`: con el sorteo hecho, ese celular
  sabe cómo le fue solo si pregunta con `?con=mira`, y sin eso `anotada` va en `false`. Si la persona salió de la lista, sin `?con=mira`
  tampoco va `quitada`, salvo que la hayan dejado volver: esa página le diría a quien lo tenga que quien organiza lo sacó.
- *Otro donde entró con la lista cerrada* (`campana_llaves`, donde la sala tiene la regla de los 7 días). La respuesta es la misma que la del de
  su fila, con el código, y la página lo muestra con un toque.

De quién es un celular que no está en la fila de nadie queda en `campana_celulares`: la huella de la llave y la línea, el que dejó y también el
que figuraba en la fila de quien salió, para saber a quién se le avisa que puede volver. Nace cuando hace falta, también en una sala creada
antes, y en una campaña de cuentas guarda solo los de quien se dejó volver. El renglón se borra apenas alguien se anota o entra en ese celular.
Si la última que lo usó fue otra que sigue en la lista, no se anota: el celular dice lo de ella. Con `"suelta": true` en `campana/yo` quien
tiene el celular dijo No soy yo: la sala borra de quién era, y la fila de quien se anotó con esa llave no cambia.

*Dos personas anotadas con el mismo celular.* Si sale la última y la otra sigue en la lista, el celular sigue diciendo que está, sin el
resultado de ninguna. Apenas dejan volver a la que salió, le ofrece anotarse. Si la lista cierra antes, dice que quien se anotó ahí salió, con
`"mira": true` y `"queda": true`: al tocar No soy yo el celular conserva su llave y vuelve a decir lo de la otra.

Avisar exige la fase `sorteada` y una cuenta que figure entre las ganadoras. En otro caso contesta
`400 {"error":"no-gano"}`. Repetir el aviso contesta `204` y conserva una sola marca por cuenta.

El pase cambia cada dos minutos. Se calcula con HMAC-SHA256 sobre `pase|<ventana>` y un secreto al azar propio de la sala, y se
muestran los primeros 9 bytes en base64url. El estado acepta la ventana actual y las siete anteriores, entre 14 y 16 minutos.
En una sala de campaña, el alta común de nombres, la configuración y las escrituras comunes de equipos contestan
`409 {"error":"campana"}`: las personas entran únicamente por el alta con la sesión verificada. Las lecturas heredadas que no
piden token no dicen nada de nadie: `GET /v1/sala/<id>/equipos/<cuenta>` contesta siempre `404 {"error":"no-existe"}`, como una
sala común donde ese equipo no está, y `GET /v1/sala/<id>/publico` contesta `{"config":null,"equipos":0}`. Cada celular
consulta lo suyo por `campana/yo`, con su llave. Con el token de quien organiza, `GET equipos?desde=V` sigue trayendo las
anotadas para el panel.

#### El alta con la sesión verificada

`POST /v1/sala/<id>/campana/alta` recibe `{"token","d","llave","p"?,"cuenta"?}`. La cuenta que se anota nunca se toma del
cuerpo: la da el proveedor. `cuenta` es la que el celular dice tener, y la sala la mira solo pasada la hora de cierre (ver Pasada
la hora de cierre, más abajo). Lo que no tiene forma de cuenta es como si no viniera. El alta sigue este orden:

1. Exige un origen permitido y revisa la forma de todos los campos antes de llamar a cualquier servicio.
2. Si `PASE` no es `0`, exige el pase y lo comprueba junto con la fase y los topes de rechazos de la ficha y de la conexión. Lo que
   se rechaza en este paso o antes (forma, pase, fase) no gasta el tope de la conexión: no cuesta una llamada al proveedor.
   Pasada la hora de cierre, con la fase todavía `abierta`, este paso cambia: ver Pasada la hora de cierre.
   Si la ficha es la de una sesión que el proveedor dio por buena hace menos de un minuto y su persona ya estaba anotada, es un
   reingreso y se resuelve acá, sin llamar al proveedor. Si esa persona salió con su motivo, contesta `409 quitada` también
   acá, sin llamar al proveedor.
3. Comprueba que exista la configuración del proveedor y verifica la sesión fuera del objeto persistente.
4. Una falla del proveedor da `502 pollar`; una sesión inválida da `401 sesion` y una de otra app da `403 otra-app`.
5. Solo entra quien el proveedor dice que es de Google, escrito como lo escriba (una lista de lo permitido): cualquier otra vía, o un
   campo que no viene, da `403 solo-google` y deja una línea `via-rechazada` en el registro (ver `SOLO_GOOGLE`). En el modo suave, que es un interruptor de emergencia, entra además quien no dice
   por dónde entró y se cuenta aparte.
6. Si la persona ya estaba, reconoce su nueva llave y contesta `200 {"cuenta","ya":true}` sin duplicarla. Cada persona
   tiene su propio tope de 6 reingresos por hora: pasado, contesta `429 {"error":"cupo-conexion"}` con `Retry-After` y no toca nada. En una campaña de personas el cuerpo suma
   un campo aditivo, `"por"`: `"persona"` si fue ese tope de reingresos (cambiar de red no lo destraba, solo esperar) o `"conexion"` si fue
   el de la conexión (800 envíos en 10 minutos). El código no cambia: una sala sin el campo sigue contestando como antes y el celular
   de personas la lee como tope de la persona. Con este tope, un sitio de antes con esta sala, o este sitio con la sala de antes, se
   portan como hoy. Eso vale solo para el tope: el premio en mano tiene su propio orden (El premio en mano, más abajo).
7. Si la sesión no trae cuenta, la consulta al proveedor; una falla da `502 pollar` y la ausencia da `409 sin-billetera`, que
   cuenta como un rechazo de esa ficha (costó dos llamadas) y no como un rechazo de la conexión: la misma sesión sin billetera
   se consulta como mucho 5 veces en diez minutos. El celular no tiene que reintentar más que eso con la misma sesión.
8. Vuelve a comprobar fase y pase, y anota en un bloque sin esperas. Un alta nueva contesta `201 {"cuenta"}`.

Hay una persona por cuenta y una cuenta por persona. Se guardan la huella HMAC-SHA256 del id del proveedor con una sal de la
sala y la huella SHA-256 de la llave del celular. El token, el id, el nombre y el correo no se guardan, no se escriben en la
consola y no vuelven en las respuestas. Las altas nuevas tienen un tope de 300 por minuto en la sala. Por conexión y cada diez
minutos, los topes son 800 envíos verificados y 300 sesiones rechazadas por el proveedor. Las que esperan su cuenta
(`409 sin-billetera`) no cuentan para la conexión: la sesión es buena, solo falta su cuenta, y con cuentas nuevas detrás de la
misma wifi llenarían ese tope sin ningún abuso. Esas sí cuentan para su ficha. Una ficha (la
sesión, guardada solo como huella con sal) suma una sola vez a ese tope de la conexión, y por sí sola puede ser rechazada
5 veces en diez minutos: la sexta ni llega al proveedor. Así una persona que repite una ficha mala no deja afuera a las demás.
Quien salió con su motivo y repite su alta tampoco suma a los envíos de la conexión. Una sala admite 300 personas.

Lo que acota el camino de `409 sin-billetera`, que no tiene tope propio por conexión: cada ficha puede esperar su cuenta
5 veces por ventana (la sexta ni llega al proveedor), y cada ficha distinta es una sesión válida de esta aplicación, que cuesta
un ingreso real con Google, limitado por el proveedor por dirección de red. Además la cuenta de cada persona se crea sola en
segundos, y desde entonces esa sesión ya no puede dar `sin-billetera`. No se sumó un contador por conexión para este camino.

Lo que estos topes no frenan: quien manda 300 fichas distintas y falsas desde la misma conexión del recinto en diez minutos
agota el tope de rechazos de esa conexión, y las personas nuevas de esa conexión esperan hasta que termine la ventana. Cada una
de esas fichas costó una llamada al proveedor, que es lo que el tope protege. La regla de límite de Cloudflare delante de
`s.tinkazo.app` (ver la sección Muchas direcciones) es la otra defensa.

#### Pasada la hora de cierre

La fase puede seguir `abierta` después de la hora de cierre, si nadie cerró la lista a mano. Desde esa hora no se anota a nadie
nuevo, y lo único que hace el alta es devolverle su lugar a quien ya estaba, por ejemplo cuando abre el enlace desde otro celular
o desde otro navegador (issue #284). El celular dice en el alta la cuenta de su sesión (`cuenta`), y con eso la sala decide sin
llamar a nadie si vale la pena verificar:

- **Una persona nueva no cuesta ninguna llamada al proveedor.** Antes de verificar, la sala sigue solo con una ficha que verificó
  hace menos de un minuto, o con la `cuenta` del pedido si esa cuenta está en la lista o salió de ella con su motivo. Todo lo
  demás contesta `409 cerrada` sin llamar a nadie: una cuenta que no está, un pedido sin cuenta (una página de antes de este
  cambio), un pase que no vale y un tope de rechazos agotado.
- **La cuenta del pedido no se anota ni se toma por cierta.** La sesión se verifica igual y su persona tiene que ser una de la lista. Si lo
  es, contesta `200 {"cuenta","ya":true}` y el celular nuevo pasa a ser el suyo, con el mismo tope de 6 reingresos por hora. Su
  lugar y su nombre no cambian, aunque el alta traiga otro nombre: el nombre nuevo entra solo mientras la lista recibe altas.
- **Quien salió con su motivo** recibe `409 quitada`, como antes de la hora.
- **Cualquier otra sesión** (de otra persona, una que el proveedor no conoce, una de otra app o una que no es de Google) recibe
  `409 cerrada`, la misma respuesta que una cuenta que no está, y cuenta como un rechazo de su ficha y de la conexión: repetirlo
  llega a los topes de siempre, y la misma sesión repetida en el mismo minuto ya no llama a nadie. Nunca se busca la cuenta en
  el proveedor ni se contesta `sin-billetera`.
- **El tope de cada cuenta.** Cada cuenta nombrada tiene además 6 verificaciones tardías cada diez minutos
  (`VERIFICACIONES_TARDIAS_POR_CUENTA`). Los topes de la ficha y de la conexión no frenan a quien reparte sesiones falsas entre
  muchas conexiones nombrando una cuenta conocida, y este sí. Esas 6 son las verificaciones en que el proveedor contestó, con
  una sesión buena o mala: la sala reserva una antes de llamar, y si el proveedor no da una respuesta (`502 pollar`, también
  al buscar la billetera) o no está configurado (`503 sin-pollar`), el Worker la devuelve en la ventana en que se reservó.
  Esas fallas no gastan las 6, así los reintentos de quien vuelve durante una caída no la dejan afuera, pero tienen su propio
  tope: 30 por cuenta y por ventana (`FALLAS_DEL_PROVEEDOR_POR_CUENTA`). Con cualquiera de los dos lleno, la sala contesta
  `429 {"error":"rechazos"}` sin llamar a nadie, con `Retry-After` hasta que termina la ventana, a cualquier sesión que nombre
  esa cuenta. El celular ya lo lee como esperar: dice Probá de nuevo en unos minutos, sin texto nuevo en la página. Si la
  devolución no llega a la sala, el pedido contesta igual `502` o `503` y la reserva queda gastada. Una ficha verificada hace
  menos de un minuto no llama al proveedor y no gasta nada. Solo vale en las campañas de cuentas: en las de personas no hay
  llamadas que cuidar. Se cuenta en la tabla de los rechazos de la conexión, con las claves `cuenta:` y `fallas:` seguidas de
  la cuenta: como mucho dos filas por cuenta de la lista y por ventana, que se borran solas al pasar.
- **Lo que el tope cubre y lo que no.** Las llamadas al proveedor quedan acotadas a 6 más 30 por cada cuenta de la lista y por
  ventana de diez minutos, además de los topes de la ficha y de la conexión. Un ataque a una cuenta, desde pocas conexiones,
  frena solo a esa cuenta y solo en esa ventana. Pero la lista es pública en el comprobante, y alguien con muchas conexiones
  puede recorrerla entera y trabar durante esa ventana a todas las personas que vuelven desde otro celular: le cuesta 6 pedidos
  con sesiones inventadas por cada cuenta y por ventana, y mantener la traba no le cuesta más. Quien vuelve desde el mismo
  celular no se entera, porque la sala la reconoce por la llave de ese celular. Evitarlo del todo pide algo que el atacante no
  tenga: una prueba de la persona que no pase por el proveedor, como la llave de su celular anterior (el segundo camino del
  issue #284).
- **Lo que la respuesta deja ver.** Con el proveedor caído, quien dice una cuenta de la lista recibe `502 pollar` y quien no,
  `cerrada`. Se queda así a propósito: quien sí estaba tiene que saber que puede reintentar. Lo mismo con la sala sin el
  proveedor configurado, que da `503 sin-pollar`. Con esas respuestas, y con lo que tarda la verificación, quien prueba con la
  cuenta de otra persona puede notar que esa cuenta está en la lista. El tope de una cuenta lleno lo deja ver también: esa cuenta
  recibe `429 rechazos` y una que no está, `cerrada`. Se acepta, porque la lista con las cuentas se publica igual en el
  comprobante al sellar, así que la pista adelanta algo que después es público, y aparece solo con el proveedor caído, por el
  tiempo o con el tope de esa cuenta gastado. La excepción es una cuenta quitada: el comprobante no la nombra, y la pista deja
  ver que estuvo anotada. Cada prueba así le cuesta una verificación y un rechazo de los de siempre, y gasta una de las de esa
  cuenta.
- **Una conexión con el tope agotado.** Si alguien agota el tope de rechazos de una conexión (por ejemplo, probando sesiones
  falsas desde la wifi del recinto), quien vuelve desde esa misma red también recibe `cerrada` hasta que termina la ventana de
  diez minutos. Con los datos del celular, o en la ventana siguiente, vuelve igual. Antes de la hora pasa lo mismo, con
  `429 rechazos`.
- **La fase `cerrada` puesta a mano cierra igual que antes:** ni quien ya estaba vuelve, y no se llama a nadie.
- **En una campaña de personas** no hace falta decir ninguna cuenta: el token de Google se verifica en el Worker, sin el
  proveedor de cuentas, y si no es de nadie de la lista la sala contesta `409 cerrada`. Un token que no sirve sigue dando
  `401 sesion`: ahí no hay ninguna cuenta que averiguar, y quien vuelve con un token vencido lee que entre de nuevo.

`POST /v1/sala/<id>/campana/yo` no exige origen: no cambia nada de la lista, y lo único que anota es qué le contestó a una página de antes
cuando la persona volvió, y que alguien soltó ese celular (`volver.ts`). Con la cuenta y la llave correctas devuelve
`anotada: true`; con otra llave devuelve lo público y `anotada: false`. Nunca devuelve el número de anotación.
Si quitaron a esa persona, su propia llave le permite ver `quitada` con el motivo. Con la fase `sorteada`, quien ganó
recibe `gano: true` y su `puesto` desde cero, y otra cuenta anotada recibe `gano: false`. Después del aviso recibe
`avisado: true`. Sin la llave correcta no se devuelve ninguno de esos datos privados.

El estado público de la campaña incluye `quitadas` con o sin token. Con `Authorization: Bearer <token>` suma además
`vias: {"google","sinDato"}` para quien organiza.

La configuración no secreta vive en `wrangler.toml`:

- `POLLAR_APP_ID`: el id público de la app de la red principal, el mismo que usa el portero.
- `RPC_MAINNET`: los RPC de la red principal, separados por comas. La sala los prueba en orden al sellar y al guardar. Al
  comprobar un premio en camino les pregunta a todos a la vez, con 5 segundos de tope: para soltar solo uno que no aparece hacen falta
  dos distintos que digan lo mismo, y con uno lo tiene que confirmar quien organiza. En la red de prueba hay uno solo, y alcanza.
- Lo que queda en el registro de esos premios, siempre con el puesto y las primeras 8 cifras de la huella del pago, sin cuentas, nombres
  ni salas. `premio-suelto`: quedó libre, con `como` (`no-salio`, `fallo` o `soltar`) y, si se miró la red, `nodos`, lo que dijo cada
  dirección en su orden, con `confirmado` si lo confirmó quien organiza. `premio-comprobado`: la red mostró que salió. `premio-anotado`: quien organiza dijo que ya lo pagó, con `antes`,
  el pago que estaba apartado. `premio-sin-saber`: no se supo por culpa de una dirección, y `nodos` dice cuál (`rechazo-429` es que
  limita los pedidos, `no-contesta`, `sin-historia`, `todavia-puede` es que está atrasada, y `no-se-entiende`).
- `PASE`: `1` exige el pase del QR. `0` lo apaga únicamente como salida de emergencia durante el evento.
- `SOLO_GOOGLE`: `estricto` (el valor del repositorio y el que vale si la variable falta o trae cualquier otra cosa) deja
  entrar solo a quien el proveedor dice que es de Google, escrito como lo escriba. `suave` es un interruptor de emergencia: también deja
  entrar, y cuenta aparte, a quien el proveedor no dice por dónde entró. Una vía que no es Google no entra en ningún modo.
  El nombre del campo del verify (`authProvider`) y el valor que dice Google (`google`) están en una sola constante,
  `VIA_DE_LA_SESION` en `workers/patrocinio/src/pollar.ts`. Se compara sin importar mayúsculas ni espacios alrededor
  (`google`, `GOOGLE` y `Google` valen). Rige para anotarse en una campaña de cuentas y para activar al pagar. En una de personas la
  sala lee el token de Google y no mira este campo. Si no coincide, en modo estricto no pasa nadie por esos dos caminos.
  Cada rechazo por la vía deja una línea en el registro, `{"evento":"via-rechazada","datos":{"valor","modo"}}`, con lo que mandó el
  proveedor (sin espacios al principio ni al final, minúsculas, solo letras, números y `.` `-` `_` `:`, hasta 32 caracteres, con `~`
  al final si al limpiarlo se perdió algo, o `sin-campo`, `no-es-texto` o `vacio`) y nada de la persona: ni cuenta, ni correo, ni
  sesión, ni dirección de red. Se mira con `npx wrangler@4.160.0 tail --config wrangler.toml --search via-rechazada`. Esta regla
  vive en el módulo del proveedor de cuentas, que la sala empaqueta: para que valga hay que desplegar solo la sala. El portero no
  la lee y recibe el cambio en su próximo despliegue normal. Si el valor que aparece no es `google`, no se cambia nada en vivo
  sin la palabra de quien mantiene el proyecto, y el arreglo es la constante `VIA_DE_LA_SESION`.

`POLLAR_SECRETO` es la misma llave secreta del portero de la red principal y no se escribe en el repositorio. Se carga desde
esta carpeta con:

```bash
npx wrangler@4.160.0 secret put POLLAR_SECRETO
```

La llave privada de verdad se genera con `scripts/campana-firmar.mjs`, vive fuera del repositorio y nunca se manda al Worker.
El comando para generarla no escribe dentro del repositorio ni pisa un archivo existente. La pública se escribe en
`workers/sala/src/firma.ts`. Desde la raíz del repositorio:

```bash
node scripts/campana-firmar.mjs --nueva-llave <archivo-fuera-del-repositorio>
node scripts/campana-firmar.mjs --llave <archivo-fuera-del-repositorio> --campana <campaña.json>
```

El segundo comando escribe `<campaña>.firmada.json` al lado del archivo original, con el texto normalizado y su firma. Ese
archivo también tiene que quedar fuera del repositorio, y el comando se niega a firmar si iba a caer adentro: quien lo tiene
primero crea la sala del evento y se queda con su token. Antes de
firmar corre los mismos lectores que después leen el archivo, el de la sala y el del sitio: no firma nada que alguno de los dos
vaya a rechazar (un `sorteo_ms` que falta, un enlace de red que no es de esa red, unas bases vacías). Tampoco deja escribir la
llave privada dentro del repositorio, ni en la copia principal cuando se corre desde una copia de trabajo anidada, ni por un
enlace simbólico o una junction.

### Campañas de personas: anotarse sin billetera

Quien solo se anota en una campaña no necesita una billetera. Una campaña lo pide con `"identidad": "persona"` en su texto
firmado. Solo el valor exacto `"persona"` la vuelve de personas. Sin el campo, con `"cuenta"` o con cualquier otra cosa (un valor
nulo, otro texto) la campaña es la de siempre y ninguna ruta cambia: la sala lee el texto como lo leía antes de que existiera el
campo, y un campo que no conoce no lo cambia.

Nacen apagadas en el código, y en la red principal están prendidas desde el 28 de noviembre de 2026. Hacen falta dos variables en
`wrangler.toml`: `DIFERIDA` en `"1"` y un `GOOGLE_CLIENT_ID` (el identificador de
cliente de Google de Tinkazo, que es público). Si falta una, crear una campaña de personas da `503 personas-apagadas` y el alta
en una ya creada da lo mismo. Todo lo demás de una campaña en curso sigue andando para poder terminarla: la consulta propia (es de
solo lectura: apagar el modo en pleno evento no deja a quien ya se anotó sin saber si ganó), quitar, cerrar, sellar, guardar el
resultado y avisar. La sala guarda el modo en la clave `identidad` de la sala, solo en esas campañas.

La activación al pagar firma las campañas de personas con premios en dólares, cuando las personas están prendidas: es la misma
ruta `POST /v1/activar`, con el mismo costo del servicio que pagaba una campaña de cuentas (que desde el 30 de noviembre de 2026
ya no se activa sola: ver el paso 4a de Activar una campaña al pagar). Con las personas apagadas contesta
`503 personas-apagadas` antes de mirar la sesión o la red, así nadie gasta un tope ni paga por una campaña que la sala después no
puede crear. Con `EVENTO_AL_PAGAR` apagada, que es como nace en el código, el premio en mano no se activa solo: un texto con `premio_en_mano`
da `400 forma` con el campo `premio_en_mano` y esas campañas las firma Tinkazo a mano. Con ella prendida se activa solo al pagar el
evento de su tamaño (El costo del evento, en Activar una campaña al pagar). En una campaña de personas con
premios en dólares nadie recibe una cuenta al anotarse: después del sorteo quien organiza le manda el premio a cada persona que
gana, desde su cuenta, a la que esa persona dejó en su fila. Por eso llevan hasta 8 premios, y desde el 28 de noviembre de 2026
ninguno puede ser menor a 1 dólar digital, lo menos que llega con un envío. La activación exige además en la cuenta el costo de
mandar cada uno (los pasos 2 y 6 de Activar una campaña al pagar).

- **El premio en mano.** El texto firmado puede traer `"premio_en_mano": {"es","en"}`, cada uno de 1 a 60 puntos de código (un emoji cuenta uno),
  de una sola línea y sin caracteres invisibles. Para lo que se firma por primera vez (el firmador, el armador y la activación al pagar)
  tiene que tener además algo que se vea y ninguna mitad suelta de un emoji; al leer una campaña ya firmada con la regla anterior (hasta
  60 unidades de UTF-16, con algo escrito) se acepta como antes. El armador corta a 60 puntos de código sin partir un emoji
  (`MAXIMO_DEL_PREMIO_EN_MANO` en `src/campana/crear/estado.ts`) y el firmador mide lo mismo con esta sala, así lo que arma o firma el
  sitio entra en la sala. Esta sala cuenta puntos de código desde su publicación del 13 de diciembre de 2026: una sala anterior mide 60
  unidades de UTF-16 (un emoji cuenta dos) y contesta `400 forma` con el campo `premio_en_mano` a un premio con emojis que pase de 30,
  también al activar. No se vuelve a una sala anterior sin bajar antes los dos topes. Solo vale con
  `"identidad": "persona"` y con todos los `premios` en `"0"`:
  sin la identidad de persona da `400 forma` con el campo `premio_en_mano`, y con algún monto distinto de `"0"` da `400 forma` con
  el campo `premios`. La sala no guarda ni usa el texto: solo lo deja pasar. Una campaña de personas con montos y sin
  `premio_en_mano` se sigue aceptando al leerla: es la de premios en dólares. Con `EVENTO_AL_PAGAR` apagada, la activación al
  pagar no acepta `premio_en_mano`.

- **El tamaño.** El texto firmado de una campaña de personas puede traer `"aforo"`: hasta cuántas personas se anotan, un entero
  de 2 a 300. Con otra cosa, o en una campaña sin `"identidad": "persona"`, da `400 forma` con el campo `aforo`, también al crear
  la sala. Sin el campo la lectura es la de siempre, clave por clave. Al crear la sala se guarda en la clave `aforo` de la sala, solo
  si el texto la trae, y el alta no anota a nadie más allá: quien llega con la lista completa recibe `429 {"error":"llena"}`, la
  misma respuesta que con 300, y su celular dice La lista está completa. Quien ya estaba anotada vuelve a entrar igual, y si quien
  organiza quita a alguien queda un lugar. Sin la clave (todas las salas de antes) el tope es 300, como siempre. El tope se mira en
  el mismo bloque sin esperas que el resto del alta, así dos altas a la vez no lo pasan.

- **El alta** es `POST /v1/sala/<id>/campana/alta` con `{"google","d","llave","p"?,"perfil"?}`. `google` es el token de identidad que
  entrega el botón de Google, y la sala lo verifica sola con `identidad-google.ts`: firma contra las llaves públicas de Google,
  emisor, audiencia igual al `GOOGLE_CLIENT_ID`, caducidad y correo verificado. Las cuentas de servicio de Google no entran,
  con los interruptores como estén: Google les firma tokens con las mismas llaves y con la audiencia que pida quien los genera,
  y sin este rechazo alguien se anotaría una vez por cada cuenta de servicio que cree, cuando el sorteo es una vez por persona.
  Se rechaza el token cuyo correo tiene después de la última arroba el dominio `gserviceaccount.com` o uno que termina en
  `.gserviceaccount.com`, con el motivo `correo-sin-verificar`. Ninguna persona tiene un correo así. El campo `azp` no rechaza
  a nadie: solo se mide. No le pregunta nada al proveedor de cuentas y
  nunca contesta `sin-billetera`. Valen los mismos topes, el mismo pase del QR, el mismo cupo, la misma fase y el mismo cierre por
  hora que en una campaña de cuentas, y pasada la hora quien ya estaba vuelve a su lugar desde otro celular igual que allá (ver
  Pasada la hora de cierre). Un token rechazado da `401 sesion` y suma a los rechazos de su ficha y a un contador propio de
  la conexión, de mil por ventana de diez minutos, muy por encima de las 150 personas de un salón. Nunca suma al tope de la
  conexión de cuentas (300), que es de todo el salón detrás de la misma red. Pasado el tope de mil, la sala no frena a nadie: el
  Worker verifica el token primero, que es local, y contesta `401 sesion` a los falsos sin llamar a la sala ni escribir una fila más.
  Quien trae un token bueno entra igual que antes, aunque comparta red con quien manda los falsos. El aviso de que la conexión
  pasó el tope vive solo en la memoria del Worker, que nunca se escribe, con una clave que es una huella con una sal que el Worker
  inventa al arrancar: no queda ninguna dirección. Se renueva con cada respuesta de la sala. Un token bien firmado por Google pero
  hecho para otra aplicación (el `GOOGLE_CLIENT_ID` de la sala no es el del sitio) da `503 personas-configuracion` y suma como
  cualquier otro token que no sirve, a su ficha y al contador propio de la conexión, así que quien los fabrica con una aplicación
  suya se frena solo. Con la conexión apurada se contesta sin llamar a la sala. Quien trae un token bueno entra igual. El celular
  dice que el sorteo no abre desde ahí. Google sin
  contestar da `502 google` y no suma. Si Google no contesta, las llaves ya recordadas siguen sirviendo hasta seis horas después
  de su vencimiento. La respuesta es `201 {"anotada":true}` o, si la misma cuenta de Google ya
  estaba, `200 {"anotada":true,"ya":true}`: no lleva la línea de la persona ni nada que la identifique. `perfil` es el permiso
  del celular para guardar el perfil de la persona (más abajo): solo cuenta el booleano `true`, cualquier otro valor se ignora sin
  dar error y la respuesta es la misma con él o sin él.
- **Una entrada por persona.** La misma cuenta de Google no se anota dos veces en la misma campaña, tampoco desde otro celular:
  la sala la reconoce por su línea, el celular nuevo recibe `ya` y el de antes sigue diciendo si está y si ganó.
- **Lo que se sella.** En la fila de la lista va la línea de la persona (`linea-persona.ts`, ver `docs/premios.md`) en la misma
  columna donde una campaña de cuentas guarda su cuenta. La lista sale igual que siempre: sin repetidas, ordenada como texto,
  una línea por fila. Quitar a alguien, cerrar, sellar, sortear y el resultado andan igual, y el resultado nombra a quienes
  ganaron por su línea. Quien organiza marca el aviso de una ganadora por su línea (`campana/avisar` con `{"cuenta":"p1:..."}`),
  y la sala solo acepta una línea en una campaña de personas.
- **El código de entrega.** Para comprobar en el stand que quien se presenta es quien ganó, cada ganadora tiene un código de
  cuatro cifras que sale de su línea con la sal de la sala (`codigosDeEntrega` en `linea-persona.ts`, con sus vectores en la sección
  `entrega` de `docs/vectors-persona.json`): el HMAC-SHA256 de la sal con `entrega:<vuelta>:<línea>`, sus primeros cuatro bytes como
  entero módulo 10.000. Si el código ya salió para una ganadora de más adelante en el puesto, esa pasa a la vuelta siguiente: en una
  lista no hay dos iguales. No se guarda: se calcula en cada pedido y no se escribe en ningún registro. Lo ve quien organiza con
  `GET campana/entrega` (token de la sala, `200 {"codigos":["0421",...]}` en orden de puesto, `no-store`: `404 no-existe`,
  `403 token`, `409 no-es-de-personas` en una campaña de cuentas y `409 fase` antes del sorteo) y cada ganadora en la consulta de
  su celular (`campana/yo`), que suma `"codigo"` solo para quien ganó y con el de su puesto. Los interruptores de las personas no
  lo frenan.
- **El código abre el premio** (`CODIGO_ABRE`, con `"1"`). En una campaña de personas con premios en dólares quien organiza no recibe los
  códigos: manda las cuatro cifras que le muestran (`POST campana/premios` con `{"paso":"codigo"}`) sin decir de qué puesto son, y la
  sala contesta qué fila se abrió. Repetir uno que ya abrió contesta lo mismo. La fila abierta queda guardada en `campana_premios`
  (columna `abierta`), y `GET campana/premios` suma `"abierta"` a cada premio. Los fallos seguidos y el freno los lleva la sala, así que
  valen para todas las pestañas. La consulta de quien ganó (`campana/yo`) suma `"visto"`. El modo se decide al crear la sala, con la
  variable prendida, `"codigo": true` en el pedido y la regla de abajo (el premio es de la persona), y queda en la tabla `sala`. Van juntos
  o ninguno: donde quien ganó no puede volver a entrar con su Google, perder el celular sería perder el código y el premio. Las dos
  variables son un freno: con cualquiera en `"0"`, también las que ya nacieron así terminan con `GET campana/entrega` y mandan sin código.
  Una sala de antes, o creada por una página que no lo pide, sigue como siempre. Ningún código va en una dirección, en un
  error ni en un registro.
- **La sala avisa quién ganó** (`PRECIO_EMPRESA`, con `"1"`; `src/aviso-al-portero.ts`). Nace apagada. Vale en la red principal, y si
  el premio no espera 7 días su plazo es lo que vive la sala. Le dice al portero el evento, el puesto, las dos cuentas, el monto y el plazo cuando quien ganó deja su cuenta o la
  cambia, y cuando la red muestra que el premio le llegó. Va en segundo plano, dos veces como mucho y con 2 segundos de tope cada una: ninguna respuesta espera ni cambia.
  Lo que el portero no contestó se repite en la próxima lectura, y en cada vuelta de la alarma mientras el premio espera.
- **El premio es de la persona** (`PREMIO_DE_LA_PERSONA`, con `"1"`; `src/premio-siete-dias.ts` y `src/premios-de-personas.ts`). Vale donde
  el código abre el premio y la campaña guarda el perfil: con `PERFILES` prendida y unas bases que no dicen que el correo no se guarda.
  Se decide al crear la sala. Apagar la variable la apaga también en las que ya nacieron, menos en las que ya pasaron sus 24 horas: esas
  siguen guardando sus premios hasta el plazo, quien ganó los sigue encontrando al entrar y el panel los manda sin código.
  - *De quién es.* Al guardar el resultado, en segundo plano, el objeto de cupos arma con la sal de la sala la línea de cada perfil
    tocado desde que ella nació (`ultima_ms`, con su índice, de a 500 y hasta 20.000) y corta al encontrar a todas. Anota en
    `premios_de_personas` la sala, el puesto, el perfil y hasta cuándo. Si esa búsqueda falla, la repite lo primero que la necesite.
  - *Volver a entrar.* Con la lista cerrada, el alta con `google` de quien ya estaba contesta `200` sin anotar a nadie ni pedir el pase, y
    ata ese celular a esa persona (`campana_llaves`): `campana/yo` le contesta lo suyo. La última que entra en un celular es la que ese
    celular muestra. Tiene el mismo tope por hora de volver a entrar. A quien no estaba, `409 cerrada`, como siempre.
  - *Los 7 días.* A las 24 horas la alarma borra todo menos lo justo de los premios que faltan (la tabla está en
    `src/premio-siete-dias.ts`) y vuelve cada 6 horas, o a los 7 días del sorteo, contados desde la hora de
    su ronda aunque el resultado llegue después. Sin el resultado guardado no hay a quién esperar: se borra entera a las 24 horas. Se borra por lista de lo que queda, así que un dato que
    se sume mañana se va solo. El celular que figura en más de una persona, anotada o quitada, queda sin dueña en ese momento: si no, con
    una sola fila parecería el de quien ganó. Quien ganó vuelve a lo suyo con su Google. Un premio deja de faltar cuando está mandado y la
    red muestra ese pago. De uno que quien organiza anotó como pagado por fuera, o que se apartó solo con su huella, la sala lee además la
    transacción: tiene que ser un pago en dólares digitales por ese monto, a la cuenta que dejó quien ganó o, si no dejó ninguna, a la que
    dijo quien organiza. Si es otra cosa, o si se anotó sin decir con qué pago, espera los 7 días. Sin ninguno que falte se borra la
    sala entera, y con ella de quién era cada uno. Si eso último falla, esas filas se van al vencer, con la próxima persona que se anota o el
    próximo sorteo. Con un pago apartado que todavía puede entrar, el borrado espera a su hora límite. De un premio que ya salió no se olvida
    de quién es hasta que se borra la sala: quien ganó sigue viendo que salió.
  - *El código, sin el celular.* Mientras nadie lo escribió, `campana/cuenta` y `mis-premios` lo dicen: la primera suma `codigo` y `empresa`
    para mostrarlo, y la segunda `"falta": "codigo"`. Dejar la cuenta no alcanza para que el premio salga.
  - *Volver atrás.* Una versión anterior de la sala no conoce estas tablas y a las 24 horas borra todo. Con premios esperando no se
    revierte la sala: se arregla con las variables, que devuelven el camino de antes, o con otra versión.
  - *Lo que no sale.* Ninguna respuesta lleva un correo entero ni el identificador de un perfil, y ningún registro lleva ninguno de los dos
    ni una línea.
- **Saber si estoy anotada.** El celular no tiene cuenta que mandar: `POST campana/yo` con `{"llave"}` sola. La sala busca la fila
  que anotó esa llave y contesta lo mismo que con una cuenta y su llave. Quien no tiene la llave de una fila no ve nada de esa
  fila. En una campaña de cuentas, un pedido sin `cuenta` sigue siendo `400 forma`. Lo mismo en una sala que no existe (cerrada,
  vencida o que nunca se creó): el alta con `google`, la consulta propia con la llave sola y el aviso por una línea dan `400 forma`,
  que es lo que daban en toda sala de hoy antes del modo. Desde afuera no se distingue una sala de personas que se cerró de una que
  nunca existió. Cuando la consulta propia da `400`, el celular mira el estado público, que en una sala que ya no existe da
  `404 no-existe`, y lo toma como que la campaña terminó: deja de preguntar y quien ganó ve que hable con quien organiza.
  Una consulta sin respuesta no pregunta nada más. Si la misma llave anotó o sacó a más de una persona (un celular compartido),
  la respuesta del sorteo no trae `gano`, `puesto`, `codigo` ni `avisado`: la sala no sabe cuál de las dos mira ese celular, y
  a quien ganó no se le puede decir que no ganó, ni a quien no ganó que ganó. El celular dice que el sorteo ya se hizo y que
  pregunte en el stand.
- **Comprobación antes de un evento.** `GET /v1/personas/estado` contesta `{"prendido","cliente"}`: si las dos variables están
  puestas y cuál es el `GOOGLE_CLIENT_ID` de la sala. Tiene que ser el mismo que `VITE_GOOGLE_CLIENT_ID` del sitio: si no, nadie
  entra. El identificador es público.
- **Lo que se guarda del token.** Depende del interruptor `PERFILES`, que nace apagado en el código y en la red principal está
  prendido desde el 28 de noviembre de 2026. Apagado, no se guarda nada del token: ni
  el correo, ni el identificador de Google, ni el nombre, ni la foto, ni el token mismo quedan en una tabla. Del token solo sale la
  línea, que viene de un HMAC con la sal de la sala. Prendido, y solo si el pedido trae `"perfil": true`, el objeto de cupos guarda
  además el identificador de la cuenta de Google, el correo, el nombre y la dirección de la foto (ver El perfil de quien se anota
  con Google, más abajo). Con el interruptor como esté, nada de eso sale en una respuesta ni en el registro, y la sala de la
  campaña no lo guarda. El registro lleva el motivo de un rechazo (`google-rechazado`), nunca el token. Lleva también, por cada
  pedido con el token verificado que termina con la persona anotada, una línea `google-azp` con cómo vino el campo `azp` del
  token: `{"evento":"google-azp","datos":{"azp"}}`, con `igual` si es el identificador de cliente, `distinto` si trae otra cosa y `sin`
  si no vino. No lleva el valor del campo ni ningún dato de la persona.
- **El correo a quien gana no se manda** en estas campañas, y el estado público lo dice con `"correo": false`. La línea no dice a
  quién escribir y la sala de la campaña no guarda ningún dato que lo diga. Con `PERFILES` prendido el correo de quien se anotó
  está en su perfil, pero ningún código le escribe a quien ganó. El perfil de una línea ganadora se busca solo para saber de quién es
  un premio en dólares (El premio es de la persona, más arriba).
- **Cómo se entera quien gana.** En estas campañas no se manda correo, y ninguna ruta ni herramienta le dice a nadie de quién es una
  línea. Lo que sigue es con premio en mano, o sin `PREMIO_DE_LA_PERSONA`: donde vale, quien ganó en dólares entra con su Google desde
  cualquier aparato. Quien gana se entera al abrir la página de la campaña en su celular: la consulta propia le dice que ganó y le da su
  código de entrega. Quien organiza nombra a quien ganó y le entrega el premio en mano, en el evento, pidiéndole ese código. Quien
  gana y cierra la página no recibe ningún aviso y tiene que volver a abrirla en el mismo celular: desde otro no sirve, porque la
  sala no anota a nadie con la lista cerrada, y quien abre el enlace en otro navegador después del sorteo no ve su código. La
  línea sale de la sal de la sala, y esa sal se borra con ella a las 24 horas de crearla. Mientras la sala vive, quien tiene
  acceso a su almacenamiento puede comprobar si una cuenta de Google conocida se anotó, porque tiene la sal y las huellas. Pasado
  ese plazo nada permite volver de una línea ganadora a una persona ni calcular su código. Con `PERFILES` prendido el
  identificador de su cuenta de Google queda además en el perfil, y mientras la sala viva quien tuviera a la vez la tabla de
  perfiles y la sal de esa sala podría recalcular la línea de cada perfil. Lo hace un solo código, para saber de quién es un premio en
  dólares, y ninguna respuesta lo deja ver.
  Avisar a quien ya cerró la página y reclamar el premio piden además que la sala siga viva mientras dure el reclamo: esta etapa
  no hace ninguna de las dos cosas a propósito. Si quien ganó no puede mostrar su código o no está, decide quien organiza.
- **El interruptor apagado en medio de un evento** no toca lo que ya está anotado: la sala sigue mostrando el estado, la consulta
  propia de cada celular y el panel de quien organiza sigue quitando, cerrando, sellando, guardando el resultado y avisando.
  Solo dejan de andar crear campañas de personas y el alta de gente nueva.

La prueba `src/sala/campana-paridad-cuenta.test.ts` compara cada ruta de una campaña de cuentas, con sus cabeceras y su cuerpo,
contra un archivo grabado con la sala de antes de este modo. `src/sala/campana-persona.test.ts` prueba el modo nuevo.

#### El perfil de quien se anota con Google

Al anotarse con Google en una campaña de personas, la sala puede guardar el perfil de esa persona: un registro con sus datos, que
no es una cuenta, porque ninguna ruta deja entrar con él.
Nace apagado en el código, y con todo apagado no pasa nada de lo que sigue: ninguna respuesta, ninguna tabla con datos y ningún
registro cambian. En la red principal está prendido desde el 28 de noviembre de 2026.

- **Qué se guarda.** Una fila por cuenta de Google en la tabla `perfiles`: `id` (`google:` y el identificador de la cuenta, el
  mismo usuario que da la verificación), `correo` (el verificado), `nombre` y `foto` (los campos `name` y `picture` del token, ya
  limpios), `primera_ms` y `ultima_ms` (la primera y la última vez que se guardó) y `veces` (en cuántas campañas se anotó). No se
  guarda el token, ni la campaña,
  ni la sala, ni la línea, ni la dirección de red, ni el nombre que la persona escribió para la pantalla, que sigue cifrado en la
  sala.
- **Dónde.** En el SQLite del objeto `Cupos`, que es uno solo para todo el servicio y no se borra con las salas. Por eso el perfil
  dura más que la sala: ni la alarma de las 24 horas ni Cerrar la sala lo tocan. Nada lo borra solo.
- **La limpieza** (`perfiles.ts`). Sin un correo con forma de correo (de 3 a 254 caracteres, una sola arroba que no esté en una
  punta, sin espacios ni caracteres de control, invisibles, de uso privado o sin asignar) no se guarda nada. El nombre queda sin
  caracteres de control, invisibles, de uso privado ni sin asignar, con un solo espacio entre palabras y de hasta 120 puntos de
  código, y puede quedar vacío. Se quedan los invisibles que son parte de lo que se ve: la unión de un emoji compuesto (una
  familia, una profesión, una bandera con su color), las etiquetas de la bandera de una región y la unión o la separación entre
  letras de una escritura que las usa (el árabe, el persa, las de la India). La foto se guarda solo si es una dirección `https://`
  bien formada, sin usuario ni clave, de hasta 600 caracteres, y si no queda vacía.
- **Los dos interruptores.** En la sala, la variable `PERFILES` de `wrangler.toml`: solo el valor exacto `"1"` prende, y además
  hacen falta `DIFERIDA` en `"1"` y el `GOOGLE_CLIENT_ID`. En el sitio, la variable de construcción `VITE_GUARDAR_PERFIL`: solo
  `1` prende, y además hace falta `VITE_ANOTARSE_SIN_BILLETERA`. Los dos nacen apagados en el código, y en la red principal
  están prendidos desde el 28 de noviembre de 2026.
- **El permiso viaja con el pedido.** El celular manda `"perfil": true` en el cuerpo del alta solo si su página se construyó con
  `VITE_GUARDAR_PERFIL` en `1`, que es cuando mostró los textos que dicen que se guarda. La sala guarda solo si el cuerpo trae ese
  booleano exacto y `PERFILES` está prendida. Cualquier otro valor del campo se ignora y nunca hace fallar un alta. Así una página
  vieja en la memoria de un celular, que mostró el texto de antes, no hace guardar nada. El permiso es el de la nota que la
  persona tenía a la vista al tocar el botón de Google: el botón avisa del toque (`click_listener`) y el celular fija en ese
  instante lo que decía la nota pintada junto a él. Si el botón no avisa, vale la nota de cuando llega el token, solo si nunca
  cambió con la página abierta. Después de entrar los textos siguen a ese permiso, y el alta lo manda solo si la sala sigue
  diciendo que guarda.
- **La pantalla dice que se guarda solo si la sala lo confirma.** El estado público de una campaña de personas trae
  `"perfil": true` únicamente con `PERFILES` prendida y las campañas de personas prendidas. El celular cambia los dos textos y
  manda el permiso solo si su página se construyó con `VITE_GUARDAR_PERFIL` y la sala lo confirmó en su última consulta. Si la
  sala cambia lo que dice con la pantalla de entrar a la vista, esa pantalla se pinta de nuevo en la consulta siguiente. Con el
  sitio prendido y la sala apagada el campo no existe y la pantalla dice lo de siempre. Apagada, el estado es el de siempre, letra
  por letra.
- **Las bases firmadas mandan.** Una campaña de personas cuyas bases firmadas dicen, en español o en inglés, que no se guarda
  el correo (las armadas antes de este cambio dicen que Tinkazo no guarda el correo) no guarda perfiles y su estado público no
  trae `"perfil"`, con los interruptores como estén. No se busca una lista de las formas de negarlo: una frase que habla de lo que se guarda (nombra el
  correo, trae un verbo de guardar o de juntar datos, o nombra los datos de la persona, en español, inglés, portugués o
  francés) frena, también en unas bases escritas a mano, salvo que esté hecha entera con las palabras de una lista cerrada
  con la que solo se puede decir que Tinkazo guarda (`SE_ADMITE`). Si nombra el correo, además trae un verbo de guardar. Una
  frase suelta que solo niega también frena. Las bases se leen enteras, con todos sus idiomas juntos: si una frase dice con
  sus palabras que Tinkazo guarda, todas las demás tienen que estar hechas con `SE_ADMITE`, y solo la frase que se escribe
  sola y remite a los Términos convive con frases de otra cosa. Una palabra de borrar o de plazo (`BORRA_O_PLAZO`) en
  cualquier parte de las bases también frena, y la marca y el premio en mano entran a las bases y se leen como el resto. Esa
  es una lista y no una lista cerrada: junto a la frase que remite a los Términos, una promesa de borrar escrita sin ninguna
  de esas palabras no se detecta (ver `docs/operacion.md`). Ante la duda no se guarda. Unas bases que no hablan de lo que se guarda, como
  las que se escriben solas en una campaña de personas, no frenan. Lo decide la sala de esa campaña
  en un solo lugar (`basesDicenQueNoSeGuarda`, en `perfiles.ts`), para
  el estado y para el alta: la pantalla y el guardado no pueden decir cosas distintas.
  Límite conocido: frena cualquier palabra que empiece como las de la lista `BORRA_O_PLAZO` de `perfiles.ts`, esté donde
  esté, también en la marca o en el premio en mano. No son solo palabras de plazo o de borrado a simple vista: además de
  hasta, durante o vence, frenan temporada, exclusivo o apagado. Con Hasta la Vista Café, un menú exclusivo o un premio válido
  hasta marzo la campaña no guarda perfiles, y se resuelve escribiendo la marca o el premio sin esa palabra. La frase
  automática del tamaño de la campaña no cuenta: la de ahora (El máximo es de N personas) no trae ninguna, y la de las
  campañas firmadas antes (Se anotan hasta N personas, entera y en su renglón) la sala la reconoce y no frena por ella.
- **Cuándo se guarda.** Después de que el token de Google se verificó y el alta terminó bien: un alta nueva (`201`) o una persona
  que ya estaba y volvió con un token que la sala verificó (`200` con `ya`). En ese segundo caso la fila se pone al día con el
  correo, el nombre y la foto del token nuevo, `ultima_ms` pasa a ser la hora de esa vuelta (los términos la llaman la última vez
  que entró con Google a una campaña), y `veces` y `primera_ms` no cambian: solo el alta nueva de una campaña suma una
  vez, así el reintento del celular y la vuelta desde otro celular no cuentan de más. El reingreso con una ficha de hace menos
  de un minuto no verifica el token y no guarda. Un alta rechazada no guarda.
- **Sin frenar el alta.** El guardado sale aparte de la respuesta, que no lo espera, es la misma con él o sin él y nunca falla por
  él. Si el guardado falla, la persona queda anotada igual y su perfil no se guarda esa vez. El segundo plano del pedido se pide
  antes de arrancar el guardado: si no se puede pedir, el guardado no arranca y queda `inesperado`, que dice lo que pasó.
- **Lo que queda en el registro.** `{"evento":"perfil-guardado","datos":{"nueva","nombre","foto"}}`, los tres en verdadero o
  falso: si la persona es nueva y si quedó con nombre y con foto. Si no se guardó, `{"evento":"perfil-error","datos":{"codigo"}}`
  con `forma` (lo verificado no deja un perfil que guardar, por ejemplo un correo sin forma de correo), `guardar` (falló la
  escritura) o `inesperado`. Nunca el correo, el nombre, la foto, el identificador ni el token. Se mira con
  `npx wrangler@4.160.0 tail --config wrangler.toml --search perfil-`.
- **Las campañas de cuentas no cambian** con ninguna combinación de interruptores y nunca guardan un perfil.
- **Nada los lee desde el código.** Ninguna ruta ni función de la sala devuelve, lista, cuenta ni borra perfiles, y `perfiles.ts`
  no tiene ninguna. Quien entra a la cuenta de Cloudflare de Tinkazo los cuenta, los ve y borra a quien lo pide
  desde el panel (Durable Objects, el espacio de la clase `Cupos` de `tinkazo-sala`, Data Studio, el nombre `cupos`).
  Según la documentación de Cloudflare, Data Studio exige como mínimo acceso de Editor al Worker que implementa el objeto y
  todas las consultas que se corren en Data Studio quedan en el registro de auditoría de la cuenta
  (https://developers.cloudflare.com/durable-objects/observability/data-studio/). Según la página de autorización de Workers para Durable Objects
  (https://developers.cloudflare.com/workers/authorization/durable-objects/), el acceso de solo metadatos (Metadata Read-Only) incluye las
  métricas, los logs y las trazas del objeto, sin dar acceso a los datos guardados en él. Las consultas están escritas en `docs/operacion.md`, en Leer, contar y borrar
  un perfil.
- **La línea y el perfil.** La línea de una persona sale del identificador de su cuenta de Google con la sal de la sala. Con el
  perfil guardado ese identificador queda en la tabla, así que mientras la sala viva (24 horas, o hasta 7 días desde el sorteo con un
  premio en dólares por mandar) quien tuviera a la vez la tabla y la sal podría recalcular la línea de cada perfil. Lo hace un solo
  código, el que busca de quién es un premio en dólares. Borrada la sala, la sal ya no existe y no se
  puede.

**Para prender**, en este orden: primero la sala (`PERFILES = "1"` y desplegar), después el sitio (`VITE_GUARDAR_PERFIL=1` y una
publicación nueva), y las campañas se arman después. La sala prendida sola no guarda nada: ningún celular manda el permiso hasta
que el sitio lo muestra. El sitio prendido con la sala apagada tampoco guarda nada ni lo promete: la pantalla espera la
confirmación de la sala. Las campañas se arman después porque sus bases quedan firmadas adentro cuando se arman: una campaña de
personas armada antes de este cambio dice en sus bases que Tinkazo no guarda el correo, y la sala no le guarda perfiles aunque
todo esté prendido. Para que guarde, se arma y se firma otra.

**Para apagar**, primero el sitio: se quita `VITE_GUARDAR_PERFIL`, se publica, y la pantalla deja de decir que se guarda y de mandar
el permiso. Después la sala, con `PERFILES = "0"`. Apagar no borra los perfiles ya guardados.

Las pruebas: `workers/sala/src/perfiles.test.ts` (el interruptor, la limpieza y el guardado, con un SQLite de verdad) y
`workers/sala/src/alta-perfil.test.ts` (el alta entera, con cada combinación de interruptor y permiso).

### Activar una campaña al pagar (`POST /v1/activar`)

Hasta ahora una campaña solo nacía si Tinkazo firmaba su archivo a mano con la llave de siempre. La activación al pagar deja que
cualquier cuenta de Google arme la suya: la sala firma **sola**, con una segunda llave (automática), cuando comprueba en la red que la
comisión del evento se pagó desde la cuenta de quien organiza. La llave de siempre sigue valiendo igual, y `POST /v1/campana`
acepta lo que firme cualquiera de las dos (la pública de la segunda se deriva en el momento del secreto: no se escribe en el código).

Pedido, desde un origen permitido, JSON de hasta 24.000 bytes con `Content-Length`:
`{"texto": <el JSON de la campaña>, "sesion": <la sesión de quien organiza>, "pagos"?: [<hash>]}`. `pagos` son los hash de las
transacciones con que la compu de quien organiza pagó, hasta 4: un sitio de antes no los manda, y lo que no tiene la forma se
ignora. Contesta `200`
`{"texto","firma","evento","organizadora"}`: `texto` es el JSON compacto que se firmó y `firma` es Ed25519 en hexadecimal (128
caracteres). `POST /v1/campana` acepta esa firma, y también la de siempre en base64url. Ed25519 es determinista: repetir el mismo
pedido da la misma firma.

El orden va de lo más barato a lo más caro y nada se firma con la duda:

1. Apagada (`503 apagada`) si `ACTIVAR_AL_PAGAR` no es `"1"` o si la comisión está mal escrita; sin llave (`503 sin-llave`) si falta
   `CAMPANAS_LLAVE_AUTO` (o está mal escrita) o `SALA_SECRETO`.
2. El texto, con el mismo lector que usa la sala al crear (`leerTextoDeCampana`), y además: red principal (`400 red` si no),
   entrada `google`, estado `abierta`, `anotadas` en 0, `contrato`, `promo` y `comprobante` en `null`, `organizadora` escrita, de 1 a
   10 premios del mismo monto (cada uno de 1 a 10.000 dólares digitales, en centavos justos), cierre dentro de los próximos 7
   días, sorteo entre el cierre y un día después, y un nombre de empresa sin la palabra Tinkazo (sin mayúsculas, acentos, signos,
   letras anchas o parecidas ni cifras en lugar de letras). Estas reglas viven en `src/campana/reglas-de-activar.ts`, que el panel
   también mira antes de cobrar. Si no, `400 {"error":"forma","campo"}`. Una campaña de personas (`"identidad": "persona"`) lleva
   hasta 8 premios y no 10 (`PREMIOS_CON_ENVIO_MAXIMOS`, en `activar.ts`): con más, `400 forma` con el campo `premios`. Cada
   premio es un envío desde la cuenta de quien organiza, y el servicio de comisiones acepta 10 por cuenta y por día contando el
   pago del costo del servicio. Desde el 28 de noviembre de 2026, además, ninguno de esos premios puede ser menor a 1 dólar
   digital, lo menos que llega con un envío (`PREMIO_MINIMO_CON_ENVIO`, en `activar.ts`): con uno así, `400 forma` con el campo
   `premios`. Es un piso propio, que no baja si algún día baja el de todas las campañas. Con `premio_en_mano` y
   `EVENTO_AL_PAGAR` apagada, que es como nace en el código, `400 forma` con el campo `premio_en_mano`. Con el cobro del evento prendido para
   su modo (El costo del evento, más abajo), una campaña de personas sin `aforo`, o con uno que no es 150 ni 300, da `400 forma` con
   el campo `aforo`. El premio en mano que paga el evento lleva de 1 a 10 premios, todos en `"0"`, y los topes de 8 premios y de 1
   dólar no le tocan.
2b. Las personas prendidas: si el texto es de una campaña de personas y la sala no tiene `DIFERIDA` en `"1"` y su
   `GOOGLE_CLIENT_ID`, `503 {"error":"personas-apagadas"}`, antes de los topes, de la sesión y de la red. Una campaña de cuentas
   no pasa por acá.
3. Los topes: los de rechazos por conexión (300) y por sesión (5) de la lista de la sala, 60 pedidos por conexión cada 10 minutos
   y 5 campañas distintas por cuenta y por día (`429` con `Retry-After`: `rechazos`, `cupo-conexion`, `cupo-cuenta`). Repetir un
   evento que ya se activó hoy no gasta lugar. Viven en el objeto `Cupos`: ni la sesión ni la dirección se guardan en claro, y los
   topes diarios de la activación guardan la cuenta como huella con sal del día. El tope por cuenta (`cupo-cuenta`) se mira después
   de la sesión y del rechazo de una campaña de cuentas que no va a abrir (paso 4a), antes del pago. Una campaña de cuentas que ya
   se activó, y cualquiera de personas, pasa por el tope antes de mirar la red.
4. La sesión, con el mismo código del alta de quien participa (`pollar.ts`): `401 sesion` (cuenta como rechazo), `403 no-google`
   (siempre en modo estricto, aunque `SOLO_GOOGLE` diga `suave`; también cuenta como rechazo), `403 organizadora` si la cuenta de
   la sesión no es la que nombra el archivo, `502 red` si el proveedor no contesta y `503 sin-pollar` si falta `POLLAR_SECRETO`.
   Estos pasos viven en `verificarQuienOrganiza` (`activar.ts`), que usan también las rutas de Tus campañas.
4a. Las campañas de cuentas ya no se activan solas. Desde el 30 de noviembre de 2026, una campaña sin `"identidad": "persona"`
   (de cuentas, que tiene siempre premios en dólares y le crea una cuenta a cada persona que se anota) contesta
   `409 {"error":"cuentas-con-dolares"}`, después de la sesión y antes del tope por cuenta, de Horizon y del portero: no gasta
   un lugar del día ni da ningún acceso. La única excepción es la que ya se activó de cuentas con su pago: la nota de su evento
   (paso 7) la tomó una campaña de cuentas. El panel vuelve a pedirla para crear la sala más cerca de la hora de abrir, y sigue como
   siempre, con su pago de los últimos 30 días. Esa pasa por el tope por cuenta antes de mirar la red (paso 3): con el tope lleno
   es `429 cupo-cuenta` sin pedirle ninguna página a Horizon.

   Si la nota la tomó una campaña de personas o nadie la tomó, es `409` sin mirar el tope ni la red. Sin la nota tomada como de
   cuentas, un pago no alcanza por sí solo: pudo haberse hecho para una campaña de personas con el mismo evento, porque la nota
   es la misma para las dos formas. La forma la guarda la nota al tomarse (columna `cuentas` de `activar_nota`: 1 de cuentas, 0 de
   personas). Una nota tomada antes del cambio no la dice (null), y tampoco una que toma un Worker de antes durante el despliegue,
   que no la pasa: la dice el texto que quedó guardado en Tus campañas, y sin texto no se activa. Lo mira `formaDeLaNota`
   (`activar-cupos.ts`), que solo lee.

   El corte histórico del cambio se guarda con la hora del despliegue: se pasa una vez, en milisegundos, con
   `--var CORTE_CUENTAS_MS:<ms>` (ver El orden para desplegarlo, en `docs/operacion.md`). Sin esa variable es la primera vez que
   despertó el objeto `Cupos` con esta sala, que `probar.mjs` provoca en seguida al crear sus salas. Queda escrito en la tabla
   `activar_corte` del objeto `Cupos`. La variable solo lo adelanta (si el guardado es posterior) y nunca lo atrasa, y no vale si
   no tiene 13 cifras, es anterior al 30 de noviembre de 2026 o está en el futuro (`leerCorteDeCuentas`). Al descartarlo, la
   bitácora lo avisa con `corte-cuentas-descartado` y el motivo (`motivoDeCorteDescartado`). El corte guardado ya no decide qué
   campañas se activan y el aviso `corte-cuentas-descartado` es solo informativo. La tabla `activar_corte` conserva el dato
   histórico y la activación no lo lee.

   Un pago que no abre se devuelve entero a la cuenta que pagó, como en El cobro del evento de `docs/operacion.md`, o la campaña
   se firma a mano con la llave de siempre. Si la nota es anterior a la columna `cuentas` y no hay texto en `campanas_de_cuenta`,
   `formaDeLaNota` devuelve null y la sala contesta `409`: ese caso va a mano, con la misma devolución o la misma firma.

   Antes de desplegar, se listan los eventos de campañas de cuentas pendientes con un pago a la cuenta de Tinkazo en los últimos
   30 días y sin la nota tomada como de cuentas, y a cada uno se le devuelve el total o se le firma a mano. Se encuentran como dice
   Cómo se cuentan las campañas pagadas sin activar, en `docs/operacion.md`, con sus dos grupos: los pagos de los últimos 30 días
   cuya nota no está en `activar_nota` (se busca a quien organiza por la cuenta que pagó) y las notas de `activar_nota` sin fila en
   `campanas_de_cuenta`. Si el pago no deja saber la forma, se le pregunta a quien la armó.

   Pasados los 31 días la nota se libera, como antes, y para entonces el pago ya no cuenta (paso 5): una campaña de cuentas
   activada hace más de 30 días tampoco se volvía a activar con la sala de antes. El panel no cobra un borrador de cuentas (ver Lo
   que dice el panel, abajo), y una campaña de cuentas que necesite Tinkazo se firma a mano con la llave de siempre. La regla vive
   en `esDeCuentasConDolares` (`src/campana/reglas-de-activar.ts`), la misma que mira el panel.
4b. El evento tiene una sola dueña (ver Tus campañas, abajo): si ya es de otra cuenta, `409 {"error":"evento-ajeno"}` sin mirar
   la red.
   Y abre una sola vez: si ya se activó con otra hora de abrir, `409 {"error":"evento-otra-hora"}`, también sin mirar la red. La hora
   del sorteo sí se corre con el mismo pago, hasta 12 horas después de abrir y mientras el evento no esté sellado: más allá, o si no
   se sabe la hora de abrir, es el mismo `409`. Las horas de antes las dice la campaña guardada en Tus campañas y, si no está, las
   columnas `abre_ms` y `sorteo_ms` de `activar_nota`.
   Las horas quedan fijas en la misma jugada que guarda la campaña en Tus campañas, justo antes de entregar la firma: si algo falló
   antes, o si no se pudo guardar, se pueden cambiar. Cambiar otra cosa (los
   premios, el lugar, la hora de cierre) no pasa por acá, y el nombre del evento no se compara con las horas: uno sin el día en el
   nombre vale igual. Los archivos ya firmados siguen creando su sala. Un sitio que no conoce este motivo dice que no hay conexión.
4c. El mismo texto otra vez: si la cuenta ya tiene guardada en Tus campañas la firma de este mismo texto, y es la que la sala haría
   hoy, no se busca el pago, que ya se vio la primera vez, ni se gasta el tope por cuenta. Los fondos de los premios sí se miran: si ya
   no están, `402 sin-fondos` antes de abrir la inscripción, y si la red no contesta se entrega la firma igual. El acceso del portero
   (paso 8) se pide siempre: un evento devuelto no se entrega de nuevo.
5. El pago, en Horizon de la red principal (solo lectura, sin llave, 8 segundos por pedido y 1 MB por respuesta). Primero, las
   transacciones que dice `pagos` (`/transactions/<hash>/payments?join=transactions`), que se encuentran
   de una vez por más larga que sea la historia de la cuenta. Decir un hash no prueba nada: cada pago pasa por las mismas comprobaciones, y una operación
   cuenta una sola vez. Si no alcanzan, no se pudieron leer o no vinieron, la historia de la cuenta de la sesión, que trae lo que
   esa cuenta mandó y también lo que recibió. En los dos casos cuentan los pagos de USDC de Circle a
   `COMISION_CUENTA`, exitosos, de una transacción con nota `id` igual a la nota del evento (`notaDeLaComision`), que salgan de
   la cuenta de la sesión y de los últimos 30 días. Se suman. Pagada cuando la suma llega a la comisión menos el costo del retiro
   (`umbralPagado`). Una campaña que paga el evento suma su precio a la comisión, en el mismo pago y con la misma nota, y con
   premio en mano el evento es todo el servicio (`servicioDeLaCampana`). De la historia mira hasta 3 páginas de 200. Si Horizon no contesta o
   quedan páginas sin mirar antes de llegar al umbral, `502 red` y no firma. Sin pagar,
   `402 {"error":"no-pagada","falta","nota"}`, con `falta` en stroops (lo que falta para el umbral).
6. Los fondos: el saldo de USDC de Circle de la cuenta tiene que ser al menos el total de los premios, si no
   `402 {"error":"sin-fondos","falta"}`. En una campaña de personas tiene que ser el total de los premios más el costo de mandar uno
   (`COSTO_PREMIO` o, vacía, `COSTO_RETIRO`, y el menor entre ese y `COSTO_RETIRO_ANTES` si está escrita) por cada premio: quien organiza pone el costo de mandar cada uno, y así a quien gana le llega el premio
   entero. Con dos premios de 50 y el costo en 0,50 son 101, y `falta` es lo que falta para llegar a eso. Con premio en mano no
   hay premios que mandar y el saldo no se mira.
7. La nota: la primera activación pagada se queda con la nota de su evento por 31 días, y guarda si era de cuentas o de personas
   (no cambia después). Otro evento con la misma nota (dos nombres con la misma huella) no se activa con ese pago:
   `402 no-pagada`.
8. El acceso: la sala le pide al portero (`PORTERO_URL`) `POST /v1/alta/organizadora` con la cabecera `x-sala-secreto` y
   `{"cuenta","evento"}`. Es idempotente. Con el tope del día del portero lleno (`429 cupo`), `429 cupo-portero` con
   `Retry-After` hasta que se libera el lugar más viejo. Con `409 evento-devuelto` (Tinkazo devolvió la inscripción de ese evento
   y el portero ya no le da acceso), `409 {"error":"evento-devuelto"}` y no firma: reintentar no la reabre, y el panel lo dice sin
   reintentar solo. Si no contesta o rechaza de otra forma (también con `409 evento-usado`, cuando ese evento ya le dio acceso a otra
   cuenta), `502 acceso` y no firma.
9. La firma y, antes de contestar, guardar la campaña de la cuenta para Tus campañas (`503 ocupado` si la escritura falla: activar
   de nuevo es gratis).

La pregunta del panel antes de cobrar es el mismo pedido con el cuerpo vacío (`{}`): no mira la red, ni el proveedor, ni gasta
un tope. Con todo listo contesta `400 {"error":"forma","campo":"texto"}`. Antes de eso dice `503 apagada` o `503 sin-llave` como
arriba, y `503 sin-portero` si el portero no la atiende con su secreto: la sala le manda `{}` a `/v1/alta/organizadora` y espera
`400 forma`, que no escribe nada (apagado contesta `503`, con otro secreto `401`, y el de antes no tiene la ruta). Que sí atiende
se recuerda un minuto. Con cualquier otra respuesta el panel no ofrece pagar.

La pregunta puede traer `{"premios":3}`, los premios en dólares de esa campaña (cero con el premio en mano), y la sala se los pasa al
portero. Si el portero aparta lo de quien pagó y hoy no cabe otro evento así, contesta `503 {"error":"sin-lugar"}`: reintentar no lo
arregla, y el panel lleva a escribir a Tinkazo. Un sí del portero que trae `lugar` no se recuerda.

**Lo que dice el panel con un borrador de cuentas.** El panel de quien organiza toma el borrador, pero no ofrece pagar ni le
pregunta nada a la sala. Cuando la red dice que no está pagado, dice Esta campaña ya no se activa sola, con la línea Armala de
nuevo y la gente se anota con Google, y el botón Armarla de nuevo, que suelta el borrador y lleva al armador. Con la bandera de
las campañas con Google apagada la línea no promete Google. Mientras mira, si no
puede ver la red o si hay un pago en el aire o en duda, muestra el cobro de siempre (su espera, Sin conexión o la duda, con Volver
a mirar) sin ofrecer pagar: con la red lenta, una que ya se pagó no ve que no se abre. Si el borrador ya está pagado (una campaña
que ya se activó y vuelve para crear su sala) sigue como siempre y decide la sala. Si la sala igual
contesta `409 cuentas-con-dolares`, el panel dice Tu pago está a salvo, con el correo de Tinkazo (hola@tinkazo.app) y la nota del
pago, sin reintentar solo. Si la red vio llegar una parte del pago sin que alcance (una parte pagada antes del cambio), dice
cuánto llegó, que está a salvo, que no pague más, y el mismo correo y la misma nota. En los dos casos el botón es Escribir a
Tinkazo, que abre un correo con el evento y la nota en el asunto, y no Armarla de nuevo: soltar el borrador perdería el evento que
identifica el pago.

Las cuentas, los montos, el emisor y la nota se calculan con las funciones puras del sitio (`src/campana/comision.ts`,
`src/stellar/comision-config.ts`, `src/stellar/retiro-config.ts`), importadas con ruta relativa y no copiadas: el panel y la sala
dan siempre el mismo monto y la misma nota.

Variables en `wrangler.toml`: `ACTIVAR_AL_PAGAR = "1"`, `COMISION_PB = "200"`, `COMISION_MINIMO = "1.50"`, `COSTO_RETIRO = "0.50"`,
`COSTO_PREMIO = ""` y `COSTO_RETIRO_ANTES = ""` (vacías, un solo costo. Con la segunda escrita, un pago que llegó con el costo de antes
también alcanza, ver Cambiar un costo en `docs/operacion.md`),
`COMISION_CUENTA` (en el archivo está vacía y la activación queda apagada: al desplegar se escribe la de `VITE_COMISION_CUENTA`
del sitio) y `PORTERO_URL = "https://pm.tinkazo.app"`. Secretos, con `npx wrangler@4.160.0 secret put`: `CAMPANAS_LLAVE_AUTO` (la llave
privada Ed25519 de la activación automática, 32 bytes en hexadecimal), `SALA_SECRETO` (el mismo secreto que carga el portero, de 32 caracteres o más) y
`POLLAR_SECRETO` (ya existe). Quien tenga la llave automática puede firmar campañas: vive solo como secreto de Cloudflare, y lo único que la
mueve es una comisión pagada. `CORTE_CUENTAS_MS` no va en el archivo: se pasa una vez, con `--var`, para guardar el dato
histórico del cambio (paso 4a).

#### El costo del evento

Una campaña de personas puede pagar también el evento, según su tamaño (`aforo`, en Campañas de personas): hasta 150 o hasta 300
personas. Son cuatro variables más en `wrangler.toml`, después de `PORTERO_URL`. En el código nacen apagadas y vacías, y el archivo
de la red principal prende la primera desde el 13 de diciembre de 2026:

- `EVENTO_AL_PAGAR = "1"`: solo con `"1"`, la campaña de personas con premio en mano se activa sola al pagar el evento.
- `EVENTO_CON_DOLARES = "0"`: solo con `"1"`, la campaña de personas con premios en dólares paga también el evento.
- `EVENTO_PRECIO_CHICO = "3"` y `EVENTO_PRECIO_GRANDE = "5"`: lo que cuesta el evento de hasta 150 y de hasta 300 personas, en
  dólares digitales con punto y hasta dos decimales, con la misma forma que `COMISION_MINIMO`.

Los valores que se ponen al prender son 3 y 5: `EVENTO_PRECIO_CHICO = "3"` y `EVENTO_PRECIO_GRANDE = "5"`, con los mismos números en el sitio (`VITE_EVENTO_PRECIO_*`). El archivo de la red principal los trae desde el 13 de diciembre de 2026. En el código nacen vacíos y ningún precio está escrito ahí: los 7 y 12 de abajo son números de ejemplo. El orden, el ensayo con 3 dólares antes de abrirlo a todos y la devolución cuando cambia el día están en `docs/operacion.md`, en El cobro del evento.

`configDelEvento` (`activar.ts`) exige la activación configurada y los dos precios bien escritos, cada uno de al menos el costo del
retiro más 1 dólar, y el grande no menor que el chico. Si algo no cuadra devuelve `null` y todo queda como si no existiera: nunca se
cobra con un monto dudoso. Lo que paga cada campaña lo decide `eventoDeLaCampana` (`src/campana/cobro-evento.ts`), el mismo archivo
que usan el panel y el armador. Por ejemplo, con los precios en 7 y 12 (números de ejemplo, no un precio) y el costo del retiro en
0,50, un premio en mano de hasta 150 personas tiene que ver llegar 6,50, y con tres premios de 40, hasta 150 y el segundo cobro, el
servicio es 9,40 y tiene que ver llegar 8,90.

Con algún cobro prendido, `GET /v1/personas/estado` suma `"evento": {"en_mano","con_dolares","chico","grande"}`, con los precios
en stroops como texto: el panel lo compara con lo que cobra el sitio antes de ofrecer el pago, y si no dicen lo mismo no cobra. Con
los dos apagados el cuerpo es el de siempre, letra por letra.

Si el pago entra y la activación falla, la campaña se activa después con el mismo pago: la sala lo cuenta 30 días y la firma de un
mismo texto es siempre la misma. No hay devolución automática. El orden para prender y apagar, y lo que no se hace con campañas
pagadas sin activar, están en [docs/operacion.md](../../docs/operacion.md), en El cobro del evento.

**Volver atrás con la sala** (desplegar una versión anterior) pierde el tope en silencio: el tamaño de la campaña (`aforo`, la clave
`aforo` de la tabla `sala`) lo guarda y lo respeta solo esta versión, y una sala de antes ignora el campo y deja anotar hasta 300
personas, sin avisar a nadie. Por eso no se vuelve a una sala anterior mientras haya una campaña con tamaño viva: si hay que
volver, se hace sin campañas abiertas, o antes se cierran las inscripciones de las que lo están.

### El lugar del día, antes de cobrar (`POST /v1/lugar`)

La sala abre hasta 20 eventos nuevos por día entre todos (`CAMPANAS_POR_DIA`), y ese tope se miraba al crear, con el evento ya
pagado. Con `PRECIO_EMPRESA = "1"` (solo el `1` exacto, en `wrangler.toml` nace en `"0"`) el panel aparta el lugar **antes de
ofrecer el pago**. Apagado contesta `503 apagada`, no se guarda nada nuevo y todo queda como siempre. Lo que se guardó
mientras estuvo prendido se sigue leyendo: sale en Tus campañas, contesta `usado` y `soltar`, y lo que se vio pagado vale al activar. A un
evento que se vio pagado le contesta `200` con `"pagado":true`, sin apartar nada, y el panel no lo cobra otra vez.

El pedido es el mismo de activar, `{"texto","sesion"}`, y comprueba lo que después haría fallar la activación y ya se puede saber: la
sesión de Google, el texto, que el evento no sea de otra cuenta (`409 evento-ajeno`), que no se haya usado ya (`409 evento-usado`: se
selló, o tuvo sala y con estas horas no se puede activar; activar contesta lo mismo y no lo firma), que no se haya activado con otra
hora de abrir (`409 evento-otra-hora`, como al activar), que a esta le quepa otro hoy (`429 cupo-cuenta`) y
que no se haya devuelto (`409 evento-devuelto`). No mira el pago ni firma. Contesta:

- `200 {"evento","hasta"}`: el lugar es suyo por 15 minutos (`LUGAR_APARTADO_MS`). Pedirlo otra vez lo renueva, y una cuenta aparta uno
  a la vez. Si no se paga, se suelta solo. Una cuenta guarda un lugar sin pagar hasta una hora por día (`APARTADO_POR_DIA_MS`): después
  `hasta` es ese mismo momento, así que puede pagar si queda lugar, pero no se lo guarda. Entre todas las cuentas, los apartados sin pagar ocupan como
  mucho 5 de los 20 lugares de un día (`APARTADOS_QUE_OCUPAN`): con muchas cuentas nadie deja a los demás sin poder pagar. Con `"pagado":true` la sala ya vio el
  pago de este evento, y el panel no lo ofrece otra vez.
- `409 {"error":"sin-lugar","dias":[...]}`: ese día está lleno, y `dias` dice cuántos días más adelante sí hay.

Con `{"sesion","soltar":"<evento>"}` borra lo guardado de un evento sin pagar de esa cuenta: lo pide el panel al tocar Dejar esta campaña.
Con `{"sesion","usado":"<evento>"}` contesta `{"evento","usado"}`: si ese evento de la cuenta ya se selló o tuvo su sala. Si se activó y
no abrió suma `"activado":<abre_ms>`, la hora con que abre: ese no cambia de día, y un borrador con otra hora ya no vale. El panel lo pide
antes de ofrecerle otra hora a un borrador viejo que quedó en otro aparato: mientras no hay respuesta no ofrece ninguna, y con uno devuelto
contesta `409 evento-devuelto`. De uno ajeno, o que no existe, contesta que no.

Los pedidos de esta ruta se cuentan por conexión aparte de los de activar, con los mismos topes: apartar no hace esperar a quien ya pagó.

El lugar que se cuenta es el del día (UTC) en que se crea la sala: seis horas antes de abrir. Un evento **que ya se pagó tiene su lugar
siempre**, aunque el día esté lleno: activar lo anota apenas ve el pago, antes de los fondos y del portero, y crear su primera sala no se
rechaza por el tope de todos ni por el de su cuenta. Reemplazar una sala cerrada o vencida gasta del tope de su evento, como siempre: un solo pago no crea salas sin límite, y los
pagados que faltan abrir no frenan a quien ya está en su evento. Por eso un día puede pasar de 20 por unos pocos: el tope decide a quién se le cobra, nunca si abre lo pagado. Un lugar apartado sin
pagar tampoco deja afuera a una campaña ya firmada: al crear la primera sala cuentan solo los pagados.

**Lo devuelto queda dicho en un solo lugar** (`eventos_devueltos`, el evento sin la cuenta, 45 días). La sala lo anota apenas se entera, al
activar, al pedir el lugar, al usarla desde Tus campañas o al crear su sala, y ahí mismo suelta su día. Desde entonces contesta `409
evento-devuelto` sin preguntarle otra vez al portero, y Tus campañas la muestra terminada. Marcar la devolución en el portero no le avisa a
la sala: si quien organiza no vuelve, su día se suelta a mano (`docs/operacion.md`, Los topes de cada día).

**Lo que se vio pagado vale siempre** (`suma`): activar no lo vuelve a buscar en la red, que mira los últimos 30 días, así que un evento
que se pasó de día más de una vez no se cobra de nuevo. Si el texto pide más de lo que se pagó, falta la diferencia, como siempre.

**Lo que se guarda** (`lugares_de_campana`, en `Cupos`): la cuenta en claro y el texto sin firmar que ella armó, hasta 21 días después del
cierre (`DIAS_PARA_RETOMAR`) y como mucho 10 por cuenta. Lo vencido se borra con cada pedido y, mientras quede algo, con una alarma de
`Cupos` por día: el plazo se cumple aunque nadie use la sala. Con eso, un evento pagado que no llegó a activarse sale en `mis-campanas` como
`por-abrir`, con `pagado` en `true` si la sala vio su pago y antes que los que solo se miraron (que también salen todos: el pago pudo entrar sin que la sala lo viera), y `recuperar` devuelve `{"estado":"por-abrir","texto"}` para seguirlo desde otro aparato. El panel le cambia el día sin cambiar el evento, que es lo que identifica el pago: no se paga de
nuevo. Uno **ya activado** abre a una sola hora (`409 evento-otra-hora`): si se le pasó el cierre sin tener nunca una sala, sale como
`por-abrir` y pagado hasta que se borra. Hasta 12 horas después de su hora de abrir el panel le corre el cierre y el sorteo ese mismo rato, si quedan al menos diez minutos para anotarse. Después muestra Escribir a Tinkazo con el código del pago, desde cualquier aparato. Las de cuentas con dólares siguen saliendo como terminadas: esas no se cambian de día. Tampoco se puede seguir uno pagado cuya sala
se creó y nunca llegó a abrir la inscripción: ya cuenta como usado. Vive en `lugares-sql.ts` y `lugar.ts`, y lo cubre `src/sala/lugar.test.ts`.

### Tus campañas: lo que el servidor guarda de cada cuenta

Desde esta versión el objeto `Cupos` guarda, por cuenta de quien organiza y por evento, el texto firmado de su campaña y su
firma, para que la misma cuenta la encuentre desde cualquier navegador. Es un dato nuevo y se dice por escrito:

- **La cuenta va en claro.** El texto firmado ya la trae escrita, así que una huella no escondería nada. Se guarda hasta 30 días
  después de la hora del sorteo que dice ese texto, también antes de que exista la sala, y como mucho 50 campañas por cuenta (al
  guardar la 51 se borra la de sorteo más cercano). No se guarda cuándo se listó ni desde dónde: las direcciones siguen como
  siempre, con sal de la hora, y la sesión nunca se guarda.
- **Tablas** (todas con `CREATE ... IF NOT EXISTS` en el constructor de `Cupos`, sobre datos que ya existen): `campanas_de_cuenta`
  (una fila por cuenta y evento, con índice único por evento: un evento tiene una sola cuenta), `eventos_sellados` (el evento que
  ya se selló no se reabre ni se reemplaza, tampoco con el token de su sala; vive hasta 30 días después del sorteo del texto
  firmado, no de la clave `sorteo` de la sala), `tomas` y `cuenta_ritmo`. A `eventos_campana` se le suman, con
  `ALTER TABLE ... ADD COLUMN` solo si faltan, `duena` (la cuenta que nombra el texto firmado de la sala) y `revisada`.
- **Quién es la dueña de un evento:** `eventos_campana.duena` y, si todavía no hay sala, la cuenta que activó primero.
  Activar contesta `409 evento-ajeno` si el evento es de otra cuenta. Al crear una sala con un archivo que nombra a su cuenta,
  esa cuenta pasa a ser la dueña y su campaña entra a la lista (cubre lo firmado a mano).
- **El barrido.** Las campañas creadas antes de que hubiera dueña no la tienen: en cada pedido de activar, el Worker mira hasta 10
  salas así (`Sala.campana()`, el archivo público) y, si la sala vive y su texto nombra una cuenta, la anota como dueña y la
  agrega a la lista. Si esa sala ya estaba sellada, anota también su evento como sellado: así, aunque se cierre después, el evento
  no se reabre ni se reemplaza (lo comprobó `prueba-local/almacen-viejo.mjs`). Mientras una sala sin dueña no se revisó, su evento
  cuenta como ajeno. Una sala muerta sin dueña queda como estaba: nadie la recupera.
- **Topes de las rutas de la lista** (`verificarCuentaDeCampanas`): sin forma de sesión de tres partes (la sesión del proveedor
  es un JWT) no se cuenta nada ni se llama a nadie (`401 sesion`), así un vecino de la misma conexión con textos inventados no
  llena los topes de las empresas; un grupo de ritmo propio por conexión de 300 pedidos cada 10 minutos que no gasta el de activar
  y que una sesión ya conocida por el proveedor no suma; los rechazos de la conexión con el tope de siempre (300), pero contados
  aparte de los de activar (`contarRechazoDeCuenta`): lo que se rechaza en una ruta no frena a la otra; y, ya verificada la
  cuenta, 30 listados y 10 tomas por cuenta cada 10 minutos (`429 cupo-cuenta`).
- **Pasar la campaña a otra compu (la toma)** es un cambio de token sin carreras, en tres pasos que las rutas de la lista
  encadenan: `Cupos.prepararToma` (en un solo bloque: vuelve a comprobar la dueña, respeta una pausa de 60 segundos entre dos tomas
  de la misma campaña y anota una generación nueva con la huella del token nuevo), `Sala.cambiarToken` (sin esperas entre leer y
  escribir: solo la cuenta que nombra el texto firmado de la sala, no una sala sellada, y solo con una generación mayor que la
  última; cierra con `4001 tomada` los sockets presentados y dice la fase y cuándo vence la sala) y `Cupos.confirmarToma` (guarda la
  huella en el evento solo si esa generación sigue siendo la última). Con dos tomas a la vez, la sala y el evento terminan con la
  misma huella, la de la generación mayor. Para que un pedido que esperaba con el token viejo no pase después de una toma, la sala
  lee la huella DESPUÉS de esperar el SHA-256 y compara en el mismo tramo sin esperas. Desde la toma el token viejo no vale en
  ninguna ruta (pase, fase, quitar, avisar, nombres, equipos, sellada, resultado, cierre ni el socket).

### Listar las campañas de una cuenta (`POST /v1/mis-campanas`)

Es lo que lee Tus campañas para mostrarle a quien organiza lo que activó o abrió desde otro navegador. Atiende solo con la variable `TUS_CAMPANAS` en `"1"`: si no, contesta `503 {"error":"apagada"}`. Cambiarla es publicar otra vez, con el mismo corte de sockets, así que no es un botón para un evento en curso. **Toda respuesta lleva los permisos de origen**, también los rechazos y los `404` propios de la ruta: sin ellos el navegador los ve como una falla de red y no puede leer el motivo.

Pedido: `{"sesion": "<token de la sesión de Google>"}`, de hasta 6.000 bytes. La cuenta sale siempre del proveedor de cuentas, nunca del pedido, y solo entra quien el proveedor dice que entró por Google. Antes de llamar a nadie, una sesión sin forma de sesión de tres partes es `401 sesion` y no gasta ningún cupo.

Respuesta `200`:

```json
{ "campanas": [ { "evento": "feria-sc-28nov-ab12", "empresa": "Nombre de la empresa", "zona": "America/La_Paz",
                  "abreMs": 1764340200000, "cierraMs": 1764351000000, "sorteoMs": 1764352800000,
                  "estado": "viva", "fase": "abierta", "total": 37 } ] }
```

El `estado` se calcula en este orden y la sala viva siempre gana:

1. `viva`: el evento tiene una sala que vive y su organizadora es la cuenta de la sesión. Trae su `fase` y `total` (cuántas personas hay), también en `sorteada`.
2. `terminada`: el evento se selló, o no hay sala viva y el cierre ya pasó.
3. `activada`: no hay sala viva y el cierre está por delante.

Una sala viva que nombra a otra cuenta, o a ninguna, no sale en la lista. Una fila cuyo evento tiene otra dueña tampoco. Primero van las `viva`, después las `activada` por hora de apertura y al final las `terminada`, las más nuevas primero, hasta 20. La respuesta **nunca** trae el texto firmado, la firma, el id de la sala ni su token. Una cuenta sin campañas y una que nunca existió reciben lo mismo: `{"campanas":[]}`. Antes de leer, el Worker mira hasta 10 salas anteriores a la dueña (el barrido), así la campaña creada antes de esta versión aparece sin que su panel vuelva a consultar.

| Estado | Cuerpo | Cuándo |
| --- | --- | --- |
| `400` | `{"error":"forma","campo":"cuerpo"\|"sesion"}` | Sin JSON o sin `sesion` de texto |
| `401` | `{"error":"sesion"}` | Sin forma de sesión de tres partes (no se cuenta), o el proveedor no la reconoce (se cuenta un rechazo, aparte de los de activar) |
| `403` | `{"error":"origen"}` o `{"error":"no-google"}` | Fuera del sitio, o no entró por Google |
| `409` | `{"error":"sin-billetera"}` | La sesión no tiene cuenta |
| `429` | `{"error":"rechazos"\|"cupo-conexion"\|"cupo-cuenta"}` y `Retry-After` | Topes de la conexión o de la cuenta (30 listados cada 10 minutos) |
| `502` | `{"error":"red"}` | El proveedor no contesta |
| `503` | `{"error":"apagada"\|"sin-pollar"\|"ocupado"}` | Interruptor apagado, sin proveedor, o una falla inesperada del servidor |

### Usar una campaña en esta compu (`POST /v1/campana/recuperar`)

Con el mismo interruptor, los mismos permisos de origen y la misma verificación que la lista (el tope por cuenta es de 10 tomas cada 10 minutos). Pedido: `{"sesion", "evento"}`, con el evento con la forma de siempre (`400 {"error":"forma","campo":"evento"}` si no). Busca la campaña de la cuenta con ese evento y la mira por dentro:

| La campaña está | Respuesta |
| --- | --- |
| Sin sala, o con una reserva vieja que nunca se confirmó | `200 {"estado":"activada","texto","firma"}`, o `409 {"error":"terminada"}` si el evento se selló o el cierre pasó, o `409 {"error":"evento-devuelto"}` si Tinkazo devolvió su inscripción (ver abajo). El sitio crea la sala por el camino de siempre |
| Con una reserva reciente (se está creando la sala) | `409 {"error":"ocupado"}` |
| Con una sala viva | La toma: `200 {"estado":"viva","id","token","vence","fase"}`. El token anterior deja de valer |
| Con una sala viva en `sellada` | `409 {"error":"sellada"}`. Una sala sellada no se toma: su sorteo se hace en la compu donde se selló |
| Con una sala muerta, el cierre por delante y la dueña igual | `200 {"estado":"activada","texto","firma","anterior"}`: `anterior` es el token con el que `POST /v1/campana` reemplaza esa sala sin pedir el viejo. Con la inscripción devuelta, `409 {"error":"evento-devuelto"}` |
| Con una sala muerta y el evento sellado o el cierre pasado | `409 {"error":"terminada"}` |
| Con una sala muerta cuya dueña no es la cuenta (o no dejó dueña) | `404 {"error":"no-existe"}` |

**`409 evento-devuelto`.** Antes de entregar el texto y la firma de una campaña activada, la sala le pregunta al portero si Tinkazo devolvió la inscripción de ese evento (`POST /v1/alta/organizadora/devuelto`, de solo lectura y con el mismo `SALA_SECRETO`, sin secretos nuevos). Si dice que sí, contesta `409 {"error":"evento-devuelto"}` y no entrega nada. Lo mismo hace `POST /v1/campana` con un texto que firmó la activación automática: no crea la sala de un evento devuelto. Un texto que Tinkazo firmó a mano con la llave de siempre no se mira: es la salida para volver a abrir el mismo día y hora a propósito. Si el portero no contesta, contesta mal, tarda más de 3 segundos o es uno de antes sin la ruta, la sala sigue como siempre: un corte nunca frena un evento en vivo. Solo pregunta por una campaña de cuentas o de personas con tamaño (`aforo`), que es la que paga la inscripción: una de personas sin tamaño, como se activa con el cobro del evento apagado, no pregunta nada. Con la activación apagada, o sin `PORTERO_URL` y `SALA_SECRETO`, tampoco. Una sala viva no se toca: la toma y el resto de sus rutas no cambian.

**`404 no-existe`** es la misma respuesta para una campaña de otra cuenta, un evento que no existe y uno que ya venció: no se puede usar para averiguar nada. Un evento sellado no se reabre por ningún camino, tampoco con el token de su sala vieja. Además: `429 {"error":"pausa"}` con `Retry-After` si pasaron menos de 60 segundos desde la toma anterior de esa campaña, y `409 {"error":"ocupado"}` si la toma perdió contra otra.

**La toma, sin carreras**, en tres pasos: `Cupos.prepararToma` (dueña, pausa, generación), `Sala.cambiarToken` (sin esperas entre leer y escribir) y `Cupos.confirmarToma`. Si la sala murió en el medio, se sigue por la rama de la sala muerta. Si la sala dice que no existe pero sigue viva, nombra a otra cuenta: `404`, y el token no cambia. Repetir el pedido es inofensivo: hace otro token y el anterior también queda sin efecto, pasada la pausa. La clave que descifra los nombres nunca pasa por el servidor: quien toma la campaña inventa una nueva en su navegador.

**Aviso por correo de cada toma.** Con una sala viva y una toma buena, el Worker le escribe a la cuenta de la sesión (sin que la respuesta lo espere): "Tu campaña de la empresa se abrió con tu cuenta en otra compu a las 11:00", con la hora en la zona de la campaña. Como mucho uno por campaña cada 10 minutos. Es la defensa de quien perdió su sesión: quien robe la sesión puede tomar la campaña, pero no sellar ni pagar. Pide `CORREO_TOMA = "1"` además de todo lo que pide el correo a quien gana, y **va prendido en `wrangler.toml` junto con `TUS_CAMPANAS`: las dos rutas y este aviso se publican en la misma publicación**. Sin el aviso, quien robe una sesión de Google puede tomar la campaña de una empresa (cerrar la lista, quitar gente, borrar la sala) sin que la dueña se entere. Si todavía no se aprobó mandar ese correo, se publican las dos variables en `"0"` y se prenden juntas después, para no pagar dos cortes de sockets. No guarda la dirección ni el nombre, y el registro lleva solo un código fijo (`correo-toma`). **Usar en esta compu no atiende sin el aviso:** con `TUS_CAMPANAS` prendida y el aviso sin poder salir (falta `CORREO_TOMA`, `CORREO_GANADORAS`, `CORREO_DE`, el enlace `CORREO` o `POLLAR_SECRETO`), `POST /v1/campana/recuperar` contesta `503 {"error":"apagada"}` y el registro dice `{"evento":"tus-campanas","datos":{"codigo":"sin-correo-de-toma"}}`. La lista de la cuenta sigue.

### Lo público del momento del resultado

- **El número del sorteo y la ronda** salen en el estado y en la consulta propia solo con la lista `sellada` o `sorteada`. Antes del sello la clave `sorteo` de la sala guarda la hora del sorteo, no el número, y no se manda en ninguna otra fase. La ronda del sello se escribe junto con el sello (clave `ronda_sello`). Una sala sellada antes de esta versión trae el número y no la ronda: el celular hace lo de siempre.
- **`tuya`** solo llega si el pedido trajo un token. Es lo que le dice a una compu, ya en su primer pedido, que otra tomó la campaña.
- **La caché del borde** (`cache.ts`): `GET campana/estado` sin pase y sin token, y `GET campana/resultado`, se recuerdan 2 segundos con la caché de Cloudflare de ese mismo dominio. Se guarda solo el estado y el cuerpo, nunca las cabeceras de origen (cada pedido recibe las suyas), solo 200 y 404, y con el camino como clave: un parámetro inventado no la esquiva. El `404 sin-resultado` (todavía no hay resultado) no se guarda nunca, ni en el borde ni en el navegador (`Cache-Control: no-store`): es lo que cambia justo cuando quien organiza lo lee. Un pedido con pase o con token ni se sirve de ahí ni se guarda. Sin la caché (Node, o un entorno que no la tiene) todo sigue como siempre. La respuesta puede atrasar dos segundos un cambio de fase, nunca adelantarlo.
- **El reingreso** de quien ya estaba anotada reemplaza el nombre cifrado de su fila por el que trae el alta nuevo, y le avisa a la pantalla. Es lo que le devuelve su nombre a quien vuelve a escanear el QR cuando la campaña pasó a otra compu y su clave es otra. Mientras la fase no acepte altas solo cambia la llave del celular, como antes, y pasada la hora de cierre tampoco las acepta aunque siga `abierta`. La clave que descifra los nombres nunca llega al servidor.

### El aviso por correo a quien gana

Al guardar el resultado, la sala puede escribirle un correo corto a cada cuenta ganadora, con el enlace para recibir su premio
(`https://tinkazo.app/?red=oficial&premio=1`, o `red=prueba` si la campaña es de la red de prueba). Es la entrada de quien ganó, la
misma de Recibir mi premio del celular: no lleva la sala, el pase ni la clave, así que sigue andando cuando la sala ya se borró.
En la red de prueba el sitio no abre esa entrada: el correo de una campaña de prueba sirve solo para ver que llega.
**Nace apagado.** Hace falta todo esto junto: `CORREO_GANADORAS = "1"`, el enlace de envío `CORREO`, un `CORREO_DE` con forma de correo y `POLLAR_SECRETO`. Si falta
algo, la sala no reserva nada, no busca ni manda, y el estado público dice `"correo": false`. Con todo puesto dice
`"correo": true`, y el sitio muestra su línea de aviso solo en ese caso.

Cómo funciona:

- Las cuentas a las que se escribe las reserva la propia sala, del resultado que guardó (el que salió de la red), nunca del
  pedido, y como mucho tantas como premios firmó la campaña. Quien tiene el token no puede elegir a quién se le escribe ni
  usar la sala para saber si una cuenta tiene correo: la respuesta del resultado sigue siendo `204` sin cuerpo.
- La reserva es una marca `correo:<cuenta>` en la tabla `sala`, escrita antes de buscar y de mandar, con su hora. Cuando el
  intento de esa cuenta termina, salga bien o mal, la marca pasa a "hecha" y esa cuenta no se vuelve a avisar: dos pedidos a la
  vez o un resultado repetido no mandan dos correos. Una reserva que nunca terminó (el trabajo en segundo plano se cortó o el
  Worker se reinició) vuelve a reservarse pasados dos minutos, la próxima vez que llegue el resultado.
- El correo se busca en el proveedor de cuentas (`GET /v3/users?q=<cuenta>&limit=200`) y solo sirve la fila que es exactamente
  esa cuenta: su `wallet_public_key` o una billetera de Stellar de su lista `wallets` (la principal puede ser de otra cadena).
  Con cero filas, con más de una o sin un correo con forma de correo, no se manda.
- El envío corre con `ctx.waitUntil`: la respuesta no lo espera, y si la búsqueda o el envío fallan el resultado igual quedó
  guardado. Como Cloudflare corta ese trabajo unos 30 segundos después de la respuesta, las cuentas se avisan de a cinco a la vez,
  cada una con su tope de 10 segundos, y no empieza ninguna cuenta nueva pasados 10 segundos. Un envío que falla no se reintenta:
  quien gana se entera también por su celular, por la pantalla y por el aviso del stand.
- El correo, el nombre y el id del proveedor se usan una sola vez. No se guardan, no se escriben en el registro ni en un error
  y no vuelven en ninguna respuesta. El registro lleva solo códigos fijos (`correo-busqueda`, `correo-envio`, `correo-fin`).
- Sale en el idioma de la fila (español salvo que diga inglés) con el nombre y el premio de la campaña. El nombre de la empresa,
  el de la persona y el premio van escapados en el HTML y sin saltos de línea en el asunto.
- **Dos versiones del pedido y la ayuda.** La **versión 1** es cierta siempre: la cuenta reconoce el navegador y no el aparato, así
  que pide abrir el enlace en el mismo celular o compu, y en el mismo navegador, donde la persona se anotó, y ofrece responder el
  correo si no puede. La **versión 2** dice que se abre desde cualquier aparato y que otro aparato pide un código al correo: solo es
  cierta si la cuenta quedó protegida y el correo es el de la sesión. La variable `CORREO_VERSION` elige la de todas: solo el valor
  exacto `"2"` es la 2, cualquier otro es la 1. **No se prende** hasta que anotarse deje la cuenta protegida para todas las personas
  y no quede ninguna campaña viva con gente anotada antes de ese cambio, porque el servidor no sabe quién protegió su cuenta.
- **La marca de correo confirmado** (`CORREO_MARCA`, nace en `"0"`): el celular puede sumar `"c": true` a la consulta propia (`campana/yo`)
  cuando su correo de la sesión está confirmado. Con la marca prendida, la sala la acepta solo con la llave del propio celular y un
  origen del sitio, escribe una sola vez por cuenta (`confirmo:<cuenta>`) y a esa cuenta le sale la versión 2 aunque la general sea la 1.
  Apagada, se ignora: ni da error ni escribe. Si alguien la manda sin ser verdad, solo cambia el texto de su propio correo.

Para prenderlo:

1. En el panel de Cloudflare, Compute, Email Service, Email Sending, Onboard Domain: habilitar el envío para `tinkazo.app`.
   Agrega tres registros en un subdominio propio del envío, no toca los del correo que ya recibe el dominio y tarda de 5 a 15
   minutos. No hay comando para esto. El dominio ya rechaza la suplantación, y el envío firma con el dominio, así que la pasa.
2. Desplegar el Worker con el enlace `[[send_email]]` (ya está en `wrangler.toml`). `POLLAR_SECRETO` ya existe.
3. Probar con una cuenta propia en un ensayo, y recién entonces poner `CORREO_GANADORAS = "1"` en `wrangler.toml` y desplegar.
   Antes de habilitar el dominio, `send` falla con `E_SENDER_DOMAIN_NOT_AVAILABLE` o `E_EMAIL_SENDING_NOT_READY`: se registra
   el código y no pasa nada más. La cuota diaria de una cuenta nueva es baja (`E_DAILY_LIMIT_EXCEEDED`): un evento chico cabe.

Para apagarlo: `CORREO_GANADORAS = "0"` y desplegar de nuevo. El estado público vuelve a decir `"correo": false` y la sala deja
de reservar cuentas. Las marcas que ya se escribieron no se tocan.

### Muchas direcciones

Los topes de los objetos frenan a una dirección y a una sala, no a quien reparte sus pedidos entre muchas direcciones. Esa defensa es una regla de límite de pedidos de Cloudflare (WAF) delante de `s.tinkazo.app`, que se pone al desplegar y no vive en este código.

### Sobre el binding de límite de pedidos

Cloudflare tiene un binding `[[ratelimits]]`, pero solo admite ventanas de 10 o 60 segundos y sus conteos son aproximados, por ubicación. No puede decir 30 por hora ni 400 por día, así que **no se usa** para esto. La documentación que leí el 1-nov-2026 no dice si corre en el plan gratis. Si hiciera falta cuidar la cuenta de un abuso de pedidos, la regla de límite de Cloudflare (WAF) delante de `s.tinkazo.app` es lo que sirve, y es la misma decisión que sigue pendiente para el contador.

### Cabeceras de seguridad

Toda respuesta que arma el servicio, buena o de error, sale con las mismas cabeceras que cuenta y enlaces (`workers/cabeceras.ts`, las pone el `fetch` que exporta el Worker). Si una ruta lanza una excepción inesperada, el servicio contesta `500` con `{"error":"interno"}` y esas mismas cabeceras, y la anota como `error-interno`, con su mensaje y de dónde salió, y con lo privado tapado (lo que va entre comillas, los correos y los códigos largos). Como ya no llega a Cloudflare sin atrapar, no suma en su cuenta de errores: **un gráfico de errores en cero no dice que no haya fallas**. Se busca en el registro, en el panel de Cloudflare (Workers, `tinkazo-sala`, Observability), o en vivo desde `workers/sala` con `npx wrangler@4.160.0 tail --config wrangler.toml --search error-interno`. La página del celular conserva su propia política (`CABECERAS_PAGINA`), y el `101` del WebSocket de la pantalla pasa tal cual.

**El registro queda guardado hasta 7 días** (`[observability]` en `wrangler.toml`), también las líneas de siempre de la sala, que llevan códigos fijos, cantidades, el puesto de un premio y el comienzo del hash de su pago. La línea que Cloudflare puede sumar por cada pedido va apagada (`invocation_logs = false`): traería la dirección de red y el navegador de quien se anota. `prueba-local/armado.mjs` no deja prenderla.

| Cabecera | Valor |
| --- | --- |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (dos años, con los subdominios, sin la lista de precarga) |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'`, en las respuestas JSON |

## Plan y gasto

La cuenta está en Workers Paid, como dicen `workers/enlaces/README.md` y `workers/vigilante/README.md`: no hay un corte por día, hay pedidos incluidos por mes para todos los servicios juntos (10 millones) y lo que pasa de ahí se cobra. Para probar en local con `wrangler dev` no hace falta ningún plan. Con WebSocket con hibernación un socket quieto no cobra tiempo; los mensajes entrantes cuentan 20 a 1 contra los pedidos, y los salientes no se cobran.

Lo que más pide son los celulares, no las altas. Cada uno pregunta solo mientras tiene la página a la vista:

| Quién pregunta | Cada cuánto | En una hora con la página a la vista |
|---|---|---|
| El celular del stand, a `/anuncio` | 4 s las primeras 45 veces, 10 s hasta la 150 y después 30 s. Con cada aviso nuevo, o al volver a la página, empieza de nuevo | Unas 230 si no pasa nada, y hasta 900 con una ronda detrás de otra |
| El celular de Jugar en celulares, a `/vivo`, antes del resultado | 3 s | 1.200 |
| El mismo, con el resultado a la vista | 6 s las primeras 50 veces y después 30 s, por si juegan otra | Unas 160 |
| La pantalla, con el socket caído | 3 s | 1.200 |

Cuentas de una feria (estimaciones, no medidas):

- **Altas y pantalla.** Anotar 300 nombres lleva unos 600 pedidos, más los de la pantalla: el celular escribe desde `tinkazo.app` a otro origen, así que el navegador pregunta antes con un `OPTIONS`, que también cuenta. Si la pantalla pierde el socket, consulta cada 3 s: una hora sin conexión al socket suma unos 1.200 pedidos de respaldo.
- **Celulares del stand.** Si cada una de esas 300 personas deja la página a la vista un cuarto de hora, son entre 35.000 y 68.000 preguntas a `/anuncio`. Cada una lee dos filas, no la lista.
- **Celulares en una ronda interactiva.** Cada celular con la página a la vista consulta `/vivo` cada 3 s hasta recibir la ronda, y después más espaciado (la tabla de arriba), aunque el socket de la pantalla funcione. El sondeo se pausa al ocultar la página y se espacia si hay errores. Para estimar los pedidos, multiplicá los celulares por los minutos a la vista y por 20 pedidos por minuto. Cada consulta también lee todos los números de la lista (`ns`, en `vivo()`), una fila por persona anotada: para estimar las filas leídas, multiplicá esos pedidos por las personas anotadas.
- **Lo primero que se llena son las filas leídas.** 300 celulares hacen 6.000 consultas por minuto, y con 300 personas anotadas son 1,8 millones de filas leídas por minuto: en el plan gratis los 5 millones del día se terminarían en menos de 3 minutos, y 10 minutos piden 18 millones. Con 150 celulares y 150 personas, 10 minutos son 4,5 millones: casi todo el día. Por eso una ronda más grande que esa necesita Workers Paid, que es donde está la cuenta.
- **Los pedidos vienen después.** Esos 300 celulares durante 10 minutos hacen unos 60.000 pedidos solo a `/vivo`. Con las 300 altas son unos 60.600, sin contar la pantalla ni las cargas de página. En 20 minutos, el sondeo solo ya sumaría 120.000: más que los 100.000 pedidos diarios del plan gratis. En el pago salen de los del mes, que la cuenta comparte con los enlaces de los comprobantes.

**Lo que sí hay que decidir:** un pedido rechazado también cuenta, y un abuso con scripts gasta lo mismo que usan los comprobantes. Antes de usarlo en un evento grande, una regla de límite delante de `s.tinkazo.app`.

## Probar

```bash
# En local (workerd, sin tocar Cloudflare). VIDA_PRUEBA_MS acorta la vida de la sala. La prueba principal tarda más de un minuto,
# así que la sala tiene que vivir más que eso: diez minutos.
npx wrangler@4.160.0 dev --port 8792 --var VIDA_PRUEBA_MS:600000
node probar.mjs http://127.0.0.1:8792            # unos 50 chequeos (con la llave de cada celular y el tope por conexión); crea tres salas y no deja ninguna
node probar.mjs http://127.0.0.1:8792 --cupos    # el tope de 30 salas por hora (queda guardado: para repetirlo, otra carpeta con --persist-to o esperar una hora)
node probar.mjs http://127.0.0.1:8792 --tope     # 400 nombres por sala: unos dos minutos
# La alarma que borra la sala sola se prueba aparte, con una vida corta (conviene un Worker nuevo, por el cupo de salas por hora):
npx wrangler@4.160.0 dev --port 8792 --var VIDA_PRUEBA_MS:4000
node probar.mjs http://127.0.0.1:8792 --alarma
```

De punta a punta, con Chrome (desde la raíz del repo): `pnpm build && pnpm preview --port 4391`, `wrangler dev --port 8792 --var VIDA_PRUEBA_MS:600000` y `CDP_PORT=9733 node scripts/probar-sala.mjs --base http://localhost:4391 --sala http://127.0.0.1:8792`. El sitio solo acepta otro servicio con `?sala=` y desde `localhost`.

`VIDA_PRUEBA_MS` solo existe si se pasa con `--var`; en producción no está y la vida es de 10 horas, o de 24 en una campaña.
En una campaña, además, solo acorta la vida si el pedido llega a `localhost` o a `127.0.0.1`, como la llave de prueba: un valor
olvidado en el Worker desplegado no le corta la vida a la sala de un evento.

El bloque 6c de `probar.mjs` prueba las campañas solo cuando recibe la llave privada de prueba. Para generar un par descartable,
desde la raíz del repositorio, `node scripts/campana-firmar.mjs --nueva-llave-prueba`. Después, con la pública en el Worker local
y la privada en la prueba:

```bash
npx wrangler@4.160.0 dev --var VIDA_PRUEBA_MS:600000 --var LLAVE_CAMPANAS_PRUEBA:<pública>
CAMPANA_LLAVE_PRUEBA=<privada> node probar.mjs http://127.0.0.1:8792
```

La llave de prueba se usa únicamente cuando también está puesta `VIDA_PRUEBA_MS` y el pedido llega a `localhost` o a
`127.0.0.1`, el servidor de desarrollo. En un Worker desplegado se ignora aunque las dos variables estén puestas. Sin
`CAMPANA_LLAVE_PRUEBA`, el bloque 6c se saltea y lo avisa. Contra `s.tinkazo.app` no corre ni siquiera con la variable puesta:
allá solo vale la llave pública de verdad.

### Tus campañas y la toma, en el motor real

Las rutas de Tus campañas piden una sesión que el proveedor de cuentas verifica por la red, y el sello se lee de la red de Stellar.
Para probarlas sin salir de la máquina, `prueba-local/` levanta el Worker con `wrangler dev` y le pone una puerta de entrada de
prueba (`entrada.mjs`): reexporta los mismos objetos y el mismo `fetch`, y solo imita lo de afuera. El proveedor contesta las
sesiones que la prueba registra, el RPC contesta el sello que la prueba arma, y cualquier otra salida a internet se rechaza y se
anota (la prueba comprueba que no salió nada). La configuración sale de `wrangler.toml` sin la cuenta ni el dominio. Los secretos
son inventados en cada corrida y las llaves de firma salen al azar. Nada de esto se despliega: el despliegue usa `src/index.ts`.

```bash
node workers/sala/prueba-local/correr.mjs              # lo de Tus campañas y el lugar del día: unos 4 minutos
node workers/sala/prueba-local/correr.mjs --completo   # la prueba de siempre y además todo lo anterior: unos 7 minutos
node workers/sala/prueba-local/correr.mjs --solo-lugar # solo el lugar del día y la activación: un minuto
node workers/sala/prueba-local/almacen-viejo.mjs --desde <rama o commit>   # el código de ahora sobre un almacén hecho por esa versión
```

`correr.mjs` cubre la toma, el cierre 4001 de la pantalla vieja (y que una conexión sin presentar no se toca), el token viejo en
cada ruta, el `vence`, la pausa de 60 segundos, los topes por cuenta, la sellada que no se toma, el sellado que no se reemplaza,
la sala muerta que se recupera con `anterior`, la sala sin organizadora, la caché de 2 segundos y dos carreras (toma contra toma
y toma contra sello). Después levanta la sala dos veces más sobre un mismo almacén (`lugar.mjs`): con todo apagado, como se publica,
donde `/v1/lugar` no aparta y un evento se paga, se activa y abre su sala, y con `PRECIO_EMPRESA` en `"1"`, donde se aparta, se
suelta y se sigue uno por abrir, y el que ya se pagó sigue aunque el portero diga que hoy no cabe otro. Ahí Horizon y el portero también
son imitaciones. `almacen-viejo.mjs` saca con `git archive` el código de la versión que se le pide con `--desde` (la que
hay publicada), crea campañas con él, las deja en disco y arranca el código de ahora sobre ese mismo almacén: comprueba el `ALTER TABLE` y el `PRAGMA table_info` del motor real, el barrido, la toma sobre filas viejas, que una
sellada de antes no se reabre y que un segundo arranque no repite el `ALTER`.

La prueba se adapta a lo que trae la versión de partida, y la decisión es por partes: las columnas de `eventos_campana`, las
tablas nuevas y la `ronda_sello` de las salas se miran cada una por su lado, porque no tienen que haber llegado en la misma
versión. Cuando esa versión ya traía alguna de ellas, las comprobaciones que esperan la forma vieja de esa parte salen como
`NO APLICA`, sin contar como pasadas ni como fallas, y lo que vale con cualquier forma se exige siempre. Si la partida ya
guardaba la ronda del sello, la sellada de antes tiene que seguir trayéndola, igual a la de antes. Una falla real queda contada
como `FALLA` y hace terminar la prueba con 1. El cierre dice cuántas no aplican (por ejemplo, `Todo en verde, 7 comprobaciones
no aplican`), y si no aplicó ninguna de la forma vieja lo avisa con `ATENCION`: esa corrida no probó una migración desde un
almacén de antes de Tus campañas.

Hace falta un wrangler a mano. Se busca en `WRANGLER_JS`, en `node_modules` del repositorio y, por último, en la memoria de npx de
la máquina (se corre con `node`, sin instalar nada global). Si no hay, `npx wrangler@4.160.0 --version` una vez lo deja en esa memoria.
El almacén y las salidas quedan en `.wrangler/prueba-local/`, que git ignora.

## Limitaciones conocidas de esta versión

- En una ronda de ejemplo, el cartel final dice «Salió», pero las tarjetas de los juegos y parte del relato todavía dicen «Gana». Es solo presentación; no cambia nada de lo que se elige.
- El filtro de palabras (`src/sala/filtro.ts`) es una lista corta y corre en la pantalla: no atrapa todo, alguien tiene que mirarla.
- En las salas nuevas, el servicio rechaza los nombres repetidos. En las que hayan quedado abiertas de la versión anterior, las variantes siguen marcadas como repetidas y se descartan en la lista canónica de la ronda.

## Desplegar y encender

### En qué orden se publican el sitio y la sala

Unir un pedido a `main` publica el sitio en el momento. La sala, en cambio, se publica a mano, en una ventana sin ninguna campaña en `abierta`, `cerrada` o `sellada`, y antes del próximo evento, porque publicarla reinicia los objetos y corta los sockets de las pantallas. Por eso hay un solo orden, y una excepción.

1. **Primero el sitio, después la sala.** Es el orden general. El sitio nuevo tiene que andar contra la sala que está publicada: si usa algo que la sala todavía no tiene, primero le pregunta si lo tiene y, si no, no lo muestra (como hace Tus campañas). La sala se publica después, en su ventana.
2. **Primero la sala, después el sitio**, solo cuando el sitio nuevo necesita la sala nueva y no puede preguntarle: por ejemplo, cuando la pantalla promete algo que solo la sala nueva cumple, como guardar el perfil de quien se anota. En ese caso la sala nueva tiene que andar igual con el sitio que está publicado, con lo nuevo apagado por su variable. Se publica la sala, se comprueba, se prende la variable y recién después se une el pedido del sitio.
3. **Para apagar algo, al revés:** primero el sitio deja de usarlo o de prometerlo, y después se apaga en la sala.

Una función que ya tiene su orden escrito lo sigue: los perfiles (más arriba, en esta guía) y el cobro del evento (`docs/operacion.md`) se prenden primero en la sala y después en el sitio. En el sitio, prender algo puede ser unir un pedido o poner su variable en Vercel y publicar de nuevo: los dos cuentan como publicar el sitio. Una pestaña que ya estaba abierta sigue con el sitio viejo hasta que se recarga. Unir un pedido al sitio no espera a que termine una campaña en curso: el sitio se publica igual, y la campaña sigue contra la sala que ya estaba publicada, que no se reinicia. Por eso el sitio nuevo tiene que andar contra esa sala (orden 1).

En los dos órdenes, antes de publicar la sala: la palabra expresa del dueño, `node workers/sala/prueba-local/correr.mjs --completo`, `node workers/sala/prueba-local/almacen-viejo.mjs --desde <lo publicado>` y `node workers/sala/prueba-local/armado.mjs`, que la arma en seco con su `wrangler.toml` de verdad y mira que no lleve nada de prueba ni un secreto. Los tres los corre el ensayo con un botón, si se le da el commit de la sala publicada (`docs/operacion.md`, El ensayo antes de publicar el portero o la sala). Cada paso que sigue dice qué orden usó.

Los pasos del Worker, en cualquiera de los dos órdenes, son:

```bash
# 1. El Worker, desde esta carpeta, con la sesión de wrangler login de la cuenta de Tinkazo.
#    s.tinkazo.app es un dominio propio del Worker: el despliegue crea el registro DNS y el certificado.
npx wrangler@4.160.0 deploy
# 2. Probarlo contra producción (crea dos salas y las cierra o vencen solas):
node probar.mjs https://s.tinkazo.app
```

### Equipos sin cuenta: qué pasa en cada cruce

Que una sala acepte equipos sin cuenta lo dice `sinCuenta` en `GET publico`, y el sitio lo pregunta antes de anotar (orden 1). Mientras el sitio nuevo convive con la sala de antes, anotar un equipo vuelve a pedir la cuenta en el mismo toque, como hasta hoy: nadie queda sin poder anotarse, pero desde el navegador de una app eso es abrir la página en el navegador del teléfono. Por eso esta sala se publica lo antes posible, y conviene publicarla primero: anda igual con el sitio que está publicado, que solo manda cuentas de verdad. Una sala ya armada no hace falta armarla otra vez: `sinCuenta` lo contesta la sala publicada, no la configuración. Volver atrás la sala con equipos sin cuenta anotados los deja sin poder poner su cuenta: si hace falta, primero se vuelve atrás el sitio y se espera a que se cierren las salas abiertas.

### Nombres de hasta 60 letras: qué pasa en cada cruce

El tope de un nombre pasó de 40 a 60 letras de las que se ven (una letra con tilde en dos caracteres o una familia de emojis cuentan una) y la coma, el punto y coma y el tabulador pasaron a ser un espacio. El tope vive en tres lugares que cambian a la vez: la página del celular de esta sala (`src/pagina.ts`), la pantalla del sitio (`src/sala/filtro.ts`) y la vista del celular de los juegos interactivos (`src/ui/espectador.ts`). La sala no mira el texto, que le llega cifrado: solo pesa los bytes (`MAX_BYTES_NOMBRE`, 256, que dejan 227 para el texto), y eso no cambió. Las dos páginas de celular dejan de mandar lo que pasa de 60 letras o de 227 bytes, así que el servicio, viejo o nuevo, nunca rechaza un nombre por su peso.

**El orden de publicación ya no importa: lo decide el QR.** Una pantalla del stand abierta desde antes del sitio nuevo sigue leyendo hasta 40 letras y borra de la sala lo que pasa de ahí, mientras el celular de quien se anotó dice Listo. Para que eso no pase, la pantalla de ahora arma el QR con la marca `t=60` en el enlace (`s.tinkazo.app/<sala>?t=60#<clave>`, y `t` en el enlace de los juegos). La página del celular solo deja escribir más de 40 letras cuando lee esa marca. El QR de una pantalla anterior no la lleva, y su página corta en 40 como siempre. La sala no guarda nada de esto: la marca viaja en el enlace.

Qué pasa con cada combinación, con un nombre de 50 letras y con `Quispe Mamani, Juan`:

| Pantalla del stand | Página del celular (la sala) | Nombre de 50 letras | Nombre con coma |
|---|---|---|---|
| nueva (QR con `t=60`) | nueva | Entra entero. | La coma sale antes de mandar: el nombre es el mismo en las dos pantallas y la huella coincide. |
| nueva (QR con `t=60`) | vieja (el orden correcto, mientras no se publica la sala) | La página vieja lo corta a 40, como siempre, y no mira la marca. Nadie se pierde. | La página vieja manda la coma. La pantalla nueva la lee como espacio, sella esa lista y el celular de los juegos arma la misma: coincide. |
| **vieja** (QR sin marca, la pestaña que no se recargó) | nueva | La página nueva no ve la marca y corta en 40: la pantalla vieja no borra a nadie. | Entra bien: la página nueva ya mandó el nombre sin coma. |
| vieja | vieja | Como hasta hoy. | Como hasta hoy. |

- A nadie ya anotado se le pierde el nombre en ningún cruce: lo que ya está en la sala tiene 40 letras o menos y es válido en las dos versiones. Un nombre guardado con coma se sigue mostrando, ahora sin la coma.
- Una pestaña de celular abierta de antes (la página vieja, que recuerda el nombre hasta 12 horas) sigue anotando y corrigiendo con la sala nueva: es el mismo pedido y el mismo cifrado.
- Una sala armada por una pantalla anterior se queda en 40 letras hasta que se arma otra. Recargar esa pestaña alcanza: la sala y su clave se guardan en la pestaña, y el QR se vuelve a dibujar con la marca.
- Las dos pantallas que leen los nombres (la del stand y la de los juegos) aceptan hasta cuatro letras más de las 60 (`HOLGURA_DE_LA_PANTALLA`). El celular y la pantalla cuentan las letras con el `Intl.Segmenter` de su propio navegador, y una secuencia nueva de emojis puede contar 60 en uno y 61 en el otro. Con el margen, la pantalla no borra de la sala a quien el celular dejó entrar. El peso en bytes y las marcas apiladas no tienen margen.
- Una letra con más de ocho caracteres apilados (acentos de más sobre una misma letra) no entra, ni en la página del celular ni en la pantalla: así 60 letras no se vuelven cien marcas dibujadas fuera de su renglón. Una familia de emojis llega a siete, un acento o dos son uno o dos. Si lo que sobra no son letras (los bytes de 57 emojis, o esas marcas), el aviso dice que el nombre no entra, sin cifra.
- El celular de los juegos de una versión anterior arma su lista cortando cada renglón en la primera coma. La pantalla nueva ya cambió esa coma por un espacio y sella otro texto: una pestaña así queda en lista distinta hasta que se recarga. Es un cruce corto, del tiempo que una pestaña de celular siga abierta con el sitio viejo.
- La pregunta del navegador al cerrar la pestaña del stand sale con el QR abierto y alguien anotada. Con el sorteo ya hecho, solo sale si llegó alguien que espera la ronda siguiente. También salta al recargar la pestaña, donde no se pierde nada: el navegador no deja distinguir una cosa de la otra al salir, ni cambiar su texto.
- En la pantalla grande de una laptop o un proyector un nombre muy largo puede salir cortado con puntos suspensivos, para que cada nombre ocupe un solo renglón. El nombre completo se ve en la lista del stand y al ganar.
- Volver atrás el sitio con nombres de 41 a 60 letras ya guardados los pierde, por la misma razón que la fila en negrita. Si hace falta volver atrás, se vuelve atrás la sala primero.
- Los dos avisos nuevos de la página (`tope` y `acortado`) existen en español y en inglés. Un celular sin `Intl.Segmenter` (un navegador muy viejo) cuenta cada emoji compuesto como varias letras: es el único caso en que cuenta distinto que la pantalla, y solo lo acorta de más.

### Publicar Tus campañas (la sala con las rutas nuevas)

Publicar necesita la palabra expresa del dueño. Ventana: sin ninguna campaña en `abierta`, `cerrada` o `sellada`, y antes del próximo evento.

1. **El sitio primero.** Contra el servidor de hoy, el sitio nuevo se porta bien: una vez por pestaña le pregunta a la sala si tiene Tus campañas (`POST /v1/mis-campanas` con `{}` y exige `400 forma` con permisos de origen) y, si no la tiene, no muestra las líneas, los enlaces ni los botones de Tus campañas. Una pestaña abierta antes del sitio nuevo necesita recargar.
2. **Las variables de `wrangler.toml`, todas a la vez.** `TUS_CAMPANAS = "1"` y `CORREO_TOMA = "1"` van juntas (ver arriba). `CORREO_VERSION = "1"` (el correo a quien gana, versión siempre cierta), `CORREO_MARCA = "0"` (la marca de correo confirmado, apagada) y `CORREO_GANADORAS = "1"`. Ningún secreto nuevo. Esta rama trae además la caché de 2 segundos de `cache.ts`, que no tiene variable: se publica con el código.
3. **Antes de publicar, la privacidad.** La página de términos (`terminos.html`, en español y en inglés) y `docs/architecture.md` (D-26) dicen que el servidor guarda la cuenta de quien organiza junto con el texto firmado de su campaña hasta 30 días después del sorteo, también antes de que exista la sala. Salen con el sitio, que va primero. No se publica el servidor si esos textos no están en producción.
4. **Sin gastar nada.** `pnpm test`; `node workers/sala/prueba-local/correr.mjs --completo`; `node workers/sala/prueba-local/almacen-viejo.mjs --desde <lo publicado>`; y `node workers/sala/prueba-local/armado.mjs`.
5. **Publicar y comprobar.** `npx wrangler@4.160.0 deploy` desde esta carpeta reinicia los objetos y corta los sockets de las pantallas, que reconectan o sondean. Después: el estado de la campaña de hoy contesta como antes; `POST /v1/mis-campanas` con `{}` da `400 forma` y con una sesión sin forma de sesión de tres partes da `401` sin llamar a nadie; una sesión de tres partes y falsa da `401 sesion` (prueba que `Cupos` arrancó con las tablas nuevas); `POST /v1/activar` con `{}` da `400 forma`. La caché: dos `GET campana/estado` seguidos sin pase ni token (el segundo trae `Cache-Control: public, max-age=2`), que con token no se guarde, y que `GET campana/resultado` sin resultado conteste `404` con `no-store` y apenas haya resultado conteste `200`. Una sola prueba real con la sesión del dueño: listar. Esa prueba es también la que confirma que la sesión del proveedor tiene tres partes, que `formaDeToken` todavía no da por sabido: si contesta `401 sesion`, Tus campañas no anda para nadie, la publicación no se da por buena y se vuelve atrás (paso 7).
6. **El correo de la toma, de verdad, antes de dar por buena la publicación.** Con la cuenta del dueño y una campaña de prueba con la sala abierta, Usar en esta compu desde otro navegador (o una ventana privada): tiene que llegar a la casilla de esa cuenta el correo "Tu campaña de ... se abrió en otra compu", con la hora de la campaña. Si contesta `503 apagada`, o el correo no llega en unos minutos, mirar el registro con `npx wrangler@4.160.0 tail` (`tus-campanas` con `sin-correo-de-toma`, o `correo-toma` con su código) y no dar por buena la publicación hasta que llegue.
7. **Volver atrás** (`npx wrangler@4.160.0 rollback`) deja huecos, y se dicen: el código viejo ignora `eventos_sellados`, así que un evento ya sellado se puede reabrir con el token de su sala mientras tanto; lo que se tomó no se devuelve (la compu que perdió su token por una toma no lo recupera, y un token entregado sigue valiendo porque la huella quedó escrita); y una pestaña que ya preguntó que la sala tenía Tus campañas ofrece Usar en esta compu contra una ruta que ya no existe hasta que recargue (la falla se dice en la misma tarjeta, no se pierde nada). Apagar con `TUS_CAMPANAS = "0"` también es publicar otra vez, con el mismo corte de sockets: no se hace con una campaña abierta.

Cada dirección puede crear pocas salas por hora (`Cupos`), y si alguna vez hiciera falta cuidar los pedidos de la cuenta, la regla de límite de Cloudflare delante de `s.tinkazo.app` es lo que sirve.
