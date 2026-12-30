# tinkazo

Sorteos que cualquiera puede comprobar. Sellás la lista en [Stellar](https://stellar.org), decide un número público que todavía no existe, y te quedan quiénes ganaron y un comprobante que cualquiera abre.

[In English](README.md)

```js
import { Tinkazo } from "tinkazo";

const tinkazo = await Tinkazo.connect({ network: "testnet", language: "es" });
const sealed = await tinkazo.seal({ what: "2 lugares en el taller", people: ["Ana", "Beto", "Nora", "Hugo"], winners: 2 });
const { winners, receipt } = await sealed.draw(); // cerca de un minuto

console.log(winners); // [{ place: 1, name: "..." }, { place: 2, name: "..." }]
console.log(receipt); // el enlace que cualquiera abre para comprobarlo
```

Sin cuenta y sin llave: en la red de prueba crea una descartable.

**Uso permitido:** entrar es gratis, y tener más participaciones también. No lo uses para un sorteo donde se paga por estar o por tener más chances.

## Instalarlo

Todavía no está en npm, así que un paquete con este nombre ahí no es nuestro. Armalo desde este repositorio, con Node 24 y pnpm 11:

```bash
git clone https://github.com/nema1502/tinkazo.git
cd tinkazo
pnpm install
pnpm --filter "./packages/sdk" build
cd packages/sdk && npm pack
```

Eso deja un archivo, `tinkazo-0.1.0.tgz`. Copialo a tu proyecto, así tu servidor también lo tiene, y ahí:

```bash
npm install ./tinkazo-0.1.0.tgz
```

Tu proyecto necesita Node 22.12 o más nuevo y módulos ES: corré `npm pkg set type=module`, o guardá el ejemplo de arriba como `.mjs`.

En una página sin herramientas de armado, importá el archivo por su ruta, porque un navegador no conoce los nombres de los paquetes:

```html
<script type="module">
  import { Tinkazo } from "./node_modules/tinkazo/dist/tinkazo.browser.js";
</script>
```

Es un solo archivo, así que también lo podés copiar al lado de tu página. La página tiene que venir de un servidor, no de un archivo abierto con dos clics. Con una herramienta de armado o un import map, ese mismo archivo es `tinkazo/browser`.

## Lo que hace

| | |
| --- | --- |
| `Tinkazo.connect({ network, signer, feePayer, language })` | Se prepara para sellar |
| `tinkazo.seal({ what, people, winners })` | Cierra la lista. Después de esto nadie la cambia |
| `tinkazo.review({ what, people, winners })` | Tira el error que tiraría `seal()` con esa lista y esos números, y no manda nada. Llamalo mientras se escribe la lista |
| `sealed.draw()` | Espera el número, anota el resultado y te da quiénes ganaron |
| `sealed.record()` | Cuando `draw()` te dio `recorded: false`: con una billetera, con un `feePayer`, o si tu cuenta se quedó sin saldo. Está explicado abajo |
| `tinkazo.resume(receipt)` | Retoma un sorteo sellado si tu programa se reinició. Guardá `sealed.receipt` para esto |
| `Tinkazo.finish(receipt, { signer })` | Termina un sorteo que selló otra persona. Lo puede hacer cualquier cuenta, y ganan las mismas personas |
| `tinkazo.earlier(people)` | Los últimos sorteos de esta misma lista sellados con este paquete, desde cualquier cuenta |
| `Tinkazo.verify(receipt)` | Comprueba un comprobante contra la red. No necesita cuenta. Recibe el enlace entero, no el corto (`tinkazo.app/c/...`): ese abrilo y copiá la dirección de la página |

Para revisar una lista o elegir un juego sin conectar una cuenta hay una entrada aparte, `tinkazo/offline`: está en [antes de conectar](offline.es.md).

`verify` lee comprobantes completos de un sorteo (v1 y v2). Ante `receipt-unreadable`, mirá `details.reason`: `short-link` necesita la dirección entera, `event` es un evento con varios sorteos (v3) y `newer-version` necesita una versión más nueva de este paquete. Esos abrilos en tinkazo.app. `resume`, `finish` y `codes.verify` dicen lo mismo. El SDK lee el fragmento localmente, sin consultar el servidor del enlace.

`seal` también recibe `alternates` para suplentes, `order: true` para turnos, `sameCanWinTwice` y `repeated`, para un nombre que está dos veces (con `"once"` vale el `entries` más bajo). Las mayúsculas, las tildes, los espacios y los signos no hacen otro nombre: "Ana Paz" y "ana-paz." son el mismo. Para darle más participaciones a alguien, pasá `{ name: "Ana", entries: 3 }`, de 1 a 10: con más participaciones, un sorteo tiene una sola persona ganadora y ningún suplente, o `sameCanWinTwice: true`. Cualquier otra cosa adentro de una persona es un error, así una letra de más no le cambia las chances a nadie.

Cada error tiene un `code` que no cambia, un `message` y un `fix` que dice qué hacer, los dos en inglés. Ninguno lleva un nombre de tu lista. Si la red falla cuando el sello ya se mandó, el código es `seal-unconfirmed` y con `details.transaction` lo retomás con `resume(transaction, { people })`, y con el mismo `repeated` si pasaste uno: hacelo antes de sellar de nuevo, o van a quedar dos sorteos.

Un `Tinkazo` manda sus transacciones de a una, así que podés llamar a `seal` para varios sorteos a la vez. No firmes con la misma cuenta desde dos programas al mismo tiempo: a uno la red le puede decir que no.

Para firmar con tu cuenta, pasá `signer: keySigner(process.env.STELLAR_SECRET)` o una billetera de Stellar tal como es.

Con una billetera la persona firma una sola vez, para sellar. Tiene unos 45 segundos para leer y aprobar. Si se acaba el tiempo o dice que no, no se sella nada, el error lo dice, y la billetera no se vuelve a abrir hasta que lo pidas. Si la billetera falla de otra forma, o la red no toma lo que firmó, el error puede tardar hasta un minuto: hay billeteras que mandan por su cuenta, así que antes busca el sello en la red. Para decirlo en la página, pasale `onProgress` a `seal()`: lo llama con `secondsLeft` mientras busca. Si aun así no lo sabe, el error dice que puede haber entrado y con qué transacción averiguarlo. Si `details.reason` es `other-transaction`, la billetera cambió lo que firmó y esa transacción no sirve: buscá un sorteo nuevo con `earlier(people)`. Un no con el código -4 de SEP-43 se sabe en el momento. Si tu billetera lo dice de otra forma, contestá con ese código en tu firmante, como hace `walletSigner` en el ejemplo. Si la billetera estaba en otra red, o firmó con otra cuenta, lo dice en el momento. El número sale cerca de un minuto y medio después de que empieza `seal()`, aunque apruebe enseguida, así que mostrá `sealed.drawsAt`.

Llamá a `connect()` al abrir la página, nunca cuando alguien toca para sortear: puede pedirle permiso a la billetera, y tarda unos segundos en dejar lista una cuenta descartable que anota el resultado. También avisa ahí si la cuenta que firma todavía no existe, o si quien paga la comisión no tiene saldo. Si tiene algo, pero menos de 1 XLM, conecta y `tinkazo.lowBalance` es true: miralo ahí mismo y dale saldo a esa cuenta, porque si no alcanza para un sello lo sabe recién `seal()`, antes de pedir ninguna firma. Con una billetera que trae a otro que paga, no le hagas caso: antes de que firme no se puede saber.

`draw()` nunca abre la billetera. Si la red de prueba no tuvo saldo para esa cuenta descartable, igual te da quiénes ganaron, con `recorded: false`. Ya no pueden cambiar, pero hasta que el resultado quede anotado el comprobante dice que falta. Cuando ya mostraste quiénes ganaron, llamá a `sealed.record()`: prueba otra vez con la cuenta descartable y, si hace falta, le pide a la billetera una segunda firma. Ahí la lista ya está sellada, así que si dice que no llamá de nuevo a `sealed.record()`, nunca a `seal()`.

Si tu firmante firma solo, como un servicio de llaves, pasá también `automaticSigner: true`. Nadie tiene que aprobar, así que no hay espera de más, y el resultado también lo anota él. Un firmante solo firma. No uses un servicio que además manda lo que firma.

## Adentro de tu app

**Tus usuarios, por su id.** Un nombre se puede limpiar o estar dos veces. Un id se sella tal cual, y `aB3xK9` y `ab3xk9` son dos personas. Quienes ganan vuelven con su `id`, y con su `name` si lo diste.

```js
const people = rows.filter((r) => r.done > 0).map((r) => ({ id: r.id, name: r.name, entries: Math.min(r.done, 10) }));
```

A quien tiene 0 participaciones lo sacás vos, y lo que pasa de 10 lo cortás vos, porque las dos cosas cambian las chances: contáselo a tu gente. Un id con una coma, un solo carácter, un final como `(1/3)` o la misma forma que un código (32 letras mayúsculas y números) no se puede sellar tal cual. El error dice dónde está, y con `codes: true` entra. Ni así entra uno vacío o en el que no se ve nada, de más de 120 caracteres, o que tenga un salto de línea, un espacio en una punta, medio emoji o una tilde escrita como un carácter aparte. Si un id está dos veces y pasás `repeated`, queda un solo nombre, el mismo en cualquier orden.

**Códigos en vez de nombres.** Con `codes: true` cada persona recibe un código, y el comprobante muestra códigos. Ni con códigos un nombre puede terminar como `(1/3)`: eso es una participación de alguien, así que pasá a cada persona una sola vez, con `entries`. Después del sorteo abre solo a quienes salieron, suplentes también, con lo que sellaste de cada quien: el id si lo tenía. Sin id, dos correos que solo cambian en un signo, como un punto, cuentan acá como la misma persona, y `repeated` no los junta: dale un `id` a cada quien.

```js
const sealed = await tinkazo.seal({ what: "Una taza", people, winners: 1, codes: true, onTickets: guardar });
const { winners } = await sealed.draw(); // [{ place: 1, name: "...", id: "...", code: "..." }]
```

`sealed.tickets` trae el código y la sal de cada persona. Con eso y con `sealed.receipt`, alguien puede ver que está en la lista antes del sorteo. Dale a cada quien solo lo suyo. `onTickets` los recibe antes de que se mande nada: si tu programa se corta justo ahí, `earlier(tickets)` dice si el sello entró, y con `resume(id, { tickets })` se retoma el sorteo. No están en el comprobante, en la red, en `console.log` ni en un JSON, así que guardalos a propósito. Si los perdés el sorteo vale igual, y ves solo códigos.

Con códigos el enlace del comprobante es largo, porque casi no se comprimen: unas 29 letras por cada participación, cerca de 58.000 con 2.000 personas. Con una lista grande, compartilo como archivo o desde una página tuya, y no pegado en un mensaje.

**Otra cuenta paga la comisión.** Con `feePayer: keySigner(...)`, la cuenta que sella no necesita saldo. Tiene que existir. Una billetera que paga la comisión por su cuenta anda tal como es.

En una página web, `feePayer` puede pedirle la firma a tu servidor, donde está la llave. Tu servidor firma y devuelve la transacción, y nunca la manda. Cualquiera puede llamar a esa dirección, y lo que firma gasta tu saldo, así que miralo antes: `payFee`, en el ejemplo, solo firma un sello o su resultado en el contrato de Tinkazo (`TINKAZO_CONTRACT`), de una cuenta tuya y con un tope en la comisión. Tiene que firmar en el momento, sin preguntarle a una persona. Pasá `automaticSigner: true` si tu firmante también lo hace, o `seal()` espera unos 45 segundos más, como con una billetera.

`draw()` no espera a ese servidor: el resultado lo anota una cuenta descartable. Solo `sealed.record()` se lo vuelve a pedir, si esa cuenta no tuvo saldo. Si quien paga falla, o se quedó sin saldo, igual te da quiénes ganaron, con `recorded: false`, y `notRecorded` dice por qué si se llegó a probar. Si falla al sellar, el error dice si algo puede haber entrado y con qué transacción averiguarlo.

**Sellar en el navegador y terminar en tu servidor.** `Tinkazo.finish(receipt, { signer, tickets })` espera el número y anota el resultado. Sin códigos, pasá `people` en vez de `tickets`, las mismas personas que se sellaron: solo con el comprobante, los id vuelven como nombres. Si `signer` no firma, o su cuenta no existe o no tiene saldo, te da quiénes ganaron con `recorded: false`, y `notRecorded` dice por qué: llamalo de nuevo. Firmá con una llave o un servicio, nunca con una billetera, porque hasta que esa firma llegue no dice quiénes ganaron: en una página, usá `resume(receipt)` y `draw()`. Con un servicio que firma solo, pasá `automaticSigner: true`. Un navegador puede sellar la misma lista muchas veces y mandarte la que le gustó. Por eso, apenas llega, aceptá uno por campaña y comprobalo: `resume(receipt, { tickets })` da qué se sortea, cuántos ganan y `drawsAt`, que tiene que ser una hora que todavía no llegó, con unos segundos de margen y a no más de unos minutos. También tiene que dar `transaction`, que falta si la red no confirma que la del comprobante selló ese sorteo en el contrato de Tinkazo, o si no pudo mirar: ahí probá de nuevo en unos segundos. Mirá que cada persona esté una sola vez en `tickets`, con el nombre y las participaciones que acordaron. Un nombre en el que no se ve nada vuelve como el id. El ejemplo lo hace en `takeOnServer`.

[Todo esto en un archivo](examples/your-app.ts).

## Preparar los códigos antes de sellar

Con `codes: true`, el mismo programa que sabe los nombres hace los códigos y sella. Si sella otro que no tiene que ver los nombres, como un servicio, o si querés guardar todo en un archivo, preparalos antes con `codes`:

```js
import { codes, Tinkazo } from "tinkazo";

const list = codes.prepare(Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`));
const file = list.exportFile("es");
// Antes de sellar, guardá el archivo en privado y la huella, list.hashHex, aparte.
const saved = codes.restore(file, list.hashHex);
const tinkazo = await Tinkazo.connect({ language: "es" });
// Sin codes: true, porque ya son códigos.
const sealed = await tinkazo.seal({ what: "Taller", people: saved.people, winners: 2, alternates: 1 });
// Guardá sealed.receipt para retomar sin volver a sellar.
const result = await sealed.draw(); // quienes salieron, como códigos
const receipt = await saved.reveal(result.receipt); // el mismo comprobante, con sus nombres

// En otra página, sin el archivo ni una cuenta:
const check = await codes.verify(receipt);
// Cada persona con su papel, en privado: codes.positions(check.lines, ticket)
```

- **Lo que guardás:** `saved.tickets` sirven igual que `sealed.tickets` en `resume`, `finish` y `earlier`. Vienen en el orden de los códigos. Dale a cada quien solo el suyo. El archivo es un CSV sin cifrar, con el nombre, el código, la sal y las participaciones de cada persona. Si le diste un `id`, guarda el id y no el nombre, porque nada podría decir si alguien cambió ese nombre. Después de `restore`, quienes ganan vuelven con su `id`, y en `name` también va ese id: el nombre buscalo en tus datos. No se guarda nada solo, y `restore` necesita el archivo original y la huella. No pongas el archivo ni los papeles en un registro ni en el HTML. Si los perdés, el sorteo vale igual y se ven solo códigos.
- **Lo que le mandás a quien sella:** solo `list.people` y lo que es público. No pongas datos privados en `what`. La lista se revisa igual que en `seal()`, con los mismos errores. Acá no hay `repeated`: dejá una sola fila por persona, con sus participaciones sumadas, o dale un `id` a cada una. Prepará códigos nuevos para cada sorteo.
- **Lo que compartís:** `result.receipt` lleva todos los códigos y ningún nombre. `reveal` suma los nombres y las sales de quienes salieron, suplentes también, cuando el resultado ya está anotado. Si no lo está, el error trae `pending` en `details.status`: llamá antes a `sealed.record()`. Sin red el código es `network-down`, y podés llamarlo de nuevo. Pasale solo tu propio comprobante guardado, nunca uno que te mandó otra persona, que pudo sellar esos códigos de nuevo.
- **Lo que comprueba cualquiera:** `check.verification` es lo mismo que da `Tinkazo.verify`, `check.lines` es la lista de códigos, y `check.openings` dice cómo están los nombres: `closed` si el enlace no trae ninguno, `valid` si están todos y cada uno da su código, `invalid` si alguno no, y `unchecked` si el sorteo no se pudo confirmar. `check.notices` trae lo que conviene mirar y no hace falso nada: con `same-name`, algunas de las personas que salieron se llaman igual o casi, como los ids `aB3xK9` y `ab3xk9`, que son dos personas. `check.winners` y `check.alternates` vienen solo con `valid`. `positions` da los lugares de una persona en la lista, contando desde cero, o `[]` si el papel no coincide.

No sirve para eventos con varios sorteos (v3).

## Ejemplos

- [Node](examples/node.mjs), un sorteo entero en un archivo
- [Una página web](examples/web.html), sin herramientas de armado. Para verla, corré `npx serve .` en `packages/sdk` después de armar, y abrí `examples/web.html`
- [Veinte códigos en una página](examples/community/README.es.md), con dos puestos y una suplencia, para retomar el mismo sorteo después de un corte aunque solo se hayan guardado los papeles
- [Un sorteo guardado](examples/resume.ts), para terminarlo después con su comprobante y la misma lista
- [Un servidor](examples/server.mjs), para poner sorteos adentro de tu servicio. Con nombres o ids, y no con códigos
- [Una app que ya existe](examples/your-app.ts), con sus usuarios, su billetera y su servidor. También usa `@stellar/stellar-sdk`, que viene con este paquete. Si tu proyecto usa pnpm, sumalo: `pnpm add @stellar/stellar-sdk@17.5.0`

## Lo que no hace

- **No sella en la red principal.** Solo en la de prueba, que se borra cada tanto y sus sorteos con ella. No prometas un premio de verdad con uno.
- **No frena cuántas veces pide cada persona.** Si lo ponés en un servicio, el freno lo ponés vos.
- **No sella con una cuenta de contrato**, de las que empiezan con C, como las que se abren con la huella. Sellá con una cuenta de tu app.
- **No sabe si tu lista está bien.** Prueba que la lista se cerró antes de que existiera el número y que quienes ganaron salen de ese número. No que estaban todos, ni que el premio se entregó.
- **No te impide sortear de nuevo.** Otro sorteo de la misma lista queda a la vista en tu cuenta, y `earlier()` lo encuentra entre los últimos 98 si se selló con este paquete. Uno de la misma gente hecho en tinkazo.app o con otro programa, en otro orden, no aparece. Una lista con una persona más es otra lista. **Con códigos nadie puede saber que es la misma lista**, porque los códigos son nuevos cada vez: solo tu cuenta muestra que sellaste más de una vez. Decí antes cuál es la cuenta y cuántos sorteos va a haber.
- **No le esconde la lista a quien tiene el comprobante.** A la red solo llegan una huella, el texto, las cantidades y el resultado. El enlace lleva todos los nombres, o todos los id: compartilo con quien puede verlos. Con `codes: true` lleva códigos. Eso no es anónimo: vos sabés quién es cada uno, y el enlace muestra cuántas participaciones tiene cada código.
- **La página de tinkazo.app todavía no muestra los nombres de un sorteo con códigos.** Dice si el sorteo es cierto, con códigos en el lugar de los nombres, y que con códigos nadie puede saber si la misma gente estuvo en otro sorteo. Ahí cada persona se busca por su código y no por su nombre: dale a cada quien el suyo. `Tinkazo.verify` sí da lo que se selló de quienes salieron: el nombre, o el id si lo tenía. El nombre de un id buscalo en tus datos.
- **No pasa de 32 lugares** por sorteo, contando suplentes, ni de 5000 participaciones.
- **La página de tinkazo.app muestra a los suplentes como si hubieran ganado.** Pone a todas las personas que salieron en una sola lista, y también en el mensaje que ayuda a compartir. El texto del sorteo dice dónde terminan los que ganaron. Para anunciar, usá `result.winners`.
- **Todavía no junta más participaciones con varias personas ganadoras distintas.** Esa página mostraría como ganadoras a personas que no lo son, así que `seal()` dice que no.

## Cómo funciona

La lista se convierte en una huella (SHA-256) y se sella en un contrato junto con una ronda futura de [drand](https://drand.love), una fuente pública de números al azar. Cuando la ronda sale, el contrato comprueba su firma y elige los lugares. Cualquiera puede rehacer la cuenta. El detalle está en [el protocolo](../../docs/protocolo.md) y en [la lista con códigos](../../docs/lista-con-codigos.md).

MIT
