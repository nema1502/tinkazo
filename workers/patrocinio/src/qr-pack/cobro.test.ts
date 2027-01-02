import { describe, expect, it } from "vitest";
import { aHex, deHex } from "../../../../src/cuenta-para-pagar/abi";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { AVISO_MOVIO, AVISO_USADO, CAJA } from "../../../../src/cuenta-para-pagar/red";
import { type Cobro, FirmanteDeCobros, llamadasDe } from "./firma-cobro";
import { type PagoEnBase, revisarCobro } from "./lector-cobro";
import { type Aviso, pruebanElPago } from "./polygon";
import { CUENTA_COBRO, LLAVE_COBRO, MIN, type Montaje, SEG, cuerpoDe, montarPacks } from "./montaje-prueba";

/** Cobrar lo autorizado: una sola vez pase lo que pase, y sin poder firmar otra cosa. */

const caja = (m: Montaje) => Number(m.red.saldo(CAJA));
const PRECIO = 4_159_730;
/** Pagada y con la plata adentro, sin que la alarma haya corrido. */
const pagada = async (o: Parameters<typeof montarPacks>[1] = {}) => {
  const m = montarPacks({}, o);
  m.persona("ana");
  const c = await m.comprar("ana");
  m.pagar();
  return { m, orden: c.orden };
};
const mandadas = (m: Montaje) => m.red.cadena.filter((t) => t.de === CUENTA_COBRO.toLowerCase());

describe("un solo cobro, aunque el servicio se corte", () => {
  it.each([
    ["antes de mandar", "eth_sendRawTransaction"],
    ["después de mandar", "eth_getTransactionReceipt"],
  ])("%s: al volver, un cobro y un pack", async (_que, metodo) => {
    const { m } = await pagada();
    // El corte: desde esa pregunta ningún servidor contesta, y después arranca otro objeto con lo guardado.
    m.red.romper(4, { cambia: (x, _p, r) => r });
    let corto = false;
    const de = m.red.fetch.bind(m.red);
    Object.assign(m.red, {
      fetch: async (u: string, i?: RequestInit) => {
        if (corto || String(i?.body).includes(metodo)) {
          corto = true;
          throw new TypeError("corte");
        }
        return de(u, i);
      },
    });
    await m.pasan(20 * SEG);
    expect(m.tiene("ana")).toBe(0);
    Object.assign(m.red, { fetch: de });
    m.red.arreglar();
    m.reiniciar();
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), caja(m), mandadas(m).length]).toEqual([10, PRECIO, 1]);
  });

  it("antes de entregar: el cobro ya está en la red, y al volver se entrega sin mandar otro", async () => {
    const { m } = await pagada();
    m.red.firmeza = 1_000;
    await m.pasan(30 * SEG);
    expect([caja(m), m.tiene("ana")]).toEqual([PRECIO, 0]);
    m.reiniciar();
    m.red.firmeza = 2;
    await m.pasan(MIN);
    expect([m.tiene("ana"), mandadas(m).length]).toEqual([10, 1]);
  });

  it("la que no entra en treinta segundos se reemplaza con el mismo turno y más comisión, y entra una sola", async () => {
    const { m } = await pagada();
    m.red.noEntran = 2;
    await m.pasan(3 * MIN);
    const envios = m.sql.exec("SELECT turno, tope, estado FROM qr_envios ORDER BY mandado").toArray() as Array<{ turno: number; tope: string; estado: string }>;
    expect(envios.map((e) => e.turno)).toEqual([7, 7, 7]);
    expect(envios.map((e) => e.estado)).toEqual(["no-entro", "no-entro", "entro"]);
    expect(Number(envios[2]?.tope)).toBeGreaterThan(Number(envios[0]?.tope) * 1.5);
    expect([m.tiene("ana"), caja(m), mandadas(m).length]).toEqual([10, PRECIO, 1]);
  });

  it("si la red deshace la transacción entera, se manda otra", async () => {
    const { m } = await pagada();
    m.red.deshace = true;
    await m.pasan(3 * MIN);
    expect([m.tiene("ana"), caja(m), mandadas(m).length]).toEqual([10, PRECIO, 2]);
  });
});

describe("varios juntos", () => {
  it("ocho en una transacción, y si uno falla los otros siete se entregan", async () => {
    const m = montarPacks();
    const gente = Array.from({ length: 8 }, (_, i) => `p${i}`);
    for (const g of gente) {
      m.persona(g);
      await m.comprar(g);
      m.pagar();
    }
    // La última saca su plata justo después de que se vio entrar y de que se probó el cobro.
    let vaciada = false;
    const de = m.red.fetch.bind(m.red);
    Object.assign(m.red, {
      fetch: async (u: string, i?: RequestInit) => {
        if (!vaciada && String(i?.body).includes("eth_sendRawTransaction")) {
          vaciada = true;
          m.red.vaciar(m.suCuenta("p7"));
        }
        return de(u, i);
      },
    });
    await m.pasan(5 * MIN);
    expect(gente.map((g) => m.tiene(g))).toEqual([10, 10, 10, 10, 10, 10, 10, 0]);
    expect(caja(m)).toBe(7 * PRECIO);
    expect(mandadas(m)).toHaveLength(1);
  });

  it("nueve personas: dos transacciones, una atrás de la otra", async () => {
    const m = montarPacks();
    const gente = Array.from({ length: 9 }, (_, i) => `q${i}`);
    for (const g of gente) {
      m.persona(g);
      await m.comprar(g);
      m.pagar();
    }
    await m.pasan(2 * MIN);
    expect(gente.every((g) => m.tiene(g) === 10)).toBe(true);
    expect(mandadas(m).map((t) => t.turno)).toEqual([7, 8]);
  });
});

describe("el número de la compra", () => {
  it("si otro manda antes la misma autorización, se encuentra y se entrega", async () => {
    const { m } = await pagada();
    m.red.noEntran = 50;
    await m.pasan(8 * SEG);
    await m.red.mandaOtro(m.red.espera[0]?.cruda as string);
    // Nadie tomó la nuestra: se olvidó, y la próxima prueba dice que ese número ya se usó.
    m.sql.exec("DELETE FROM qr_envios");
    m.sql.exec("UPDATE qr_compras SET estado = 'visto'");
    m.red.espera.length = 0;
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), caja(m), mandadas(m).length]).toEqual([10, PRECIO, 0]);
  });

  it("si figura usado porque se canceló, no se entrega nada y lo mira una persona", async () => {
    const { m, orden } = await pagada();
    m.red.cancelar(m.suCuenta("ana"), m.compra(orden)?.numero as string);
    await m.pasan(30 * MIN);
    expect([m.tiene("ana"), caja(m)]).toEqual([0, 0]);
    expect(m.compra(orden)).toMatchObject({ estado: "mirando", motivo: "cobro-raro" });
  });

  it("si alguien usa un turno de la cuenta que cobra, se frena todo y sale un correo", async () => {
    const { m } = await pagada();
    m.red.noEntran = 50;
    await m.pasan(8 * SEG);
    m.red.robanElTurno(CUENTA_COBRO);
    await m.pasan(10 * MIN);
    expect(m.correos.filter((c) => c.que === "turno-ajeno")).toHaveLength(1);
    expect([m.esta.venta.cobrador.frenado(), m.tiene("ana")]).toEqual([true, 0]);
    expect((await m.preparar("ana", "eventos4")).cuerpo.motivo).toBe("proveedor");
    expect(m.esta.venta.resumen()).toMatchObject({ vende: false, turnoAjeno: true });
  });

  it("si lo usa cuando no hay nada en camino, el cobro que sigue no sale", async () => {
    const { m } = await pagada();
    await m.pasan(MIN);
    m.red.robanElTurno(CUENTA_COBRO);
    await m.comprar("ana", "eventos4");
    m.pagar();
    await m.pasan(5 * MIN);
    expect([m.esta.venta.cobrador.frenado(), m.tiene("ana"), mandadas(m).length]).toEqual([true, 10, 2]);
  });
});

describe("la prueba de un pago son los dos avisos", () => {
  const p = { cuenta: `0x${"a".repeat(40)}`, destino: CAJA, monto: 1_500_000, numero: `0x${"7".repeat(64)}` };
  const relleno = (x: string) => `0x${x.slice(2).toLowerCase().padStart(64, "0")}`;
  const uso: Aviso = { que: AVISO_USADO, temas: [relleno(p.cuenta), p.numero], datos: "0x" };
  const movio = (destino = p.destino, monto = p.monto, de = p.cuenta): Aviso => ({ que: AVISO_MOVIO, temas: [relleno(de), relleno(destino)], datos: `0x${monto.toString(16).padStart(64, "0")}` });

  it("los dos juntos, y nada menos", () => {
    expect(pruebanElPago([uso, movio()], p)).toBe(true);
    for (const avisos of [[], [uso], [movio()], [uso, movio(p.cuenta)], [uso, movio(p.destino, p.monto - 1)], [uso, movio(p.destino, p.monto, CAJA)], [{ ...uso, temas: [relleno(p.cuenta), `0x${"8".repeat(64)}`] }, movio()], [{ ...uso, temas: [relleno(CAJA), p.numero] }, movio()]]) expect(pruebanElPago(avisos, p)).toBe(false);
  });
});

describe("la llave que cobra solo sabe firmar eso", () => {
  const comision = { nonce: 3, gas: 400_000n, propina: 30n * 10n ** 9n, tope: 300n * 10n ** 9n };
  const TOPE = 1_000n * 10n ** 9n;
  const armado = async () => {
    const m = montarPacks();
    m.persona("ana");
    const p = (await m.preparar("ana")).cuerpo as unknown as PorFirmar;
    await m.firmar("ana", m.huella("ana", p));
    const c = m.compra(p.orden);
    const cobro: Cobro = { que: "compra", id: p.orden, cuenta: p.cuenta, destino: CAJA, monto: p.monto, hasta: p.hasta, numero: p.numero, firma: c?.firma as string, duenos: p.duenos.map((d) => d.pub), abrir: true, cual: 0, red: "polygon", precio: 4_490_000, pone: null };
    return { cobro, firmante: new FirmanteDeCobros(LLAVE_COBRO, TOPE) };
  };
  const base = (c: Cobro, mal: Partial<PagoEnBase> = {}) => (n: string): PagoEnBase | null => (n === c.numero ? { cuenta: c.cuenta, destino: c.destino, monto: c.monto, hasta: c.hasta, que: c.que, red: c.red, precio: c.precio, pone: c.pone, ...mal } : null);

  it("firma lo que dice la base, y el lector lo entiende", async () => {
    const { cobro, firmante } = await armado();
    const e = firmante.firmar([cobro], comision, base(cobro));
    expect(firmante.revisar(e, 3, 1, base(cobro))).toBeNull();
    expect(llamadasDe([cobro, { ...cobro, numero: `0x${"5".repeat(64)}` }]).llamadas).toHaveLength(3);
  });

  it.each([
    ["a-quien", { destino: "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed" }],
    ["cuenta", { cuenta: "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed" }],
    ["monto", { monto: 1 }],
    ["fecha", { hasta: 5 }],
  ] as const)("si %s no es lo de la base, no se firma", async (palabra, mal) => {
    const { cobro, firmante } = await armado();
    expect(() => firmante.firmar([cobro], comision, base(cobro, mal))).toThrow(palabra);
  });

  it("una compra va siempre a la caja, un pago que no está en la base no sale, y el mismo dos veces tampoco", async () => {
    const { cobro, firmante } = await armado();
    const afuera = { ...cobro, destino: "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed" };
    expect(() => firmante.firmar([afuera], comision, base(afuera))).toThrow("caja");
    expect(() => firmante.firmar([{ ...afuera, que: "salida" }], comision, base({ ...afuera, que: "salida" }))).not.toThrow();
    expect(() => firmante.firmar([cobro], comision, () => null)).toThrow("pago");
    expect(() => firmante.firmar([cobro, cobro], comision, base(cobro))).toThrow("pago");
  });

  it("ni con otro turno, otra llave, una comisión que se pasa o un byte cambiado", async () => {
    const { cobro, firmante } = await armado();
    const e = firmante.firmar([cobro], comision, base(cobro));
    const con = (o: Partial<Parameters<typeof revisarCobro>[1]>, x = e) => revisarCobro(x, { cuenta: firmante.cuenta, fondo: firmante.fondo, turno: 3, cuantos: 1, topeDeComision: TOPE, red: "polygon", perdona: 0, enBase: base(cobro), ...o });
    expect([con({}), con({ turno: 4 }), con({ cuenta: CAJA.toLowerCase() }), con({ topeDeComision: comision.tope }), con({ cuantos: 2 })]).toEqual([null, "turno", "firmante", "comision", "cuantos"]);
    const b = deHex(e.cruda);
    b[200] = (b[200] as number) ^ 1;
    expect(con({}, { ...e, cruda: aHex(b) })).not.toBeNull();
    expect(() => new FirmanteDeCobros("0x12", TOPE)).toThrow();
  });
});

describe("leer lo que entró", () => {
  it("un servidor que acepta pocos bloques se lee de a pedazos, y uno solo caído no frena", async () => {
    const m = montarPacks();
    m.persona("ana");
    await m.comprar("ana");
    const suya = m.proveedor.ultima();
    await m.pasan(2 * 24 * 60 * MIN);
    m.red.romper(1, "mudo");
    m.red.servidores.set("https://polygon.drpc.org", { cambia: (metodo, p, r) => (metodo === "eth_getLogs" && Number((p[0] as { toBlock: string }).toBlock) - Number((p[0] as { fromBlock: string }).fromBlock) >= 100 ? undefined : r) });
    m.pagar(suya);
    await m.pasan(3 * 60 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("con dos servidores atrasados el pago se ve igual, y no se pierde", async () => {
    const { m } = await pagada();
    m.red.romper(2, { cambia: (metodo, _p, r) => (metodo === "eth_getLogs" ? [] : r) });
    await m.pasan(2 * MIN);
    m.red.arreglar();
    await m.pasan(2 * MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("un saldo que no cambia no escribe nada en la base", async () => {
    const m = montarPacks();
    m.persona("ana");
    await m.comprar("ana");
    const antes = JSON.stringify(m.sql.exec("SELECT * FROM qr_cuentas").toArray());
    await m.pasan(5 * MIN);
    expect(m.red.cuantas("eth_call")).toBeGreaterThan(10);
    expect(JSON.stringify(m.sql.exec("SELECT * FROM qr_cuentas").toArray())).toBe(antes);
    expect(cuerpoDe(await m.ver("ana")).estado).toBe("esperando");
  });
});
