// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DEL_PILOTO_DEL_INGRESO, VIDA_DEL_PILOTO_DEL_INGRESO_MS } from "../ingreso/bandera";
import { MARGEN_PARA_USARLA_MS, claveDeLaSesionPropia, sesionPropia } from "../ingreso/sesion-propia";
import * as guardado from "./ingreso-guardado";
import { hayIngresoPropioGuardado, ingresoPropioEnLaPagina } from "./ingreso-guardado";

/** Las páginas de lectura saben, sin bajar nada, si quien entró con el ingreso propio sigue adentro en este navegador (#557). */

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllEnvs());

/** Una sesión con la forma de la de verdad, que vence en `ms`. */
const sesion = (ms: number): string =>
  JSON.stringify({ sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + ms, sujeto: "a".repeat(64), google: 1, acepto: 1, nombre: "Ana", foto: "", correo: "ana@example.org" });

describe("la sesión propia guardada, vista desde una página de lectura", () => {
  it("con una sesión que no venció, está adentro", () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", sesion(86_400_000));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(true);
    expect(hayIngresoPropioGuardado("testnet")).toBe(false);
  });

  it("mira la misma clave donde la guarda el ingreso propio", () => {
    localStorage.setItem(claveDeLaSesionPropia("testnet"), sesion(86_400_000));
    expect(hayIngresoPropioGuardado("testnet")).toBe(true);
  });

  it("con el mismo margen y la misma forma que la herramienta: lo que ella descarta, acá tampoco cuenta", () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", sesion(MARGEN_PARA_USARLA_MS - 1_000));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(false);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", sesion(MARGEN_PARA_USARLA_MS + 1_000));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(true);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ vence: Date.now() + 86_400_000 }));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(false);
  });

  it("con la bandera en piloto, solo con la marca del piloto vigente en este navegador", () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", sesion(86_400_000));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(false);
    localStorage.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(Date.now() - VIDA_DEL_PILOTO_DEL_INGRESO_MS - 1));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(false);
    localStorage.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(Date.now() - 1_000));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(true);
  });

  it("dice adentro exactamente cuando la herramienta la tomaría: la misma forma, campo por campo", () => {
    const buena = JSON.parse(sesion(86_400_000)) as Record<string, unknown>;
    const muestras: Record<string, unknown>[] = [
      buena,
      { ...buena, sesion: "tk1.solo" },
      { ...buena, sesion: "tk1.a.b.c" },
      { ...buena, sesion: `tk1.${"a".repeat(2050)}.b` },
      { ...buena, sesion: "tk1.a b.c" },
      { ...buena, google: undefined },
      { ...buena, google: "ayer" },
      { ...buena, acepto: 0 },
      { ...buena, acepto: 1.5 },
      { ...buena, nombre: undefined },
      { ...buena, nombre: "x".repeat(201) },
      { ...buena, foto: "http://sin-cifrar.example.org/a.png" },
      { ...buena, foto: "https://example.org/a.png" },
      { ...buena, correo: 7 },
      { ...buena, correo: "x".repeat(321) },
      { ...buena, sujeto: "A".repeat(64) },
      { ...buena, vence: "mañana" },
    ];
    for (const m of muestras) {
      localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(m));
      const toma = sesionPropia("mainnet", Date.now(), localStorage, false) !== null;
      expect(hayIngresoPropioGuardado("mainnet"), JSON.stringify(m).slice(0, 80)).toBe(toma);
    }
  });

  it("el ingreso propio está a la vista solo en la red de la llave y, en piloto, con su marca", async () => {
    const { redDeLaLlave } = await import("../llave/bandera");
    for (const llave of ["1", "prueba", ""]) {
      vi.stubEnv("VITE_LLAVE", llave);
      for (const red of ["mainnet", "testnet"]) expect(ingresoPropioEnLaPagina(red), `${llave} ${red}`).toBe(redDeLaLlave() === red);
    }
    vi.stubEnv("VITE_LLAVE", "1");
    expect(ingresoPropioEnLaPagina("mainnet")).toBe(true);
    expect(ingresoPropioEnLaPagina("testnet")).toBe(false);
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    expect(ingresoPropioEnLaPagina("mainnet")).toBe(false);
    localStorage.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(Date.now() - 1_000));
    expect(ingresoPropioEnLaPagina("mainnet")).toBe(true);
  });

  it("la página de lectura no cuenta como adentro la sesión de Google del proveedor, detrás de la bandera", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const pagina = readFileSync(resolve(process.cwd(), "src/pagina.ts"), "utf8");
    expect(pagina).toMatch(/VITE_INGRESO_PROPIO === "piloto"\) && ingresoPropioEnLaPagina\(network\.name\) && viaDeLaSesionGuardada\(loadSessionKind\(network\.name\), marcaPollar\) === "google"\) return null;/);
  });

  it("vencida, rota o sin nada, no", () => {
    expect(hayIngresoPropioGuardado("mainnet")).toBe(false);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ sesion: "tk1.a.b", vence: Date.now() - 1 }));
    expect(hayIngresoPropioGuardado("mainnet")).toBe(false);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", "{roto");
    expect(hayIngresoPropioGuardado("mainnet")).toBe(false);
  });

  it("la página de lectura la mira detrás de la bandera", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const pagina = readFileSync(resolve(process.cwd(), "src/pagina.ts"), "utf8");
    expect(pagina).toMatch(/VITE_INGRESO_PROPIO === "1" \|\| import\.meta\.env\.VITE_INGRESO_PROPIO === "piloto"\) && hayIngresoPropioGuardado\(network\.name\)\) return "google"/);
  });
});

describe("el botón de entrar del final de las páginas de lectura", () => {
  const claveSinPrometerGoogle = (red: string, clave: "ctaGo" | "ctaGoogle" | "ctaHero"): string =>
    (guardado as unknown as { claveSinPrometerGoogle: (r: string, c: string) => string }).claveSinPrometerGoogle(red, clave);

  it("con el ingreso propio a la vista no promete Google ni lleva la G: abre la ventana de entrar de Tinkazo", () => {
    vi.stubEnv("VITE_LLAVE", "1");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    expect(claveSinPrometerGoogle("mainnet", "ctaGoogle")).toBe("ctaHero");
    // Ir a sortear y el texto de siempre quedan.
    expect(claveSinPrometerGoogle("mainnet", "ctaGo")).toBe("ctaGo");
    expect(claveSinPrometerGoogle("mainnet", "ctaHero")).toBe("ctaHero");
    // En la otra red, como siempre.
    expect(claveSinPrometerGoogle("testnet", "ctaGoogle")).toBe("ctaGoogle");
  });

  it("en piloto, solo con la marca del piloto en este navegador", () => {
    vi.stubEnv("VITE_LLAVE", "1");
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    expect(claveSinPrometerGoogle("mainnet", "ctaGoogle")).toBe("ctaGoogle");
    localStorage.setItem(CLAVE_DEL_PILOTO_DEL_INGRESO, String(Date.now()));
    expect(claveSinPrometerGoogle("mainnet", "ctaGoogle")).toBe("ctaHero");
  });

  it("la página lo usa detrás del literal de la bandera, sin tocar la línea de siempre", async () => {
    const { readFileSync } = await import("node:fs");
    const pagina = readFileSync("src/pagina.ts", "utf8");
    expect(pagina).toMatch(/import\.meta\.env\.VITE_INGRESO_PROPIO === "1" \|\| import\.meta\.env\.VITE_INGRESO_PROPIO === "piloto"\)\) pintarLaCtaDeLaPagina\(document, claveSinPrometerGoogle\(/u);
  });
});
