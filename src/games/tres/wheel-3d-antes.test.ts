import { Group } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moldesGuardados } from "./gente/gente";
import { AGUANTAN, adelantarRuleta, detallesDeAntes, usarLoAdelantado } from "./wheel-3d-antes";
import { armarGente } from "./wheel-3d-gente";
import { planoDe, quienesSeVen, ruedaParada, tribunaPara } from "./wheel-3d-plano";

/** Lo que la ruleta tiene hecho antes de Sortear: la gente ya moldeada, así entre la cuenta y el show no queda una espera muda. */
const LISTA = ["Ana Flores", "Beto Rojas", "Nora Paz", "Diego Lima", "Elena Vega", "Fabio Cruz", "Gina Soto", "Hugo Mora"];
const vuelta = (): Promise<void> => new Promise((r) => setTimeout(r));
/** Espera a que los ratos libres terminen: varias vueltas seguidas sin un molde nuevo. */
const quieto = async (): Promise<number> => {
  for (let igual = 0, van = -1; igual < 20; ) {
    await vuelta();
    igual = moldesGuardados() === van ? igual + 1 : 0;
    van = moldesGuardados();
  }
  return moldesGuardados();
};

beforeEach(() => {
  vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** Cierra el show y deja pasar lo que aguantan. */
const cerrar = (soltar: () => void): void => {
  vi.useFakeTimers();
  soltar();
  vi.advanceTimersByTime(AGUANTAN);
  vi.useRealTimers();
};

describe("lo que la ruleta adelanta", () => {
  it("moldea a toda la gente antes del show, y al armar la plaza ya no queda nada por moldear", async () => {
    expect(moldesGuardados()).toBe(0);
    adelantarRuleta(LISTA, "media");
    const hechos = await quieto();
    expect(hechos).toBeGreaterThan(LISTA.length);
    const soltar = usarLoAdelantado(), w = 390, h = 844, abajo = 720, q = { w, h, abajo, ...ruedaParada({ w, h, u: 0.93, arriba: 100, abajo }, LISTA.length) }, lugares = quienesSeVen(LISTA.length);
    const pasos = armarGente(new Group(), { tribuna: tribunaPara(lugares.length, planoDe(q)), lugares, nombres: LISTA, brillo: null, nivel: () => "media", unidades: LISTA.length, pixeles: 150 });
    let paso = pasos.next();
    while (!paso.done) paso = pasos.next();
    expect(moldesGuardados()).toBe(hechos);
    paso.value.soltar();
    // Cerrado el show quedan un rato, para el premio que sigue, y después se van.
    expect(moldesGuardados()).toBe(hechos);
    cerrar(soltar);
    expect(moldesGuardados()).toBe(0);
  });

  it("con otra lista deja la de antes, y al empezar el show no sigue por atrás", async () => {
    adelantarRuleta(LISTA, "media");
    adelantarRuleta(LISTA.slice(0, 2), "media");
    const dos = await quieto();
    cerrar(usarLoAdelantado());
    expect(moldesGuardados()).toBe(0);
    adelantarRuleta(LISTA, "media");
    const soltar = usarLoAdelantado();
    expect(await quieto()).toBe(0);
    // Para el premio que sigue, la misma lista se vuelve a pedir y ahí sí se termina.
    adelantarRuleta(LISTA, "media");
    expect(await quieto()).toBeGreaterThan(dos);
    soltar();
    cerrar(usarLoAdelantado());
    expect(moldesGuardados()).toBe(0);
  });

  it("empieza por el detalle que no puede faltar, y el equipo justo no moldea de más", () => {
    expect(detallesDeAntes(12, "alta")).toEqual(["lejos", "cerca"]);
    expect(detallesDeAntes(60, "alta")).toEqual(["muylejos", "lejos"]);
    for (const nivel of ["baja", "minima"] as const) expect(detallesDeAntes(12, nivel)).toEqual(["muylejos"]);
  });
});
