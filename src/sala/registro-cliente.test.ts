import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CARACTERES_EQUIPO, MAX_CUERPO_EQUIPO } from "../../workers/sala/src/logica";
import { Keypair } from "@stellar/stellar-sdk";
import { PLAZO_DE_LA_SALA_MS } from "../con-espera";
import { anotarEquipoEnSala, leerEstadoDeEquipo, leerPublico } from "./equipos";

/**
 * El pedido de anotar un equipo, visto desde el cliente (`src/sala/equipos.ts`): cuando la página sabe que corrige
 * (llevó la cuenta anterior, issue #119) lo dice en el cuerpo; standalone, no manda nada. Y el motivo nuevo
 * «cupón» (cupón ya entregado, no se cambia la cuenta) llega al celular con su texto claro.
 */

/** Un `fetch` de mentira que contesta `estado` con `cuerpo` y deja ver el cuerpo que el cliente mandó. */
const con = (estado: number, respuesta: unknown, captura?: (cuerpo: string) => void) => ({
  fetch: (async (_url: string | URL, init?: RequestInit) => {
    captura?.(String(init?.body ?? ""));
    return new Response(JSON.stringify(respuesta), { status: estado });
  }) as never,
});

const G1 = `G${"A".repeat(55)}`;
const G2 = `G${"B".repeat(55)}`;

describe("la corrección viaja en el cuerpo del alta", () => {
  it("sin corrección (alta de siempre) el cuerpo no lleva cuenta anterior", async () => {
    let cuerpo = "";
    expect(await anotarEquipoEnSala("https://s.test", "AbCd1234", G1, "CIFRADO", "L".repeat(22), con(201, { n: 1, estado: "solicitud" }, (x) => (cuerpo = x)))).toMatchObject({ ok: true });
    expect(JSON.parse(cuerpo).correccion).toBeUndefined();
  });

  it("con la cuenta anterior, el cuerpo la lleva como corrección", async () => {
    let cuerpo = "";
    expect(await anotarEquipoEnSala("https://s.test", "AbCd1234", G2, "CIFRADO", "L".repeat(22), con(201, { n: 1, estado: "solicitud" }, (x) => (cuerpo = x)), G1)).toMatchObject({ ok: true });
    expect(JSON.parse(cuerpo)).toMatchObject({ cuenta: G2, correccion: G1 });
  });
});

describe("el sitio y la sala se pueden desplegar en cualquier orden", () => {
  it("sin corrección el cuerpo es exactamente el de siempre: la sala nueva atiende a la página de hoy", async () => {
    let cuerpo = "";
    await anotarEquipoEnSala("https://s.test", "AbCd1234", G1, "CIFRADO", "L".repeat(22), con(201, { n: 1, estado: "solicitud" }, (x) => (cuerpo = x)));
    expect(Object.keys(JSON.parse(cuerpo)).sort()).toEqual(["cuenta", "d", "llave"]);
  });

  it("con corrección, el equipo más grande sigue entrando en el tope de la sala de hoy, que no conoce el campo nuevo", async () => {
    let cuerpo = "";
    const d = "A".repeat(MAX_CARACTERES_EQUIPO);
    await anotarEquipoEnSala("https://s.test", "AbCd1234", G2, d, "L".repeat(64), con(201, { n: 1, estado: "solicitud" }, (x) => (cuerpo = x)), G1);
    expect(Object.keys(JSON.parse(cuerpo)).sort()).toEqual(["correccion", "cuenta", "d", "llave"]);
    expect(new TextEncoder().encode(cuerpo).length).toBeLessThanOrEqual(MAX_CUERPO_EQUIPO);
  });
});

describe("el motivo nuevo «cupon» y los que ya había", () => {
  it("409 con «cupon»: el cupón ya está entregado y la cuenta no se cambia", async () => {
    expect(await anotarEquipoEnSala("s", "i", G2, "d", "L".repeat(22), con(409, { error: "cupon" }))).toEqual({ ok: false, motivo: "cupon" });
  });
  it("los motivos de antes se mapean igual que siempre", async () => {
    expect(await anotarEquipoEnSala("s", "i", G1, "d", "L".repeat(22), con(409, { error: "ajena" }))).toEqual({ ok: false, motivo: "ajena" });
    expect(await anotarEquipoEnSala("s", "i", G1, "d", "L".repeat(22), con(409, { error: "sin-registro" }))).toEqual({ ok: false, motivo: "sin-registro" });
    expect(await anotarEquipoEnSala("s", "i", G1, "d", "L".repeat(22), con(429, { error: "llena" }))).toEqual({ ok: false, motivo: "llena" });
  });
});

/** Issue 575: un equipo sin cuenta pone la suya después, sin mandar los nombres otra vez. */
describe("poner la cuenta a un equipo anotado sin cuenta", () => {
  const P = `pendiente-${"a".repeat(22)}`;
  it("sin los nombres, el cuerpo lleva la cuenta, la llave y el nombre provisorio como corrección", async () => {
    let cuerpo = "";
    await anotarEquipoEnSala("https://s.test", "AbCd1234", G1, "", "L".repeat(22), con(201, { n: 1, estado: "aceptado" }, (x) => (cuerpo = x)), P);
    expect(JSON.parse(cuerpo)).toEqual({ cuenta: G1, llave: "L".repeat(22), correccion: P });
  });
  it("409 con «quitado»: quien organiza ya lo quitó", async () => {
    expect(await anotarEquipoEnSala("s", "i", G1, "", "L".repeat(22), con(409, { error: "quitado" }), P)).toEqual({ ok: false, motivo: "quitado" });
  });
  it("409 con «ocupada»: esa cuenta ya tiene otro equipo de este celular", async () => {
    expect(await anotarEquipoEnSala("s", "i", G1, "", "L".repeat(22), con(409, { error: "ocupada" }), P)).toEqual({ ok: false, motivo: "ocupada" });
  });
  it("por un nombre provisorio que ya tiene su cuenta, la sala dice cuál es, y el cliente la pasa solo si es una cuenta", async () => {
    const g = Keypair.random().publicKey();
    expect(await leerEstadoDeEquipo("s", "i", P, con(200, { n: 1, estado: "aceptado", cuenta: g }))).toEqual({ n: 1, estado: "aceptado", cuenta: g });
    expect(await leerEstadoDeEquipo("s", "i", P, con(200, { n: 1, estado: "aceptado", cuenta: "otra-cosa" }))).toEqual({ n: 1, estado: "aceptado" });
    expect(await anotarEquipoEnSala("s", "i", P, "d", "L".repeat(22), con(201, { n: 1, estado: "aceptado", cuenta: g }))).toEqual({ ok: true, n: 1, estado: "aceptado", cuenta: g });
    expect(await anotarEquipoEnSala("s", "i", P, "d", "L".repeat(22), con(201, { n: 1, estado: "aceptado" }))).toEqual({ ok: true, n: 1, estado: "aceptado" });
  });
  it("lo público dice si la sala acepta equipos sin cuenta, y una sala de antes no lo dice", async () => {
    const config = { modo: "cupon", evento: "feria", cuenta: G1 };
    expect(await leerPublico("s", "i", con(200, { config, equipos: 2, sinCuenta: true }))).toEqual({ ok: true, config, equipos: 2, sinCuenta: true });
    expect(await leerPublico("s", "i", con(200, { config, equipos: 2 }))).toEqual({ ok: true, config, equipos: 2 });
  });
});

/** El celular del encargado con una red que acepta el pedido y no contesta, o que se corta a la mitad de la respuesta. */
describe("con una red que acepta y no contesta", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each<[string, number, (dep: { fetch: never }) => Promise<unknown>, unknown]>([
    ["cómo es el registro", 200, (dep) => leerPublico("s", "i", dep), { ok: false, motivo: "red" }],
    ["anotar el equipo", 201, (dep) => anotarEquipoEnSala("s", "i", G1, "d", "L".repeat(22), dep), { ok: false, motivo: "red" }],
    ["anotar el equipo, y dice que no", 409, (dep) => anotarEquipoEnSala("s", "i", G1, "d", "L".repeat(22), dep), { ok: false, motivo: "red" }],
    ["en qué punto está", 200, (dep) => leerEstadoDeEquipo("s", "i", G1, dep), "red"],
  ])("%s (%i): a los 8 s vale lo mismo que sin red, y el pedido no queda abierto", async (_que, status, pedir, sinRed) => {
    for (const contesta of [() => new Promise<Response>(() => undefined), async () => new Response(new ReadableStream({ start() {} }), { status })]) {
      const f = vi.fn((..._a: unknown[]) => contesta()), dio = vi.fn();
      void pedir({ fetch: f as never }).then(dio);
      await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_SALA_MS - 1);
      expect(dio).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(dio).toHaveBeenCalledWith(sinRed);
      expect((f.mock.calls[0]?.[1] as RequestInit).signal?.aborted).toBe(true);
    }
  });
});
