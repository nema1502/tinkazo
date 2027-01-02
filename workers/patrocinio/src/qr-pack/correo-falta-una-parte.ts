/** El correo para quien mandó una parte y cerró la página. Sale una sola vez, en los dos idiomas. No lleva la dirección: eso se ve en la página. */
import { type ContenidoDelCorreo, PARRAFO, TECLA, carta, escaparHtml, paginaHtml } from "../correo-bienvenida";
import { ADONDE } from "./correo-falta-un-toque";

/** Lo que llegó, para abajo, y lo que falta, para arriba: con lo que dice el correo siempre alcanza. */
const dicho = (millonesimas: number, coma: string, arriba: boolean): string => `US$ ${((arriba ? Math.ceil(millonesimas / 10_000) : Math.floor(millonesimas / 10_000)) / 100).toFixed(2).replace(".", coma)}`;

export function correoDeLoQueFalta(p: { llego: number; falta: number; red: string }): ContenidoDelCorreo {
  const en = { asunto: `${dicho(p.llego, ".", false)} arrived. ${dicho(p.falta, ".", true)} to go.`, linea: `Open Tinkazo and we will show you where to send it, on ${p.red}.`, boton: "Continue" };
  const es = { asunto: `Llegaron ${dicho(p.llego, ",", false)}. Faltan ${dicho(p.falta, ",", true)}.`, linea: `Abrí Tinkazo y te mostramos a dónde mandarlos, por ${p.red}.`, boton: "Seguir" };
  const asunto = `${es.asunto} / ${en.asunto}`;
  const adentro = (x: typeof es): string[] => [`<p style="${PARRAFO}">${escaparHtml(x.linea)}</p>`, `<p style="${PARRAFO}"><a href="${ADONDE}" style="${TECLA}">${x.boton}</a></p>`];
  return {
    asunto,
    texto: [es.linea, ADONDE, "", "------", "", en.linea, ADONDE].join("\n"),
    html: paginaHtml("es", asunto, [carta("es", adentro(es), false), carta("en", adentro(en), true)]),
  };
}
