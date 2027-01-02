import { describe, expect, it } from "vitest";
import { asuntoDeClave, mensajeDeAlerta, mensajeDeArreglo } from "./mensaje";
import { problemasDeLosPacks } from "./packs-qr";

/** Lo que el vigilante avisa de la venta de packs con el QR del banco, con el bloque que manda el portero. */

const BIEN = { vende: true, porQueNo: null, comision: "15.00", turnoEnVuelo: null, turnoAjeno: false, sinCobrar: 0, sinCobrarSegundos: null, enToque30: 0, enToqueSinCorreo: 0, salidasCaidas: 0, salidasLentas: 0, sinRecibir: 0, sinRecibir15: 0, pidiendoSegundos: null, sinPackHoy: 0, devueltasHoy: 0, guardado: { debe: "100", hay: "900", packs: 50 } };
const claves = (mal: object) => problemasDeLosPacks({ packsConQr: { ...BIEN, ...mal } }).map((p) => p.clave);

describe("la venta de packs con QR", () => {
  it("sin el bloque, o con todo bien, no hay nada que avisar", () => {
    for (const e of [null, {}, { packsConQr: null }, { packsConQr: BIEN }, { packsConQr: {} }, { packsConQr: { comision: "x", guardado: [] } }]) expect(problemasDeLosPacks(e)).toEqual([]);
    // Cerrada a propósito no es un problema.
    expect(claves({ vende: false, porQueNo: "apagado" })).toEqual([]);
  });

  it.each([
    ["poca comisión", { comision: "4.99" }, "packs-comision"],
    ["un turno trabado", { turnoEnVuelo: { turno: 3, segundos: 700, veces: 9 } }, "packs-turno-trabado"],
    ["un pago autorizado sin cobrar", { sinCobrar: 1, sinCobrarSegundos: 700 }, "packs-sin-cobrar"],
    ["una compra que espera su toque", { enToque30: 1 }, "packs-toque"],
    ["lo que alguien se mandó y no salió", { salidasCaidas: 1 }, "packs-salida"],
    ["lo que alguien se mandó y tarda", { salidasLentas: 1 }, "packs-salida"],
    ["cerrada por el proveedor", { porQueNo: "proveedor" }, "packs-proveedor"],
    ["alguien pagado que lleva rato sin recibir", { sinRecibir: 1, sinRecibir15: 1 }, "packs-sin-recibir"],
    ["alguien que espera su QR hace rato", { pidiendoSegundos: 700 }, "packs-fila"],
    ["un pago que el proveedor devolvió", { devueltasHoy: 1 }, "packs-devuelto"],
    ["más de tres pagos sin pack", { sinPackHoy: 4 }, "packs-sin-pack"],
    ["el XLM que no cubre", { guardado: { debe: "100", hay: "90", packs: 0 } }, "packs-xlm"],
    ["el XLM por no cubrir", { guardado: { debe: "100", hay: "190", packs: 9 } }, "packs-xlm"],
    ["un turno ajeno", { turnoAjeno: true }, "packs-turno-ajeno"],
  ])("%s", (_que, mal, clave) => {
    expect(claves(mal)).toEqual([clave]);
    const c = { estado: { packsConQr: { ...BIEN, ...mal } }, ahora: new Date(0), portero: "https://pm.tinkazo.app" };
    const m = mensajeDeAlerta({ claves: [clave], problemas: ["x"], recordatorio: false, arreglados: [], siguen: [] }, c);
    expect(m.asunto).toBe(asuntoDeClave(clave));
    expect(mensajeDeArreglo({ arreglados: [clave], siguen: [] }, c).asunto).not.toContain("un problema");
  });

  it("de las que esperan un toque, dice a cuántas no les salió un correo y dónde verlas", () => {
    const con = (enToqueSinCorreo: unknown) => {
      const c = { estado: { packsConQr: { ...BIEN, enToque30: 3, enToqueSinCorreo } }, ahora: new Date(0), portero: "https://pm.tinkazo.app" };
      return mensajeDeAlerta({ claves: ["packs-toque"], problemas: ["x"], recordatorio: false, arreglados: [], siguen: [] }, c).texto;
    };
    expect(con(2)).toContain("Sin ningún correo: 2.");
    expect(con(2)).not.toContain("No hay nada que hacer");
    expect(con(2)).toContain("enToque");
  });

  it("un pago normal en camino no es un problema, y no dice que la venta está cerrada", () => {
    expect(claves({ sinRecibir: 3, pidiendoSegundos: 40 })).toEqual([]);
  });

  it("justo en el límite todavía no", () => {
    expect(claves({ comision: "5", sinPackHoy: 3, sinCobrarSegundos: 600, turnoEnVuelo: { segundos: 600 } })).toEqual([]);
  });
});
