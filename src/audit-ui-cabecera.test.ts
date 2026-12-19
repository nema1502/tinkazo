import { describe, expect, it } from "vitest";

// El auditor de navegador es JavaScript y corre fuera del proyecto TypeScript.
const ruta = "../scripts/lib/cabecera-fila.mjs";
const { evaluarFilaCelular } = await import(ruta);

describe("cabecera con campañas abiertas y letra al 150 %", () => {
  it.each([412, 414])("a %i px no basta con que Más entre en la pantalla", (ancho) => {
    const fila = { ancho, scrollAncho: ancho, entradas: 4, empresas: {}, mas: { derecha: ancho - 12 }, misCortada: false };
    expect(evaluarFilaCelular(fila).ok).toBe(true);
    expect(evaluarFilaCelular({ ...fila, scrollAncho: 431 }).ok).toBe(false);
    expect(evaluarFilaCelular({ ...fila, misCortada: true }).ok).toBe(false);
    expect(evaluarFilaCelular({ ...fila, toqueChico: true }).ok).toBe(false);
  });
});
