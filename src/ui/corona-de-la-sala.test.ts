// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { network } from "../stellar/config";
import { rutaDe } from "../enlace-corto";
import { CUPO_HASTA_MS, MARCAR_HASTA_MS, PAUSAS_DE_LA_CORONA_MS, marcarLaCorona, seguirLosLugares, seguirMarcando } from "./corona-de-la-sala";
import { ESCRITURAS_POR_ENLACE, anotarQrMostrado, delSello, olvidarEspectadores } from "./espectadores-de-la-sala";
import { datosDelEnlace, enlaceEspectador, type DatosEspectador } from "./espectador-enlace";

/**
 * Con la billetera propia, la sala graba recién con el toque de Guardar el sorteo, después del anuncio (issue 573). Los
 * celulares que miran retienen su final hasta ver lo grabado: la sala, cuando ya mostró quién gana, lo marca en su enlace
 * (`f: 1`) para que no se queden esperando sin tope ese toque. Sin red: leer y reescribir el enlace son de mentira.
 */

const CONTRATO_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const SELLO = { raffleId: 42n };
const DATOS: DatosEspectador = { r: 1_000_000, g: "race", p: "normal", w: 1, z: "Una polera", n: ["Ana", "Beto", "Cami"], net: "testnet", k: CONTRATO_PRUEBA, i: "42", h: 1 };
const ENLACE = { id: "Ab12Cd34", clave: "k".repeat(22), permiso: "p", cambia: true, version: '"1"', largo: 512, n: 1 };
const ruta = (d: DatosEspectador): string => rutaDe(enlaceEspectador(d, "https://tinkazo.app")) ?? "";

beforeEach(() => {
  localStorage.clear();
  olvidarEspectadores();
});

describe("el enlace del espectador lleva la marca de que la sala ya coronó", () => {
  it("con f: 1 se lee; con otro valor el enlace no se abre", () => {
    expect(datosDelEnlace(ruta({ ...DATOS, f: 1 }).slice(1))?.f).toBe(1);
    expect(datosDelEnlace(ruta(DATOS).slice(1))?.f).toBeUndefined();
    expect(datosDelEnlace(ruta({ ...DATOS, f: 2 as never }).slice(1))).toBeNull();
  });
});

describe("la sala marca sus enlaces cuando ya mostró quién gana", () => {
  it("reescribe cada enlace que puede cambiar con lo que dice ahora más la marca, con su versión, y anota la nueva", async () => {
    expect(network.contractId).toBeTruthy();
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, id: "Zz99Yy88", cambia: false });
    // La sala cambió el juego con el QR a la vista: el enlace dice el trompo, y eso se conserva.
    const releer = vi.fn(async () => ({ ruta: ruta({ ...DATOS, g: "trompo" }), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: true as const, version: '"3"', n: 3, largo: 512 }));
    expect(await marcarLaCorona(SELLO, { releer, actualizar })).toBe(1);
    expect(releer).toHaveBeenCalledTimes(1);
    expect(actualizar).toHaveBeenCalledTimes(1);
    const [c, enlace] = actualizar.mock.calls[0] as unknown as [{ id: string; borrar: string; version: string; n: number }, string];
    expect(c).toMatchObject({ id: ENLACE.id, borrar: ENLACE.permiso, version: '"2"', n: 2 });
    const nuevos = datosDelEnlace(new URL(enlace).hash);
    expect(nuevos?.f).toBe(1);
    expect(nuevos?.g).toBe("trompo");
    expect(nuevos?.n).toEqual(DATOS.n);
    expect(delSello(SELLO)?.enlaces.find((e) => e.id === ENLACE.id)).toMatchObject({ version: '"3"', n: 3 });
  });

  it("si ya tiene la marca no lo reescribe, y si otro lo cambió en el medio lo vuelve a leer y prueba otra vez", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const yaMarcado = vi.fn(async () => ({ ruta: ruta({ ...DATOS, f: 1 }), n: 2, version: '"2"', cambia: true }));
    const nunca = vi.fn();
    expect(await marcarLaCorona(SELLO, { releer: yaMarcado, actualizar: nunca as never })).toBe(1);
    expect(nunca).not.toHaveBeenCalled();
    const releer = vi.fn(async () => ({ ruta: ruta(DATOS), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, motivo: "version" })
      .mockResolvedValueOnce({ ok: true, version: '"4"', n: 3, largo: 512 });
    expect(await marcarLaCorona(SELLO, { releer, actualizar })).toBe(1);
    expect(releer).toHaveBeenCalledTimes(2);
  });

  it("sin enlaces que puedan cambiar, o sin red, no marca nada y no lanza", async () => {
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, cambia: false });
    const releer = vi.fn(async () => null);
    expect(await marcarLaCorona(SELLO, { releer })).toBe(0);
    expect(releer).not.toHaveBeenCalled();
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, id: "Qq11Ww22" });
    const caido = vi.fn(async () => {
      throw new Error("sin red");
    });
    expect(await marcarLaCorona(SELLO, { releer: caido })).toBe(0);
  });
});

describe("con los premios de a uno, la sala escribe cuántos lugares ya mostró (issue 627)", () => {
  const TRES: DatosEspectador = { ...DATOS, w: 3 };

  it("escribe los lugares con la marca, y un enlace que ya dice esos lugares o más no se reescribe", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    // Ya tenía la marca de la corona del primer lugar: igual falta el segundo.
    const releer = vi.fn(async () => ({ ruta: ruta({ ...TRES, f: 1 }), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: true as const, version: '"3"', n: 3, largo: 512 }));
    expect(await marcarLaCorona(SELLO, { releer, actualizar, lugares: 2 })).toBe(1);
    const [, enlace] = actualizar.mock.calls[0] as unknown as [unknown, string];
    expect(datosDelEnlace(new URL(enlace).hash)).toMatchObject({ f: 1, l: 2, w: 3 });
    const yaDice = vi.fn(async () => ({ ruta: ruta({ ...TRES, f: 1, l: 3 }), n: 3, version: '"3"', cambia: true }));
    const nunca = vi.fn();
    expect(await marcarLaCorona(SELLO, { releer: yaDice, actualizar: nunca as never, lugares: 2 })).toBe(1);
    expect(nunca).not.toHaveBeenCalled();
  });

  it("si los que faltaban salieron juntos, también escribe desde cuándo, para que el celular los repita igual", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const releer = vi.fn(async () => ({ ruta: ruta({ ...TRES, f: 1, l: 1 }), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: true as const, version: '"3"', n: 3, largo: 512 }));
    expect(await marcarLaCorona(SELLO, { releer, actualizar, lugares: 3, juntosDesde: 1 })).toBe(1);
    const [, enlace] = actualizar.mock.calls[0] as unknown as [unknown, string];
    expect(datosDelEnlace(new URL(enlace).hash)).toMatchObject({ f: 1, l: 3, y: 1 });
  });

  it("con muchos premios, la última escritura que deja el servicio queda para el último lugar", async () => {
    // Con dos escrituras que le quedan, el lugar del medio se escribe.
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, n: ESCRITURAS_POR_ENLACE - 1 });
    const conDos = vi.fn(async () => ({ ruta: ruta({ ...TRES, f: 1 }), n: ESCRITURAS_POR_ENLACE - 1, version: '"8"', cambia: true }));
    const escribe = vi.fn(async () => ({ ok: true as const, version: '"9"', n: ESCRITURAS_POR_ENLACE, largo: 512 }));
    expect(await marcarLaCorona(SELLO, { releer: conDos, actualizar: escribe, lugares: 2 })).toBe(1);
    expect(escribe).toHaveBeenCalledTimes(1);
    // Con una sola, el del medio no se escribe y el último sí: con él, el celular muestra todos.
    const conUna = vi.fn(async () => ({ ruta: ruta({ ...TRES, f: 1 }), n: ESCRITURAS_POR_ENLACE, version: '"9"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: true as const, version: '"10"', n: ESCRITURAS_POR_ENLACE + 1, largo: 512 }));
    expect(await marcarLaCorona(SELLO, { releer: conUna, actualizar, lugares: 2 })).toBe(0);
    expect(actualizar).not.toHaveBeenCalled();
    expect(await marcarLaCorona(SELLO, { releer: conUna, actualizar, lugares: 3 })).toBe(1);
    expect(actualizar).toHaveBeenCalledTimes(1);
    const [, enlace] = actualizar.mock.calls[0] as unknown as [unknown, string];
    expect(datosDelEnlace(new URL(enlace).hash)?.l).toBe(3);
  });

  // Una sala con la página de antes armó el enlace en la versión 1 y se recargó con la de hoy en medio del sorteo: los
  // celulares con la página de antes que ya lo abrieron solo leen esa versión, y tienen que seguir recibiendo los lugares
  // y la marca (issue #641).
  it("un enlace que nació en la versión 1 se reescribe en la 1, también con premios distintos", async () => {
    const DISTINTOS: DatosEspectador = { ...TRES, z: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro" };
    const aB64url = (s: string): string =>
      btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const version = (enlace: string): unknown => {
      const b64 = (new URL(enlace).hash.split("=")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
      const bin = atob(b64);
      return (JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as { v?: unknown }).v;
    };
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const deAntes = vi.fn(async () => ({ ruta: `/#espectador=${aB64url(JSON.stringify({ v: 1, ...DISTINTOS, l: 1 }))}`, n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: true as const, version: '"3"', n: 3, largo: 512 }));
    expect(await marcarLaCorona(SELLO, { releer: deAntes, actualizar, lugares: 2 })).toBe(1);
    const [, enlace] = actualizar.mock.calls[0] as unknown as [unknown, string];
    expect(version(enlace)).toBe(1);
    expect(datosDelEnlace(new URL(enlace).hash)).toMatchObject({ f: 1, l: 2, w: 3 });
    // Uno que nació en la versión 2 sigue en la 2 mientras falten lugares.
    localStorage.clear();
    olvidarEspectadores();
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const deHoy = vi.fn(async () => ({ ruta: ruta({ ...DISTINTOS, l: 1 }), n: 2, version: '"2"', cambia: true }));
    const otra = vi.fn(async () => ({ ok: true as const, version: '"3"', n: 3, largo: 512 }));
    expect(await marcarLaCorona(SELLO, { releer: deHoy, actualizar: otra, lugares: 2 })).toBe(1);
    const [, nuevo] = otra.mock.calls[0] as unknown as [unknown, string];
    expect(version(nuevo)).toBe(2);
  });

  it("el seguimiento de un lugar deja de probar cuando la sala ya mandó escribir el siguiente", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const delSegundo = vi.fn(async () => null);
    const delTercero = vi.fn(async () => null);
    let t = 0;
    const otros: Promise<void>[] = [];
    const segundo = seguirLosLugares(SELLO, 2, {
      releer: delSegundo,
      ahora: () => t,
      dormir: async (ms) => {
        t += ms;
        // Mientras el segundo lugar espera su pausa, la sala ya mostró el tercero.
        if (!otros.length) otros.push(seguirLosLugares(SELLO, 3, { releer: delTercero, ahora: () => t, dormir: async (m) => void (t += m) }).listo);
      },
    });
    await segundo.listo;
    await Promise.all(otros);
    // El del segundo lugar probó una tanda (dos lecturas del enlace) y no siguió: el del tercero lo incluye.
    expect(delSegundo).toHaveBeenCalledTimes(2);
    expect(delTercero.mock.calls.length).toBeGreaterThan(2);
    aviso.mockRestore();
  });
});

describe("si una tanda no alcanza, la sala vuelve a probar mientras no se guarde", () => {
  /** Un reloj de mentira: dormir solo lo adelanta. */
  const reloj = () => {
    let t = 0;
    const pausas: number[] = [];
    return { ahora: () => t, dormir: async (ms: number) => void (pausas.push(ms), (t += ms)), pausas };
  };

  it("un enlace que no salió en la primera tanda se vuelve a probar con pausas que crecen, y el marcado no se relee", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, id: "Zz99Yy88" });
    const r = reloj();
    const releer = vi.fn(async () => ({ ruta: ruta(DATOS), n: 2, version: '"2"', cambia: true }));
    // El segundo enlace falla dos tandas (la red no dejó) y sale en la tercera.
    let fallos = 0;
    const actualizar = vi.fn(async (c: { id: string }) => {
      if (c.id === "Zz99Yy88" && fallos++ < 4) return null as never;
      return { ok: true as const, version: '"3"', n: 3, largo: 512 };
    });
    const s = seguirMarcando(SELLO, { releer, actualizar, seguir: () => true, ...r });
    await s.listo;
    expect(s.todos()).toBe(true);
    expect(r.pausas).toEqual(PAUSAS_DE_LA_CORONA_MS.slice(0, 2));
    expect(actualizar.mock.calls.filter(([c]) => (c as { id: string }).id === ENLACE.id)).toHaveLength(1);
  });

  it("deja de probar cuando el sorteo quedó guardado, y no pasa del tope", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const caido = vi.fn(async () => null);
    let guardado = false;
    const r = reloj();
    const s = seguirMarcando(SELLO, { releer: caido, seguir: () => !guardado, ...r, dormir: async (ms) => {
      await r.dormir(ms);
      if (r.pausas.length === 3) guardado = true;
    } });
    await s.listo;
    expect(r.pausas).toHaveLength(3);
    const r2 = reloj();
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s2 = seguirMarcando(SELLO, { releer: caido, seguir: () => true, ...r2 });
    await s2.listo;
    expect(s2.todos()).toBe(false);
    expect(r2.ahora()).toBeLessThanOrEqual(MARCAR_HASTA_MS);
    expect(r2.pausas.length).toBeGreaterThan(5);
    // Lo que quedó sin marcar queda anotado.
    expect(aviso).toHaveBeenCalledTimes(1);
    aviso.mockRestore();
  });

  it("si el servicio dice que ya no deja más cambios, no se vuelve a probar: solo gastaría pedidos", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const r = reloj();
    const releer = vi.fn(async () => ({ ruta: ruta(DATOS), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: false as const, motivo: "tope" as const }));
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s = seguirMarcando(SELLO, { releer, actualizar: actualizar as never, seguir: () => true, ...r });
    await s.listo;
    expect(r.pausas).toEqual([]);
    expect(actualizar).toHaveBeenCalledTimes(1);
    aviso.mockRestore();
  });

  it("un tope de pedidos por hora pasa: la sala sigue probando con pausas y el último lugar sale (issue #632)", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const r = reloj();
    const releer = vi.fn(async () => ({ ruta: ruta({ ...DATOS, w: 3 }), n: 2, version: '"2"', cambia: true }));
    // El servicio dice que no hasta que pasa la hora: más que el tope de siempre.
    const actualizar = vi.fn(async () => (r.ahora() < 50 * 60_000 ? { ok: false as const, motivo: "cupo" as const } : { ok: true as const, version: '"3"', n: 3, largo: 512 }));
    const s = seguirLosLugares(SELLO, 3, { releer, actualizar: actualizar as never, ...r });
    await s.listo;
    expect(s.todos()).toBe(true);
    expect(r.ahora()).toBeGreaterThan(MARCAR_HASTA_MS);
    // En cada vuelta, un solo pedido: insistir en el acto no sirve de nada.
    expect(actualizar).toHaveBeenCalledTimes(r.pausas.length + 1);
  });

  it("si los últimos salieron juntos, lo escribe con los lugares: Ver de nuevo del celular los repite juntos", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const escrito: string[] = [];
    const releer = vi.fn(async () => ({ ruta: ruta({ ...DATOS, w: 3, l: 1, f: 1 }), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async (_e: unknown, enlace: string) => (escrito.push(enlace), { ok: true as const, version: '"3"', n: 3, largo: 512 }));
    await seguirLosLugares(SELLO, 3, { releer, actualizar: actualizar as never, juntosDesde: 1, ...reloj() }).listo;
    expect(datosDelEnlace(new URL(escrito[0] as string).hash)).toMatchObject({ l: 3, y: 1 });
  });

  it("si la hora no alcanza, deja de probar y lo anota (issue #632)", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    const r = reloj();
    const releer = vi.fn(async () => ({ ruta: ruta(DATOS), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: false as const, motivo: "cupo" as const }));
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s = seguirMarcando(SELLO, { releer, actualizar: actualizar as never, seguir: () => true, ...r });
    await s.listo;
    expect(r.ahora()).toBeGreaterThan(MARCAR_HASTA_MS);
    expect(r.ahora()).toBeLessThanOrEqual(CUPO_HASTA_MS);
    expect(aviso).toHaveBeenCalledTimes(1);
    aviso.mockRestore();
  });

  it("el QR de quien llega tarde no cuenta para la corona, y los lugares nuevos sí se le escriben (issue #632)", async () => {
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, desde: Date.now(), f: 1 });
    const releer = vi.fn(async () => ({ ruta: ruta({ ...DATOS, w: 3, f: 1, l: 1 }), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: true as const, version: '"3"', n: 3, largo: 512 }));
    const r = reloj();
    await seguirMarcando(SELLO, { releer, actualizar, seguir: () => true, ...r }).listo;
    expect(releer).not.toHaveBeenCalled();
    const s = seguirLosLugares(SELLO, 2, { releer, actualizar, ...r });
    await s.listo;
    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(s.todos()).toBe(true);
  });

  it("un enlace que nació con la marca de la sala ya cuenta como marcado sin volver a leerlo (issue 621)", async () => {
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, f: 1 });
    const releer = vi.fn(async () => null);
    const s = seguirMarcando(SELLO, { releer, seguir: () => true, ahora: () => 0, dormir: async () => undefined });
    expect(s.todos()).toBe(true);
    await s.listo;
    expect(releer).not.toHaveBeenCalled();
  });

  it("con lugares por mostrar, un enlace con la marca igual se relee y no cuenta hasta tener esos lugares", async () => {
    const TRES: DatosEspectador = { ...DATOS, w: 3 };
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, f: 1 });
    let resolver: (v: { ruta: string; n: number; version: string; cambia: boolean }) => void = () => undefined;
    const releer = vi.fn(() => new Promise<{ ruta: string; n: number; version: string; cambia: boolean }>((r) => (resolver = r)));
    const actualizar = vi.fn(async () => ({ ok: true as const, version: '"3"', n: 3, largo: 512 }));
    const s = seguirMarcando(SELLO, {
      releer,
      actualizar: actualizar as never,
      seguir: () => true,
      lugares: 2,
      ahora: () => 0,
      dormir: async () => undefined,
    });
    expect(s.todos()).toBe(false);
    await Promise.resolve();
    expect(releer).toHaveBeenCalledTimes(1);
    resolver({ ruta: ruta({ ...TRES, f: 1, l: 2 }), n: 2, version: '"2"', cambia: true });
    expect(s.todos()).toBe(false);
    await s.listo;
    expect(s.todos()).toBe(true);
  });

  it("un enlace que no se deja cambiar no se vuelve a probar, y la sala sabe que no todos se enteraron", async () => {
    anotarQrMostrado(SELLO, "race", "normal", ENLACE);
    anotarQrMostrado(SELLO, "race", "normal", { ...ENLACE, id: "Zz99Yy88", cambia: false });
    const r = reloj();
    const releer = vi.fn(async () => ({ ruta: ruta(DATOS), n: 2, version: '"2"', cambia: true }));
    const actualizar = vi.fn(async () => ({ ok: false as const, motivo: "no-cambia" as const }));
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s = seguirMarcando(SELLO, { releer, actualizar: actualizar as never, seguir: () => true, ...r });
    await s.listo;
    expect(r.pausas).toEqual([]);
    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(s.todos()).toBe(false);
    aviso.mockRestore();
  });
});
