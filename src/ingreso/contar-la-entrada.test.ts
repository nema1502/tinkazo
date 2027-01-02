// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarConteo } from "../../workers/enlaces/src/conteo";
import { probarCon } from "../contar";
import { contarQueAbrio, contarQueEntro } from "./contar-la-entrada";

/** Lo que sale de una pestaña del sitio de verdad, por cualquiera de los dos caminos. */
let salieron: unknown[];

beforeEach(() => {
  salieron = [];
  vi.stubEnv("VITE_PERMISO", "1");
  sessionStorage.clear();
  probarCon("https://c.example.org/v1/contar");
  vi.stubGlobal("location", { hostname: "tinkazo.app", search: "", pathname: "/", hash: "" });
  vi.stubGlobal("navigator", { doNotTrack: null, sendBeacon: (_: string, texto: string) => salieron.push(JSON.parse(texto)) > 0 });
  vi.stubGlobal("fetch", async (_: string, o: { body: string }) => {
    salieron.push(JSON.parse(o.body));
    return { status: 204 };
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  probarCon("");
  delete document.body.dataset.vista;
});

describe("lo que se cuenta al entrar", () => {
  it.each([
    ["en la portada", undefined, false, "portada"],
    ["en la tecla de sortear", "app", true, "tecla"],
    ["en otro lugar de la herramienta", "app", false, "otra"],
  ] as const)("tocar Entrar %s dice desde dónde, una vez por pestaña, y el servicio lo entiende", (_que, vista, tecla, from) => {
    if (vista) document.body.dataset.vista = vista;
    contarQueAbrio(tecla);
    contarQueAbrio(!tecla);
    expect(salieron).toEqual([{ e: "entry_open", p: { from } }]);
    expect(validarConteo(salieron[0])).toMatchObject({ ok: true });
  });

  it("sin la bandera no se manda quién tocó Entrar: el servicio de conteo puede no conocerlo todavía", () => {
    vi.stubEnv("VITE_PERMISO", "");
    contarQueAbrio(true);
    expect(salieron).toEqual([]);
    // Y no queda como contado: con la bandera sale.
    vi.stubEnv("VITE_PERMISO", "1");
    contarQueAbrio(true);
    expect(salieron).toHaveLength(1);
  });

  it("entrar se cuenta con qué y en qué modo, una vez, y nada dice quién", () => {
    contarQueEntro("google", "mainnet");
    contarQueEntro("email", "mainnet");
    expect(salieron).toEqual([{ e: "account_connected", p: { kind: "google", network: "mainnet", from: "home" } }]);
  });
});
