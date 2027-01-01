/** La tecla de sellar con la lista de una empresa que la cierra con su cuenta de Tinkazo (#557): su huella, y nunca la cuenta del proveedor. */
import { describe, expect, it } from "vitest";
import { type AparatoDelMomento, type EstadoDelMomento, teclaAntesDelToque } from "./momento";

const base: EstadoDelMomento = { oficial: true, sesion: "propia", llave: true, aparato: "sirve", quedan: 5, delMes: false, ahoraNo: false, redCaida: false, ganadores: 2, leida: true };
const tecla = (cambios: Partial<EstadoDelMomento>): string | null => teclaAntesDelToque({ ...base, deEmpresa: true, ...cambios });

describe("la lista de su campaña", () => {
  it("con la llave, sella: sin eventos propios, con el tope lleno o sin lugar en el servicio", () => {
    expect(tecla({})).toBe("sellar");
    expect(tecla({ quedan: 0 })).toBe("sellar");
    expect(tecla({ quedan: 0, delMes: true })).toBe("sellar");
    expect(tecla({ ganadores: 8, quedan: 1 })).toBe("sellar");
  });

  it("nunca lleva a la cuenta del proveedor", () => {
    for (const aparato of ["sin-mirar", "sirve", "sin-bloqueo", "app"] as AparatoDelMomento[])
      for (const llave of [true, false])
        for (const ahoraNo of [true, false])
          for (const leida of [true, false]) expect(["proveedor", "campana"]).not.toContain(tecla({ aparato, llave, ahoraNo, leida }));
    expect(tecla({ llave: false })).toBe("preparar");
    expect(tecla({ llave: false, aparato: "sin-bloqueo" })).toBe("preparar");
    expect(tecla({ aparato: "app" })).toBe("navegador");
  });

  it("la de una campaña del proveedor, y la lista de siempre, igual que antes", () => {
    expect(teclaAntesDelToque({ ...base, campana: true })).toBe("campana");
    expect(teclaAntesDelToque({ ...base, llave: false, aparato: "sin-bloqueo" })).toBe("proveedor");
    expect(teclaAntesDelToque({ ...base, quedan: 0 })).toBe("sumar");
  });
});
