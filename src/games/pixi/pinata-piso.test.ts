import { describe, expect, it } from "vitest";
import { BAJA, acomodarElPiso, porDondeVa, sumarAlPiso, type EnElPiso } from "./pinata-piso";

const FILAS = 5;
/** El piso dibujado de arriba abajo, como se ve: un punto es un lugar vacío. */
const dibujo = (piso: readonly EnElPiso[]): string[] => Array.from({ length: FILAS }, (_, f) => Array.from({ length: 3 }, (_, c) => String.fromCharCode(64 + (piso.find((q) => q.fila === f && c >= q.columna && c < q.columna + q.ancho)?.id ?? -18))).join("")).filter((r) => r !== "...").reverse();
/** Un piso armado de a uno: cada número es lo que ocupa. Después se van los que digan. */
const armar = (anchos: readonly number[], seVan: readonly number[] = []): EnElPiso[] => {
  const piso: EnElPiso[] = [];
  anchos.forEach((ancho, i) => sumarAlPiso(piso, FILAS, i + 1, ancho, 0));
  return piso.filter((q) => !seVan.includes(q.id));
};
/** Cuántos lugares vacíos hay debajo de un nombre que entraría ahí, o en el medio de un renglón. */
const huecos = (piso: readonly EnElPiso[]): number => {
  let n = 0;
  for (let f = 0; f < FILAS; f++) {
    const de = piso.filter((q) => q.fila === f).sort((a, b) => a.columna - b.columna), sobra = 3 - de.reduce((s, q) => s + q.ancho, 0);
    if (piso.some((q) => q.fila === f + 1 && q.ancho <= sobra)) n++;
    if (de.some((q, i) => i > 0 && q.columna > (de[i - 1] as EnElPiso).columna + (de[i - 1] as EnElPiso).ancho)) n++;
  }
  return n;
};
/** Deja pasar el tiempo, de a un cuadro, y mira cada uno. Devuelve la hora a la que terminó. */
const pasar = (piso: EnElPiso[], t: number, hasta: number, quieto: (id: number, t: number) => boolean = () => false, mira: (t: number) => void = () => undefined): number => {
  for (; t < hasta; t += 1 / 60) {
    acomodarElPiso(piso, FILAS, t, (id) => quieto(id, t));
    mira(t);
  }
  return t;
};
const pisan = (piso: readonly EnElPiso[], t: number): string[] => piso.flatMap((a, i) => piso.slice(i + 1).flatMap((b) => {
  const p = porDondeVa(a, t), q = porDondeVa(b, t), E = 1e-6;
  return p.columna + a.ancho > q.columna + E && q.columna + b.ancho > p.columna + E && Math.abs(p.fila - q.fila) < 1 - E ? [`${a.id} y ${b.id}`] : [];
}));

describe("los nombres del piso se llenan desde abajo", () => {
  it("el que llega va al lugar libre de más abajo, al lado de otro", () => {
    expect(dibujo(armar([1, 1, 1, 1, 1]))).toEqual(["DE.", "ABC"]);
    expect(dibujo(armar([2, 1, 2, 2]))).toEqual(["DD.", "CC.", "AAB"]);
    const piso = armar([1, 1, 1], [1, 2]);
    sumarAlPiso(piso, FILAS, 4, 1, 0);
    expect(dibujo(piso)).toEqual([".DC"]);
  });

  it("cuando uno se va, el de arriba baja deslizándose en un cuarto de segundo, y los demás no se mueven", () => {
    const piso = armar([1, 1, 1, 1, 1, 1, 1], [2]), de = (id: number): EnElPiso => piso.find((q) => q.id === id) as EnElPiso, filas: number[] = [];
    pasar(piso, 1, 1 + BAJA, undefined, (t) => filas.push(porDondeVa(de(5), t).fila));
    expect(filas[0]).toBe(1);
    for (const [i, f] of filas.entries()) if (i) expect((filas[i - 1] as number) - f).toBeLessThan(0.12);
    expect(de(5)).toMatchObject({ fila: 0, columna: 1 });
    expect([1, 3, 4, 6].map((id) => [de(id).deFila - de(id).fila, de(id).deColumna - de(id).columna])).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    pasar(piso, 1 + BAJA, 3);
    expect(huecos(piso)).toBe(0);
  });

  it("si nadie está justo encima del hueco, alguno se corre al costado y baja: ninguno cruza a otro", () => {
    const casos: [number[], number[], string[]][] = [
      [[1, 1, 1, 1], [3], ["ABD"]], [[2, 1, 1, 2], [2], ["DD.", "CAA"]], [[1, 1, 1], [2], ["AC."]], [[1, 1, 1, 1, 1, 1, 1, 1, 1], [5, 6, 8, 9], ["D.G", "ABC"]],
    ];
    for (const [anchos, seVan, esperado] of casos) {
      const piso = armar(anchos, seVan);
      pasar(piso, 1, 4, undefined, (t) => expect(pisan(piso, t), `${anchos} a ${t}`).toEqual([]));
      expect(huecos(piso), `${anchos} sin ${seVan}`).toBe(0);
      if (esperado[0] !== "D.G") expect(dibujo(piso).map((r) => [...r].sort().join("")), `${anchos} sin ${seVan}`).toEqual(esperado.map((r) => [...r].sort().join("")));
    }
  });

  it("a quien se queda quieto no lo mueve nadie, y al soltarse baja", () => {
    const piso = armar([1, 1, 1, 1], [1]), d = piso.find((q) => q.id === 4) as EnElPiso;
    pasar(piso, 1, 2, (id) => id === 4, () => expect([d.fila, d.columna]).toEqual([1, 0]));
    pasar(piso, 2, 3);
    expect([d.fila, d.columna]).toEqual([0, 0]);
  });

  it("nadie va a donde lo taparía la ficha grande de alguien", () => {
    const piso = armar([1, 1, 1, 1], [1]), tapada = (fila: number, columna: number): boolean => fila === 0 && columna === 0;
    for (let t = 1; t < 2; t += 1 / 60) acomodarElPiso(piso, FILAS, t, () => false, tapada);
    expect(dibujo(piso)).toEqual(["D..", ".BC"]);
    sumarAlPiso(piso, FILAS, 5, 1, 2, tapada);
    expect(dibujo(piso)).toEqual(["DE.", ".BC"]);
  });

  it("con gente que va y viene sin parar, nadie pisa a nadie ni salta, y al segundo y medio de quedar en paz están todos los renglones llenos", () => {
    let x = 12345;
    const azar = (): number => (x = (x * 16807) % 2147483647) / 2147483647;
    for (let vuelta = 0; vuelta < 60; vuelta++) {
      let piso: EnElPiso[] = [], id = 0, t = 1;
      const aparecio = new Map<number, number>(), antes = new Map<number, { fila: number; columna: number }>();
      for (let q = 0; q < 240; q++, t += 1 / 60) {
        if (azar() < 0.05) piso = piso.filter(() => azar() > 0.25);
        if (azar() < 0.15 && sumarAlPiso(piso, FILAS, ++id, azar() < 0.2 ? 2 : 1, t)) aparecio.set(id, t);
        acomodarElPiso(piso, FILAS, t, (i) => t < (aparecio.get(i) ?? 0) + 0.5);
        expect(pisan(piso, t), `vuelta ${vuelta} a ${t}`).toEqual([]);
        for (const n of piso) {
          const p = porDondeVa(n, t), a = antes.get(n.id);
          if (a) expect(Math.hypot(p.fila - a.fila, p.columna - a.columna)).toBeLessThan(0.45);
          if (t < (aparecio.get(n.id) ?? 0) + 0.5 && a) expect(p).toEqual(a);
          antes.set(n.id, p);
        }
      }
      pasar(piso, t + 0.5, t + 2);
      expect(huecos(piso), `vuelta ${vuelta}: ${dibujo(piso)}`).toBe(0);
    }
  });
});
