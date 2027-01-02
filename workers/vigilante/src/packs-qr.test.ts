import { describe, expect, it } from "vitest";
import { asuntoDeClave, mensajeDeAlerta, mensajeDeArreglo } from "./mensaje";
import { problemasDeLosPacks } from "./packs-qr";

/** Lo que el vigilante avisa de la venta de packs con el QR del banco, con el bloque que manda el portero. */

const BIEN = { vende: true, porQueNo: null, comision: "15.00", turnoEnVuelo: null, turnoAjeno: false, sinCobrar: 0, sinCobrarSegundos: null, enToque30: 0, sinRecibir: 0, sinPackHoy: 0, guardado: { debe: "100", hay: "900", packs: 50 } };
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
    ["cerrada por el proveedor", { porQueNo: "proveedor" }, "packs-proveedor"],
    ["alguien pagado sin recibir", { sinRecibir: 1 }, "packs-proveedor"],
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

  it("justo en el límite todavía no", () => {
    expect(claves({ comision: "5", sinPackHoy: 3, sinCobrarSegundos: 600, turnoEnVuelo: { segundos: 600 } })).toEqual([]);
  });
});

describe("los depósitos", () => {
  const RED = { red: "base", abierta: true, comision: "0.001900", comisionBaja: false, moneda: "ETH", fondo: "4.8", fondoBajo: false, caja: "40", cajaFalta: "0", cajaLlena: false, enVueloSegundos: null };
  const BIEN_D = { vende: true, porQueNo: null, esperan: 2, ajenas: 0, cobrosDeMas: 0, cobrosPerdidos: 0, pusimosSemana: "1.2", redes: [RED, { ...RED, red: "polygon", caja: null }] };
  const con = (mal: object, deRed: object = {}) => ({ packsConQr: { ...BIEN, deposito: { ...BIEN_D, redes: [{ ...RED, ...deRed }], ...mal } } });
  it("con todo bien, o cerrados a propósito, nada", () => {
    for (const e of [con({}), con({ vende: false, porQueNo: "apagado" }), { packsConQr: { ...BIEN, deposito: null } }, con({ redes: "x" })]) expect(problemasDeLosPacks(e)).toEqual([]);
  });
  it.each([
    ["falta en la caja", {}, { cajaFalta: "4.49" }, "packs-caja-falta", "Base US$ 4.49"],
    ["un cobro de más", { cobrosDeMas: 1 }, {}, "packs-cobro-de-mas", "1"],
    ["un cobro que se perdió", { cobrosPerdidos: 2 }, {}, "packs-cobro-perdido", "2"],
    ["ninguna red recibe", { porQueNo: "proveedor" }, {}, "packs-deposito-cerrado", "Nadie puede empezar"],
    ["la caja llena", {}, { cajaLlena: true, caja: "210" }, "packs-caja-llena", "Base US$ 210"],
    ["un cobro trabado", {}, { enVueloSegundos: 601 }, "packs-deposito-trabado", "10 minutos"],
    ["poca comisión", {}, { comisionBaja: true }, "packs-comision-red", "Base 0.001900 ETH"],
    ["poco fondo", {}, { fondoBajo: true, fondo: "0.9" }, "packs-fondo", "Base US$ 0.9"],
    ["otra moneda", { ajenas: 1 }, {}, "packs-ajenas", "1"],
    ["ponemos mucho", { pusimosSemana: "15" }, {}, "packs-pusimos", "US$ 15"],
  ])("%s", (_que, mal, deRed, clave, dice) => {
    const estado = con(mal, deRed);
    expect(problemasDeLosPacks(estado).map((p) => p.clave)).toEqual([clave]);
    const c = { estado, ahora: new Date(0), portero: "https://pm.tinkazo.app" };
    const m = mensajeDeAlerta({ claves: [clave], problemas: ["x"], recordatorio: false, arreglados: [], siguen: [] }, c);
    expect(m.asunto).toBe(asuntoDeClave(clave));
    expect(JSON.stringify(m)).toContain(dice);
    expect(mensajeDeArreglo({ arreglados: [clave], siguen: [] }, c).asunto).not.toContain("un problema");
  });
});
