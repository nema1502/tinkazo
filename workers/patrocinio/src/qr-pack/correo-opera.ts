/**
 * Los correos de la venta con QR a quien opera el servicio. Van a la misma dirección de donde salen (`CORREO_DE`), en los dos idiomas, con cifras
 * y nada más: ni de quién es una compra ni quién pagó.
 */
import { type ContenidoDelCorreo, PARRAFO, carta, escaparHtml, paginaHtml } from "../correo-bienvenida";

export type AvisoDeLaVenta =
  | { que: "resolver"; cuantos: number }
  | { que: "semana"; parte: number }
  | { que: "creditos"; quedan: number }
  | { que: "comision" }
  | { que: "proveedor" }
  | { que: "turno-ajeno" }
  | { que: "guardado"; falta: string }
  | { que: "guardado-pronto"; packs: number }
  | { que: "adelanto"; cuantos: number };

type Palabras = { asunto: string; lineas: string[] };

function palabras(a: AvisoDeLaVenta): Record<"es" | "en", Palabras> {
  switch (a.que) {
    case "resolver":
      return {
        es: { asunto: "Hay compras con QR para mirar", lineas: [`Compras con QR que necesitan que alguien las mire: ${a.cuantos}.`, "Están en la lista de administración, con su motivo."] },
        en: { asunto: "There are QR purchases to check", lineas: [`QR purchases that need someone to look at them: ${a.cuantos}.`, "They are in the admin list, each with its reason."] },
      };
    case "semana":
      return {
        es: { asunto: `La venta con QR va por el ${a.parte} % de la semana`, lineas: [`Lo vendido en siete días llegó al ${a.parte} % del tope.`, "Al llegar al tope la venta se cierra sola y vuelve cuando pasan los días."] },
        en: { asunto: `QR sales are at ${a.parte}% of the week`, lineas: [`Sales in the last seven days reached ${a.parte}% of the limit.`, "At the limit, sales close on their own and open again as the days go by."] },
      };
    case "creditos":
      return {
        es: { asunto: "Quedan pocos créditos para cobrar con QR", lineas: [`Le quedan ${a.quedan} créditos a la cuenta del proveedor.`, "Cargale más: con menos de 100 la venta se cierra sola."] },
        en: { asunto: "Few credits left for QR payments", lineas: [`The provider account has ${a.quedan} credits left.`, "Top it up: below 100, sales close on their own."] },
      };
    case "comision":
      return {
        es: { asunto: "La cuenta que cobra tiene poca comisión", lineas: ["A la cuenta que cobra los packs le queda poco para pagar comisiones.", "Cargale: con menos de 1 POL la venta se cierra sola."] },
        en: { asunto: "The collecting account is low on fees", lineas: ["The account that collects pack payments is running out of fee money.", "Top it up: below 1 POL, sales close on their own."] },
      };
    case "proveedor":
      return {
        es: { asunto: "La venta con QR se cerró: el proveedor no contesta", lineas: ["El proveedor no contesta, o hay pagos que vio y no llegaron.", "La venta se cerró sola y se abre sola cuando vuelva a andar bien. Si sigue así, la guía dice qué hacer."] },
        en: { asunto: "QR sales closed: the provider is not answering", lineas: ["The provider is not answering, or payments it saw never arrived.", "Sales closed on their own and open again once it works. If it goes on, the guide says what to do."] },
      };
    case "turno-ajeno":
      return {
        es: { asunto: "Alguien usó la cuenta que cobra", lineas: ["La cuenta que cobra mandó algo que no salió de nuestro servicio. Alguien tiene su llave.", "Los cobros están frenados. Cambiá la cuenta y su llave, como dice la guía."] },
        en: { asunto: "Someone used the collecting account", lineas: ["The collecting account sent something our service did not send. Someone has its key.", "Collections are stopped. Change the account and its key, as the guide says."] },
      };
    case "guardado":
      return {
        es: { asunto: "La venta se cerró: falta XLM para lo vendido", lineas: [`Para cumplir lo que ya se vendió faltan ${a.falta} XLM en la cuenta que paga las comisiones.`, "La venta vuelve sola cuando estén. Lo que ya se compró se puede usar igual."] },
        en: { asunto: "Sales closed: not enough XLM for what was sold", lineas: [`The account that pays the fees needs ${a.falta} more XLM to cover what was already sold.`, "Sales open again on their own once it is there. What was bought can still be used."] },
      };
    case "guardado-pronto":
      return {
        es: { asunto: "Hay que comprar XLM para seguir vendiendo", lineas: [`El XLM guardado alcanza para ${a.packs} packs más.`, "Cuando se acabe, la venta se cierra sola."] },
        en: { asunto: "Time to buy XLM to keep selling", lineas: [`The XLM set aside covers ${a.packs} more packs.`, "When it runs out, sales close on their own."] },
      };
    case "adelanto":
      return {
        es: { asunto: "Hay packs entregados que nunca se cobraron", lineas: [`Packs que se entregaron por adelantado y a los 8 días siguen sin cobrarse: ${a.cuantos}.`, "El proveedor dijo que se pagaron y los dólares no llegaron. Hay que reclamárselos."] },
        en: { asunto: "Some delivered packs were never collected", lineas: [`Packs delivered early and still not collected after 8 days: ${a.cuantos}.`, "The provider said they were paid and the dollars never arrived. They have to be claimed."] },
      };
  }
}

export function correoDeLaVenta(a: AvisoDeLaVenta): ContenidoDelCorreo {
  const { es, en } = palabras(a);
  const asunto = `${es.asunto} / ${en.asunto}`;
  const parrafos = (lineas: string[]) => lineas.map((l) => `<p style="${PARRAFO}">${escaparHtml(l)}</p>`);
  return {
    asunto,
    texto: [...es.lineas, "", "------", "", ...en.lineas].join("\n"),
    html: paginaHtml("es", asunto, [carta("es", parrafos(es.lineas), false), carta("en", parrafos(en.lineas), true)]),
  };
}
