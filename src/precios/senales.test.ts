// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DE_LA_FORMA, formaUsada, recordarForma, senalesDeAca } from "./senales";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("lo que recuerda el aparato", () => {
  it("es de quien pagó. Con otra persona adentro no cuenta ni se borra, y sin nadie vale la que haya", () => {
    recordarForma("dolares", "tk:nieto");
    expect([formaUsada("tk:nieto"), formaUsada("tk:abuela"), formaUsada(null)]).toEqual(["dolares", null, "dolares"]);
    expect(localStorage.getItem(CLAVE_DE_LA_FORMA)).not.toBeNull();
  });

  it("roto, o sin almacén, es lo mismo que nada, y nunca lanza", () => {
    for (const x of ["{roto", "null", "7", '{"forma":3}', '"x"']) {
      localStorage.setItem(CLAVE_DE_LA_FORMA, x);
      expect(formaUsada(null)).toBeNull();
    }
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } });
    recordarForma("qr-bo", "a");
    expect(formaUsada("a")).toBeNull();
  });
});

describe("las señales", () => {
  it("lo que tocó en esta ventana manda sobre lo guardado, y no queda guardado", () => {
    recordarForma("qr-bo", "a");
    expect(senalesDeAca("PE", "a", "dolares")).toMatchObject({ usada: "dolares", desde: "PE" });
    expect(senalesDeAca("PE", "a").usada).toBe("qr-bo");
  });

  it("si el navegador tapa la hora o los idiomas, quedan vacíos", () => {
    vi.stubGlobal("navigator", { language: "es-BO" });
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => { throw new Error("tapada"); });
    expect(senalesDeAca(null, null)).toEqual({ usada: null, idiomas: ["es-BO"], zona: null, desde: null });
    vi.stubGlobal("navigator", {});
    expect(senalesDeAca(null, null).idiomas).toEqual([]);
  });
});
