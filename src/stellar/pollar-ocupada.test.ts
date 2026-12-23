// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La marca de una pestaña ocupada con la cuenta del proveedor (#655): Salir en otra pestaña la mira antes de borrar nada, y espera a
 * que se vaya. Reloj falso: nada espera tiempo de verdad.
 */

type Modulo = typeof import("./pollar-ocupada");

let m: Modulo;

/** Lo que cada módulo deja oyendo: se saca al terminar, así el de una prueba anterior no escribe su marca en la siguiente. */
const oyentes: Array<() => void> = [];

beforeEach(async () => {
  for (const donde of [globalThis, document] as EventTarget[]) {
    const agregar = donde.addEventListener.bind(donde);
    vi.spyOn(donde, "addEventListener").mockImplementation((tipo, oyente, opciones) => {
      oyentes.push(() => donde.removeEventListener(tipo, oyente, opciones));
      agregar(tipo, oyente, opciones);
    });
  }
  vi.useFakeTimers();
  vi.resetModules();
  localStorage.clear();
  m = await import("./pollar-ocupada");
});

afterEach(() => {
  m.soltarLaMarca();
  for (const sacar of oyentes.splice(0)) sacar();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** La marca de otra pestaña, escrita hace `hace` milisegundos. */
const deOtra = (hace = 0, nombre = "otra"): void => localStorage.setItem(m.MARCA_OCUPADA + nombre, String(Date.now() - hace));

describe("la marca de una pestaña ocupada", () => {
  it("una pestaña ocupada deja su marca y la renueva cada 30 segundos mientras dure", () => {
    let ocupada = true;
    m.mirarSiEstaOcupada(() => ocupada);
    m.latirLaMarca();
    const claves = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith(m.MARCA_OCUPADA));
    expect(claves()).toHaveLength(1);
    const primera = Number(localStorage.getItem(claves()[0]!));
    vi.advanceTimersByTime(m.LATIDO_MS);
    expect(Number(localStorage.getItem(claves()[0]!))).toBeGreaterThan(primera);
    ocupada = false;
    vi.advanceTimersByTime(m.LATIDO_MS);
    expect(claves()).toHaveLength(0);
  });

  it("la marca propia no cuenta como de otra pestaña", () => {
    m.mirarSiEstaOcupada(() => true);
    m.latirLaMarca();
    expect(m.otraPestanaOcupada()).toBe(false);
  });

  it("la marca dice si la pestaña está usando la cuenta o solo espera con ella", () => {
    let usando = false;
    m.mirarSiEstaOcupada(() => usando);
    m.mirarSiEstaOcupada(() => true, true);
    m.latirLaMarca();
    const valor = (): string => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(m.MARCA_OCUPADA)) ?? "") ?? "";
    expect(valor().startsWith(m.EN_REPOSO)).toBe(true);
    usando = true;
    m.latirLaMarca();
    expect(valor().startsWith(m.EN_REPOSO)).toBe(false);
  });

  it("la de otra pestaña que solo espera con la cuenta no cuenta como usándola, y vence igual", () => {
    localStorage.setItem(`${m.MARCA_OCUPADA}otra`, m.EN_REPOSO + String(Date.now()));
    expect(m.otraPestanaOcupada()).toBe(true);
    expect(m.otraPestanaOcupada(Date.now(), true)).toBe(false);
    deOtra(0, "tercera");
    expect(m.otraPestanaOcupada(Date.now(), true)).toBe(true);
    localStorage.removeItem(`${m.MARCA_OCUPADA}tercera`);
    expect(m.otraPestanaOcupada(Date.now() + m.VENCE_MS + 1)).toBe(false);
    expect(localStorage.getItem(`${m.MARCA_OCUPADA}otra`)).toBeNull();
  });

  it("la que conserva la cuenta aparte de lo guardado, aunque esté sorteando, no cuenta como ocupada: dice qué sesión conserva", () => {
    localStorage.setItem(`${m.MARCA_OCUPADA}otra`, `${m.APARTE}${Date.now()}:de-ana`);
    expect(m.otraPestanaOcupada()).toBe(false);
    expect(m.otraPestanaOcupada(Date.now(), true)).toBe(false);
    expect(m.otraLaConservaAparte("de-ana")).toBe(true);
    expect(m.otraLaConservaAparte("de-beto")).toBe(false);
    expect(m.otraPestanaConLaCuenta()).toBe(true);
    // Si se cierra sin avisar, vence como las demás.
    expect(m.otraLaConservaAparte("de-ana", Date.now() + m.VENCE_MS + 1)).toBe(false);
    expect(m.otraPestanaConLaCuenta()).toBe(false);
  });

  it("alguien entrando en otra pestaña no la hace ocupada, pero se sabe", () => {
    localStorage.setItem(`${m.MARCA_OCUPADA}otra`, m.ENTRANDO + String(Date.now()));
    expect(m.otraPestanaOcupada()).toBe(false);
    expect(m.otraPestanaConLaCuenta()).toBe(true);
  });

  it("la marca de esta pestaña dice si alguien está entrando y si conserva la cuenta aparte, y se renueva igual", () => {
    let ocupada = false;
    let entrando = true;
    let aparte: string | null = null;
    m.mirarSiEstaOcupada(() => ocupada);
    m.mirarLaCuentaDeLaMarca(() => aparte, () => entrando);
    const valor = (): string | null => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(m.MARCA_OCUPADA)) ?? "");
    m.latirLaMarca();
    vi.advanceTimersByTime(m.LATIDO_MS);
    expect(valor()).toBe(m.ENTRANDO + String(Date.now()));
    entrando = false;
    ocupada = true;
    aparte = "de-ana";
    vi.advanceTimersByTime(m.LATIDO_MS);
    expect(valor()).toBe(`${m.APARTE}${Date.now()}:de-ana`);
    // Terminó el sorteo y el resultado sigue en pantalla: la tiene hasta que la suelta, y la marca lo sigue diciendo.
    ocupada = false;
    vi.advanceTimersByTime(m.LATIDO_MS);
    expect(valor()).toBe(`${m.APARTE}${Date.now()}:de-ana`);
    aparte = null;
    m.actualizarLaMarca();
    expect(valor()).toBeNull();
  });

  it.each([
    ["contesta", (r: () => void) => r()],
    ["falla", (_r: () => void, no: () => void) => no()],
  ])("mientras le avisa al proveedor que cierre la que soltó, la marca sigue aunque el latido la vuelva a escribir, hasta que %s", async (_que, fin) => {
    let ocupada = false;
    m.mirarSiEstaOcupada(() => ocupada);
    const valor = (): string | null => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(m.MARCA_OCUPADA)) ?? "");
    let termina: () => void = () => undefined;
    const aviso = new Promise<void>((si, no) => (termina = () => fin(si, () => no(new Error("sin red")))));
    m.marcarMientrasSeAvisa("de-ana", aviso);
    m.latirLaMarca();
    vi.advanceTimersByTime(m.LATIDO_MS);
    window.dispatchEvent(new Event("pageshow"));
    expect(valor()).toBe(`${m.APARTE}${Date.now()}:de-ana`);
    // Quien entró después ya sortea: nadie puede tomar esta pestaña por una que no usa la cuenta.
    ocupada = true;
    m.latirLaMarca();
    expect(valor()).toBe(String(Date.now()));
    ocupada = false;
    m.latirLaMarca();
    expect(valor()).toBe(`${m.APARTE}${Date.now()}:de-ana`);
    termina();
    await aviso.catch(() => undefined);
    await Promise.resolve();
    expect(valor()).toBeNull();
  });

  it("la marca de otra pestaña vale hasta 90 segundos sin renovar, y después se borra", () => {
    deOtra(m.VENCE_MS - 1);
    expect(m.otraPestanaOcupada()).toBe(true);
    deOtra(m.VENCE_MS + 1);
    expect(m.otraPestanaOcupada()).toBe(false);
    expect(localStorage.getItem(`${m.MARCA_OCUPADA}otra`)).toBeNull();
  });

  it("una marca con una hora que todavía no llegó, porque el reloj de la compu se atrasó, no vale sin tope (#718)", () => {
    const otra = `${m.MARCA_OCUPADA}otra`;
    localStorage.setItem(otra, String(Date.now() + m.GRACIA_CONGELADA_MS));
    expect(m.otraPestanaOcupada()).toBe(true);
    localStorage.setItem(otra, String(Date.now() + 60 * 60_000));
    expect(m.otraPestanaOcupada()).toBe(false);
    expect(localStorage.getItem(otra)).toBeNull();
  });

  it("cuando deja de estar ocupada avisa a quien espera, una vez por cada vez que termina", () => {
    let ocupada = true;
    let avisos = 0;
    m.mirarSiEstaOcupada(() => ocupada);
    const dejar = m.alQuedarLibre(() => avisos++);
    m.latirLaMarca();
    m.latirLaMarca();
    expect(avisos).toBe(0);
    ocupada = false;
    m.latirLaMarca();
    expect(avisos).toBe(1);
    // Ya estaba libre: otro latido no vuelve a avisar.
    m.latirLaMarca();
    expect(avisos).toBe(1);
    ocupada = true;
    m.latirLaMarca();
    dejar();
    ocupada = false;
    m.latirLaMarca();
    expect(avisos).toBe(1);
  });

  it("también avisa cuando termina sola, en el latido siguiente", () => {
    let ocupada = true;
    let avisos = 0;
    m.mirarSiEstaOcupada(() => ocupada);
    m.alQuedarLibre(() => avisos++);
    m.latirLaMarca();
    ocupada = false;
    vi.advanceTimersByTime(m.LATIDO_MS);
    expect(avisos).toBe(1);
    expect(Object.keys(localStorage).filter((k) => k.startsWith(m.MARCA_OCUPADA))).toHaveLength(0);
  });

  /** La marca de esta pestaña como la ve otra: con otro nombre, porque la propia no cuenta. */
  const vistaDesdeOtra = (): void => {
    const mia = Object.keys(localStorage).find((k) => k.startsWith(m.MARCA_OCUPADA));
    const valor = mia ? localStorage.getItem(mia) : null;
    localStorage.clear();
    if (valor !== null) localStorage.setItem(`${m.MARCA_OCUPADA}otra`, valor);
  };

  it("si el navegador la congela, su marca vale 10 minutos y no 90 segundos, y no pasa los 15 de Salir (#718)", () => {
    m.mirarSiEstaOcupada(() => true, true);
    m.latirLaMarca();
    document.dispatchEvent(new Event("freeze"));
    // Dormida: su reloj no corre más.
    vi.clearAllTimers();
    vistaDesdeOtra();
    vi.setSystemTime(Date.now() + m.GRACIA_CONGELADA_MS - 1);
    expect(m.otraPestanaOcupada()).toBe(true);
    vi.setSystemTime(Date.now() + 2);
    expect(m.otraPestanaOcupada()).toBe(false);
    // El navegador congela a los cinco minutos: con la gracia, no pasa lo que promete el aviso.
    expect(m.GRACIA_CONGELADA_MS + 5 * 60_000).toBeLessThanOrEqual(m.TOPE_DE_LA_ESPERA_MS);
  });

  it.each([
    ["al despertar", () => document.dispatchEvent(new Event("resume"))],
    ["al volver a la pestaña", () => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))],
  ])("renueva su marca %s, sin esperar al latido (#718)", (_cuando, vuelve) => {
    m.mirarSiEstaOcupada(() => true, true);
    m.latirLaMarca();
    // Dormida cinco minutos: el reloj no corrió, y otra pestaña ya le borró la marca vencida.
    vi.clearAllTimers();
    localStorage.clear();
    vi.setSystemTime(Date.now() + 5 * 60_000);
    vuelve();
    const mia = Object.keys(localStorage).find((k) => k.startsWith(m.MARCA_OCUPADA)) ?? "";
    expect(localStorage.getItem(mia)).toBe(m.EN_REPOSO + String(Date.now()));
  });

  it("una página que ya se fue no vuelve a dejar su marca, aunque el navegador la esconda y la congele después (#718)", () => {
    m.mirarSiEstaOcupada(() => true);
    m.latirLaMarca();
    const marcas = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith(m.MARCA_OCUPADA));
    window.dispatchEvent(new Event("pagehide"));
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    document.dispatchEvent(new Event("freeze"));
    document.dispatchEvent(new Event("resume"));
    expect(marcas()).toEqual([]);
    // Vuelve con Atrás: sigue ocupada, y lo dice.
    window.dispatchEvent(new Event("pageshow"));
    expect(marcas()).toHaveLength(1);
  });
});
