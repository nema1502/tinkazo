import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlmacenLocal } from "./estado";
import { claveDe } from "./estado";
import { CLAVE_DE_LA_SESION, olvidarSesionesDeLaLlave } from "../ui/salir-de-la-llave";
import { NOMBRES_DE_RED } from "./red-base";
import { cierreDeAhora } from "./sesion";

/**
 * Cerrar la sesión del sitio olvida la sesión del portero en esta pestaña: con el módulo de la llave cargado, por él (que sube su
 * número de cierre, así lo que está en camino no la vuelve a guardar), y sin él, borrándola del almacén de la pestaña sin bajarlo.
 */

const aqui = dirname(fileURLToPath(import.meta.url));

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

// Lo que pueda traer el .env.local de quien corre las pruebas no cuenta: cada prueba pone lo suyo.
beforeEach(() => {
  vi.stubEnv("VITE_LLAVE", "");
  vi.stubEnv("VITE_LLAVE_DESPLEGADOR", "");
  vi.stubEnv("VITE_LLAVE_RP_ID", "");
});

afterEach(() => vi.unstubAllEnvs());

describe("cerrar la sesión del sitio", () => {
  it("la clave del almacén es la misma que usa el módulo", () => {
    for (const red of NOMBRES_DE_RED) expect(CLAVE_DE_LA_SESION(red)).toBe(claveDe(red, "sesion"));
  });

  it("sin el módulo cargado, la borra de la pestaña en las dos redes, sin tocar nada más", () => {
    const a = almacen();
    for (const red of NOMBRES_DE_RED) {
      a.setItem(claveDe(red, "sesion"), "{}");
      a.setItem(claveDe(red, "cuentas"), "[]");
    }
    olvidarSesionesDeLaLlave(a);
    for (const red of NOMBRES_DE_RED) {
      expect(a.getItem(claveDe(red, "sesion")), red).toBeNull();
      expect(a.getItem(claveDe(red, "cuentas")), red).toBe("[]");
    }
  });

  it("con el módulo cargado, lo hace el módulo: lo que llegue tarde no se guarda", async () => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    const carga = await import("./carga");
    await carga.cargarLlave();
    const antes = cierreDeAhora();
    olvidarSesionesDeLaLlave(almacen());
    expect(cierreDeAhora()).toBe(antes + 1);
  });

  it("el archivo es chico: no importa nada, así viaja en cualquier página sin el módulo", () => {
    const fuente = readFileSync(join(aqui, "..", "ui", "salir-de-la-llave.ts"), "utf8");
    expect(fuente).not.toMatch(/^import /m);
  });

  it("el botón de Cerrar sesión de la cuenta la llama", () => {
    const fuente = readFileSync(join(aqui, "..", "ui", "wallet-ui.ts"), "utf8");
    const inicio = fuente.search(/async function disconnect\([^)]*\): Promise<void> \{/);
    expect(inicio).toBeGreaterThan(-1);
    const cuerpo = fuente.slice(inicio);
    expect(cuerpo.slice(0, cuerpo.indexOf("\n}\n"))).toContain("olvidarSesionesDeLaLlave()");
  });
});
