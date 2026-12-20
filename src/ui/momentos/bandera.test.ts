import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aplicarFichaMomentos, fichaMomentosActiva, fichaMomentosEnElArmado, fichaPedida, fichaRecordada } from "./bandera";

/** Un `sessionStorage` de mentira, para que cada prueba empiece con la pestaña limpia. */
let datos: Map<string, string>;
beforeEach(() => {
  datos = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => void datos.set(clave, valor),
    removeItem: (clave: string) => void datos.delete(clave),
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("la bandera de la herramienta por momentos", () => {
  it("apagada por defecto: sin la variable ni el parámetro, nada cambia", () => {
    vi.stubEnv("VITE_FICHA_MOMENTOS", "");
    expect(fichaMomentosEnElArmado()).toBe(false);
    expect(fichaPedida("")).toBeNull();
    expect(fichaMomentosActiva(undefined, "")).toBe(false);
    const body = { dataset: {} as DOMStringMap };
    expect(aplicarFichaMomentos(body, undefined, "")).toBe(false);
    expect(body.dataset.ficha).toBeUndefined();
  });

  it("la variable de construcción solo la prende con 1", () => {
    for (const valor of [undefined, "", "0", "false", "true", "momentos", 0, false]) expect(fichaMomentosEnElArmado(valor), String(valor)).toBe(false);
    expect(fichaMomentosEnElArmado("1")).toBe(true);
    vi.stubEnv("VITE_FICHA_MOMENTOS", "1");
    expect(fichaMomentosEnElArmado()).toBe(true);
    expect(fichaMomentosActiva(undefined, "")).toBe(true);
  });

  it("la dirección la pide con ?ficha=momentos, entre otros parámetros y sin importar mayúsculas", () => {
    expect(fichaPedida("?ficha=momentos")).toBe(true);
    expect(fichaPedida("?lang=en&ficha=Momentos&theme=dark")).toBe(true);
    expect(fichaMomentosActiva(undefined, "?ficha=momentos")).toBe(true);
  });

  it("otro valor de ?ficha= la apaga, y sin el parámetro la dirección no pide nada", () => {
    for (const busqueda of ["?ficha=", "?ficha=otra", "?ficha=clasica"]) expect(fichaPedida(busqueda), busqueda).toBe(false);
    for (const busqueda of ["", "?fichas=momentos", "?momentos=1", "?modo=turnos", "?demo=wheel"]) expect(fichaPedida(busqueda), busqueda).toBeNull();
  });

  it("se recuerda en la pestaña: al volver de entrar con la cuenta la dirección ya no la trae", () => {
    expect(fichaMomentosActiva(undefined, "?ficha=momentos")).toBe(true);
    expect(fichaRecordada()).toBe(true);
    expect(fichaMomentosActiva(undefined, "")).toBe(true);
  });

  it("otro valor de ?ficha= la olvida en la pestaña", () => {
    fichaMomentosActiva(undefined, "?ficha=momentos");
    expect(fichaMomentosActiva(undefined, "?ficha=clasica")).toBe(false);
    expect(fichaRecordada()).toBe(false);
    expect(fichaMomentosActiva(undefined, "")).toBe(false);
  });

  it("sin almacenamiento en la pestaña vale mientras la dirección la trae", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    });
    expect(fichaMomentosActiva(undefined, "?ficha=momentos")).toBe(true);
    expect(fichaMomentosActiva(undefined, "")).toBe(false);
  });

  it("prendida, marca la página con data-ficha=momentos", () => {
    const body = { dataset: {} as DOMStringMap };
    expect(aplicarFichaMomentos(body, undefined, "?ficha=momentos")).toBe(true);
    expect(body.dataset.ficha).toBe("momentos");
  });

  it("main.ts la aplica al arrancar", () => {
    const main = readFileSync(new URL("../../main.ts", import.meta.url), "utf8");
    expect(main).toContain('from "./ui/momentos/bandera"');
    expect(main).toMatch(/aplicarFichaMomentos\(\)/);
  });
});
