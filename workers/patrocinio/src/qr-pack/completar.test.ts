import { describe, expect, it } from "vitest";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { aHex, deHex, resumen } from "../../../../src/cuenta-para-pagar/abi";
import { CAJA, FABRICA, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { CUENTA_DEL_DEPOSITO, REDES, REDES_DE_DEPOSITO, type ClaveDeRed } from "../../../../src/cuenta-para-pagar/redes";
import { numeroDe, sobreConFirma, sobreSinFirma } from "../../../puente/src/sobre";
import { leerConfigDeposito } from "./config-deposito";
import { decidir, desdeCuando, paraCualesAlcanza } from "./deposito";
import { type Cobro, FirmanteDeCobros } from "./firma-cobro";
import { ES_DUENA, JUNTAS_O_NADA, MANDAR, cuentaDelFondo, juntasONada, llamadaDeAbrirElFondo, llamadaDeMandar } from "./fondo";
import { type PagoEnBase, revisarCobro } from "./lector-cobro";
import { enMillonesimas } from "./ajenas";
import { CUENTA_COBRO, ENV_DEPOSITO, ENV_PACKS, LLAVE_COBRO, PACKS_DE_PRUEBA, montarPacks } from "./montaje-prueba";
import { COBROS, redDelCobro } from "./redes-cobro";
import { type Llamada, juntas } from "./varias";

const GWEI = 10n ** 9n;
const AFUERA = "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed";
const TOPE = COBROS.base.topeConEspera;
const comision = { nonce: 3, gas: 400_000n, propina: GWEI / 1_000n, tope: GWEI / 50n };
const suya = `0x${"12".repeat(20)}`;
const numero = `0x${"ab".repeat(32)}`;
const compra: Cobro = { que: "compra", id: "7KQ2M9XA", cuenta: suya, cual: CUENTA_DEL_DEPOSITO, destino: CAJA, monto: 4_490_000, hasta: 1_900_000_000, numero, firma: `0x${"00".repeat(96)}`, duenos: ["0x" + "11".repeat(64)], abrir: true, red: "base", precio: 4_490_000, pone: 200_000 };
const enBase = (c: PagoEnBase, n = numero) => (x: string): PagoEnBase | null => (x === n ? c : null);
const firmante = (perdona = 300_000) => new FirmanteDeCobros(LLAVE_COBRO, TOPE, "base", perdona);

describe("la única transacción que saca dinero nuestro", () => {
  it("se firma cuando completa esa compra, y el lector la entiende", () => {
    const e = firmante().firmar([compra], comision, enBase(compra));
    expect(firmante().revisar(e, 3, 1, enBase(compra))).toBeNull();
  });

  it.each<[string, Cobro, PagoEnBase, number]>([
    ["va a otra cuenta que la de esa compra", compra, { ...compra, cuenta: AFUERA }, 300_000],
    ["pasa de lo que se pone", { ...compra, pone: 300_001 }, { ...compra, pone: 300_001 }, 300_000],
    ["pasa del techo, diga lo que diga la configuración", { ...compra, pone: 500_001 }, { ...compra, pone: 500_001 }, 9_000_000],
    ["la persona no paga el precio entero", { ...compra, monto: 4_400_000 }, { ...compra, monto: 4_400_000 }, 300_000],
    ["la base no dice que haya que poner nada", compra, { ...compra, pone: null }, 300_000],
    ["la base dice que hay que poner, y no se pone", { ...compra, pone: null }, compra, 300_000],
    ["lo que se pone no es lo guardado", { ...compra, pone: 200_001 }, compra, 300_000],
  ])("no se firma si %s", (_que, cobro, guardado, perdona) => {
    expect(() => firmante(perdona).firmar([cobro], comision, enBase(guardado))).toThrow("no-se-firma");
  });

  it("va sola: con otra compra al lado no se firma", () => {
    const otra = { ...compra, pone: null, numero: `0x${"ef".repeat(32)}` };
    const base = (n: string) => (n === numero ? compra : n === otra.numero ? otra : null);
    for (const juntos of [[compra, otra], [otra, compra]]) expect(() => firmante().firmar(juntos, comision, base)).toThrow("completa");
  });

  /** La misma transacción, armada como no la arma nadie. */
  const FONDO = cuentaDelFondo(CUENTA_COBRO);
  const firmada = (a: string, datos: Uint8Array) => {
    const s = secp256k1.Signature.fromBytes(secp256k1.sign(resumen(sobreSinFirma(8453, comision, a, datos)), deHex(LLAVE_COBRO), { prehash: false, format: "recovered" }), "recovered");
    const b = sobreConFirma(8453, comision, a, datos, { paridad: s.recovery as number, r: s.r, s: s.s });
    return { hash: numeroDe(b), cruda: aHex(b) };
  };
  const lee = (datos: Uint8Array, a = FONDO, cuantos = 1) => revisarCobro(firmada(a, datos), { cuenta: CUENTA_COBRO.toLowerCase(), fondo: FONDO, turno: 3, cuantos, topeDeComision: TOPE, red: "base", perdona: 300_000, enBase: enBase(compra) });

  it("la hace el fondo, todo o nada. Por el camino de siempre, donde cada parte puede fallar sola, no pasa", () => {
    const { llamadas, a } = firmante().envio([compra]);
    expect([a, lee(juntasONada(llamadas))]).toEqual([FONDO, null]);
    expect(lee(juntas(llamadas), VARIAS)).toBe("llamada");
    expect(lee(juntas(llamadas))).toBe("ilegible");
  });

  it("no lleva ninguna autorización nuestra: nadie más puede mover lo del fondo con lo que se publica", () => {
    const { cruda } = firmante().firmar([compra], comision, enBase(compra));
    // Lo firmado para cobrar dice de qué cuenta sale: la única es la de la persona.
    const veces = (x: string) => cruda.split(x).length - 1;
    expect([veces("cf092995"), veces(CUENTA_COBRO.slice(2).toLowerCase()), veces(FONDO.slice(2))]).toEqual([1, 0, 1]);
  });

  it("dos veces lo nuestro, lo nuestro al final, a otra cuenta, u otra llamada cualquiera: nada de eso pasa", () => {
    const [abre, pone, cobra] = firmante().envio([compra]).llamadas as [Llamada, Llamada, Llamada];
    const aOtro = { a: REDES.base.dolar, datos: llamadaDeMandar(AFUERA, 200_000) };
    for (const mal of [[abre, pone, pone, cobra], [abre, cobra, pone], [abre, aOtro, cobra], [abre, pone], [abre, cobra]]) expect(lee(juntasONada(mal))).not.toBeNull();
    expect(lee(juntasONada([abre, pone, { ...cobra, a: AFUERA }]))).toBe("llamada");
    expect(lee(juntasONada([abre, pone, cobra]), AFUERA)).toBe("destino");
  });

  it("abrir el fondo no lleva nada más, y con un pago adentro no se confunde", () => {
    const e = firmante().firmar([], comision, () => null);
    expect(firmante().revisar(e, 3, 0, () => null)).toBeNull();
    expect(lee(llamadaDeAbrirElFondo(CUENTA_COBRO), FABRICA, 0)).toBeNull();
    expect(lee(llamadaDeAbrirElFondo(CUENTA_COBRO), FABRICA, 1)).toBe("cuantos");
    expect(lee(juntas([]), VARIAS, 0)).toBe("cuantos");
  });

  it("repetir una que ya salió no se traba porque después se ponga menos. Una nueva, sí", () => {
    expect(() => firmante(100_000).firmar([compra], comision, enBase(compra))).toThrow("pone-de-mas");
    expect(() => firmante(100_000).firmar([compra], comision, enBase(compra), true)).not.toThrow();
  });

  it("los nombres de las llamadas del fondo son los del contrato", () => {
    const de = (x: string) => aHex(resumen(x)).slice(2, 10);
    expect([JUNTAS_O_NADA, MANDAR, ES_DUENA]).toEqual([de("executeBatch((address,uint256,bytes)[])"), de("transfer(address,uint256)"), de("isOwnerAddress(address)")]);
  });

  it("lo que es para una red no se firma en otra", () => {
    expect(() => new FirmanteDeCobros(LLAVE_COBRO, COBROS.polygon.tope, "polygon", 300_000).firmar([{ ...compra, pone: null }], comision, enBase({ ...compra, pone: null }))).toThrow("no-se-firma");
    const e = firmante().firmar([compra], comision, enBase(compra));
    expect(revisarCobro(e, { cuenta: CUENTA_COBRO.toLowerCase(), fondo: FONDO, turno: 3, cuantos: 1, topeDeComision: TOPE, red: "polygon", perdona: 300_000, enBase: enBase(compra) })).toBe("cadena");
  });
});

describe("qué se hace con lo que llegó", () => {
  const con = (base: number, polygon: number, mas: Partial<Parameters<typeof decidir>[0]> = {}, fondo = 1_000) => decidir({ precio: 100, perdona: 10, firmada: "base", redes: [{ red: "base", hay: base, fondo }, { red: "polygon", hay: polygon, fondo }], ...mas });
  it.each([
    [[100, 0], { que: "cobrar", red: "base", pone: 0 }],
    [[130, 100], { que: "cobrar", red: "base", pone: 0, llego: 130 }],
    [[90, 0], { que: "cobrar", red: "base", pone: 10 }],
    [[90, 200], { que: "cobrar", red: "base", pone: 10 }],
    [[89, 0], { que: "falta", red: "base", falta: 11 }],
    [[0, 100], { que: "toque", red: "polygon", monto: 100, porQue: "red" }],
    [[0, 95], { que: "toque", red: "polygon", monto: 95, porQue: "red" }],
    [[40, 60], { que: "falta", red: "polygon", llego: 60, falta: 40 }],
    [[0, 0], { que: "nada" }],
  ] as const)("con %j", (hay, sale) => expect(con(hay[0], hay[1])).toMatchObject(sale));
  it("sin fondo pide un toque, con la firma vencida también, y sin perdonar nada pide lo que falta", () => {
    expect(con(95, 0, {}, 4)).toMatchObject({ que: "toque", red: "base", monto: 95, porQue: "comision" });
    expect(con(100, 0, { firmada: null })).toMatchObject({ que: "toque", porQue: null });
    expect(con(99, 0, { perdona: 0 })).toMatchObject({ que: "falta", falta: 1 });
  });
  it("con una red más, todo igual", () => {
    const redes = ["base", "polygon", "base-de-prueba"].map((red, i) => ({ red: red as ClaveDeRed, hay: [1, 2, 99][i] as number, fondo: 50 }));
    expect(decidir({ precio: 100, perdona: 10, firmada: "base-de-prueba", redes })).toMatchObject({ que: "cobrar", red: "base-de-prueba", pone: 1 });
  });
  it("para qué alcanza, y cuándo puede volver quien sacó de más", () => {
    expect(paraCualesAlcanza([{ dolares: 50 }, { dolares: 200 }, { dolares: 100 }], 90, 10).map((p) => p.dolares)).toEqual([100, 50]);
    expect([desdeCuando([{ monto: 60, ms: 1 }, { monto: 40, ms: 5 }], 100, 70), desdeCuando([{ monto: 60, ms: 1 }, { monto: 41, ms: 5 }], 100, 70)]).toEqual([null, 71]);
  });
  it("los decimales de cada moneda", () => {
    expect([enMillonesimas(4_490_000_000_000_000_000n, 18), enMillonesimas(4_490_000n, 6), enMillonesimas(449n, 2)]).toEqual([4_490_000, 4_490_000, 4_490_000]);
  });
});

describe("la configuración", () => {
  const { cfgLlave } = montarPacks();
  const leer = (env: Record<string, string> = {}, cfg: Partial<typeof cfgLlave> = {}) => leerConfigDeposito({ ...ENV_PACKS, ...ENV_DEPOSITO, ...env }, { ...cfgLlave, ...cfg });
  it("bien escrita abre, sin nada del proveedor ni de los precios en bolivianos", () => {
    expect(leer({ PACKS_QR: "0", PACKS_QR_PRECIOS: "", PACKS_QR_LLAVE: "", PACKS_QR_AVISO_SECRETO: "", PACKS_QR_NOMBRE: "", PACKS_QR_PILOTO: "" })).toMatchObject({ activa: true, mira: true, piloto: "todos", perdona: 300_000, cajaTope: 150_000_000, falta: [] });
    expect(leer({ PACKS_DEPOSITO_PERDONA: "", PACKS_DEPOSITO_CAJA_TOPE: "" })).toMatchObject({ activa: true, perdona: 250_000, cajaTope: 200_000_000 });
    expect(leer({ PACKS_DEPOSITO_PERDONA: "0" })).toMatchObject({ activa: true, perdona: 0 });
  });
  it.each([
    ["perdona", { PACKS_DEPOSITO_PERDONA: "0.51" }],
    ["perdona", { PACKS_DEPOSITO_PERDONA: "poco" }],
    ["caja-tope", { PACKS_DEPOSITO_CAJA_TOPE: "0" }],
    ["piloto", { PACKS_DEPOSITO_PILOTO: "" }],
    ["cuenta-cobro", { PACKS_QR_CUENTA_COBRO: CAJA }],
    ["llave-cobro", { PACKS_QR_LLAVE_COBRO: "0c".repeat(32) }],
    ["guardar", { PACKS_XLM_GUARDAR: "eventos4:2" }],
  ])("con %s mal queda cerrada entera, y lo dice sin su valor", (falta, env) => {
    expect(leer(env)).toMatchObject({ activa: false, falta: [falta] });
    expect(leer({ ...env, PACKS_DEPOSITO: "0" })).toMatchObject({ activa: false, falta: [] });
  });
  it("solo `1` la abre, y sin la red principal o sin la huella no", () => {
    for (const x of ["", "0", "si", "true"]) expect(leer({ PACKS_DEPOSITO: x }).activa).toBe(false);
    expect(leer({}, { red: "testnet" }).falta).toEqual(["altas"]);
    expect(leer({}, { llave: { ...cfgLlave.llave, activa: false } }).falta).toEqual(["huella"]);
  });
  it("los packs de prueba son otros que los de verdad", () => expect(PACKS_DE_PRUEBA).not.toContain("3.99"));
});

describe("las redes", () => {
  it("las de prueba no se aceptan con dinero de verdad, y ninguna se ofrece", () => {
    for (const r of ["base-de-prueba", "polygon-de-prueba"] as const) {
      expect(() => redDelCobro(r, true)).toThrow("red-de-prueba");
      expect(redDelCobro(r, false).deVerdad).toBe(false);
      expect(REDES_DE_DEPOSITO as readonly string[]).not.toContain(r);
    }
  });
  it("cada una con su propio dólar y su número, y sin dos servidores iguales", () => {
    const filas = Object.values(COBROS);
    for (const de of [(x: (typeof filas)[number]) => String(x.numero), (x: (typeof filas)[number]) => x.dolar.toLowerCase()]) expect(new Set(filas.map((f) => de(f))).size).toBe(filas.length);
    for (const f of filas) expect([new Set(f.rpc).size, f.rpc.length >= 3]).toEqual([f.rpc.length, true]);
  });
  it("cuándo se entrega: en Base, unos segundos hasta veinte dólares y el bloque seguro después. En Polygon, firme", () => {
    expect([COBROS.base.firmeza(20_000_000), COBROS.base.firmeza(20_000_001), COBROS.polygon.firmeza(1)]).toEqual([{ que: "segundos", cuantos: 10 }, { que: "seguro" }, { que: "firme" }]);
  });
});
