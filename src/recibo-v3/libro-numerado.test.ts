import { describe, expect, it } from "vitest";
import { basesOf } from "../protocol/v3/ayuda-del-libro";
import { closingOf, openingOf, placeLabels } from "../protocol/v3/libro";
import { CUENTA, Noche, OTRO_CONTRATO, T0, firmaDeMentira } from "./ayuda-de-pruebas";
import { revisarRecibo } from "./revisar";
import type { Revision } from "./tipos";

/** Un número del libro (docs/libro-numerado.md §6), abierto con la receta y pasado por la revisión de los comprobantes. */
function numero(lista: string[], cierra: "nadie" | "quien organiza" | "un contrato"): Revision {
  const n = new Noche();
  n.lista = lista;
  const conContrato = cierra === "un contrato";
  const args = openingOf({ organizer: CUENTA, bases: basesOf(1, lista), lines: lista, now: T0, ...(conContrato ? { closer: OTRO_CONTRATO } : {}) });
  n.abrir({ ...args, time: T0 }, { etiquetas: placeLabels(lista.length), porDentro: conContrato });
  if (conContrato) n.cerrar({ ...closingOf(OTRO_CONTRATO, T0), time: T0 }, { porDentro: true });
  n.sale(1, firmaDeMentira(1));
  if (cierra === "quien organiza") n.cerrar({ ...closingOf(CUENTA, T0), time: T0 + 90n });
  return revisarRecibo(n.recibo(), n.testigos());
}
const GENTE = ["Ana", "Beto", "Carla", "Dina"];

describe("el comprobante de un número del libro", () => {
  it("sin el cierre no es verde, aunque sea una sola tanda", () => {
    const r = numero(GENTE, "nadie");
    expect(r.color).toBe("amarillo");
    expect(r.problemas).toEqual([]);
    expect(r.faltas.map((f) => f.tipo)).toContain("sin-cierre");
  });
  it("cerrado con una segunda firma, o por el contrato que lo abrió, es verde", () => {
    for (const quien of ["quien organiza", "un contrato"] as const) expect(numero(GENTE, quien), quien).toMatchObject({ color: "verde", problemas: [], faltas: [] });
  });
  it("si alguien sale dos veces, hoy queda un renglón amarillo y un lugar vacío: la revisión no conoce la regla de las bases", () => {
    const r = numero(["Ana (1/2)", "Ana (2/2)", "Beto", "Carla"], "quien organiza");
    expect(r).toMatchObject({ color: "verde", problemas: [] });
    expect(r.tandas[0]?.premios.filter((p) => p.linea === null)).toHaveLength(1);
    expect(r.avisos.filter((a) => a.amarillo).map((a) => a.tipo)).toEqual(["ya-tenia-otro"]);
  });
});
