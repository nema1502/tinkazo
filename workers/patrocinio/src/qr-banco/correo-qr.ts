/**
 * Los dos correos del cobro con QR a quien opera el servicio (#775): hay una factura sin pagar, o hay pagos que resolver. Van a la
 * misma dirección de donde salen (`CORREO_DE`), en los dos idiomas, con cifras y nada más: ni de quién es una compra ni quién pagó.
 */
import { type ContenidoDelCorreo, PARRAFO, carta, escaparHtml, paginaHtml } from "../correo-bienvenida";

export type AvisoQr = { que: "factura" } | { que: "resolver"; cuantos: number };

function palabras(a: AvisoQr): Record<"es" | "en", { asunto: string; lineas: string[] }> {
  if (a.que === "factura") {
    return {
      es: {
        asunto: "El cobro con QR está frenado por una factura",
        lineas: ["El servicio de cobros con QR tiene una factura sin pagar y no deja hacer cobros nuevos.", "Pagala y volvé a abrir la venta con QR. Los pagos que ya estaban en camino se siguen mirando."],
      },
      en: {
        asunto: "QR payments are on hold because of an invoice",
        lineas: ["The QR payment service has an unpaid invoice and is not allowing new payments.", "Pay it and open QR sales again. Payments already on their way are still being checked."],
      },
    };
  }
  return {
    es: { asunto: "Hay pagos con QR para resolver", lineas: [`Pagos con QR que necesitan que alguien los mire: ${a.cuantos}.`, "Están en la lista de administración. A cada uno se le da su evento o se le devuelve la plata."] },
    en: { asunto: "There are QR payments to sort out", lineas: [`QR payments that need someone to look at them: ${a.cuantos}.`, "They are in the admin list. Each one gets its event or its money back."] },
  };
}

export function correoDeAviso(a: AvisoQr): ContenidoDelCorreo {
  const { es, en } = palabras(a);
  const asunto = `${es.asunto} / ${en.asunto}`;
  const parrafos = (lineas: string[]) => lineas.map((l) => `<p style="${PARRAFO}">${escaparHtml(l)}</p>`);
  return {
    asunto,
    texto: [...es.lineas, "", "------", "", ...en.lineas].join("\n"),
    html: paginaHtml("es", asunto, [carta("es", parrafos(es.lineas), false), carta("en", parrafos(en.lineas), true)]),
  };
}
