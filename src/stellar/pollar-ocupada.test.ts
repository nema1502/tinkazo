// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La marca de una pestaña ocupada con la cuenta del proveedor (#655): Salir en otra pestaña la mira antes de borrar nada, y espera a
 * que se vaya. Reloj falso: nada espera tiempo de verdad.
 */

type Modulo = typeof import("./pollar-ocupada");

let m: Modulo;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  localStorage.clear();
  m = await import("./pollar-ocupada");
});

afterEach(() => {
  m.soltarLaMarca();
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

  it("lleva 15 minutos en reposo solo si nadie usó la cuenta en ese rato: sortear, pagar o sellar otra vez lo empieza de nuevo", () => {
    let usando = false;
    let sellada = true;
    m.mirarSiEstaOcupada(() => usando);
    m.mirarSiEstaOcupada(() => sellada, true);
    m.latirLaMarca();
    vi.advanceTimersByTime(m.TOPE_DEL_REPOSO_MS - 1);
    expect(m.enReposoHaceMucho()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(m.enReposoHaceMucho()).toBe(true);
    // Se tocó Sortear: en ese mismo instante ya no, aunque la marca no se haya renovado.
    usando = true;
    expect(m.enReposoHaceMucho()).toBe(false);
    usando = false;
    vi.advanceTimersByTime(m.TOPE_DEL_REPOSO_MS - 1);
    m.latirLaMarca();
    expect(m.enReposoHaceMucho()).toBe(false);
    // Sin ninguna lista sellada no hay nada en reposo.
    sellada = false;
    vi.advanceTimersByTime(m.TOPE_DEL_REPOSO_MS);
    expect(m.enReposoHaceMucho()).toBe(false);
  });

  it("la marca de otra pestaña vale hasta 90 segundos sin renovar, y después se borra", () => {
    deOtra(m.VENCE_MS - 1);
    expect(m.otraPestanaOcupada()).toBe(true);
    deOtra(m.VENCE_MS + 1);
    expect(m.otraPestanaOcupada()).toBe(false);
    expect(localStorage.getItem(`${m.MARCA_OCUPADA}otra`)).toBeNull();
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
});
