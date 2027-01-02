import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_ANUNCIO } from "../../workers/sala/src/logica";
import { cifrarNombre, descifrarNombre } from "./cifra";
import { PLAZO_DE_LA_PANTALLA_MS } from "../con-espera";
import { anunciarEnSala, cerrarListaEnSala, cerrarSala, compartirRonda, crearSala, quitarNombreEnSala, reabrirListaEnSala, type Sala } from "./cliente";
import { BASE_LOCAL, campanaAbierta, montarMundo, type MundoDeSala } from "./mundo-sala";
import { anotarseEnSala, seguirVivo } from "./participante";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/** Lo que la pantalla les deja dicho a los celulares del stand, y otra ronda con el mismo QR, contra el código de la sala de verdad. */

const AHORA = Date.UTC(2026, 11, 25, 15, 0, 0);
const RONDA = { r: 1, randomness: "ab".repeat(32), listHash: "cd".repeat(32), k: 1 };

describe("la sala entre la pantalla y los celulares", () => {
  let mundo: MundoDeSala, red: typeof fetch, sala: Sala;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(AHORA);
    mundo = await montarMundo();
    red = (async (url: string | URL | Request, init: RequestInit = {}) => {
      const u = new URL(String(url));
      return mundo.pedir(`${u.pathname}${u.search}`, { metodo: init.method ?? "GET", cuerpo: typeof init.body === "string" ? JSON.parse(init.body) : undefined, cabeceras: { ...(init.headers as Record<string, string> | undefined) } });
    }) as typeof fetch;
    sala = await crearSala({ fetch: red }, BASE_LOCAL);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const leer = (): Promise<Response> => red(`${BASE_LOCAL}/v1/sala/${sala.id}/anuncio`);

  it("el celular lee sin token lo último que dijo la pantalla, y en la sala queda cifrado", async () => {
    expect(await (await leer()).json()).toEqual({ a: null });
    for (const dice of ["corre", "salió Ana Quispe"]) expect(await anunciarEnSala(sala, await cifrarNombre(sala.clave, dice), { fetch: red })).toBe(true);
    const r = await leer(), { a } = (await r.json()) as { a: string };
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(a).not.toContain("Ana");
    expect(await descifrarNombre(sala.clave, a)).toBe("salió Ana Quispe");
  });

  it("solo lo escribe la pantalla, con su token, y solo un texto cifrado que entre", async () => {
    const bueno = await cifrarNombre(sala.clave, "corre");
    expect(await anunciarEnSala({ ...sala, token: "x".repeat(22) }, bueno, { fetch: red })).toBe(false);
    for (const malo of ["", "corto", "con espacios ".repeat(9), "a".repeat(MAX_ANUNCIO + 1)]) expect(await anunciarEnSala(sala, malo, { fetch: red }), malo.slice(0, 12)).toBe(false);
    expect(await (await leer()).json()).toEqual({ a: null });
    expect(await anunciarEnSala(sala, "a".repeat(MAX_ANUNCIO), { fetch: red })).toBe(true);
  });

  it("se borra con la sala: después, el celular sabe que el QR se cerró", async () => {
    await anunciarEnSala(sala, await cifrarNombre(sala.clave, "corre"), { fetch: red });
    await cerrarSala(sala, { fetch: red });
    expect((await leer()).status).toBe(404);
    expect(await anunciarEnSala(sala, await cifrarNombre(sala.clave, "corre"), { fetch: red })).toBe("no-existe");
  });

  it("volver a abrir la lista olvida la ronda, deja entrar a alguien más y el celular que ya vio el resultado se entera", async () => {
    const llave = (i: number): string => `celular${i}`.padEnd(22, "x"), paso: string[] = [];
    await anotarseEnSala(sala.id, sala.clave, "Ana", BASE_LOCAL, { fetch: red, llave: llave(1) });
    await cerrarListaEnSala(sala, { fetch: red });
    await compartirRonda(sala, RONDA, { fetch: red });
    const s = seguirVivo(sala.id, sala.clave, BASE_LOCAL, { alNombre: (_, x) => paso.push(x), alCierre: () => paso.push("cerrada"), alRonda: (r) => paso.push(`ronda ${r.r}`), alOtra: () => paso.push("otra") }, { fetch: red });
    const hasta = async (n: number): Promise<void> => {
      for (let i = 0; i < 400 && paso.length < n; i++) {
        await vi.advanceTimersByTimeAsync(50);
        await crypto.subtle.digest("SHA-256", new Uint8Array(0));
      }
    };
    await hasta(3);
    expect(await reabrirListaEnSala({ ...sala, token: "x".repeat(22) }, { fetch: red })).toBe(false);
    expect(await reabrirListaEnSala(sala, { fetch: red })).toBe(true);
    await hasta(4);
    expect(await anotarseEnSala(sala.id, sala.clave, "Beto", BASE_LOCAL, { fetch: red, llave: llave(2) })).toMatchObject({ ok: true });
    await cerrarListaEnSala(sala, { fetch: red });
    await compartirRonda(sala, { ...RONDA, r: 2 }, { fetch: red });
    await hasta(7);
    expect(paso).toEqual(["Ana", "ronda 1", "cerrada", "otra", "Beto", "ronda 2", "cerrada"]);
    s.parar();
  });

  it.each([[false, ["otra", "Beto", "cerrada"]], [true, ["otra", "Beto", "ronda 2", "cerrada"]]])("si no llegó a ver la lista abierta, se entera antes de sumar a nadie (con la ronda nueva ya puesta: %s)", async (yaSalio, sigue) => {
    const llave = (i: number): string => `celular${i}`.padEnd(22, "x"), paso: string[] = [];
    await anotarseEnSala(sala.id, sala.clave, "Ana", BASE_LOCAL, { fetch: red, llave: llave(1) });
    await cerrarListaEnSala(sala, { fetch: red });
    await compartirRonda(sala, RONDA, { fetch: red });
    const s = seguirVivo(sala.id, sala.clave, BASE_LOCAL, { alNombre: (_, x) => paso.push(x), alCierre: () => paso.push("cerrada"), alRonda: (r) => paso.push(`ronda ${r.r}`), alOtra: () => paso.push("otra") }, { fetch: red });
    const hasta = async (n: number): Promise<void> => {
      for (let i = 0; i < 400 && paso.length < n; i++) {
        await vi.advanceTimersByTimeAsync(50);
        await crypto.subtle.digest("SHA-256", new Uint8Array(0));
      }
    };
    await hasta(3);
    // Todo esto pasa entre dos preguntas del celular.
    await reabrirListaEnSala(sala, { fetch: red });
    await anotarseEnSala(sala.id, sala.clave, "Beto", BASE_LOCAL, { fetch: red, llave: llave(2) });
    await cerrarListaEnSala(sala, { fetch: red });
    if (yaSalio) await compartirRonda(sala, { ...RONDA, r: 2 }, { fetch: red });
    await hasta(3 + sigue.length);
    expect(paso.slice(3)).toEqual(sigue);
    s.parar();
  });

  it("una red que acepta y no contesta no deja colgada a la pantalla: el aviso, el quitar y el cerrar se cortan, y dicen que no se pudo", async () => {
    let cortado = 0;
    const muda = ((_u: string, i?: RequestInit) => new Promise((_, no) => i?.signal?.addEventListener("abort", () => (cortado++, no(new Error("cortado")))))) as unknown as typeof fetch;
    const van = Promise.all([anunciarEnSala(sala, "a".repeat(80), { fetch: muda }), quitarNombreEnSala(sala, 1, { fetch: muda }), cerrarSala(sala, { fetch: muda })]);
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_PANTALLA_MS);
    expect([await van, cortado]).toEqual([[false, false, false], 3]);
  });

  it("en una campaña de empresa no se abre la lista ni se anuncia por acá", async () => {
    const campana = await campanaAbierta(mundo, AHORA), suya = { ...sala, id: campana.id, token: campana.token };
    expect(await reabrirListaEnSala(suya, { fetch: red })).toBe(false);
    expect(await anunciarEnSala(suya, await cifrarNombre(sala.clave, "corre"), { fetch: red })).toBe(false);
  });
});
