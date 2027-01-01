import { describe, expect, it } from "vitest";
import { relatoConVinetas, SE_LEE } from "./relato";
import { SE_VA, type Vineta } from "./reglas";

/** Qué se ve de la caja del relator alrededor de las viñetas. */
const de = (abre: number, cierra: number, quien: number): Vineta => ({ pasos: [{ t: (abre + cierra) / 2, quien, clase: "sale", motivo: "x" }], abre, hecho: (abre + cierra) / 2, cierra });
/** Corre las líneas a 60 cuadros por segundo. Devuelve, de cada una que fue a la caja, los ratos en que se la vio, y las que no fueron. */
function correr(vinetas: readonly Vineta[], lineas: readonly { t: number; texto: string; nombra?: number }[], hasta = 20) {
  const r = relatoConVinetas(() => vinetas), ratos = new Map<string, [number, number][]>(), calladas: string[] = [], faltan = [...lineas];
  let caja = "", antes = false;
  for (let i = 0; i / 60 <= hasta; i++) {
    const t = i / 60;
    while (faltan[0] && faltan[0].t <= t) {
      const l = faltan.shift()!;
      if (l.nombra !== undefined && r.calla(l.nombra, t)) calladas.push(l.texto);
      else {
        caja = l.texto;
        ratos.set(caja, []);
        antes = false;
      }
    }
    const ve = caja !== "" && r.seVe(t, caja), suyos = ratos.get(caja);
    if (ve && suyos) antes ? (suyos.at(-1)![1] = t) : suyos.push([t, t]);
    antes = ve;
  }
  return { ratos, calladas };
}

describe("la caja del relator y las viñetas", () => {
  it("una línea que nombra a otra y no se llegaría a leer no va en la caja", () => {
    const v = [de(5, 6.6, 1)];
    expect(correr(v, [{ t: 4.6, texto: "Va Ana", nombra: 0 }]).calladas).toEqual(["Va Ana"]);
    expect(correr(v, [{ t: 5.5, texto: "Va Ana", nombra: 0 }]).calladas).toEqual(["Va Ana"]);
    // Con tiempo para leerla, sí, y se la ve hasta que abre.
    const { ratos, calladas } = correr(v, [{ t: 4, texto: "Va Ana", nombra: 0 }]);
    expect(calladas).toEqual([]);
    expect(ratos.get("Va Ana")).toHaveLength(1);
    expect(ratos.get("Va Ana")![0]![1] - 4).toBeGreaterThan(SE_LEE);
  });
  it("lo que la viñeta ya contó no vuelve a salir cuando se va: la caja espera a la línea siguiente", () => {
    const { ratos } = correr([de(5, 6.6, 1)], [{ t: 3, texto: "Barro" }, { t: 5.8, texto: "Beto se queda", nombra: 1 }, { t: 7.5, texto: "Va Ana", nombra: 0 }]);
    expect(ratos.get("Barro")).toHaveLength(1);
    expect(ratos.get("Beto se queda")).toEqual([]);
    expect(ratos.get("Va Ana")![0]![0]).toBeCloseTo(7.5, 1);
    // Tampoco la de antes, que ya se leyó.
    expect(correr([de(5, 6.6, 1)], [{ t: 3, texto: "Barro" }]).ratos.get("Barro")).toHaveLength(1);
  });
  it("una que no nombra a nadie espera su lugar: no se prende y se apaga", () => {
    for (const t of [4.5, 5.5]) {
      const [rato, ...mas] = correr([de(5, 6.6, 1)], [{ t, texto: "Barro" }]).ratos.get("Barro")!;
      expect(mas).toEqual([]);
      expect(rato![0]).toBeCloseTo(6.6 + SE_VA, 1);
    }
    // Entre dos muy seguidas no entra. Si tarda demasiado, ya no sale.
    expect(correr([de(5, 6.6, 1), de(7.4, 9, 2)], [{ t: 5.5, texto: "Barro" }]).ratos.get("Barro")).toEqual([]);
  });
  it("sin viñetas en esa pantalla la caja se ve siempre y no se calla nada", () => {
    const { ratos, calladas } = correr([], [{ t: 1, texto: "Barro" }, { t: 4, texto: "Va Ana", nombra: 0 }]);
    expect(calladas).toEqual([]);
    expect([...ratos.values()].map((x) => x.length)).toEqual([1, 1]);
  });
});
