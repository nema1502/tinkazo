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
| `sealed.draw()` | Espera el número, anota el resultado y te da quiénes ganaron |
| `tinkazo.resume(receipt)` | Retoma un sorteo sellado si tu programa se reinició. Guardá `sealed.receipt` para esto |
| `tinkazo.earlier(people)` | Los últimos sorteos de esta misma lista sellados con este paquete, desde cualquier cuenta |
| `Tinkazo.verify(receipt)` | Comprueba un comprobante contra la red. No necesita cuenta |

`seal` también recibe `alternates` para suplentes, `order: true` para turnos, `sameCanWinTwice` y `repeated`, para un nombre que está dos veces (con `"once"` vale el `entries` más bajo). Para darle más participaciones a alguien, pasá `{ name: "Ana", entries: 3 }`: con más participaciones, un sorteo tiene una sola persona ganadora y ningún suplente, o `sameCanWinTwice: true`.

Cada error tiene un `code` que no cambia, un `message` y un `fix` que dice qué hacer, los dos en inglés. Ninguno lleva un nombre de tu lista. Si la red falla cuando el sello ya se mandó, el código es `seal-unconfirmed` y con `details.transaction` lo retomás con `resume(transaction, { people })`, y con el mismo `repeated` si pasaste uno: hacelo antes de sellar de nuevo, o van a quedar dos sorteos.

Un `Tinkazo` manda sus transacciones de a una, así que podés llamar a `seal` para varios sorteos a la vez. No firmes con la misma cuenta desde dos programas al mismo tiempo: a uno la red le puede decir que no.

Para firmar con tu cuenta, pasá `signer: keySigner(process.env.STELLAR_SECRET)` o una billetera de Stellar tal como es.

Con una billetera la persona firma dos veces: una para sellar y otra en `draw()`, para anotar el resultado. Cada vez tiene unos 90 segundos para leer y aprobar, así que el número sale unos dos minutos después de que empieza `seal()`. Si se acaba el tiempo no se sella ni se anota nada, el error lo dice, y la billetera no se vuelve a abrir hasta que lo pidas.

## Ejemplos

- [Node](examples/node.mjs), un sorteo entero en un archivo
- [Una página web](examples/web.html), sin herramientas de armado
- [Un servidor](examples/server.mjs), para poner sorteos adentro de tu servicio

## Lo que no hace

- **No sella en la red principal.** Solo en la de prueba, que se borra cada tanto y sus sorteos con ella. No prometas un premio de verdad con uno.
- **No sabe si tu lista está bien.** Prueba que la lista se cerró antes de que existiera el número y que quienes ganaron salen de ese número. No que estaban todos, ni que el premio se entregó.
- **No te impide sortear de nuevo.** Otro sorteo de la misma lista queda a la vista en tu cuenta, y `earlier()` lo encuentra entre los últimos 98 si se selló con este paquete. Uno de la misma gente hecho en tinkazo.app o con otro programa, en otro orden, no aparece. Una lista con una persona más es otra lista.
- **No le esconde la lista a quien tiene el comprobante.** A la red solo llegan una huella, el texto, las cantidades y el resultado. El enlace lleva todos los nombres: compartilo con quien puede verlos.
- **No pasa de 32 lugares** por sorteo, contando suplentes, ni de 5000 participaciones.
- **La página de tinkazo.app muestra a los suplentes como si hubieran ganado.** Pone a todas las personas que salieron en una sola lista, y también en el mensaje que ayuda a compartir. El texto del sorteo dice dónde terminan los que ganaron. Para anunciar, usá `result.winners`.
- **Todavía no junta más participaciones con varias personas ganadoras distintas.** Esa página mostraría como ganadoras a personas que no lo son, así que `seal()` dice que no.

## Cómo funciona

La lista se convierte en una huella (SHA-256) y se sella en un contrato junto con una ronda futura de [drand](https://drand.love), una fuente pública de números al azar. Cuando la ronda sale, el contrato comprueba su firma y elige los lugares. Cualquiera puede rehacer la cuenta. El detalle está en [el protocolo](../../docs/protocolo.md).

MIT
