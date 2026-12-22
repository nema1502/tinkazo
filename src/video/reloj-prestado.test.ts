import { describe, expect, it } from "vitest";
import { prestarReloj, type VentanaConReloj } from "./reloj-prestado";

/** Una ventana de mentira. Sus esperas de verdad se anotan y no corren. */
function ventana() {
  const deVerdad: unknown[] = [];
  const v = {
    performance: { now: () => 12_345 }, Date: { now: () => 99 }, requestAnimationFrame: () => 0, cancelAnimationFrame: () => undefined,
    setTimeout: (fn: unknown) => deVerdad.push(fn), clearTimeout: () => undefined, setInterval: (fn: unknown) => deVerdad.push(fn), clearInterval: () => undefined,
  } as VentanaConReloj;
  return { v, deVerdad };
}

describe("el reloj prestado", () => {
  it("la hora solo cambia cuando se le pide", () => {
    const { v } = ventana(), reloj = prestarReloj(v);
    expect(v.performance.now()).toBe(0);
    const fecha = v.Date.now();
    reloj.arrancar();
    reloj.cuadro(500);
    expect(v.performance.now()).toBe(500);
    expect(v.Date.now()).toBe(fecha + 500);
  });

  it("cada cuadro pedido corre una vez, con la hora de ese cuadro, y el que se pide adentro queda para el próximo", () => {
    const { v } = ventana(), reloj = prestarReloj(v), horas: number[] = [];
    const vuelta = (t: number): void => {
      horas.push(t);
      v.requestAnimationFrame(vuelta);
    };
    v.requestAnimationFrame(vuelta);
    v.cancelAnimationFrame(v.requestAnimationFrame(() => horas.push(-1)));
    for (const t of [0, 33, 66]) reloj.cuadro(t);
    expect(horas).toEqual([0, 33, 66]);
  });

  it("las esperas pasan en su orden y a su hora, antes del cuadro", () => {
    const { v } = ventana(), reloj = prestarReloj(v), paso: string[] = [];
    reloj.arrancar();
    v.setTimeout((a: string) => paso.push(`${a} ${v.performance.now()}`), 40, "segunda");
    v.setTimeout(() => { paso.push(`primera ${v.performance.now()}`); v.setTimeout(() => paso.push(`de adentro ${v.performance.now()}`), 5); }, 10);
    v.clearTimeout(v.setTimeout(() => paso.push("nunca"), 20));
    const id = v.setInterval(() => paso.push(`cada ${v.performance.now()}`), 25);
    v.requestAnimationFrame((t) => paso.push(`cuadro ${t}`));
    reloj.cuadro(50);
    v.clearInterval(id);
    reloj.cuadro(200);
    expect(paso).toEqual(["primera 10", "de adentro 15", "cada 25", "segunda 40", "cada 50", "cuadro 50"]);
  });

  it("mientras la ventana baja lo suyo, las esperas son las de verdad", () => {
    const { v, deVerdad } = ventana(), reloj = prestarReloj(v);
    v.setTimeout(() => undefined, 10);
    expect(deVerdad).toHaveLength(1);
    reloj.arrancar();
    v.setTimeout(() => undefined, 10);
    expect(deVerdad).toHaveLength(1);
  });
});
