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
```

Después, en tu proyecto:

```bash
npm install /ruta/a/tinkazo/packages/sdk
```

Tu proyecto necesita Node 22.12 o más nuevo.

## Lo que hace

| | |
| --- | --- |
| `Tinkazo.connect({ network, signer, language })` | Se prepara para sellar |
| `tinkazo.seal({ what, people, winners })` | Cierra la lista. Después de esto nadie la cambia |
| `tinkazo.review({ what, people, winners })` | Tira el error que tiraría `seal()` con esa lista y esos números, y no manda nada. Llamalo mientras se escribe la lista |
| `sealed.draw()` | Espera el número, anota el resultado y te da quiénes ganaron |
| `sealed.record()` | Solo con una billetera, cuando `draw()` te dio `recorded: false`. Está explicado abajo |
| `tinkazo.resume(receipt)` | Retoma un sorteo sellado si tu programa se reinició. Guardá `sealed.receipt` para esto |
| `tinkazo.earlier(people)` | Los últimos sorteos de esta misma lista sellados con este paquete, desde cualquier cuenta |
| `Tinkazo.verify(receipt)` | Comprueba un comprobante contra la red. No necesita cuenta. Recibe el enlace entero, no el corto (`tinkazo.app/c/...`): ese abrilo y copiá la dirección de la página |

`seal` también recibe `alternates` para suplentes, `order: true` para turnos, `sameCanWinTwice` y `repeated`, para un nombre que está dos veces (con `"once"` vale el `entries` más bajo). Las mayúsculas, las tildes, los espacios y los signos no hacen otro nombre: "Ana Paz" y "ana-paz." son el mismo. Para darle más participaciones a alguien, pasá `{ name: "Ana", entries: 3 }`: con más participaciones, un sorteo tiene una sola persona ganadora y ningún suplente, o `sameCanWinTwice: true`. Cualquier otra cosa adentro de una persona es un error, así una letra de más no le cambia las chances a nadie.

Cada error tiene un `code` que no cambia, un `message` y un `fix` que dice qué hacer, los dos en inglés. Ninguno lleva un nombre de tu lista. Si la red falla cuando el sello ya se mandó, el código es `seal-unconfirmed` y con `details.transaction` lo retomás con `resume(transaction, { people })`, y con el mismo `repeated` si pasaste uno: hacelo antes de sellar de nuevo, o van a quedar dos sorteos.

El orden de la lista cambió el 25 de diciembre de 2026, para nombres con emojis y unas pocas letras poco comunes. Si sellaste uno de esos con una copia anterior de este paquete, `resume(id, { people })` dice `list-mismatch` y `earlier()` no lo encuentra. Retomalo con su comprobante. Si el sello quedó en `seal-unconfirmed` no hay comprobante: retomalo con la copia con la que lo sellaste.

Un `Tinkazo` manda sus transacciones de a una, así que podés llamar a `seal` para varios sorteos a la vez. No firmes con la misma cuenta desde dos programas al mismo tiempo: a uno la red le puede decir que no.

Para firmar con tu cuenta, pasá `signer: keySigner(process.env.STELLAR_SECRET)` o una billetera de Stellar tal como es.

Con una billetera la persona firma una sola vez, para sellar. Tiene unos 45 segundos para leer y aprobar. Si se acaba el tiempo o dice que no, no se sella nada, el error lo dice, y la billetera no se vuelve a abrir hasta que lo pidas. El número sale cerca de un minuto y medio después de que empieza `seal()`, aunque apruebe enseguida, así que mostrá `sealed.drawsAt`.

Llamá a `connect()` al abrir la página, nunca cuando alguien toca para sortear: puede pedirle permiso a la billetera, y tarda unos segundos en dejar lista una cuenta descartable que anota el resultado. También avisa ahí si la cuenta que firma todavía no existe.

`draw()` nunca abre la billetera. Si la red de prueba no tuvo saldo para esa cuenta descartable, igual te da quiénes ganaron, con `recorded: false`. Ya no pueden cambiar, pero hasta que el resultado quede anotado el comprobante dice que falta. Cuando ya mostraste quiénes ganaron, llamá a `sealed.record()`: prueba otra vez con la cuenta descartable y, si hace falta, le pide a la billetera una segunda firma. Ahí la lista ya está sellada, así que si dice que no llamá de nuevo a `sealed.record()`, nunca a `seal()`.

Si tu firmante firma solo, como un servicio de llaves, pasá también `automaticSigner: true`. Nadie tiene que aprobar, así que no hay espera de más, y el resultado también lo anota él.

## Sortear con códigos (v2)

```js
import { codes, Tinkazo } from "tinkazo";

const list = codes.prepare(Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`));
const file = list.exportFile("es");
// Antes del sello, guardá el CSV en privado y la huella list.hashHex por separado.
const saved = codes.restore(file, list.hashHex);
// Entregá por un canal privado una sola referencia a cada persona.
const references = saved.references(); // en orden de código, no de inscripción
const tinkazo = await Tinkazo.connect({ language: "es" });
const sealed = await tinkazo.seal({ what: "Taller", people: saved.people, winners: 2, alternates: 1 });
// Guardá sealed.receipt para retomar sin volver a sellar.
const result = await sealed.draw();
const receipt = await saved.reveal(result.receipt);

// En otra página, sin el archivo ni una cuenta:
const check = await codes.verify(receipt);
// Con la referencia propia, en privado: codes.positions(check.lines, reference)
```

- **En tu página:** no se guarda nada automáticamente. El CSV privado no está cifrado. `restore` necesita el original y la huella, también después de recargar. Si lo perdés, el comprobante se sigue verificando con códigos, pero para abrir un nombre hará falta que alguien conserve su sal. No registres el archivo ni las referencias, ni los pongas en HTML. Cada referencia incluye nombre, código entero, sal y `chances`. Pasá la lista completa de códigos a `positions`. Devuelve los índices desde cero o `[]` si la referencia no coincide, los renglones están mal escritos o la lista supera las 5000 entradas. Compará también con `list.lines` antes del sello.
- **Para sellar o enviar a un servicio:** solo `list.people` y las opciones públicas. No pongas datos privados en `what`. Usá `{ name, entries }` para varias entradas, con las mismas restricciones de `seal`. Se rechazan nombres repetidos. Prepará códigos nuevos para cada sorteo: `earlier()` y `repeated` comparan huellas y no detectan a la misma gente con otros códigos.
- **Para compartir:** `result.receipt` lleva todos los renglones con códigos, no es un resumen. `reveal` acepta tu propio comprobante guardado, nunca le pases uno de terceros: otra persona podría sellar esos códigos de nuevo. Esperá un resultado verificado (si falta grabarlo, usá `sealed.record()`). El nuevo enlace publica además los nombres y sales de quienes ganaron y sus suplentes. Se ven las cantidades de entradas, no hay anonimato garantizado. No vale para eventos v3.
- **Para comprobar:** `check.verification` comprueba el sorteo con códigos. Usá `check.winners` y `check.alternates` solo con `check.openings === "valid"`. `closed` no trae aperturas, `invalid` indica que no cierran y `unchecked` que el sorteo no se confirmó. El [botón](../check/README.es.md) deja visible `receipt` en el HTML y avisa con códigos en `tinkazo:checked`, no valida aperturas.

## Ejemplos

- [Node](examples/node.mjs), un sorteo entero en un archivo
- [Una página web](examples/web.html), sin herramientas de armado
- [Un servidor](examples/server.mjs), para poner sorteos adentro de tu servicio

## Lo que no hace

- **No sella en la red principal.** Solo en la de prueba, que se borra cada tanto y sus sorteos con ella. No prometas un premio de verdad con uno.
- **No frena cuántas veces pide cada persona, no reparte códigos y no deja que otro pague la comisión de la red.** La paga la cuenta que firma. Eso llega en una versión siguiente, así que si lo ponés en un servicio, el freno lo ponés vos.
- **No sabe si tu lista está bien.** Prueba que la lista se cerró antes de que existiera el número y que quienes ganaron salen de ese número. No que estaban todos, ni que el premio se entregó.
- **No te impide sortear de nuevo.** Otro sorteo de la misma lista queda a la vista en tu cuenta, y `earlier()` lo encuentra entre los últimos 98 si se selló con este paquete. Uno de la misma gente hecho en tinkazo.app o con otro programa, en otro orden, no aparece. Una lista con una persona más es otra lista.
- **No le esconde la lista a quien tiene el comprobante.** A la red solo llegan una huella, el texto, las cantidades y el resultado. Sin códigos, el enlace lleva todos los nombres: compartilo con quien puede verlos.
- **No pasa de 32 lugares** por sorteo, contando suplentes, ni de 5000 participaciones.
- **La página de tinkazo.app muestra a los suplentes como si hubieran ganado.** Pone a todas las personas que salieron en una sola lista, y también en el mensaje que ayuda a compartir. El texto del sorteo dice dónde terminan los que ganaron. Para anunciar, usá `result.winners`.
- **Todavía no junta más participaciones con varias personas ganadoras distintas.** Esa página mostraría como ganadoras a personas que no lo son, así que `seal()` dice que no.

## Cómo funciona

La lista se convierte en una huella (SHA-256) y se sella en un contrato junto con una ronda futura de [drand](https://drand.love), una fuente pública de números al azar. Cuando la ronda sale, el contrato comprueba su firma y elige los lugares. Cualquiera puede rehacer la cuenta. El detalle está en [el protocolo](../../docs/protocolo.md).

MIT
