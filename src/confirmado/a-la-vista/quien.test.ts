// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerQuien, olvidarLasPreguntas, quienOrganiza } from "./quien";

const PORTERO = "https://portero.example.org", CUENTA = `C${"A".repeat(55)}`, HOY = Date.UTC(2026, 11, 28);
const contesta = (cuerpo: string, estado = 200) => vi.fn(async (_u: string, _o?: RequestInit) => new Response(cuerpo, { status: estado }));

beforeEach(() => {
  olvidarLasPreguntas();
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("el nombre de quien organiza sale del servicio, comprobado", () => {
  it("se acepta como lo eligió: completo o corto, con su día", () => {
    for (const nombre of ["Yola Mamani", "Ana R.", "Ma. Elena D'Arruda Peña-Rojas de la Quintana", "Ñusta Á."]) expect(leerQuien({ nombre, desde: "2026-12-24" }, HOY)).toEqual({ nombre, desde: "2026-12-24" });
    // En otro lado del mundo ya empezó el día que sigue.
    expect(leerQuien({ nombre: "Ana R.", desde: "2026-12-29" }, HOY)).not.toBeNull();
  });

  it("cualquier otra cosa es como si no contestara", () => {
    const bien = { nombre: "Ana R.", desde: "2026-12-24" };
    for (const x of [null, undefined, "", 3, [], [bien], "Ana R.", {}, { nombre: null, desde: null }, { nombre: "Ana R." }, { ...bien, desde: null }, { ...bien, desde: "ayer" }, { ...bien, desde: "2026-02-31" }, { ...bien, desde: "2030-01-01" }]) expect(leerQuien(x, HOY), JSON.stringify(x)).toBeNull();
    for (const nombre of ["", "  ", "Ana", "<img src=x onerror=alert(1)>", "Ana R. \u202Eodatseuf", "Ana\nR.", "Tinkazo, oficial", "ana@example.org", "Ana 123", "✅ Ana R.", "a ".repeat(60), { es: "Ana R." }]) expect(leerQuien({ ...bien, nombre }, HOY), JSON.stringify(nombre)).toBeNull();
  });

  it("pregunta por la cuenta, sin nada de quien mira, y una sola vez por carga", async () => {
    const pedir = contesta('{"nombre":"Yola Mamani","desde":"2026-12-24"}');
    vi.stubGlobal("fetch", pedir);
    const [uno, otro] = await Promise.all([quienOrganiza("mainnet", CUENTA), quienOrganiza("mainnet", CUENTA)]);
    expect(uno).toEqual({ nombre: "Yola Mamani", desde: "2026-12-24" });
    expect(otro).toBe(uno);
    expect(pedir).toHaveBeenCalledTimes(1);
    const [direccion, como] = pedir.mock.calls[0] ?? [];
    expect(direccion).toBe(`${PORTERO}/v1/identidad/de?cuenta=${CUENTA}`);
    expect(como).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
  });

  it("sin una cuenta de verdad, o sin servicio en esa red, no pregunta nada", async () => {
    const pedir = contesta('{"nombre":"Yola Mamani","desde":"2026-12-24"}');
    vi.stubGlobal("fetch", pedir);
    for (const c of [null, undefined, "", "Yola", `${CUENTA}&cuenta=otra`, CUENTA.toLowerCase()]) expect(await quienOrganiza("mainnet", c)).toBeNull();
    expect(await quienOrganiza("testnet", CUENTA)).toBeNull();
    vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", "http://portero.example.org");
    expect(await quienOrganiza("mainnet", `G${"B".repeat(55)}`)).toBeNull();
    expect(pedir).not.toHaveBeenCalled();
  });

  it("si está apagado, contesta basura o no hay internet, no dice nada", async () => {
    const casos: (() => Promise<Response>)[] = [
      contesta("no", 404), contesta("{}", 500), contesta("<!doctype html><title>Yola Mamani</title>"), contesta(""), contesta(`{"nombre":"Yola Mamani","desde":"2026-12-24","x":"${"x".repeat(2_000)}"}`),
      async () => { throw new TypeError("Failed to fetch"); },
    ] as never;
    for (const [i, c] of casos.entries()) {
      vi.stubGlobal("fetch", c);
      expect(await quienOrganiza("mainnet", `C${"BCDEFG"[i]?.repeat(55)}`), String(i)).toBeNull();
    }
  });
});
