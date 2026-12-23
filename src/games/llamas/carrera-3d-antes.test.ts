// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Geometria3D, Quienes3D } from "./carrera-3d-mapa";
import { escenaDePrueba } from "./carrera-3d-escena-prueba";
import { QUIETA } from "./llama-marcha";

/** Moldear a la gente y a las llamas tardaba medio segundo de corrido, justo después de Sortear. Se hace antes, en los ratos libres de la espera. */

const PISTA: Geometria3D = {
  w: 1280, h: 720, u: 1, F0: -70, Xs: 0, metaX: 3000, gateX: -900, y0: -100, y1: 100, carY0: -100, carY1: 100, carN: 3, zonas: [], pasoPostes: 150, conPorton: false, conPortonesRecta: false, tAbre: Infinity, corral: 620,
  rotuloMeta: "", rotuloSalida: "", vallas: [], rocas: [], bordeCorral: { arriba: -120, abajo: 120 }, bordeMeta: { arriba: -120, abajo: 120 }, bordePista: { arriba: -120, abajo: 120 }, altoLlama: 130,
};
const NOMBRES = ["Ana", "Beto", "Nora", "Tito", "Rosa", "Hugo", "Lola", "Pepe"];
const quienes = (nombres: string[]): Quienes3D => ({ nombres, grupos: [nombres.map((_, i) => i)] });

let ratos: ((r: { timeRemaining(): number }) => void)[] = [];
/** Un rato libre, sin tiempo de sobra: alcanza para una pieza. */
const unRato = (): boolean => {
  const f = ratos.shift();
  f?.({ timeRemaining: () => 0 });
  return !!f;
};
const todosLosRatos = (): number => {
  let n = 0;
  while (unRato()) n++;
  return n;
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  ratos = [];
  vi.stubGlobal("requestIdleCallback", (f: (typeof ratos)[number]) => ratos.push(f));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const modulos = async () => ({ antes: await import("./carrera-3d-antes"), gente: await import("../tres/gente/gente") });

describe("lo que la carrera hace antes de empezar", () => {
  it("moldea de a una pieza por rato libre, y al arrancar el show ya está todo", async () => {
    const { antes, gente } = await modulos();
    antes.adelantar(NOMBRES);
    // En el momento no hace nada: ni siquiera la primera pieza.
    expect(gente.moldesGuardados()).toBe(0);
    let hubo = 0;
    while (unRato()) {
      expect(gente.moldesGuardados() - hubo).toBeLessThanOrEqual(1);
      hubo = gente.moldesGuardados();
    }
    expect(hubo).toBeGreaterThan(20);
    const { vista, frame } = await escenaDePrueba(PISTA, quienes(NOMBRES));
    frame({});
    expect(gente.moldesGuardados()).toBe(hubo);
    // Al irse la vista los moldes aguantan un rato, por si sigue otro premio, y después se van.
    vista.destruir();
    antes.soltarLoAdelantado();
    expect(gente.moldesGuardados()).toBe(hubo);
    vi.advanceTimersByTime(antes.AGUANTAN);
    expect(gente.moldesGuardados()).toBe(0);
  });

  it("con más de treinta personas el grupo de la final también está hecho: al tocar Sortear no se moldea nada", async () => {
    for (const n of [31, 69, 100]) {
      const { antes, gente } = await modulos(), nombres = Array.from({ length: n }, (_, i) => `Persona ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"mnprst"[i % 6]}`);
      antes.adelantar(nombres);
      todosLosRatos();
      const hubo = gente.moldesGuardados(), final = [3, 7, 12, 18, 21, 24, 28, 30], tandas = Array.from({ length: 4 }, (_, k) => nombres.map((_, i) => i).filter((i) => i % 4 === k && !final.includes(i)));
      const { vista, frame } = await escenaDePrueba(PISTA, { nombres, grupos: [final, ...tandas] });
      frame({ gente: final.map((persona, i) => ({ persona, x: 100 * i, y: 0, salto: 0, esc: 1, velocidad: 1, momento: null, andar: QUIETA, semilla: 0.4 })) });
      expect(gente.moldesGuardados(), `${n}`).toBe(hubo);
      vista.destruir();
      antes.soltarLoAdelantado();
      vi.advanceTimersByTime(antes.AGUANTAN);
      expect(gente.moldesGuardados()).toBe(0);
    }
  });

  it("con la misma lista no empieza de nuevo; con otra sigue con esa y no pierde lo que se repite", async () => {
    const { antes, gente } = await modulos();
    antes.adelantar(NOMBRES);
    antes.adelantar([...NOMBRES]);
    expect(ratos).toHaveLength(1);
    todosLosRatos();
    const hubo = gente.moldesGuardados();
    antes.adelantar([...NOMBRES, "Zoe"]);
    expect(gente.moldesGuardados()).toBe(hubo);
    todosLosRatos();
    // De una persona nueva, como mucho sus tres piezas en las tres distancias.
    expect(gente.moldesGuardados() - hubo).toBeLessThanOrEqual(9);
    // Otro juego: se suelta todo, y si quedaba algo pedido no hace nada.
    antes.adelantar(["Uno", "Dos"]);
    antes.soltarLoAdelantado();
    expect(gente.moldesGuardados()).toBe(0);
    todosLosRatos();
    expect(gente.moldesGuardados()).toBe(0);
  });

  it("con una lista de miles no moldea a todos: las piezas se repiten", async () => {
    const { antes, gente } = await modulos();
    const muchos = Array.from({ length: 2000 }, (_, i) => `Persona ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"mnprst"[i % 6]}${"aeiou"[Math.floor(i / 78) % 5]}`);
    antes.adelantar(muchos);
    expect(todosLosRatos()).toBeLessThan(900);
    expect(gente.moldesGuardados()).toBeGreaterThan(40);
    antes.soltarLoAdelantado();
  });

  it("la largada de la portada se prepara igual, y avisa cuando está", async () => {
    const { antes, gente } = await modulos();
    let lista = false;
    const espera = antes.prepararLargada(NOMBRES).then(() => (lista = true));
    expect(gente.moldesGuardados()).toBe(0);
    await Promise.resolve();
    expect(lista).toBe(false);
    todosLosRatos();
    await espera;
    const hubo = gente.moldesGuardados();
    expect(hubo).toBeGreaterThan(8);
    await escenaDePrueba(PISTA, quienes(NOMBRES));
    // Con esto ya se arma: no hizo falta ni un molde más.
    expect(gente.moldesGuardados()).toBe(hubo);
  });
});
