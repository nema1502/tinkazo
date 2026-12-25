import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextoFalso, type NodoFalso } from "./audio-falso";
import { abrirRegistro, barrer, soltarAlTerminar, SUELTA_TRAS_S } from "./suelta";

const salida = (ctx: ContextoFalso): NodoFalso => ctx.createGain() as unknown as NodoFalso;
const anotar = (ctx: ContextoFalso, fin: number): NodoFalso => {
  const n = salida(ctx);
  soltarAlTerminar(ctx.comoContexto, n as unknown as AudioNode, fin);
  return n;
};

describe("el registro que suelta las notas que ya sonaron", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("suelta la que paró hace más que el margen, y nunca una que suena", () => {
    const ctx = new ContextoFalso(), corta = anotar(ctx, 1), larga = anotar(ctx, 5);
    ctx.currentTime = 1 + SUELTA_TRAS_S - 0.01;
    anotar(ctx, 9);
    expect(corta.desconectado).toBe(false);
    ctx.currentTime = 1.5;
    anotar(ctx, 9);
    expect([corta.desconectado, larga.desconectado]).toEqual([true, false]);
    const r = abrirRegistro(ctx.comoContexto);
    expect(r.fines).toEqual([5, 9, 9]);
    expect(r.nodos).toHaveLength(3);
    expect(r.soltadas).toBe(1);
  });

  it("lo último que sonó también se suelta, aunque no suene nada más", () => {
    const ctx = new ContextoFalso(), ultima = anotar(ctx, 2.5);
    for (let i = 0; i < 4; i++) {
      ctx.currentTime += 1;
      vi.advanceTimersByTime(1000);
    }
    expect(ultima.desconectado).toBe(true);
    expect(vi.getTimerCount(), "no queda ningún reloj andando").toBe(0);
  });

  it("con el audio parado no insiste, y al volver lo barre la próxima nota", () => {
    const ctx = new ContextoFalso(), n = anotar(ctx, 0.5);
    vi.runAllTimers();
    expect(n.desconectado).toBe(false);
    ctx.currentTime = 1;
    anotar(ctx, 3);
    expect(n.desconectado).toBe(true);
  });

  it("lo que se graba sin parlante no lleva registro, salvo que se lo abran", () => {
    const sin = Object.assign(new ContextoFalso(), { startRendering: () => undefined }), n = anotar(sin, 0.1);
    sin.currentTime = 2;
    anotar(sin, 3);
    expect(n.desconectado).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    const abierto = Object.assign(new ContextoFalso(), { startRendering: () => undefined }), r = abrirRegistro(abierto.comoContexto, -0.2), cortada = anotar(abierto, 1);
    barrer(r, 0.9);
    expect(cortada.desconectado).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
