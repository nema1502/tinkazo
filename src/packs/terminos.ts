/**
 * Lo que los Términos dicen de comprar un pack de eventos (#486): qué se compra, que no vence, hasta cuándo se devuelve, a dónde va lo que se paga
 * con el QR del banco, de quién es lo que queda y qué se guarda. Los dos textos del panel de la página de precios van con ellos. Lo pone solo el armado que prende `VITE_PACKS_QR`, también en piloto: no se puede prender la venta y olvidarse de contarlo. Con
 * la bandera apagada la página sale tal cual, y `terminos.html` no lleva nada de esto.
 *
 * Lo usan `vite.config.ts` y `src/sitio/en-el-build.ts`. En el navegador no viaja como código: va escrito en la página.
 */
import { packsEnElArmado } from "./en-el-build";
import { nombresEnElBanco } from "./textos";

type Entorno = Readonly<Record<string, string | undefined>>;

/** Hasta cuánto ponemos cuando la app de quien paga descuenta su comisión. El mismo `PACKS_DEPOSITO_PERDONA` del servicio: una prueba los compara. */
export const LO_QUE_PONEMOS = "0.25";

const CORREO = '<a href="mailto:hola@tinkazo.app">hola@tinkazo.app</a>';

export const TEXTOS_DE_LOS_TERMINOS = {
  es: {
    tmPacksT: "Si comprás un pack de eventos",
    tmPacksA:
      "Lo que comprás son eventos para sortear en el modo Oficial. Antes de pagar, la pantalla dice cuántos son, hasta cuántos sorteos entran entre todos y cuánto cuestan. Lo que comprás no vence. Si algún día Tinkazo deja de funcionar, te devolvemos lo que no usaste. Un evento, una vez que empieza, dura 12 horas. El pack se termina cuando usás sus eventos o cuando llegás a su tope de sorteos, lo que ocurra primero. No es saldo: no se retira, no se transfiere y no se cambia por dinero. Participar en un sorteo sigue siendo gratis, siempre.",
    tmPacksB: "El pack te lo vende Tinkazo, y pagás lo que dice la pantalla. Si tu pago llega y no te podemos dar el pack, te lo devolvemos.",
    tmPacksC: `Si no usaste ningún evento del pack, te devolvemos el pago entero hasta 7 días después de haberlo hecho. Escribinos a ${CORREO} con el número de tu compra, y vuelve a la misma cuenta con la que pagaste. Con algún evento usado no se devuelve, salvo que algo falle de nuestro lado.`,
    tmPacksD: "De tu compra, nuestro servicio guarda qué pack es, cuánto cuesta, cuándo la hiciste y en qué paso está, junto al código de tu cuenta. También la dirección de tu cuenta para pagar y los pagos que le entran. Si hace falta avisarte algo de una compra usamos tu correo, y lo borramos de ahí cuando la compra termina.",
    tmPacksQr: `Donde se ofrezca, si pagás con el QR de tu banco, la compra se hace a tu nombre. Un proveedor de pagos cambia tus bolivianos a dólares y los pone en una cuenta tuya en la red Polygon, que abrís solo vos, con tu huella, tu cara o tu PIN. De esa cuenta sale el pago de tu pack, que autorizás vos de la misma forma. Tinkazo no puede sacar de ahí nada que no hayas autorizado. En tu banco vas a ver el nombre del proveedor, ${nombresEnElBanco("es")}.`,
    tmPacksDep: "Donde se ofrezca, si pagás con dólares digitales los mandás a una cuenta tuya en la red Base o Polygon, que abrís solo vos, con tu huella, tu cara o tu PIN. De esa cuenta sale el pago de tu pack, que autorizás vos. Se reconoce solo el USDC de Circle. Lo que mandes en otra moneda o por otra red, como BNB Smart Chain, queda en tu cuenta, y puede que no lo podamos usar.",
    tmPacksDepB: `En ese caso, la comisión de tu app la cobra tu app. Si por eso llegan hasta US$ ${LO_QUE_PONEMOS.replace(".", ",")} menos, los ponemos nosotros. Si te devolvemos un pack, lo que salió de ahí vuelve a esa cuenta tuya, y no a la app desde donde lo mandaste. Lo que pusimos nosotros no es parte de la devolución.`,
    tmPacksQueda: "Lo que quede en esa cuenta es tuyo. Desde Tu cuenta lo podés usar en otra compra o mandar a otra billetera de la misma red. Si perdés todos los aparatos donde está tu huella, nadie puede abrir esa cuenta, y nosotros tampoco.",
    tmPacksE: "Para mostrarte primero cómo se paga donde estás, nuestro servicio mira desde qué país te conectás. No lo guarda. Lo último que usaste para pagar queda solo en tu aparato.",
    prPacksT: "Packs de eventos",
    prPacksBoton: "Sumar eventos",
  },
  en: {
    tmPacksT: "If you buy an event pack",
    tmPacksA:
      "What you buy are events to draw in Live mode. Before you pay, the screen says how many they are, up to how many draws fit in total and what they cost. What you buy never expires. If Tinkazo ever stops working, we refund what you did not use. An event, once it starts, lasts 12 hours. The pack ends when you use its events or when you reach its draw limit, whichever comes first. It is not a balance: it cannot be withdrawn, transferred or exchanged for money. Joining a draw is still always free.",
    tmPacksB: "Tinkazo sells you the pack, and you pay what the screen says. If your payment arrives and we cannot give you the pack, we refund it.",
    tmPacksC: `If you have not used any event of the pack, we refund the whole payment up to 7 days after you made it. Write to us at ${CORREO} with your purchase number, and it goes back to the same account you paid from. Once an event is used it is not refunded, unless something fails on our side.`,
    tmPacksD: "For your purchase, our service stores which pack it is, what it costs, when you made it and which step it is at, with your account's code. Also the address of your payment account and the payments it receives. If we need to tell you something about a purchase we use your email, and we delete it from there when the purchase ends.",
    tmPacksQr: `Where it is offered, if you pay with your bank's QR, the purchase is made in your name. A payment provider turns your bolivianos into dollars and puts them in an account of yours on the Polygon network, which only you can open, with your fingerprint, face or PIN. Your pack is paid from that account, with a payment you approve the same way. Tinkazo cannot take anything from it that you did not approve. Your bank will show the name of the provider, ${nombresEnElBanco("en")}.`,
    tmPacksDep: "Where it is offered, if you pay with digital dollars you send them to an account of yours on the Base or Polygon network, which only you can open, with your fingerprint, face or PIN. Your pack is paid from that account, with a payment you approve. Only Circle's USDC is recognized. Anything you send in another currency or on another network, such as BNB Smart Chain, stays in your account, and we may not be able to use it.",
    tmPacksDepB: `In that case, your app's fee is charged by your app. If up to US$ ${LO_QUE_PONEMOS} less arrives because of it, we cover it. If we refund a pack, what left it goes back to that account of yours, and not to the app you sent it from. What we covered is not part of the refund.`,
    tmPacksQueda: "Whatever stays in that account is yours. From Your account you can use it for another purchase or send it to another wallet on the same network. If you lose every device that holds your fingerprint, nobody can open that account, and neither can we.",
    tmPacksE: "To show you first how people pay where you are, our service looks at which country you connect from. It does not keep it. The last way you paid stays only on your device.",
    prPacksT: "Event packs",
    prPacksBoton: "Add events",
  },
} as const;

const ANTES_VA = '<article class="nota" id="un-evento">';
const CIERRA = "</article>";

/** El HTML de una página con lo de los packs, después de lo que es un evento. Sin la bandera, o en otra página, sale tal cual. Aplicarlo dos veces no cambia nada. */
export function conLosPacks(env: Entorno, html: string): string {
  const abre = html.indexOf(ANTES_VA);
  if (!packsEnElArmado(env) || abre < 0 || html.includes('id="packs"')) return html;
  const corte = html.indexOf(CIERRA, abre) + CIERRA.length;
  const t = TEXTOS_DE_LOS_TERMINOS.es;
  const parrafo = (k: keyof typeof t): string => `\n      <p data-i${k === "tmPacksC" ? "-html" : ""}="${k}">${t[k]}</p>`;
  return `${html.slice(0, corte)}\n    <article class="nota" id="packs">\n      <h3 data-i="tmPacksT">${t.tmPacksT}</h3>${parrafo("tmPacksA")}${parrafo("tmPacksB")}${parrafo("tmPacksC")}${parrafo("tmPacksQr")}${parrafo("tmPacksDep")}${parrafo("tmPacksDepB")}${parrafo("tmPacksQueda")}${parrafo("tmPacksD")}${parrafo("tmPacksE")}\n    ${CIERRA}${html.slice(corte)}`;
}

/** Suma esos textos al diccionario con que se arman las páginas. Sin la bandera, no toca nada. */
export function sumarLosPacksAlDiccionario(T: Record<"es" | "en", Record<string, unknown>>, env: Entorno): void {
  if (packsEnElArmado(env)) for (const l of ["es", "en"] as const) Object.assign(T[l], TEXTOS_DE_LOS_TERMINOS[l]);
}
