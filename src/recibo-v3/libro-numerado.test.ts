import { describe, expect, it } from "vitest";
import { dondeEntro, tarjetasDe, type ParaLeer } from "../comprobar-v3/leer";
import { es, hora } from "../comprobar-v3/ayuda-de-pruebas";
import { orderLines as inListOrder } from "../protocol/orden-de-la-lista";
import { basesOf } from "../protocol/v3/ayuda-del-libro";
import { ORDER_LABELS, closingOf, openingOf } from "../protocol/v3/libro";
import { applyRule, peopleByLine, type Rule } from "../protocol/v3/reglas";
import { CUENTA, Noche, OTRO_CONTRATO, T0, firmaDeMentira } from "./ayuda-de-pruebas";
import { revisarRecibo } from "./revisar";

/** Un número del libro (docs/libro-numerado.md §6), abierto con la receta y pasado por la revisión de los comprobantes. */
function numero(lista: string[], cierra: "nadie" | "quien organiza" | "un contrato" = "quien organiza", rule: Rule = { name: "pick", places: 2 }): ParaLeer {
  const n = new Noche();
  n.lista = lista;
  const conContrato = cierra === "un contrato";
  const args = openingOf({ organizer: CUENTA, bases: basesOf(1, lista, { rule }), lines: lista, now: T0, ...(conContrato ? { closer: OTRO_CONTRATO } : {}) });
  // El contrato hace las dos cosas en una sola llamada: una transacción, con los avisos de abrir, sellar y cerrar.
  if (conContrato) n.abrirYCerrar({ ...args, time: T0 }, { ...closingOf(OTRO_CONTRATO, T0), time: T0 }, ORDER_LABELS);
  else n.abrir({ ...args, time: T0 }, { etiquetas: ORDER_LABELS });
  n.sale(1, firmaDeMentira(1));
  if (cierra === "quien organiza") n.cerrar({ ...closingOf(CUENTA, T0), time: T0 + 90n });
  return { revision: revisarRecibo(n.recibo(), n.testigos()), lista, repetida: false, tarde: false, decir: es, hora };
}
const GENTE = ["Ana", "Beto", "Carla", "Dina"];

describe("el comprobante de un número del libro", () => {
  it("sin el cierre no es verde, aunque sea una sola tanda", () => {
    const { revision: r } = numero(GENTE, "nadie");
    expect(r.color).toBe("amarillo");
    expect(r.problemas).toEqual([]);
    expect(r.faltas.map((f) => f.tipo)).toContain("sin-cierre");
  });
  it("cerrado con una segunda firma, o por el contrato que lo abrió, es verde", () => {
    for (const quien of ["quien organiza", "un contrato"] as const) expect(numero(GENTE, quien).revision, quien).toMatchObject({ color: "verde", problemas: [], faltas: [] });
  });

  const MUCHOS = inListOrder([...Array.from({ length: 291 }, (_, i) => `P-${1_000 + i}`), ...Array.from({ length: 10 }, (_, k) => `Q-1 (${k + 1}/10)`)]);
  const casos: readonly (readonly [string, string[], Rule])[] = [
    ["pick, con gente en espera", GENTE, { name: "pick", places: 1 }],
    ["pick, con alguien que sale dos veces", ["Ana (1/2)", "Ana (2/2)", "Beto", "Carla"], { name: "pick", places: 2 }],
    ["seats", ["Ana [h]", "Beto [h]", "Carla", "Dina"], { name: "seats", places: 2, reserved: [{ group: "h", places: 1 }] }],
    ["split", GENTE, { name: "split", into: ["Sala 1", "Sala 2"] }],
    ["301 renglones con participaciones", MUCHOS, { name: "pick", places: 5 }],
    ["301 renglones con reservas", inListOrder(Array.from({ length: 301 }, (_, i) => `P-${1_000 + i}${i % 9 === 0 ? " [h]" : ""}`)), { name: "seats", places: 20, reserved: [{ group: "h", places: 9 }] }],
  ];
  it.each(casos)("%s: muestra el orden y a nadie le dice que ganó", (_, lista, rule) => {
    const p = numero(lista, "quien organiza", rule);
    expect(p.revision.color).toBe("verde");
    const [t] = tarjetasDe(p);
    // Ningún premio, ni siquiera el de quien salió primero: el comprobante no conoce la regla.
    expect([t?.premios, t?.renglones]).toEqual([[], []]);
    const order = p.revision.tandas[0]?.ordenCompleto ?? [];
    const people = peopleByLine(lista);
    expect(t?.orden).toEqual(order.map((l) => people[l]));
    const { waiting } = applyRule(rule, lista, order);
    for (const l of [order[0] as number, ...waiting.slice(0, 3)]) {
      const suyas = lista.flatMap((_x, i) => (people[i] === people[l] ? [i] : []));
      const [dice] = dondeEntro(suyas, p);
      expect(dice).toContain("Le tocó el puesto");
      expect(dice).not.toMatch(/gan[óo]/i);
    }
  });
  it("el puesto que muestra es el del orden entero: leerlo con la regla es otra cuenta", () => {
    const p = numero(["Ana (1/2)", "Ana (2/2)", "Beto", "Carla"]);
    const [t] = tarjetasDe(p);
    expect(t?.orden).toHaveLength(4);
    expect(t?.orden?.filter((x) => x === "Ana")).toHaveLength(2);
  });
});
