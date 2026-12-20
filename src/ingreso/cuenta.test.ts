// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tu cuenta con el ingreso propio (#557): la sesión propia no tiene dólares ni campañas, que se manejan desde la cuenta de Google del proveedor
 * (la del proveedor). Tu cuenta no es un callejón: una línea lo dice, con el botón que abre esa cuenta.
 */

vi.mock("../ui/llave-sello", () => ({ laLlave: () => null, accionesSinLista: () => ({}) }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = "";
});
afterEach(() => vi.unstubAllEnvs());

describe("Tu cuenta", () => {
  it("dice dónde siguen los dólares y las campañas, con el botón que abre esa cuenta, después de cerrar Tu cuenta", async () => {
    const tecla = await import("./tecla");
    const orden: string[] = [];
    tecla.ponerAcciones({ "abrir-proveedor": () => orden.push("abrir") });
    const { abrirTuCuenta } = await import("./cuenta");
    abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined, persona: `tk:${"a".repeat(64)}`, red: "mainnet" });
    const linea = document.getElementById("in-dolares");
    expect(linea?.textContent).toContain("Tus dólares y tus campañas se manejan desde tu cuenta de Google.");
    const boton = linea?.querySelector("button");
    expect(boton?.textContent).toBe("Elegir mi cuenta de Google");
    boton?.click();
    expect(orden).toEqual(["abrir"]);
    expect(document.querySelector(".in-cuenta")).toBeNull();
  });

  it("en inglés, lo mismo", async () => {
    const { setLang } = await import("../i18n");
    setLang("en");
    try {
      const { abrirTuCuenta } = await import("./cuenta");
      abrirTuCuenta({ nombre: "Ana", foto: "", correo: "ana@example.org", salir: () => undefined });
      expect(document.getElementById("in-dolares")?.textContent).toContain("Your dollars and your campaigns are handled from your Google account.");
    } finally {
      setLang("es");
    }
  });
});
