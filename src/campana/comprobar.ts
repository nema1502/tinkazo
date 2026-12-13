/** Solo se importa al tocar Comprobar yo. Se comprueba el sorteo público, nunca quién usa este teléfono. */
import { verifyRoundAsync } from "../protocol/firma";
import { decodeProof, type Proof } from "../protocol/proof";
import { anclaDe, revisarComprobante } from "../protocol/verificacion";
import { leerRegistro } from "../stellar/registro";
import type { EstadoPropio, ResultadoDeSala } from "./celular";
import { formaDeLista } from "./forma-de-lista";
import type { Campana } from "./modelo";

export interface DatosParaComprobar {
  campana: Pick<Campana, "red" | "identidad" | "premios">;
  sala: Pick<EstadoPropio, "sorteo" | "ronda" | "total">;
  resultado: ResultadoDeSala;
  sellada?: Pick<EstadoPropio, "sorteo" | "ronda" | "total"> | null;
}

export type Comprobacion = "coincide" | "distinto" | "faltan" | "red";

export async function comprobar({ campana, sala, resultado, sellada }: DatosParaComprobar): Promise<Comprobacion> {
  const { comprobante, ganadoras, sorteo } = resultado;
  if (!sorteo || !sala.sorteo || !sala.ronda || !comprobante || !ganadoras.length) return "faltan";
  if (sala.sorteo !== sorteo || (sellada && (sellada.sorteo !== sorteo || sellada.ronda !== sala.ronda || sellada.total !== sala.total))) return "distinto";
  let p: Proof;
  try {
    const url = new URL(comprobante, "https://tinkazo.app");
    if (url.pathname !== "/verificar.html" || !url.hash) return "faltan";
    p = await decodeProof(url.hash);
  } catch {
    return "faltan";
  }
  if (!p.id || !p.net || !p.contract) return "faltan";
  const ancla = anclaDe(p);
  if (ancla.tipo !== "oficial" || !ancla.contrato.vigente || p.net !== campana.red || p.id !== sorteo || p.round !== sala.ronda) return "distinto";
  if (p.names.length !== sala.total || formaDeLista(p.names) !== (campana.identidad ?? "cuenta") || new Set(p.names).size !== p.names.length) return "distinto";
  if (ganadoras.length !== campana.premios.length) return "distinto";

  // El historial solo no acredita el número ni el resultado. Una lectura del estado por toque, sin
  // reintentos automáticos. Si falta la firma del enlace sirve la grabada; sin resultado no hay verde.
  const revision = await revisarComprobante(p, {
    leerRegistro: (contrato, id) => leerRegistro(contrato, id, fetch, 0, 1),
    verificarFirma: verifyRoundAsync,
    traerFirma: async () => { throw new Error("sin-resultado"); },
  });
  if (revision.veredicto === "mal") return "distinto";
  if (!revision.registro) return "red";
  if (revision.veredicto !== "verde" || revision.fuente !== "estado" || !revision.registro.resultado) return "faltan";
  return revision.k === ganadoras.length && revision.ganadores.every((indice, i) => revision.nombres[indice] === ganadoras[i])
    ? "coincide" : "distinto";
}
