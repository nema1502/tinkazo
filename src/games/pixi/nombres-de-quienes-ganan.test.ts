import { describe, expect, it } from "vitest";
import { caraDeQuien, nombresDeQuienesGanan, pideHilo, type QuienGana } from "./nombres-de-quienes-ganan";

/** Los nombres de quienes ganan, con el cartel puesto y varios premios (#773). */
type Caja = { x0: number; x1: number; y0: number; y1: number };
const caja = (q: QuienGana, p: { x: number; y: number }): Caja => ({ x0: p.x - q.w / 2, x1: p.x + q.w / 2, y0: p.y - q.h / 2, y1: p.y + q.h / 2 });
const comun = (a: Caja, b: Caja): number => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const quien = (x: number, arriba: number, alto: number, w = 106): QuienGana => ({ x, arriba, menton: arriba + alto / 2, pies: arriba + alto, w, h: 30 });

/** En un celular, del borde del cartel al del relator. */
const ZONA = { x0: 4, x1: 386, y0: 385, y1: 665 };

function revisar(quienes: QuienGana[], zona: Caja, deMas: Caja[] = []): void {
  const caras = [...quienes.map(caraDeQuien), ...deMas], lugares = nombresDeQuienesGanan(quienes, zona, caras, 4);
  const cajas = lugares.map((p, i) => {
    expect(p, `quien ${i} se quedó sin nombre`).not.toBeNull();
    return caja(quienes[i]!, p!);
  });
  cajas.forEach((c, i) => {
    expect(c.x0, `${i} cortado`).toBeGreaterThanOrEqual(zona.x0);
    expect(c.x1, `${i} cortado`).toBeLessThanOrEqual(zona.x1);
    expect(c.y0, `${i} bajo el cartel`).toBeGreaterThanOrEqual(zona.y0);
    expect(c.y1, `${i} bajo el relator`).toBeLessThanOrEqual(zona.y1);
    for (const cara of caras) expect(comun(c, cara) / ((cara.x1 - cara.x0) * (cara.y1 - cara.y0)), `${i} sobre una cara`).toBeLessThan(0.1);
    cajas.forEach((o, j) => j !== i && expect(comun(c, o), `${i} sobre ${j}`).toBe(0));
  });
}

describe("los nombres de quienes ganan", () => {
  it("con tres en un celular, el del medio también tiene el suyo y no pisa a los otros dos", () => {
    revisar([quien(185, 500, 110), quien(75, 510, 90), quien(300, 510, 90)], ZONA);
  });

  it("con ocho en un celular, dos filas apretadas, ninguno se queda sin nombre", () => {
    const tres = [quien(185, 540, 100), quien(70, 545, 80), quien(300, 545, 80)];
    revisar([...tres, quien(140, 505, 60), quien(232, 505, 60), quien(40, 510, 60), quien(345, 510, 60), quien(188, 480, 55)], ZONA);
  });

  it("con ocho nombres largos y sin lugar cerca, van en renglones y están todos, con hilo los que quedan lejos", () => {
    const zona = { x0: 4, x1: 386, y0: 400, y1: 665 };
    const ocho = [30, 80, 130, 185, 205, 255, 305, 355].map((x) => quien(x, 590, 70, 170));
    revisar(ocho, zona);
    const lugares = nombresDeQuienesGanan(ocho, zona, ocho.map(caraDeQuien), 4);
    expect(ocho.every((q, i) => pideHilo(q, lugares[i]!) || Math.abs(lugares[i]!.x - q.x) <= q.w * 0.4)).toBe(true);
    // El cuadro que sigue los deja donde estaban.
    expect(nombresDeQuienesGanan(ocho, zona, ocho.map(caraDeQuien), 4, lugares.map((p) => p!.cual))).toEqual(lugares);
  });

  it("con ocho en una compu y un solo renglón de aire, quien no tiene lugar cerca va en un hueco libre", () => {
    const ocho: QuienGana[] = [[683, 455], [190, 462], [922, 480], [802, 484], [1176, 462], [565, 484], [1047, 473], [444, 480]]
      .map(([x, arriba]) => ({ x: x!, arriba: arriba!, menton: arriba! + 112, pies: arriba! + 190, w: 204, h: 47 }));
    const zona = { x0: 4, x1: 1362, y0: 355, y1: 600 };
    revisar(ocho, zona);
    const lugares = nombresDeQuienesGanan(ocho, zona, ocho.map(caraDeQuien), 6);
    expect(nombresDeQuienesGanan(ocho, zona, ocho.map(caraDeQuien), 6, lugares.map((p) => p!.cual))).toEqual(lugares);
  });

  it("corrido hasta casi no estar encima de su dueño, lleva hilo", () => {
    const q = quien(185, 500, 100);
    expect(pideHilo(q, { x: 185 - 0.55 * q.w, y: 481, cual: 0 })).toBe(true);
    expect(pideHilo(q, { x: 185 - 0.3 * q.w, y: 481, cual: 0 })).toBe(false);
  });

  it("a sus pies si entra, y encima de la cabeza si los pies quedan fuera de la pantalla", () => {
    const abajo = quien(185, 500, 100), [a] = nombresDeQuienesGanan([abajo], ZONA, [caraDeQuien(abajo)], 4);
    expect(a!.y).toBeGreaterThan(abajo.pies);
    const tapado = quien(185, 600, 140), [b] = nombresDeQuienesGanan([tapado], ZONA, [caraDeQuien(tapado)], 4);
    expect(b!.y).toBeLessThan(tapado.arriba);
    expect(pideHilo(tapado, b!)).toBe(false);
  });

  it("vuelve al lugar del cuadro anterior mientras siga libre, así no salta", () => {
    const q = quien(185, 500, 100), caras = [caraDeQuien(q)], [primero] = nombresDeQuienesGanan([q], ZONA, caras, 4);
    const [despues] = nombresDeQuienesGanan([q], ZONA, caras, 4, [primero!.cual + 1]);
    expect(despues!.cual).toBe(primero!.cual + 1);
  });

  it("quien está fuera de la pantalla no deja un nombre pegado al borde", () => {
    expect(nombresDeQuienesGanan([quien(-40, 500, 100)], ZONA, [], 4)).toEqual([null]);
  });
});
