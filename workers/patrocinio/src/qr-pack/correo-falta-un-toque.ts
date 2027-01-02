/**
 * El correo para quien pagó y no volvió a la página: su plata está en su cuenta y falta que confirme que es ella. Sale una sola vez, a los dos
 * minutos, en los dos idiomas. No dice cuánto pagó ni qué compró.
 */
import { type ContenidoDelCorreo, PARRAFO, TECLA, carta, escaparHtml, paginaHtml } from "../correo-bienvenida";

const PALABRAS = {
  es: { asunto: "Tu pago llegó. Falta un toque.", linea: "Abrí Tinkazo y confirmá que sos vos.", boton: "Terminar mi compra" },
  en: { asunto: "Your payment arrived. One tap left.", linea: "Open Tinkazo and confirm it is you.", boton: "Finish my purchase" },
} as const;
/** Sumar eventos, que abre la compra que quedó a medias. */
export const ADONDE = "https://tinkazo.app/?sumar=1#sortear";
/** Lo mismo, con la marca del piloto: en otro navegador, sin ella la página no muestra la compra. */
const ADONDE_EN_PILOTO = "https://tinkazo.app/?sumar=1&piloto=packs#sortear";

/** `piloto`: la venta todavía no es para todos. */
export function correoDeFaltaUnToque(piloto: boolean): ContenidoDelCorreo {
  const { es, en } = PALABRAS;
  const adonde = piloto ? ADONDE_EN_PILOTO : ADONDE;
  const asunto = `${es.asunto} / ${en.asunto}`;
  const adentro = (p: (typeof PALABRAS)["es" | "en"]): string[] => [`<p style="${PARRAFO}">${p.linea}</p>`, `<p style="${PARRAFO}"><a href="${escaparHtml(adonde)}" style="${TECLA}">${p.boton}</a></p>`];
  return {
    asunto,
    texto: [es.linea, adonde, "", "------", "", en.linea, adonde].join("\n"),
    html: paginaHtml("es", asunto, [carta("es", adentro(es), false), carta("en", adentro(en), true)]),
  };
}
