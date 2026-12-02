import { describe, expect, it, vi } from "vitest";
import * as comision from "../src/campana/comision.ts";
import * as red from "../src/campana/comision-red.ts";
import { cuentaDePrueba } from "../src/campana/cuentas-de-prueba.ts";
import * as pagos from "../src/stellar/pagos.ts";
import { SALIDA, aDevolver, informe, leerCampana, leerOpciones, textoDelInforme } from "./devolver-inscripcion.mjs";

/**
 * La herramienta para devolver una inscripción sin perder: primero el portero quita los sorteos sin usar, después dice cuánto
 * devolver de cada pago (lo pagado menos la parte de los sorteos ya usados). Con la red y el portero de mentira.
 */

const modulos = { comision, red };
const RECIBE = cuentaDePrueba(2);
const ORGANIZADORA = cuentaDePrueba(5);
const OTRA = cuentaDePrueba(6);
const EVENTO = "mi-campana-ab12-2026-12-05-1800";
const NOTA = comision.notaDeLaComision(EVENTO);
const AHORA = Date.parse("2026-12-01T12:00:00Z");
const O = { archivo: "x.json", mirar: false, json: false, ref: "devolucion-0001", cuenta: RECIBE, base: "https://pm.tinkazo.app" };

const pago = (monto, de = ORGANIZADORA, ficha = "10", cuando = "2026-11-30T15:00:00Z") => ({
  type: "payment",
  transaction_successful: true,
  to: RECIBE,
  from: de,
  asset_type: "credit_alphanum4",
  asset_code: pagos.USDC_MAINNET.code,
  asset_issuer: pagos.USDC_MAINNET.issuer,
  amount: monto,
  created_at: cuando,
  paging_token: ficha,
  transaction_hash: ficha.padStart(64, "a"),
  transaction: { successful: true, memo_type: "id", memo: NOTA },
});

function mundo(registros, portero = { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3 } }) {
  const llamadas = [];
  const fetch = vi.fn(async (url) => {
    const u = String(url);
    if (u.includes(`/accounts/${RECIBE}/payments`)) return new Response(JSON.stringify({ _embedded: { records: registros } }));
    return new Response("{}", { status: 404 });
  });
  const pedirPortero = vi.fn(async (ruta, cuerpo) => {
    llamadas.push({ ruta, cuerpo });
    if (portero === "caido") throw new Error("corte");
    return portero;
  });
  return { fetch, pedirPortero, llamadas };
}

const correr = (m, o = O) => informe(o, { evento: EVENTO, organizadora: ORGANIZADORA }, { modulos, fetch: m.fetch, pedirPortero: m.pedirPortero, ahora: AHORA });

describe("cuánto se devuelve", () => {
  it("sin sorteos usados, todo; con 1 de 3, dos tercios al centavo hacia abajo; con todos, nada", () => {
    const tres = 30_000_000n;
    expect(aDevolver(tres, 3, 0)).toBe(tres);
    expect(aDevolver(tres, 3, 1)).toBe(20_000_000n);
    expect(aDevolver(tres, 3, 3)).toBe(0n);
    // 5,40 con 1 de 3 usado: 3,60.
    expect(aDevolver(54_000_000n, 3, 1)).toBe(36_000_000n);
    // 5 con 2 de 3 usados: 1,666... baja a 1,66.
    expect(aDevolver(50_000_000n, 3, 2)).toBe(16_600_000n);
  });

  it("sin acceso dado (la sala nunca la activó) se devuelve el pago entero", () => {
    expect(aDevolver(30_000_000n, 0, 0)).toBe(30_000_000n);
  });
});

describe("el informe", () => {
  it("primero el portero, con la cuenta, el evento y el ref, y después cada pago con su parte", async () => {
    const m = mundo([pago("3.0000000")], { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 1, quitados: 2 } });
    const i = await correr(m);
    expect(m.llamadas).toEqual([{ ruta: "/v1/admin/campanas/devolver", cuerpo: { cuenta: ORGANIZADORA, evento: EVENTO, ref: "devolucion-0001" } }]);
    expect(i.salida).toBe(SALIDA.listo);
    expect(i.suma).toBe(30_000_000n);
    expect(i.devolver).toBe(20_000_000n);
    expect(textoDelInforme(i)).toContain("A devolver, a la cuenta de cada pago y con la misma nota: 2,00");
  });

  it("dos pagos del mismo evento (el tamaño chico y la diferencia al agrandar): la parte sale de cada uno, a quien lo mandó", async () => {
    const m = mundo([pago("2.0000000", ORGANIZADORA, "11"), pago("2.5000000", OTRA, "10")], { estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3 } });
    const i = await correr(m);
    expect(i.pagos.map((p) => [p.de, p.devolver])).toEqual([
      [ORGANIZADORA, 20_000_000n],
      [OTRA, 25_000_000n],
    ]);
    expect(i.devolver).toBe(45_000_000n);
  });

  it("devuelta dos veces: el portero dice repetido con los mismos números, y el monto es el mismo", async () => {
    const m = mundo([pago("3.0000000")], { estado: 200, cuerpo: { ok: true, repetido: true, dados: 3, usados: 1, quitados: 2 } });
    const i = await correr(m);
    expect(i.devolver).toBe(20_000_000n);
    expect(textoDelInforme(i)).toContain("ya se había devuelto");
  });

  it("con el portero caído no se mira la red ni se dice cuánto devolver", async () => {
    const m = mundo([pago("3.0000000")], "caido");
    const i = await correr(m);
    expect(i.salida).toBe(SALIDA.noSePudo);
    expect(i.devolver).toBeUndefined();
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("con otra cuenta en el portero es 3 y no se devuelve nada", async () => {
    const m = mundo([pago("3.0000000")], { estado: 409, cuerpo: { motivo: "otra-cuenta" } });
    expect((await correr(m)).salida).toBe(SALIDA.rechazada);
  });

  it("--mirar no llama al portero: lista quién pagó y cuánto", async () => {
    const m = mundo([pago("3.0000000"), pago("1.0000000", OTRA, "9")]);
    const i = await correr(m, { ...O, mirar: true, ref: null });
    expect(m.pedirPortero).not.toHaveBeenCalled();
    expect(i.suma).toBe(40_000_000n);
    expect(i.devolver).toBeNull();
    expect(textoDelInforme(i)).toContain(OTRA);
  });

  it("un pago con otra nota no cuenta", async () => {
    const otro = { ...pago("3.0000000"), transaction: { successful: true, memo_type: "id", memo: "123" } };
    const i = await correr(mundo([otro]), { ...O, mirar: true, ref: null });
    expect(i.pagos).toEqual([]);
    expect(textoDelInforme(i)).toContain("No llegó ningún pago");
  });
});

describe("las opciones y el archivo", () => {
  it("va --mirar o --ref, uno solo, y la cuenta sale del entorno", () => {
    expect(leerOpciones(["c.json", "--mirar"], { VITE_COMISION_CUENTA: RECIBE })).toMatchObject({ mirar: true, cuenta: RECIBE });
    expect(leerOpciones(["c.json"], { VITE_COMISION_CUENTA: RECIBE }).error).toBeDefined();
    expect(leerOpciones(["c.json", "--mirar", "--ref", "r-1"], { VITE_COMISION_CUENTA: RECIBE }).error).toBeDefined();
    expect(leerOpciones(["c.json", "--ref", "r-1"], {}).error).toBeDefined();
    expect(leerOpciones(["c.json", "--ref", "con espacio"], { VITE_COMISION_CUENTA: RECIBE }).error).toBeDefined();
  });

  it("lee el firmado y el suelto, y pide evento y organizadora", () => {
    const suelto = { evento: EVENTO, organizadora: ORGANIZADORA, aforo: 150 };
    expect(leerCampana(JSON.stringify(suelto))).toEqual({ evento: EVENTO, organizadora: ORGANIZADORA });
    expect(leerCampana(JSON.stringify({ texto: JSON.stringify(suelto), firma: "x" }))).toEqual({ evento: EVENTO, organizadora: ORGANIZADORA });
    expect(leerCampana(JSON.stringify({ evento: EVENTO }))).toBeNull();
    expect(leerCampana("no es json")).toBeNull();
  });
});
